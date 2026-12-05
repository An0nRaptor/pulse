import { Router } from "express";
import { ErrorEvent, Issue } from "../models/events.js";
import { assertId, HttpError, optionalAuth, requireAuth, route } from "../lib.js";
import { filters, ownedSite, readableSite } from "../access.js";

const router = Router();

const STATUSES = ["open", "resolved", "ignored"];

router.get("/sites/:id/issues", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const f = filters(req, site);
    const status = STATUSES.includes(req.query.status) ? req.query.status : "open";
    const bucket = { $dateTrunc: { date: "$ts", unit: f.unit === "day" ? "day" : "hour", binSize: f.range === "7d" ? 12 : 1, timezone: f.tz } };

    const [issues, counts] = await Promise.all([
        Issue.find({ site: site._id, status, lastSeen: { $gte: f.from } }, { stack: 0 }).sort({ lastSeen: -1 }).limit(100).lean(),
        ErrorEvent.aggregate([
            { $match: { ...f.match, ts: { $gte: f.from, $lt: f.to } } },
            { $group: { _id: { issue: "$issue", t: bucket }, n: { $sum: 1 }, sessions: { $addToSet: "$session" } } },
            { $group: { _id: "$_id.issue", events: { $sum: "$n" }, buckets: { $push: { t: "$_id.t", n: "$n" } }, sessions: { $push: "$sessions" } } },
            {
                $project: {
                    events: 1,
                    buckets: 1,
                    users: { $size: { $reduce: { input: "$sessions", initialValue: [], in: { $setUnion: ["$$value", "$$this"] } } } }
                }
            }
        ])
    ]);
    const byIssue = new Map(counts.map(c => [String(c._id), c]));
    const rows = issues
        .map(i => {
            const c = byIssue.get(String(i._id));
            return { ...i, events: c?.events || 0, users: c?.users || 0, buckets: (c?.buckets || []).sort((a, b) => a.t - b.t) };
        })
        // With a device/path filter, only issues that happened there.
        .filter(i => i.events > 0 || (!f.match.device && !f.match.path));
    const sort = req.query.sort;
    if (sort === "events") rows.sort((a, b) => b.events - a.events);
    else if (sort === "users") rows.sort((a, b) => b.users - a.users);

    const totals = await Issue.aggregate([{ $match: { site: site._id, lastSeen: { $gte: f.from } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]);
    res.json({
        from: f.from,
        to: f.to,
        bucketMs: (f.unit === "day" ? 86_400_000 : 3_600_000) * (f.range === "7d" ? 12 : 1),
        status,
        totals: Object.fromEntries(STATUSES.map(s => [s, totals.find(t => t._id === s)?.n || 0])),
        issues: rows
    });
}));

async function readableIssue(req) {
    assertId(req.params.id, "Issue");
    const issue = await Issue.findById(req.params.id).lean();
    if (!issue) throw new HttpError(404, "Issue not found.");
    const access = await readableSite(req, String(issue.site));
    return { issue, ...access };
}

const facet = field => [{ $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 6 }];

router.get("/issues/:id", optionalAuth, route(async (req, res) => {
    const { issue, site, owner } = await readableIssue(req);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [stats] = await ErrorEvent.aggregate([
        { $match: { issue: issue._id, ts: { $gte: since } } },
        {
            $facet: {
                total: [{ $group: { _id: null, n: { $sum: 1 }, sessions: { $addToSet: "$session" } } }, { $project: { n: 1, users: { $size: "$sessions" } } }],
                daily: [{ $group: { _id: { $dateTrunc: { date: "$ts", unit: "day", timezone: filters(req, site).tz } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }],
                browser: facet("browser"),
                os: facet("os"),
                device: facet("device"),
                path: facet("path"),
                release: facet("release")
            }
        }
    ]);
    const events = await ErrorEvent.find({ issue: issue._id }, { breadcrumbs: 0, stack: 0 }).sort({ ts: -1 }).limit(25).lean();
    res.json({
        issue,
        canEdit: owner,
        site: { id: site._id, name: site.name },
        total: stats.total[0] || { n: 0, users: 0 },
        daily: stats.daily.map(d => ({ t: d._id, n: d.n })),
        tags: Object.fromEntries(["browser", "os", "device", "path", "release"].map(k => [k, stats[k].map(r => ({ key: r._id ?? "Unknown", n: r.n }))])),
        events
    });
}));

router.get("/issues/:id/events/:eventId", optionalAuth, route(async (req, res) => {
    const { issue } = await readableIssue(req);
    assertId(req.params.eventId, "Event");
    const event = await ErrorEvent.findOne({ _id: req.params.eventId, issue: issue._id }).lean();
    if (!event) throw new HttpError(404, "Event not found.");
    res.json({ event });
}));

router.patch("/issues/:id", requireAuth, route(async (req, res) => {
    const { issue } = await readableIssue(req);
    await ownedSite(req, String(issue.site));
    const status = req.body.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${STATUSES.join(", ")}.`);
    const update = { status };
    if (status === "resolved") update.resolvedAt = new Date();
    if (status === "open") update.regressedAt = null;
    const updated = await Issue.findByIdAndUpdate(issue._id, update, { new: true, projection: { stack: 0 } }).lean();
    res.json({ issue: updated });
}));

export default router;
