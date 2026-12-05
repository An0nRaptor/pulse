// Cached AI explanations, so the same question is answered (and paid for)
// once. They expire after 7 days.
import mongoose from "mongoose";

const insightSchema = new mongoose.Schema(
    {
        site: { type: mongoose.Schema.Types.ObjectId, ref: "Site", required: true },
        key: { type: String, required: true },
        result: { type: mongoose.Schema.Types.Mixed, required: true },
        byOwner: { type: Boolean, default: false },
        createdAt: { type: Date, default: Date.now }
    },
    { versionKey: false }
);
insightSchema.index({ site: 1, key: 1 }, { unique: true });
insightSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 86400 });

export default mongoose.models.Insight || mongoose.model("Insight", insightSchema);
