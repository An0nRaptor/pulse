// "Explain with AI" for a metric, an error or a pair of releases. Answers
// are cached for a day (metrics) or until the data changes shape (errors,
// releases), so a public dashboard doesn't pay for the same answer twice.
import { Router } from "express";
import Insight from "../models/Insight.js";
import { ErrorEvent, Issue, PageView, Vital } from "../models/events.js";
import { assertId, HttpError, optionalAuth, rateLimit, route, sameId } from "../lib.js";
import { filters, readableSite } from "../access.js";
import { explain, isAiEnabled } from "../ai.js";
import { compareReleases, pickPair } from "./releases.js";
import { METRICS } from "../vitals.js";

const router = Router();
const p75 = input => ({ $percentile: { input, p: [0.75], method: "approximate" } });
const round = (metric, v) => (v == null ? null : metric === "CLS" ? Math.round(v * 1000) / 1000 : Math.round(v));
const share = (n, total) => Math.round((n / Math.max(1, total)) * 100) + "%";
// Visitors can ask for at most this many new answers per site per day.
const PUBLIC_DAILY_CAP = 30;

// ---------- What Claude gets to see ----------

async function metricContext(site, req, params) {
    const metric = String(params.metric || "LCP").toUpperCase();
    if (!METRICS[metric]) throw new HttpError(400, "Unknown metric.");
    const f = filters({ query: params }, site);
    const cur = { ...f.match, metric, ts: { $gte: f.from, $lt: f.to } };
    const [overall, prev, byDevice, targets, causes, byRelease, byPage] = await Promise.all([
        Vital.aggregate([{ $match: cur }, { $group: { _id: "$rating", n: { $sum: 1 } } }]),
        Vital.aggregate([{ $match: { ...f.match, metric, ts: { $gte: f.prevFrom, $lt: f.from } } }, { $group: { _id: null, p75: p75("$value"), n: { $sum: 1 } } }]),
        Vital.aggregate([{ $match: cur }, { $group: { _id: "$device", p75: p75("$value"), n: { $sum: 1 } } }]),
        Vital.aggregate([
            { $match: { ...cur, target: { $nin: [null, ""] } } },
            { $group: { _id: "$target", n: { $sum: 1 }, p75: p75("$value"), poor: { $sum: { $cond: [{ $eq: ["$rating", "poor"] }, 1, 0] } }, paths: { $addToSet: "$path" } } },
            { $sort: { poor: -1, n: -1 } },
            { $limit: 6 }
        ]),
        Vital.aggregate([{ $match: { ...cur, detail: { $nin: [null, ""] } } }, { $group: { _id: "$detail", n: { $sum: 1 }, poor: { $sum: { $cond: [{ $eq: ["$rating", "poor"] }, 1, 0] } } } }, { $sort: { n: -1 } }]),
        Vital.aggregate([{ $match: { ...cur, release: { $nin: [null, ""] } } }, { $group: { _id: "$release", p75: p75("$value"), n: { $sum: 1 }, first: { $min: "$ts" } } }, { $sort: { first: 1 } }]),
        Vital.aggregate([{ $match: cur }, { $group: { _id: "$path", p75: p75("$value"), n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }])
    ]);
    const n = overall.reduce((s, r) => s + r.n, 0);
    if (n < 20) throw new HttpError(400, "There isn't enough data in this range to explain yet.");
    const [all] = await Vital.aggregate([{ $match: cur }, { $group: { _id: null, p75: p75("$value") } }]);
    return {
        site: site.name,
        metric,
        unit: METRICS[metric].unit || (metric === "CLS" ? "score" : "ms"),
        range: f.range,
        filters: { device: f.match.device || "all", page: f.match.path || "all" },
        p75: round(metric, all?.p75[0]),
        previousPeriodP75: round(metric, prev[0]?.p75[0]),
        budget: site.budgets?.[metric] ?? METRICS[metric].good,
        samples: n,
        ratingShares: Object.fromEntries(overall.map(r => [r._id, share(r.n, n)])),
        byDevice: byDevice.map(d => ({ device: d._id, p75: round(metric, d.p75[0]), samples: d.n })),
        byRelease: byRelease.map(r => ({ release: r._id, firstSeen: r.first, p75: round(metric, r.p75[0]), samples: r.n })),
        busiestPages: byPage.map(p => ({ path: p._id, p75: round(metric, p.p75[0]), samples: p.n })),
        targets: targets.map(t => ({ selector: t._id, p75: round(metric, t.p75[0]), samples: t.n, poorShare: share(t.poor, t.n), pages: t.paths.slice(0, 4) })),
        causes: causes.map(c => ({ cause: c._id, samples: c.n, poor: c.poor }))
    };
}

async function issueContext(site, params) {
    assertId(params.issueId, "Issue");
    const issue = await Issue.findById(params.issueId).lean();
    if (!issue || !sameId(issue.site, site._id)) throw new HttpError(404, "Issue not found.");
    const since = new Date(Date.now() - 30 * 86_400_000);
    const facet = field => [{ $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 5 }];
    const [[stats], latest, views] = await Promise.all([
        ErrorEvent.aggregate([
            { $match: { issue: issue._id, ts: { $gte: since } } },
            { $facet: { total: [{ $group: { _id: null, n: { $sum: 1 }, s: { $addToSet: "$session" } } }], browser: facet("browser"), os: facet("os"), device: facet("device"), path: facet("path"), release: facet("release"), conn: facet("conn") } }
        ]),
        ErrorEvent.findOne({ issue: issue._id }).sort({ ts: -1 }).lean(),
        PageView.countDocuments({ site: site._id, ts: { $gte: since } })
    ]);
    const total = stats.total[0]?.n || 0;
    const tags = k => stats[k].map(r => ({ value: r._id ?? "unknown", share: share(r.n, total) }));
    return {
        site: site.name,
        error: { type: issue.type, message: issue.message, function: issue.fn, file: issue.file, line: issue.line, status: issue.status, firstSeen: issue.firstSeen, lastSeen: issue.lastSeen, firstRelease: issue.firstRelease, lastRelease: issue.lastRelease, cameBackAfterFix: Boolean(issue.regressedAt) },
        last30Days: { events: total, visitorsAffected: stats.total[0]?.s.length || 0, siteWidePageViews: views },
        where: { browser: tags("browser"), os: tags("os"), device: tags("device"), page: tags("path"), release: tags("release"), connection: tags("conn") },
        stack: String(latest?.stack || issue.stack || "").slice(0, 1500),
        latestEvent: latest && { at: latest.ts, page: latest.path, browser: `${latest.browser} on ${latest.os}`, release: latest.release, breadcrumbs: (latest.breadcrumbs || []).map(b => ({ type: b.type, text: b.text, level: b.level, msBefore: b.at })) }
    };
}

async function releaseContext(site, params) {
    const { a, b } = await pickPair(site, params);
    const c = await compareReleases(site, a, b);
    return { site: site.name, older: c.a, newer: c.b, metrics: c.metrics, pages: c.pages, errors: c.issues.slice(0, 10), summary: c.summary };
}

// ---------- Cache keys ----------

async function keyFor(site, kind, params) {
    const day = new Date().toISOString().slice(0, 10);
    if (kind === "metric") {
        const f = filters({ query: params }, site);
        return `metric:${String(params.metric || "LCP").toUpperCase()}:${f.range}:${f.match.device || "all"}:${f.match.path || "all"}:${day}`;
    }
    if (kind === "issue") {
        assertId(params.issueId, "Issue");
        const issue = await Issue.findById(params.issueId, { lastRelease: 1, status: 1 }).lean();
        return `issue:${params.issueId}:${issue?.lastRelease || ""}:${issue?.status || ""}`;
    }
    if (kind === "release") {
        const { a, b } = await pickPair(site, params);
        return `release:${a}:${b}`;
    }
    throw new HttpError(400, "kind must be metric, issue or release.");
}

// The cached answer, if any (never calls the AI).
router.get("/sites/:id/explain", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const key = await keyFor(site, String(req.query.kind), req.query);
    const insight = await Insight.findOne({ site: site._id, key }, { result: 1, createdAt: 1 }).lean();
    res.json({ insight: insight ? { ...insight.result, createdAt: insight.createdAt } : null });
}));

