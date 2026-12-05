// The ingest endpoint the browser SDK beacons to.
import express, { Router } from "express";
import Site from "../models/Site.js";
import { BOT_UA, ingestBeacon } from "../ingest.js";
import { HttpError, rateLimit, route } from "../lib.js";

const router = Router();

// Site lookups by key are cached briefly: every page view of every customer
// site hits this endpoint.
const cache = new Map();
async function siteByKey(key) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 60_000) return hit.site;
    const site = key.startsWith("pk_") ? await Site.findOne({ key }).lean() : null;
    cache.set(key, { site, at: Date.now() });
    if (cache.size > 1000) cache.clear();
    return site;
}
export const forgetSiteKey = key => cache.delete(key);

export function hostAllowed(domains, host) {
    if (!host) return false;
    return domains.some(d => host === d || host.endsWith("." + d));
}

function requestHost(req) {
    const from = req.headers.origin || req.headers.referer;
    try {
        return new URL(from).hostname.toLowerCase();
    } catch {
        return null;
    }
}

// Netlify adds the visitor's country; nothing else about them is kept.
function country(req) {
    if (req.headers["x-country"]) return String(req.headers["x-country"]).toUpperCase();
    try {
        return JSON.parse(Buffer.from(req.headers["x-nf-geo"], "base64").toString()).country?.code;
    } catch {
        return undefined;
    }
}

// Same session → same answer, so a sampled-in visit is kept whole.
function sampledIn(session, rate) {
    if (rate >= 1) return true;
    let h = 0;
    for (const ch of String(session)) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return (Math.abs(h) % 10_000) / 10_000 < rate;
}

router.post(
    "/collect",
    // sendBeacon sends text/plain so the browser skips the CORS preflight.
    express.text({ type: () => true, limit: "64kb" }),
    rateLimit({ max: 120, windowMs: 60_000, message: "Too many events from this network." }),
    route(async (req, res) => {
        let body;
        try {
            body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
        } catch {
            throw new HttpError(400, "Invalid payload.");
        }
        if (!body || typeof body !== "object") throw new HttpError(400, "Invalid payload.");

        const site = await siteByKey(String(body.k || ""));
        if (!site || site.simulated) throw new HttpError(404, "Unknown site key.");
        if (!hostAllowed(site.domains, requestHost(req))) throw new HttpError(403, "This domain isn't allowed to send data for this site.");

        const ua = String(req.headers["user-agent"] || "");
        // Field data only: crawlers and lab tools (Lighthouse) are not users.
        if (BOT_UA.test(ua) && !process.env.PULSE_ALLOW_HEADLESS) return res.status(204).end();
        if (!sampledIn(body.s, site.sampleRate)) return res.status(204).end();

        await ingestBeacon(site, body, { ua, country: country(req) });
        res.status(204).end();
    })
);

export default router;
