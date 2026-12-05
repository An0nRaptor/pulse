import crypto from "node:crypto";
import mongoose from "mongoose";
import { METRICS } from "../vitals.js";

export const newSiteKey = () => "pk_" + crypto.randomBytes(12).toString("base64url");

// Performance budgets default to the "good" thresholds.
const budgetFields = Object.fromEntries(Object.entries(METRICS).map(([k, m]) => [k, { type: Number, default: m.good, min: 0 }]));

const siteSchema = new mongoose.Schema(
    {
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 60 },
        // Hostnames allowed to send data (an Origin check, so other sites
        // can't fill your dashboard with junk using your public key).
        domains: { type: [String], default: [] },
        key: { type: String, required: true, unique: true, default: newSiteKey },
        public: { type: Boolean, default: false },
        sampleRate: { type: Number, default: 1, min: 0.01, max: 1 },
        budgets: budgetFields,
        // The demo store: traffic is generated, topped up lazily on read.
        simulated: { type: Boolean, default: false },
        simulatedUntil: Date
    },
    { timestamps: true }
);

siteSchema.methods.toPublic = function (isOwner) {
    const out = {
        id: this._id,
        name: this.name,
        domains: this.domains,
        public: this.public,
        simulated: this.simulated,
        budgets: this.budgets,
        isOwner: Boolean(isOwner),
        createdAt: this.createdAt
    };
    if (isOwner) Object.assign(out, { key: this.key, sampleRate: this.sampleRate });
    return out;
};

export default mongoose.models.Site || mongoose.model("Site", siteSchema);