router.post(
    "/sites/:id/explain",
    optionalAuth,
    rateLimit({ max: 6, windowMs: 10 * 60_000, message: "That's a lot of explanations. Try again in a few minutes." }),
    route(async (req, res) => {
        if (!isAiEnabled()) throw new HttpError(503, "AI explanations aren't set up on this server yet.");
        const { site, owner } = await readableSite(req);
        const params = { ...req.query, ...req.body };
        const kind = String(params.kind);
        const key = await keyFor(site, kind, params);
        const cached = await Insight.findOne({ site: site._id, key }).lean();
        // Owners may ask again; everyone else gets the saved answer.
        if (cached && !(owner && params.refresh)) return res.json({ insight: { ...cached.result, createdAt: cached.createdAt } });
        if (!owner) {
            const today = new Date();
            today.setUTCHours(0, 0, 0, 0);
            if ((await Insight.countDocuments({ site: site._id, byOwner: false, createdAt: { $gte: today } })) >= PUBLIC_DAILY_CAP) {
                throw new HttpError(429, "This dashboard has used today's AI explanations. Try again tomorrow.");
            }
        }
        const data = kind === "metric" ? await metricContext(site, req, params) : kind === "issue" ? await issueContext(site, params) : await releaseContext(site, params);
        const result = await explain(kind, data);
        const saved = await Insight.findOneAndUpdate({ site: site._id, key }, { result, byOwner: owner, createdAt: new Date() }, { upsert: true, new: true }).lean();
        res.json({ insight: { ...saved.result, createdAt: saved.createdAt } });
    })
);

export default router;
