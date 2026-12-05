import { Router } from "express";
import Alert from "../models/Alert.js";
import { HttpError, optionalAuth, rateLimit, requireAuth, route } from "../lib.js";
import { ownedSite, readableSite } from "../access.js";
import { notify } from "../alerts.js";

const router = Router();

// Recent alerts. Visitors of a public dashboard see what fired, not where it
// was delivered.
router.get("/sites/:id/alerts", optionalAuth, route(async (req, res) => {
    const { site, owner } = await readableSite(req);
    const alerts = await Alert.find({ site: site._id }, owner ? {} : { delivery: 0, deliveryError: 0 }).sort({ ts: -1 }).limit(50).lean();
    res.json({ alerts });
}));

router.post(
    "/sites/:id/alerts/test",
    requireAuth,
    rateLimit({ max: 5, windowMs: 10 * 60_000, message: "That's a lot of test alerts. Try again in a few minutes.", key: req => req.userId }),
    route(async (req, res) => {
        const site = await ownedSite(req);
        if (!site.alerts?.webhook) throw new HttpError(400, "Save a webhook URL first.");
        const alert = await notify(site, { kind: "test", title: "Test alert from Pulse", text: `Alerts for ${site.name} will arrive here.`, link: `/sites/${site._id}` });
        if (alert.delivery === "failed") throw new HttpError(502, `Couldn't deliver it: ${alert.deliveryError}`);
        res.json({ alert });
    })
);

export default router;
