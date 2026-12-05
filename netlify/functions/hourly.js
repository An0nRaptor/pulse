// Runs every hour (see netlify.toml): keeps the demo store's traffic current
// and checks each site's performance budgets for alerts.
import { connectDB } from "../../server/db.js";
import Site from "../../server/models/Site.js";
import { topUpSimulated } from "../../server/simulate.js";
import { checkBudgets } from "../../server/alerts.js";

export const handler = async () => {
    await connectDB();
    const demo = await Site.findOne({ simulated: true });
    if (demo) await topUpSimulated(demo);
    const sites = await Site.find({ simulated: false, "alerts.webhook": { $nin: ["", null] }, "alerts.onBudget": { $ne: false } });
    let fired = 0;
    for (const site of sites) {
        try {
            fired += (await checkBudgets(site)).length;
        } catch (err) {
            console.error(`Budget check failed for ${site._id}:`, err.message);
        }
    }
    console.log(`Hourly: demo ${demo ? "topped up" : "missing"}, ${sites.length} sites checked, ${fired} alerts.`);
    return { statusCode: 200 };
};
