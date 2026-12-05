// Dashboard numbers. Everything is the 75th percentile of field data, the
// figure Google uses to judge Core Web Vitals.
import { Router } from "express";
import { ErrorEvent, Issue, PageView, Vital } from "../models/events.js";
import { HttpError, optionalAuth, route } from "../lib.js";
import { filters, readableSite } from "../access.js";
import { METRICS, METRIC_NAMES } from "../vitals.js";

const router = Router();

const p75 = input => ({ $percentile: { input, p: [0.75], method: "approximate" } });
const countIf = (field, value) => ({ $sum: { $cond: [{ $eq: [field, value] }, 1, 0] } });
const round = (metric, v) => (v == null ? null : metric === "CLS" ? Math.round(v * 1000) / 1000 : Math.round(v));

function pickMetric(req, allowed = METRIC_NAMES) {
    const m = String(req.query.metric || "LCP").toUpperCase();
    if (!allowed.includes(m)) throw new HttpError(400, `metric must be one of ${allowed.join(", ")}.`);
    return m;
}

// ---------- Overview tiles ----------

router.get("/sites/:id/summary", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    const span = { ...f.match, ts: { $gte: f.prevFrom, $lt: f.to } };
    const isCurrent = { $gte: ["$ts", f.from] };

    const [vitals, traffic, errors, newIssues, live] = await Promise.all([
        Vital.aggregate([
            { $match: span },
            {
                $group: {
                    _id: { metric: "$metric", cur: isCurrent },
                    p75: p75("$value"),
                    n: { $sum: 1 },
                    good: countIf("$rating", "good"),
                    ni: countIf("$rating", "ni"),
                    poor: countIf("$rating", "poor")
                }
            }
        ]),
        PageView.aggregate([
            { $match: span },
            { $group: { _id: { cur: isCurrent, s: "$session" }, n: { $sum: 1 } } },
            { $group: { _id: "$_id.cur", views: { $sum: "$n" }, sessions: { $sum: 1 } } }
        ]),
        ErrorEvent.aggregate([
            { $match: span },
            { $group: { _id: { cur: isCurrent, s: "$session" }, n: { $sum: 1 } } },
            { $group: { _id: "$_id.cur", events: { $sum: "$n" }, sessions: { $sum: 1 } } }
        ]),
        Issue.countDocuments({ site: site._id, firstSeen: { $gte: f.from } }),
        PageView.distinct("session", { site: site._id, ts: { $gte: new Date(Date.now() - 5 * 60_000) } })
    ]);

    const byPeriod = (rows, cur) => rows.find(r => (r._id.cur ?? r._id) === cur);
    const metrics = {};
    for (const metric of METRIC_NAMES) {
        const cur = vitals.find(r => r._id.metric === metric && r._id.cur);
        const prev = vitals.find(r => r._id.metric === metric && !r._id.cur);
        metrics[metric] = {
            p75: round(metric, cur?.p75[0]),
            count: cur?.n || 0,
            dist: cur ? { good: cur.good / cur.n, ni: cur.ni / cur.n, poor: cur.poor / cur.n } : null,
            prevP75: round(metric, prev?.p75[0]),
            budget: site.budgets?.[metric] ?? METRICS[metric].good
        };
    }
    const t = byPeriod(traffic, true) || { views: 0, sessions: 0 };
    const tp = byPeriod(traffic, false) || { views: 0, sessions: 0 };
    const e = byPeriod(errors, true) || { events: 0, sessions: 0 };
    const ep = byPeriod(errors, false) || { events: 0, sessions: 0 };
    res.json({
        range: f.range,
        metrics,
        traffic: { views: t.views, sessions: t.sessions, prevViews: tp.views, prevSessions: tp.sessions },
        errors: {
            events: e.events,
            // Share of visits that hit at least one error.
            sessionRate: t.sessions ? e.sessions / t.sessions : 0,
            prevSessionRate: tp.sessions ? ep.sessions / tp.sessions : 0,
            newIssues
        },
        live: live.length
    });
}));

// Visitors active in the last 5 minutes (polled by the site header).
router.get("/sites/:id/live", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const sessions = await PageView.distinct("session", { site: site._id, ts: { $gte: new Date(Date.now() - 5 * 60_000) } });
    res.json({ live: sessions.length });
}));

// ---------- Trend (p75 over time, desktop vs mobile, with deploys) ----------

