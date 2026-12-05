import Site from "./models/Site.js";
import { assertId, HttpError, sameId } from "./lib.js";
import { topUpSimulated } from "./simulate.js";

// A site is readable by its owner, or by anyone when it's public. Private
// sites answer 404, so their ids can't be probed.
export async function readableSite(req, id = req.params.id) {
    assertId(id, "Site");
    const site = await Site.findById(id);
    const owner = Boolean(site && req.userId && sameId(site.owner, req.userId));
    if (!site || (!site.public && !owner)) throw new HttpError(404, "Site not found.");
    if (site.simulated) await topUpSimulated(site);
    return { site, owner };
}

export async function ownedSite(req, id = req.params.id) {
    const { site, owner } = await readableSite(req, id);
    if (!owner) throw new HttpError(403, site.simulated ? "The demo is read-only. Create an account to manage your own sites." : "Only the owner can change this site.");
    return site;
}

// ---------- Filters shared by every chart ----------

export const RANGES = {
    "24h": { ms: 86_400_000, unit: "hour", bin: 1 },
    "7d": { ms: 7 * 86_400_000, unit: "hour", bin: 12 },
    "30d": { ms: 30 * 86_400_000, unit: "day", bin: 1 }
};

function validTimeZone(tz) {
    try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return tz;
    } catch {
        return "UTC";
    }
}

export function filters(req, site) {
    const range = RANGES[req.query.range] ? req.query.range : "7d";
    const { ms, unit, bin } = RANGES[range];
    const to = new Date();
    const from = new Date(to - ms);
    const prevFrom = new Date(from - ms);
    const match = { site: site._id };
    if (["mobile", "tablet", "desktop"].includes(req.query.device)) match.device = req.query.device;
    if (typeof req.query.path === "string" && req.query.path.startsWith("/")) match.path = req.query.path.slice(0, 200);
    return { range, from, to, prevFrom, unit, bin, tz: validTimeZone(String(req.query.tz || "UTC")), match };
}
