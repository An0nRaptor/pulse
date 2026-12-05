import { Router } from "express";
import Site, { newSiteKey } from "../models/Site.js";
import { ErrorEvent, Issue, PageView, Vital } from "../models/events.js";
import { HttpError, optionalAuth, requireAuth, route } from "../lib.js";
import { ownedSite, readableSite } from "../access.js";
import { forgetSiteKey } from "./collect.js";
import { METRICS } from "../vitals.js";
import { cleanWebhook } from "../alerts.js";
import Alert from "../models/Alert.js";
import Insight from "../models/Insight.js";

const router = Router();

// "https://www.Example.com/about" → "www.example.com"
function cleanDomains(list) {
    const out = new Set();
    for (const raw of Array.isArray(list) ? list : String(list || "").split(/[\s,]+/)) {
        let d = String(raw).trim().toLowerCase();
        if (!d) continue;
        try {
            d = new URL(d.includes("://") ? d : `https://${d}`).hostname;
        } catch {
            throw new HttpError(400, `"${raw}" isn't a valid domain.`);
        }
        if (!/^[a-z0-9.-]+$/.test(d)) throw new HttpError(400, `"${raw}" isn't a valid domain.`);
        out.add(d);
    }
    if (out.size > 10) throw new HttpError(400, "Add at most 10 domains.");
    return [...out];
}

// Page views and visitors in the last 24 hours, for the site cards.
async function last24h(siteIds) {
    const rows = await PageView.aggregate([
        { $match: { site: { $in: siteIds }, ts: { $gte: new Date(Date.now() - 86_400_000) } } },
        { $group: { _id: { site: "$site", s: "$session" }, n: { $sum: 1 } } },
        { $group: { _id: "$_id.site", views: { $sum: "$n" }, sessions: { $sum: 1 } } }
    ]);
    return new Map(rows.map(r => [String(r._id), { views: r.views, sessions: r.sessions }]));
}

router.get("/sites", optionalAuth, route(async (req, res) => {
    const [mine, demo] = await Promise.all([
        req.userId ? Site.find({ owner: req.userId }).sort({ createdAt: 1 }) : [],
        Site.findOne({ simulated: true, public: true })
    ]);
    const stats = await last24h([...mine, demo].filter(Boolean).map(s => s._id));
    const card = (s, own) => ({ ...s.toPublic(own), last24h: stats.get(String(s._id)) || { views: 0, sessions: 0 } });
    res.json({ sites: mine.map(s => card(s, true)), demo: demo ? card(demo, false) : null });
}));

router.post("/sites", requireAuth, route(async (req, res) => {
    const name = String(req.body.name || "").trim();
    if (!name) throw new HttpError(400, "Give the site a name.");
    if ((await Site.countDocuments({ owner: req.userId })) >= 10) throw new HttpError(400, "You can add up to 10 sites.");
    const domains = cleanDomains(req.body.domains);
    if (!domains.length) throw new HttpError(400, "Add the domain your site runs on, e.g. example.com.");
    const site = await Site.create({ owner: req.userId, name, domains });
    res.status(201).json({ site: site.toPublic(true) });
}));

router.get("/sites/:id", optionalAuth, route(async (req, res) => {
    const { site, owner } = await readableSite(req);
    res.json({ site: site.toPublic(owner) });
}));

router.patch("/sites/:id", requireAuth, route(async (req, res) => {
    const site = await ownedSite(req);
    const b = req.body;
    if (b.name !== undefined) {
        site.name = String(b.name).trim();
        if (!site.name) throw new HttpError(400, "Give the site a name.");
    }
    if (b.domains !== undefined) {
        site.domains = cleanDomains(b.domains);
        if (!site.domains.length) throw new HttpError(400, "Keep at least one domain.");
    }
    if (b.public !== undefined) site.public = Boolean(b.public);
    if (b.sampleRate !== undefined) site.sampleRate = Math.min(1, Math.max(0.01, Number(b.sampleRate) || 1));
    if (b.budgets && typeof b.budgets === "object") {
        for (const metric of Object.keys(METRICS)) {
            const v = Number(b.budgets[metric]);
            if (b.budgets[metric] !== undefined && Number.isFinite(v) && v > 0) site.budgets[metric] = v;
        }
    }
    if (b.alerts && typeof b.alerts === "object") {
        if (b.alerts.webhook !== undefined) site.alerts.webhook = cleanWebhook(b.alerts.webhook);
        for (const k of ["onBudget", "onNewIssue", "onRegression"]) if (b.alerts[k] !== undefined) site.alerts[k] = Boolean(b.alerts[k]);
    }
    await site.save();
    forgetSiteKey(site.key);
    res.json({ site: site.toPublic(true) });
}));

router.post("/sites/:id/key", requireAuth, route(async (req, res) => {
    const site = await ownedSite(req);
    forgetSiteKey(site.key);
    site.key = newSiteKey();
    await site.save();
    res.json({ site: site.toPublic(true) });
}));

router.delete("/sites/:id", requireAuth, route(async (req, res) => {
    const site = await ownedSite(req);
    forgetSiteKey(site.key);
    const filter = { site: site._id };
    await Promise.all([PageView.deleteMany(filter), Vital.deleteMany(filter), ErrorEvent.deleteMany(filter), Issue.deleteMany(filter), Alert.deleteMany(filter), Insight.deleteMany(filter)]);
    await site.deleteOne();
    res.status(204).end();
}));

// Did the snippet start sending? (polled by the install page)
router.get("/sites/:id/status", requireAuth, route(async (req, res) => {
    const site = await ownedSite(req);
    const last = await PageView.findOne({ site: site._id }, { ts: 1, path: 1, browser: 1 }).sort({ ts: -1 }).lean();
    res.json({ lastEvent: last || null });
}));

export { cleanDomains };
export default router;
