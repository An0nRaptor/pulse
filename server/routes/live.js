// Right now: who's on the site, where from, and what they're looking at.
import { Router } from "express";
import { PageView } from "../models/events.js";
import { optionalAuth, route } from "../lib.js";
import { readableSite } from "../access.js";

const router = Router();
const MIN = 60_000;

router.get("/sites/:id/live/feed", optionalAuth, route(async (req, res) => {
    const { site } = await readableSite(req);
    const now = Date.now();
    const since30 = new Date(now - 30 * MIN);
    const [recent, active, perMinute, countries30, countries24] = await Promise.all([
        PageView.find({ site: site._id, ts: { $gte: since30, $lte: new Date(now) } }, { ts: 1, path: 1, country: 1, device: 1, browser: 1, referrer: 1, session: 1 }).sort({ ts: -1 }).limit(40).lean(),
        PageView.distinct("session", { site: site._id, ts: { $gte: new Date(now - 5 * MIN) } }),
        PageView.aggregate([
            { $match: { site: site._id, ts: { $gte: since30 } } },
            { $group: { _id: { $dateTrunc: { date: "$ts", unit: "minute" } }, n: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        PageView.aggregate([
            { $match: { site: site._id, ts: { $gte: since30 } } },
            { $group: { _id: { c: "$country", s: "$session" } } },
            { $group: { _id: "$_id.c", sessions: { $sum: 1 } } }
        ]),
        PageView.aggregate([
            { $match: { site: site._id, ts: { $gte: new Date(now - 24 * 60 * MIN) } } },
            { $group: { _id: { c: "$country", s: "$session" } } },
            { $group: { _id: "$_id.c", sessions: { $sum: 1 } } },
            { $sort: { sessions: -1 } }
        ])
    ]);
    // Sessions stand in for visitors; they're random ids, not people.
    res.json({
        now: new Date(now),
        active: active.length,
        views30: perMinute.reduce((s, m) => s + m.n, 0),
        recent: recent.map(({ session, ...v }) => ({ ...v, visitor: String(session).slice(-4) })),
        perMinute: perMinute.map(m => ({ t: m._id, n: m.n })),
        countries: countries24.map(c => ({ country: c._id || null, today: c.sessions, now: countries30.find(x => x._id === c._id)?.sessions || 0 }))
    });
}));

export default router;
