// Alerts: an over-budget metric, a new kind of error, or a fixed error
// coming back. Each one is logged (and shown in the dashboard) and, when the
// owner has set one up, posted to a Discord or Slack webhook.
import Alert from "./models/Alert.js";
import Site from "./models/Site.js";
import { PageView, Vital } from "./models/events.js";
import { HttpError } from "./lib.js";
import { METRICS } from "./vitals.js";

const APP_URL = () => (process.env.PUBLIC_URL || process.env.URL || "http://localhost:5190").replace(/\/$/, "");

// Only the two webhook hosts we format for, so the server can't be pointed
// at arbitrary URLs.
const WEBHOOK = [
    { kind: "discord", test: u => ["discord.com", "discordapp.com"].includes(u.hostname) && u.pathname.startsWith("/api/webhooks/") },
    { kind: "slack", test: u => u.hostname === "hooks.slack.com" && u.pathname.startsWith("/services/") }
];

export function webhookKind(url) {
    try {
        const u = new URL(url);
        if (u.protocol !== "https:") return null;
        return WEBHOOK.find(w => w.test(u))?.kind || null;
    } catch {
        return null;
    }
}

export function cleanWebhook(url) {
    const value = String(url || "").trim();
    if (!value) return "";
    if (value.length > 300 || !webhookKind(value)) throw new HttpError(400, "Use a Discord or Slack incoming-webhook URL (https://discord.com/api/webhooks/… or https://hooks.slack.com/services/…).");
    return value;
}

const COLORS = { budget: 0xdc3c3d, regression: 0xdc3c3d, new_issue: 0xfbb315, recovered: 0x0aac23, test: 0x6a4ce2 };

async function post(url, alert, siteName) {
    const link = alert.link ? APP_URL() + alert.link : APP_URL();
    const body =
        webhookKind(url) === "discord"
            ? { username: "Pulse", embeds: [{ title: alert.title, description: alert.text || undefined, url: link, color: COLORS[alert.kind], footer: { text: siteName } }] }
            : { text: `*${alert.title}*${alert.text ? `\n${alert.text}` : ""}\n<${link}|Open in Pulse> · ${siteName}` };
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`The webhook answered ${res.status}.`);
}

const ENABLED = { budget: "onBudget", recovered: "onBudget", new_issue: "onNewIssue", regression: "onRegression" };

// Logs the alert and posts it if the owner asked for this kind.
export async function notify(site, alert) {
    const doc = { site: site._id, ts: alert.ts || new Date(), ...alert };
    const a = site.alerts || {};
    const wanted = alert.kind === "test" || a[ENABLED[alert.kind]] !== false;
    if (a.webhook && wanted && !site.simulated) {
        try {
            await post(a.webhook, doc, site.name);
            doc.delivery = "sent";
        } catch (err) {
            doc.delivery = "failed";
            doc.deliveryError = String(err.message).slice(0, 200);
        }
    }
    return Alert.create(doc);
}

// ---------- Issues ----------

export async function alertIssues(site, { created = [], regressed = [] }) {
    for (const i of created.slice(0, 5)) {
        await notify(site, { kind: "new_issue", ts: i.firstSeen, title: `New error: ${i.type ? i.type + ": " : ""}${i.message}`.slice(0, 200), text: `First seen on ${i.path || "a page"}${i.release ? ` in v${i.release}` : ""}.`, link: `/sites/${site._id}/issues/${i._id}`, release: i.release });
    }
    for (const i of regressed.slice(0, 5)) {
        await notify(site, { kind: "regression", ts: i.regressedAt, title: `Came back: ${i.type ? i.type + ": " : ""}${i.message}`.slice(0, 200), text: `This error was marked resolved but happened again${i.release ? ` in v${i.release}` : ""}.`, link: `/sites/${site._id}/issues/${i._id}`, release: i.release });
    }
}

// ---------- Budgets ----------

const CORE = ["LCP", "INP", "CLS"];
const fmt = (metric, v) => (metric === "CLS" ? v.toFixed(2) : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);

// p75 of the last 24 hours against each Core Web Vital's budget. Alerts when
// a metric goes over (and when it's back within budget), not every hour.
export async function checkBudgets(site, nowMs = Date.now()) {
    const to = new Date(nowMs);
    const from = new Date(nowMs - 86_400_000);
    const [rows, latest] = await Promise.all([
        Vital.aggregate([
            { $match: { site: site._id, metric: { $in: CORE }, ts: { $gte: from, $lt: to } } },
            { $group: { _id: "$metric", p75: { $percentile: { input: "$value", p: [0.75], method: "approximate" } }, n: { $sum: 1 } } }
        ]),
        PageView.findOne({ site: site._id, ts: { $lt: to }, release: { $nin: [null, ""] } }, { release: 1 }).sort({ ts: -1 }).lean()
    ]);
    const before = new Set(site.alerts?.overBudget || []);
    const now = new Set(before);
    const fired = [];
    for (const metric of CORE) {
        const r = rows.find(x => x._id === metric);
        if (!r || r.n < 50) continue;
        const p75 = r.p75[0];
        const budget = site.budgets?.[metric] ?? METRICS[metric].good;
        const release = latest?.release;
        if (p75 > budget && !before.has(metric)) {
            now.add(metric);
            fired.push({ kind: "budget", ts: to, metric, release, title: `${metric} is over budget: ${fmt(metric, p75)} (budget ${fmt(metric, budget)})`, text: `75th percentile of the last 24 hours${release ? `, running v${release}` : ""}.`, link: `/sites/${site._id}?range=7d&metric=${metric}` });
        } else if (p75 <= budget && before.has(metric)) {
            now.delete(metric);
            fired.push({ kind: "recovered", ts: to, metric, release, title: `${metric} is back within budget: ${fmt(metric, p75)}`, text: `75th percentile of the last 24 hours${release ? `, running v${release}` : ""}.`, link: `/sites/${site._id}?range=7d&metric=${metric}` });
        }
    }
    if (!fired.length) return [];
    site.alerts = { ...(site.alerts?.toObject?.() || site.alerts || {}), overBudget: [...now] };
    await Site.updateOne({ _id: site._id }, { $set: { "alerts.overBudget": [...now] } });
    const out = [];
    for (const a of fired) out.push(await notify(site, a));
    return out;
}
