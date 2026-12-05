// Deploys side by side: what got faster or slower, and which errors are new.
import { Router } from "express";
import { ErrorEvent, Issue, PageView, Vital } from "../models/events.js";
import { HttpError, optionalAuth, route } from "../lib.js";
import { readableSite } from "../access.js";
import { METRICS, METRIC_NAMES, rate } from "../vitals.js";

const router = Router();

const p75 = input => ({ $percentile: { input, p: [0.75], method: "approximate" } });
const round = (metric, v) => (v == null ? null : metric === "CLS" ? Math.round(v * 1000) / 1000 : Math.round(v));
// Smallest change worth calling out, per metric.
const NOISE = { LCP: 100, INP: 20, CLS: 0.01, FCP: 100, TTFB: 50 };
const MIN_SAMPLES = 30;

export async function listReleases(site) {
    const rows = await PageView.aggregate([
        { $match: { site: site._id, release: { $nin: [null, ""] } } },
        { $group: { _id: "$release", first: { $min: "$ts" }, last: { $max: "$ts" }, views: { $sum: 1 }, sessions: { $addToSet: "$session" } } },
        { $project: { first: 1, last: 1, views: 1, sessions: { $size: "$sessions" } } },
        { $sort: { first: -1 } },
        { $limit: 40 }
    ]);
    return rows.map(r => ({ release: r._id, first: r.first, last: r.last, views: r.views, sessions: r.sessions }));
}

router.get("/sites/:id/releases", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    res.json({ releases: await listReleases(site) });
}));

// Change from a to b, judged against noise and the rating thresholds.
function verdict(metric, a, b, na, nb) {
    if (a == null || b == null || na < MIN_SAMPLES || nb < MIN_SAMPLES) return "unknown";
    const diff = b - a;
    if (Math.abs(diff) < NOISE[metric] && rate(metric, a) === rate(metric, b)) return "same";
    if (Math.abs(diff) / Math.max(a, 1e-9) < 0.05 && rate(metric, a) === rate(metric, b)) return "same";
    return diff > 0 ? "worse" : "better";
}