router.get("/sites/:id/trend", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    const metric = pickMetric(req);
    const bucket = { $dateTrunc: { date: "$ts", unit: f.unit, binSize: f.bin, timezone: f.tz } };
    // Without a device filter the chart compares desktop with phones+tablets.
    const series = f.match.device ? f.match.device : { $cond: [{ $eq: ["$device", "desktop"] }, "desktop", "mobile"] };

    const [points, releases, traffic] = await Promise.all([
        Vital.aggregate([
            { $match: { ...f.match, metric, ts: { $gte: f.from, $lt: f.to } } },
            { $group: { _id: { t: bucket, s: series }, p75: p75("$value"), n: { $sum: 1 } } },
            { $sort: { "_id.t": 1 } }
        ]),
        PageView.aggregate([
            { $match: { site: site._id, release: { $exists: true, $ne: null }, ts: { $gte: f.prevFrom, $lt: f.to } } },
            { $group: { _id: "$release", first: { $min: "$ts" } } },
            { $match: { first: { $gte: f.from } } },
            { $sort: { first: 1 } }
        ]),
        PageView.aggregate([
            { $match: { ...f.match, ts: { $gte: f.from, $lt: f.to } } },
            { $group: { _id: bucket, n: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ])
    ]);

    const out = {};
    for (const p of points) (out[p._id.s] ||= []).push({ t: p._id.t, p75: round(metric, p.p75[0]), n: p.n });
    res.json({
        metric,
        from: f.from,
        to: f.to,
        bucketMs: (f.unit === "day" ? 86_400_000 : 3_600_000) * f.bin,
        series: out,
        releases: releases.map(r => ({ release: r._id, at: r.first })),
        traffic: traffic.map(r => ({ t: r._id, views: r.n }))
    });
}));

// ---------- Pages ----------

router.get("/sites/:id/pages", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    delete f.match.path;
    const span = { ...f.match, ts: { $gte: f.from, $lt: f.to } };
    const [views, vitals] = await Promise.all([
        PageView.aggregate([{ $match: span }, { $group: { _id: "$path", views: { $sum: 1 } } }, { $sort: { views: -1 } }, { $limit: 50 }]),
        Vital.aggregate([
            { $match: { ...span, metric: { $in: ["LCP", "INP", "CLS"] } } },
            { $group: { _id: { path: "$path", metric: "$metric" }, p75: p75("$value"), n: { $sum: 1 }, poor: countIf("$rating", "poor") } }
        ])
    ]);
    const rows = views.map(v => {
        const row = { path: v._id, views: v.views };
        for (const metric of ["LCP", "INP", "CLS"]) {
            const r = vitals.find(x => x._id.path === v._id && x._id.metric === metric);
            row[metric] = r ? { p75: round(metric, r.p75[0]), n: r.n, poorShare: r.poor / r.n } : null;
        }
        return row;
    });
    res.json({ pages: rows });
}));

// ---------- What causes slow LCP / INP / CLS ----------

const LCP_PARTS = ["Server response (TTFB)", "Resource load delay", "Resource load time", "Element render delay"];

router.get("/sites/:id/attribution", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    const metric = pickMetric(req, ["LCP", "INP", "CLS"]);
    const match = { ...f.match, metric, ts: { $gte: f.from, $lt: f.to } };
    const [targets, causes] = await Promise.all([
        Vital.aggregate([
            { $match: { ...match, target: { $exists: true, $nin: [null, ""] } } },
            { $group: { _id: "$target", n: { $sum: 1 }, p75: p75("$value"), poor: countIf("$rating", "poor"), paths: { $addToSet: "$path" } } },
            { $sort: { poor: -1, n: -1 } },
            { $limit: 8 }
        ]),
        // For LCP: which sub-part was the biggest; for INP: the interaction type.
        Vital.aggregate([
            { $match: { ...match, detail: { $exists: true, $nin: [null, ""] } } },
            { $group: { _id: "$detail", n: { $sum: 1 }, poor: countIf("$rating", "poor") } },
            { $sort: { n: -1 } }
        ])
    ]);
    res.json({
        metric,
        targets: targets.map(t => ({ target: t._id, n: t.n, p75: round(metric, t.p75[0]), poorShare: t.poor / t.n, paths: t.paths.slice(0, 5) })),
        causes: causes
            .map(c => ({ cause: c._id, n: c.n, poor: c.poor }))
            .sort((a, b) => (metric === "LCP" ? LCP_PARTS.indexOf(a.cause) - LCP_PARTS.indexOf(b.cause) : b.n - a.n))
    });
}));

// ---------- Breakdown by device / browser / country / connection ----------

const DIMENSIONS = ["device", "browser", "os", "country", "conn"];

router.get("/sites/:id/breakdown", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    const metric = pickMetric(req);
    const by = DIMENSIONS.includes(req.query.by) ? req.query.by : "device";
    const span = { ...f.match, ts: { $gte: f.from, $lt: f.to } };
    const [views, vitals] = await Promise.all([
        PageView.aggregate([{ $match: span }, { $group: { _id: `$${by}`, views: { $sum: 1 } } }, { $sort: { views: -1 } }]),
        Vital.aggregate([{ $match: { ...span, metric } }, { $group: { _id: `$${by}`, p75: p75("$value"), n: { $sum: 1 }, poor: countIf("$rating", "poor") } }])
    ]);
    const total = views.reduce((s, v) => s + v.views, 0);
    const rows = views.slice(0, 8).map(v => {
        const r = vitals.find(x => x._id === v._id);
        return { key: v._id ?? "Unknown", views: v.views, share: total ? v.views / total : 0, p75: r ? round(metric, r.p75[0]) : null, n: r?.n || 0, poorShare: r ? r.poor / r.n : 0 };
    });
    res.json({ by, metric, rows });
}));

export default router;
