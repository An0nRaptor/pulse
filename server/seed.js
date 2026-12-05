// Creates (or rebuilds) the public demo store with 62 days of simulated
// traffic. `npm run seed`. Real sites and accounts are not touched.
import "dotenv/config";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import User from "./models/User.js";
import Site from "./models/Site.js";
import { ErrorEvent, Issue, PageView, Vital } from "./models/events.js";
import Alert from "./models/Alert.js";
import Insight from "./models/Insight.js";
import { DEMO_DOMAIN, resetSimulated } from "./simulate.js";

await connectDB();
await Promise.all([User, Site, PageView, Vital, ErrorEvent, Issue, Alert, Insight].map(m => m.syncIndexes()));

// The demo store needs an owner; nobody can log in as it (random password).
const email = "demo-owner@pulse.invalid";
const owner =
    (await User.findOne({ email })) ||
    (await User.create({ name: "Pulse demo", email, password: await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10) }));

let site = await Site.findOne({ simulated: true });
if (!site) site = await Site.create({ owner: owner._id, name: "Demo store", domains: [DEMO_DOMAIN], simulated: true, public: true });
// Budgets the store's team would set: the regression deploys break the LCP
// one, so the alert history has breaches and recoveries.
site.budgets.LCP = 3000;
site.budgets.INP = 300;
await site.save();

const started = Date.now();
await resetSimulated(site);
const [views, vitals, errors, issues, alerts] = await Promise.all([
    PageView.countDocuments({ site: site._id }),
    Vital.countDocuments({ site: site._id }),
    ErrorEvent.countDocuments({ site: site._id }),
    Issue.countDocuments({ site: site._id }),
    Alert.countDocuments({ site: site._id })
]);
console.log(`Demo store ${site._id}: ${views} page views, ${vitals} vitals, ${errors} errors in ${issues} issues, ${alerts} alerts (${((Date.now() - started) / 1000).toFixed(1)} s).`);
await mongoose.disconnect();
