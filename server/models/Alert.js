// Alerts that fired for a site (budget breaches, new errors, regressions),
// kept for the same 62 days as the raw events.
import mongoose from "mongoose";
import { RETENTION_DAYS } from "./events.js";

const alertSchema = new mongoose.Schema(
    {
        site: { type: mongoose.Schema.Types.ObjectId, ref: "Site", required: true },
        ts: { type: Date, required: true },
        kind: { type: String, enum: ["budget", "recovered", "new_issue", "regression", "test"], required: true },
        title: { type: String, required: true },
        text: String,
        // Where the alert points in the dashboard, e.g. /sites/:id/issues/:issueId
        link: String,
        metric: String,
        release: String,
        // "sent", "failed", or "not_sent" (no webhook set, or the demo).
        delivery: { type: String, enum: ["sent", "failed", "not_sent"], default: "not_sent" },
        deliveryError: String
    },
    { versionKey: false }
);
alertSchema.index({ site: 1, ts: -1 });
alertSchema.index({ ts: 1 }, { expireAfterSeconds: RETENTION_DAYS * 86400 });

export default mongoose.models.Alert || mongoose.model("Alert", alertSchema);
