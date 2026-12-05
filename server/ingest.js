// Turns raw beacons into stored events. Also used by the demo-traffic
// generator, so real and simulated data go through the same code.
import crypto from "node:crypto";
import { ErrorEvent, Issue, PageView, Vital } from "./models/events.js";
import { MAX_VALUE, METRICS, rate } from "./vitals.js";
import { alertIssues } from "./alerts.js";

// ---------- Visitor context ----------

export const BOT_UA = /bot|crawl|spider|slurp|lighthouse|headlesschrome|ptst|speed insights|inspectiontool|prerender/i;

export function parseUA(ua = "") {
    const browser = /Edg(e|iOS|A)?\//.test(ua)
        ? "Edge"
        : /OPR\/|Opera/.test(ua)
          ? "Opera"
          : /SamsungBrowser/.test(ua)
            ? "Samsung Internet"
            : /Firefox\/|FxiOS/.test(ua)
              ? "Firefox"
              : /CriOS|Chrome\//.test(ua)
                ? "Chrome"
                : /Safari\//.test(ua)
                  ? "Safari"
                  : "Other";
    const os = /iPhone|iPad|iPod/.test(ua)
        ? "iOS"
        : /Android/.test(ua)
          ? "Android"
          : /Windows/.test(ua)
            ? "Windows"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Mac OS X|Macintosh/.test(ua)
                ? "macOS"
                : /Linux/.test(ua)
                  ? "Linux"
                  : "Other";
    return { browser, os };
}

// The user agent decides when it can; otherwise the viewport width and touch
// support (iPadOS pretends to be a Mac).
export function deviceClass(ua = "", width = 0, touch = false) {
    if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return "tablet";
    if (/Mobi|iPhone|iPod/.test(ua)) return "mobile";
    if (touch && /Macintosh/.test(ua)) return "tablet";
    if (width && width < 600) return "mobile";
    return "desktop";
}

const ID_SEGMENT = /^(\d+|[0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9_-]{20,})$/i;

