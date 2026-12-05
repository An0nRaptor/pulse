import express from "express";
import { connectDB } from "./db.js";
import { HttpError } from "./lib.js";
import auth from "./routes/auth.js";
import collect from "./routes/collect.js";
import sites from "./routes/sites.js";
import stats from "./routes/stats.js";
import issues from "./routes/issues.js";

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

for (const router of [collect, auth, sites, stats, issues]) {
    app.use("/api", router);
}

// ---------- Fallbacks ----------

app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found.")));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Payload too large." });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? "Something went wrong on our side. Please try again." : err.message });
});

export default app;