export async function compareReleases(site, a, b) {
    const releases = [a, b];
    const [vitals, pages, views, errs, errSessions] = await Promise.all([
        Vital.aggregate([
            { $match: { site: site._id, release: { $in: releases } } },
            { $group: { _id: { r: "$release", m: "$metric" }, p75: p75("$value"), n: { $sum: 1 }, good: { $sum: { $cond: [{ $eq: ["$rating", "good"] }, 1, 0] } } } }
        ]),
        Vital.aggregate([
            { $match: { site: site._id, release: { $in: releases }, metric: { $in: ["LCP", "INP", "CLS"] } } },
            { $group: { _id: { r: "$release", m: "$metric", p: "$path" }, p75: p75("$value"), n: { $sum: 1 } } }
        ]),
        PageView.aggregate([
            { $match: { site: site._id, release: { $in: releases } } },
            { $group: { _id: { r: "$release", p: "$path" }, n: { $sum: 1 }, sessions: { $addToSet: "$session" } } },
            { $group: { _id: "$_id.r", paths: { $push: { p: "$_id.p", n: "$n" } }, views: { $sum: "$n" }, sessions: { $push: "$sessions" } } },
            { $project: { paths: 1, views: 1, sessions: { $size: { $reduce: { input: "$sessions", initialValue: [], in: { $setUnion: ["$$value", "$$this"] } } } } } }
        ]),
        ErrorEvent.aggregate([{ $match: { site: site._id, release: { $in: releases } } }, { $group: { _id: { r: "$release", i: "$issue" }, n: { $sum: 1 } } }]),
        ErrorEvent.aggregate([{ $match: { site: site._id, release: { $in: releases } } }, { $group: { _id: { r: "$release", s: "$session" } } }, { $group: { _id: "$_id.r", n: { $sum: 1 } } }])
    ]);

    const traffic = r => views.find(v => v._id === r) || { views: 0, sessions: 0, paths: [] };
    const ta = traffic(a);
    const tb = traffic(b);

    const metrics = METRIC_NAMES.map(metric => {
        const va = vitals.find(v => v._id.r === a && v._id.m === metric);
        const vb = vitals.find(v => v._id.r === b && v._id.m === metric);
        const pa = round(metric, va?.p75[0]);
        const pb = round(metric, vb?.p75[0]);
        return {
            metric,
            a: { p75: pa, n: va?.n || 0, good: va ? va.good / va.n : null },
            b: { p75: pb, n: vb?.n || 0, good: vb ? vb.good / vb.n : null },
            change: pa && pb != null ? (pb - pa) / pa : null,
            verdict: verdict(metric, pa, pb, va?.n || 0, vb?.n || 0)
        };
    });

    // The busiest pages in the newer release.
    const top = [...tb.paths].sort((x, y) => y.n - x.n).slice(0, 12);
    const pageRows = top.map(({ p, n }) => {
        const row = { path: p, views: n };
        for (const metric of ["LCP", "INP", "CLS"]) {
            const va = pages.find(v => v._id.r === a && v._id.m === metric && v._id.p === p);
            const vb = pages.find(v => v._id.r === b && v._id.m === metric && v._id.p === p);
            const pa = round(metric, va?.p75[0]);
            const pb = round(metric, vb?.p75[0]);
            row[metric] = { a: pa, b: pb, verdict: verdict(metric, pa, pb, va?.n || 0, vb?.n || 0) };
        }
        return row;
    });

    const ids = [...new Set(errs.map(e => String(e._id.i)))];
    const issues = await Issue.find({ _id: { $in: ids } }, { type: 1, message: 1, status: 1, firstRelease: 1, fn: 1, file: 1 }).lean();
    const per1k = (n, t) => (t.views ? (n / t.views) * 1000 : 0);
    const issueRows = issues
        .map(i => {
            const na = errs.find(e => e._id.r === a && String(e._id.i) === String(i._id))?.n || 0;
            const nb = errs.find(e => e._id.r === b && String(e._id.i) === String(i._id))?.n || 0;
            const state = na === 0 && nb > 0 ? "new" : nb === 0 && na > 0 ? "gone" : "both";
            return { id: i._id, type: i.type, message: i.message, status: i.status, a: na, b: nb, aRate: per1k(na, ta), bRate: per1k(nb, tb), state };
        })
        .sort((x, y) => ({ new: 0, both: 1, gone: 2 })[x.state] - ({ new: 0, both: 1, gone: 2 })[y.state] || y.b - x.b);

    const errRate = (r, t) => (t.sessions ? (errSessions.find(e => e._id === r)?.n || 0) / t.sessions : 0);
    return {
        a: { release: a, views: ta.views, sessions: ta.sessions, errorSessionRate: errRate(a, ta) },
        b: { release: b, views: tb.views, sessions: tb.sessions, errorSessionRate: errRate(b, tb) },
        metrics,
        pages: pageRows,
        issues: issueRows,
        summary: {
            worse: metrics.filter(m => m.verdict === "worse").map(m => m.metric),
            better: metrics.filter(m => m.verdict === "better").map(m => m.metric),
            slowerPages: pageRows.filter(r => r.LCP.verdict === "worse" || r.INP.verdict === "worse").length,
            newIssues: issueRows.filter(i => i.state === "new").length,
            goneIssues: issueRows.filter(i => i.state === "gone").length
        }
    };
}

// Picks the two releases to compare: ?a=&b=, or the latest and the one before.
export async function pickPair(site, query) {
    const list = await listReleases(site);
    const names = list.map(r => r.release);
    const b = names.includes(query.b) ? query.b : names[0];
    const a = names.includes(query.a) ? query.a : names[names.indexOf(b) + 1];
    if (!a || !b) throw new HttpError(404, "There need to be at least two releases to compare. Send a release name with the snippet (data-release).");
    if (a === b) throw new HttpError(400, "Pick two different releases.");
    return { a, b, list };
}

router.get("/sites/:id/compare", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const { a, b } = await pickPair(site, req.query);
    res.json({ thresholds: METRICS, ...(await compareReleases(site, a, b)) });
}));

export default router;
