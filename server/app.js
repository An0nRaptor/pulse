import express from "express";
import { connectDB } from "./db.js";
import { HttpError } from "./lib.js";
import auth from "./routes/auth.js";
import collect from "./routes/collect.js";
import sites from "./routes/sites.js";
import stats from "./routes/stats.js";
import issues from "./routes/issues.js";
import releases from "./routes/releases.js";
import live from "./routes/live.js";
import badge from "./routes/badge.js";
import alerts from "./routes/alerts.js";
import ai from "./routes/ai.js";
import { isAiEnabled } from "./ai.js";

const app = express();
app.disable("x-powered-by");

// On Netlify the function sees /.netlify/functions/api/...; locally it's /api/...
app.use((req, _res, next) => {
    req.url = req.url.replace(/^\/\.netlify\/functions\/api/, "/api");
    next();
});
app.use(express.json({ limit: "100kb" }));

// Every route needs the database; connect lazily and reuse.
app.use(async (_req, _res, next) => {
    try {
        await connectDB();
        next();
    } catch (err) {
        next(err);
    }
});

// What this server has switched on, for the dashboard.
app.get("/api/meta", (_req, res) => res.json({ ai: isAiEnabled() }));

for (const router of [collect, auth, sites, stats, issues, releases, live, badge, alerts, ai]) {
    app.use("/api", router);
}

// ---------- Fallbacks ----------

app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found.")));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Payload too large." });
    const status = err.status || 500;
    // Our own HttpErrors carry a message meant for the user, even for 5xx.
    const ours = err instanceof HttpError;
    if (status >= 500 && !ours) console.error(err);
    res.status(status).json({ error: ours || status < 500 ? err.message : "Something went wrong on our side. Please try again." });
});

export default app;
