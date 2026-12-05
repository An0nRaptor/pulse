// Raw events. They expire after RETENTION_DAYS (TTL index), so a 30-day view
// can still be compared with the 30 days before it.
import mongoose from "mongoose";
import { METRIC_NAMES } from "../vitals.js";

export const RETENTION_DAYS = 62;
const { ObjectId } = mongoose.Schema.Types;
const ttl = { expireAfterSeconds: RETENTION_DAYS * 86400 };

// Fields every event carries, so any chart can be filtered the same way.
const context = {
    site: { type: ObjectId, ref: "Site", required: true },
    ts: { type: Date, required: true },
    path: { type: String, required: true },
    session: { type: String, required: true },
    device: { type: String, enum: ["mobile", "tablet", "desktop"], required: true },
    browser: String,
    os: String,
    country: String,
    conn: String,
    release: String
};

const pageViewSchema = new mongoose.Schema({ ...context, referrer: String }, { versionKey: false });
pageViewSchema.index({ site: 1, ts: -1 });
pageViewSchema.index({ site: 1, release: 1 });
pageViewSchema.index({ ts: 1 }, ttl);

const vitalSchema = new mongoose.Schema(
    {
        ...context,
        metric: { type: String, enum: METRIC_NAMES, required: true },
        value: { type: Number, required: true },
        rating: { type: String, enum: ["good", "ni", "poor"], required: true },
        // What caused it: the LCP element, the element interacted with for
        // INP, the element that shifted most for CLS.
        target: String,
        // Extra attribution: LCP sub-part, INP interaction type, …
        detail: String
    },
    { versionKey: false }
);
vitalSchema.index({ site: 1, metric: 1, ts: -1 });
vitalSchema.index({ site: 1, release: 1, metric: 1 });
vitalSchema.index({ ts: 1 }, ttl);

const breadcrumbSchema = new mongoose.Schema(
    { at: Number, type: { type: String, enum: ["nav", "click", "fetch", "console"] }, text: String, level: String },
    { _id: false }
);

const errorEventSchema = new mongoose.Schema(
    {
        ...context,
        issue: { type: ObjectId, ref: "Issue", required: true },
        message: String,
        stack: String,
        // Milliseconds before the error, oldest first.
        breadcrumbs: [breadcrumbSchema]
    },
    { versionKey: false }
);
errorEventSchema.index({ site: 1, ts: -1 });
errorEventSchema.index({ issue: 1, ts: -1 });
errorEventSchema.index({ site: 1, release: 1 });
errorEventSchema.index({ ts: 1 }, ttl);

// One row per distinct error (same fingerprint), like Sentry's issues.
const issueSchema = new mongoose.Schema(
    {
        site: { type: ObjectId, ref: "Site", required: true },
        fingerprint: { type: String, required: true },
        type: String,
        message: String,
        fn: String,
        file: String,
        line: Number,
        col: Number,
        stack: String,
        count: { type: Number, default: 0 },
        firstSeen: Date,
        lastSeen: Date,
        firstRelease: String,
        lastRelease: String,
        status: { type: String, enum: ["open", "resolved", "ignored"], default: "open" },
        resolvedAt: Date,
        // Set when a resolved issue happens again.
        regressedAt: Date
    },
    { versionKey: false }
);
issueSchema.index({ site: 1, fingerprint: 1 }, { unique: true });
issueSchema.index({ site: 1, lastSeen: -1 });

export const PageView = mongoose.models.PageView || mongoose.model("PageView", pageViewSchema);
export const Vital = mongoose.models.Vital || mongoose.model("Vital", vitalSchema);
export const ErrorEvent = mongoose.models.ErrorEvent || mongoose.model("ErrorEvent", errorEventSchema);
export const Issue = mongoose.models.Issue || mongoose.model("Issue", issueSchema);