// "/place/6b13cebe…?x=1#top" → "/place/:id". Query strings are dropped: they
// can hold personal data and they split one page into many rows.
export function normalizePath(raw = "/") {
    let path = String(raw).split(/[?#]/)[0] || "/";
    if (!path.startsWith("/")) {
        try {
            path = new URL(path).pathname;
        } catch {
            path = "/";
        }
    }
    path = path
        .split("/")
        .map(s => (ID_SEGMENT.test(s) ? ":id" : s))
        .join("/");
    if (path.length > 1) path = path.replace(/\/+$/, "");
    return path.slice(0, 200) || "/";
}

// ---------- Errors ----------

const CHROME_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const FIREFOX_FRAME = /^(.*?)@(.+?):(\d+):(\d+)\s*$/;

export function parseStack(stack = "") {
    const frames = [];
    for (const line of String(stack).split("\n")) {
        const m = line.match(CHROME_FRAME) || line.match(FIREFOX_FRAME);
        if (!m) continue;
        frames.push({ fn: (m[1] || "").trim() || "<anonymous>", file: m[2], line: Number(m[3]), col: Number(m[4]) });
    }
    // Our own wrapper (console patch, fetch patch) is never the culprit.
    return frames.filter(f => !/\/pulse(\.min)?\.js/.test(f.file));
}

// "assets/index-B6AiW_E2.js?v=3" → "index-*.js", so a rebuild with a new
// content hash still groups into the same issue.
export const fileKey = file =>
    String(file || "")
        .split(/[?#]/)[0]
        .split("/")
        .pop()
        .replace(/[-.][A-Za-z0-9_]{6,}(?=\.\w+$)/, "-*");

export const normalizeMessage = m =>
    String(m || "")
        .replace(/https?:\/\/\S+/g, "<url>")
        .replace(/\b[0-9a-f]{8,}\b/gi, "<hex>")
        .replace(/\d+/g, "<n>")
        .slice(0, 300);

export function describeError({ type = "Error", message = "", stack = "" }) {
    const top = parseStack(stack)[0];
    const key = [type, normalizeMessage(message), top?.fn || "", fileKey(top?.file)].join("|");
    return {
        fingerprint: crypto.createHash("sha1").update(key).digest("hex").slice(0, 16),
        fn: top?.fn,
        file: top ? fileKey(top.file) : undefined,
        line: top?.line,
        col: top?.col
    };
}

// Errors no one can act on.
export const IGNORED_ERROR = /^Script error\.?$|ResizeObserver loop limit exceeded|chrome-extension:|moz-extension:|safari-extension:/i;

// items: [{ ts, type, message, stack, breadcrumbs, path, session, device, … }]
// Alerts are sent for issues seen for the first time and for resolved ones
// that come back.
export async function recordErrors(site, items) {
    if (!items.length) return 0;
    const siteId = site._id;
    const groups = new Map();
    for (const item of items) {
        const d = describeError(item);
        item.fingerprint = d.fingerprint;
        let g = groups.get(d.fingerprint);
        if (!g) {
            g = { d, first: item, last: item, n: 0 };
            groups.set(d.fingerprint, g);
        }
        g.n++;
        if (item.ts < g.first.ts) g.first = item;
        if (item.ts >= g.last.ts) g.last = item;
    }

    const groupList = [...groups.values()];
    const upserts = await Issue.bulkWrite(
        groupList.map(({ d, first, last, n }) => ({
            updateOne: {
                filter: { site: siteId, fingerprint: d.fingerprint },
                update: {
                    $setOnInsert: { type: first.type, message: String(first.message).slice(0, 500), fn: d.fn, file: d.file, firstRelease: first.release, status: "open" },
                    $set: { line: d.line, col: d.col, stack: String(last.stack || "").slice(0, 4000), lastRelease: last.release },
                    $inc: { count: n },
                    $min: { firstSeen: first.ts },
                    $max: { lastSeen: last.ts }
                },
                upsert: true
            }
        })),
        { ordered: false }
    );
    // A resolved issue that happens again after it was resolved is a regression.
    const resolved = await Issue.find({ site: siteId, status: "resolved", fingerprint: { $in: [...groups.keys()] } }, { fingerprint: 1, resolvedAt: 1 }).lean();
    const regressed = resolved.filter(i => i.resolvedAt < groups.get(i.fingerprint).last.ts);
    if (regressed.length) await Issue.bulkWrite(
        groupList.map(({ d, last }) => ({
            updateOne: {
                filter: { site: siteId, fingerprint: d.fingerprint, status: "resolved", resolvedAt: { $lt: last.ts } },
                update: { $set: { status: "open", regressedAt: last.ts } }
            }
        })),
        { ordered: false }
    );

    const issues = await Issue.find({ site: siteId, fingerprint: { $in: [...groups.keys()] } }, { fingerprint: 1, type: 1, message: 1, regressedAt: 1 }).lean();
    const idOf = new Map(issues.map(i => [i.fingerprint, i._id]));
    const byFp = new Map(issues.map(i => [i.fingerprint, i]));
    const createdIdx = Object.keys(upserts.upsertedIds || {}).map(Number);
    await alertIssues(site, {
        created: createdIdx.map(k => groupList[k]).map(g => ({ ...byFp.get(g.d.fingerprint), firstSeen: g.first.ts, path: g.first.path, release: g.first.release })),
        regressed: regressed.map(r => ({ ...byFp.get(r.fingerprint), path: groups.get(r.fingerprint).last.path, release: groups.get(r.fingerprint).last.release }))
    });
    await ErrorEvent.insertMany(
        items.map(({ fingerprint, type, ...rest }) => ({
            ...rest,
            site: siteId,
            issue: idOf.get(fingerprint),
            message: `${type && !String(rest.message).startsWith(type) ? type + ": " : ""}${String(rest.message).slice(0, 500)}`,
            stack: String(rest.stack || "").slice(0, 4000)
        })),
        { ordered: false }
    );
    return items.length;
}

// ---------- A beacon ----------

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const str = (v, max = 200) => (v == null ? undefined : String(v).slice(0, max));

const BREADCRUMB_TYPES = new Set(["nav", "click", "fetch", "console"]);

// body: { s: session, r: release, w: width, t: touch, c: connection, q: [events] }
// Each queued event says how long ago it happened (a), so the clock of the
// visitor's device never matters.
export async function ingestBeacon(site, body, { ua, country, now = new Date() }) {
    const { browser, os } = parseUA(ua);
    const ctx = {
        site: site._id,
        session: str(body.s, 40) || "anon",
        device: deviceClass(ua, Number(body.w) || 0, Boolean(body.t)),
        browser,
        os,
        country: str(country, 2),
        conn: ["slow-2g", "2g", "3g", "4g"].includes(body.c) ? body.c : undefined,
        release: str(body.r, 40)
    };
    const at = ev => new Date(now.getTime() - clamp(Number(ev.a) || 0, 0, 30 * 60_000));

    const pageViews = [];
    const vitals = [];
    const errors = [];
    for (const ev of (Array.isArray(body.q) ? body.q : []).slice(0, 60)) {
        const path = normalizePath(ev.p);
        if (ev.k === "pv") {
            let referrer;
            try {
                referrer = ev.ref ? new URL(ev.ref).hostname.replace(/^www\./, "") : undefined;
            } catch {
                /* not a URL */
            }
            pageViews.push({ ...ctx, ts: at(ev), path, referrer });
        } else if (ev.k === "v" && METRICS[ev.n]) {
            const value = Number(ev.v);
            if (!Number.isFinite(value) || value < 0 || value > MAX_VALUE[ev.n]) continue;
            vitals.push({ ...ctx, ts: at(ev), path, metric: ev.n, value: ev.n === "CLS" ? Math.round(value * 1e4) / 1e4 : Math.round(value), rating: rate(ev.n, value), target: str(ev.tg, 160), detail: str(ev.d, 80) });
        } else if (ev.k === "e") {
            const message = str(ev.m, 500) || "";
            if (!message || IGNORED_ERROR.test(message) || IGNORED_ERROR.test(ev.st || "")) continue;
            const breadcrumbs = (Array.isArray(ev.bc) ? ev.bc : [])
                .slice(-20)
                .filter(b => BREADCRUMB_TYPES.has(b?.y))
                .map(b => ({ at: clamp(Math.round(Number(b.a) || 0), 0, 3_600_000), type: b.y, text: str(b.x, 200), level: str(b.l, 10) }));
            errors.push({ ...ctx, ts: at(ev), path, type: str(ev.ty, 60) || "Error", message, stack: str(ev.st, 4000), breadcrumbs });
        }
    }

    await Promise.all([
        pageViews.length && PageView.insertMany(pageViews, { ordered: false }),
        vitals.length && Vital.insertMany(vitals, { ordered: false }),
        recordErrors(site, errors)
    ]);
    return { pageViews: pageViews.length, vitals: vitals.length, errors: errors.length };
}
