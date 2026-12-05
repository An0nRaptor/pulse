// Simulated traffic for the public demo store, so the dashboard has a story
// to show without real visitors: a deploy every 5 days, and every 4th deploy
// ships a regression (slow hero image + a crash on product pages) that the
// next deploy fixes. Data goes through the same ingest code as real beacons.
// The demo is labelled "simulated" everywhere it's shown.
import { ErrorEvent, Issue, PageView, RETENTION_DAYS, Vital } from "./models/events.js";
import Site from "./models/Site.js";
import Alert from "./models/Alert.js";
import Insight from "./models/Insight.js";
import { describeError, recordErrors } from "./ingest.js";
import { checkBudgets } from "./alerts.js";
import { rate } from "./vitals.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const EPOCH = Date.UTC(2026, 0, 2, 8, 30); // 14:00 IST
const SPACING = 5 * DAY;
const ORIGIN = "https://demo-store.example";
export const DEMO_DOMAIN = "demo-store.example";

// ---------- Releases ----------

export const releaseIndex = t => Math.floor((t - EPOCH) / SPACING);
export const releaseName = n => `3.${Math.floor(n / 4)}.${n % 4}`;
export const releaseStart = n => EPOCH + n * SPACING;
const regressed = n => n % 4 === 0;
const assetHash = (n, name) => {
    let h = 2166136261;
    for (const ch of name + n) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).padStart(7, "x").slice(0, 8);
};
const asset = (n, name) => `${ORIGIN}/assets/${name}-${assetHash(n, name)}.js`;

// ---------- Random helpers ----------

const rnd = Math.random;
const pick = weighted => {
    let r = rnd() * weighted.reduce((s, [, w]) => s + w, 0);
    for (const [v, w] of weighted) if ((r -= w) <= 0) return v;
    return weighted[0][0];
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const logNormal = (median, sigma = 0.45) => median * Math.exp(sigma * gauss());
function poisson(lambda) {
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gauss()));
    let k = 0;
    for (let p = Math.exp(-lambda), s = p, u = rnd(); u > s; k++) s += p *= lambda / (k + 1);
    return k;
}
const sessionId = () => rnd().toString(36).slice(2, 12);

// ---------- The store ----------

const PRODUCTS = ["linen-shirt", "denim-jacket", "canvas-tote", "leather-sneakers", "wool-scarf", "chino-shorts", "cotton-hoodie", "rain-shell"];
const POSTS = ["monsoon-packing-list", "how-we-source-linen", "care-guide-denim", "summer-lookbook", "sizing-explained"];
const product = () => `/products/${pick(PRODUCTS.map((p, i) => [p, 8 - i]))}`;
const post = () => `/blog/${pick(POSTS.map((p, i) => [p, 5 - i]))}`;

function nextPage(path) {
    if (path === "/") return pick([["/products", 5], [product, 3], ["/search", 1], [post, 1], [null, 2]]);
    if (path === "/products" || path === "/search") return pick([[product, 7], ["/products", 1], [null, 2]]);
    if (path.startsWith("/products/")) return pick([["/cart", 3], [product, 3], ["/products", 1], [null, 3]]);
    if (path === "/cart") return pick([["/checkout", 5], [product, 1], [null, 3]]);
    if (path === "/checkout") return pick([["/checkout/success", 7], [null, 3]]);
    if (path.startsWith("/blog/")) return pick([[product, 2], ["/", 1], [post, 1], [null, 5]]);
    return null;
}
const resolvePath = p => (typeof p === "function" ? p() : p);

// Visits per hour of the day (IST), as a share of the day's traffic.
const HOURLY = [2, 1.2, 0.8, 0.6, 0.6, 0.9, 1.5, 2.5, 3.5, 4.2, 4.6, 5, 5.4, 5.2, 4.8, 4.6, 4.8, 5.2, 6, 6.8, 7.2, 6.8, 5.6, 3.8];
const HOURLY_SUM = HOURLY.reduce((a, b) => a + b, 0);
const SESSIONS_PER_DAY = 105;

function visitor() {
    const device = pick([["mobile", 58], ["desktop", 36], ["tablet", 6]]);
    const os = device === "desktop" ? pick([["Windows", 70], ["macOS", 26], ["Linux", 4]]) : pick([["Android", 68], ["iOS", 32]]);
    const browser =
        os === "iOS" ? pick([["Safari", 85], ["Chrome", 15]]) : os === "macOS" ? pick([["Safari", 45], ["Chrome", 45], ["Firefox", 10]]) : os === "Android" ? pick([["Chrome", 78], ["Samsung Internet", 18], ["Firefox", 4]]) : pick([["Chrome", 66], ["Edge", 26], ["Firefox", 8]]);
    const conn = device === "desktop" ? "4g" : pick([["4g", 82], ["3g", 16], ["2g", 2]]);
    const country = pick([["IN", 56], ["US", 12], ["GB", 7], ["AE", 6], ["SG", 4], ["DE", 4], ["CA", 4], ["AU", 3], ["NL", 2], ["JP", 2]]);
    return { device, os, browser, conn, country, session: sessionId() };
}

// ---------- One page view's measurements ----------

function measure(path, v, n) {
    const devF = { mobile: 1.55, tablet: 1.2, desktop: 1 }[v.device];
    const connF = { "4g": 1, "3g": 1.9, "2g": 3.2 }[v.conn];
    const out = [];
    const ttfb = logNormal(path.startsWith("/checkout") ? 620 : 340, 0.5) * (0.6 + 0.4 * connF);
    const fcp = ttfb + logNormal(650, 0.4) * devF * connF;
    out.push({ metric: "TTFB", value: ttfb }, { metric: "FCP", value: fcp });

    // LCP: which element and which part of its loading took longest.
    let lcpExtra = 420;
    let target = "h1.hero-title";
    if (path === "/") [lcpExtra, target] = [700, "img.hero-banner"];
    else if (path.startsWith("/products/")) [lcpExtra, target] = [620, "img.product-hero"];
    else if (path === "/products" || path === "/search") [lcpExtra, target] = [480, "img.product-card__image"];
    else if (path.startsWith("/blog/")) [lcpExtra, target] = [260, "article > p"];
    else if (path.startsWith("/checkout") || path === "/cart") [lcpExtra, target] = [200, "h1.page-title"];
    const bug = regressed(n) && path.startsWith("/products/");
    // The regression: an unoptimised 3 MB hero image.
    const load = logNormal(lcpExtra, 0.45) * devF * connF + (bug ? logNormal(1500, 0.35) * connF : 0);
    if (rnd() < 0.96) {
        const isImage = target.startsWith("img");
        const parts = isImage
            ? [["Server response (TTFB)", ttfb], ["Resource load delay", load * (0.15 + rnd() * 0.15)], ["Resource load time", load * (bug ? 0.75 : 0.45 + rnd() * 0.2)], ["Element render delay", load * 0.15 + (fcp - ttfb) * 0.3]]
            : [["Server response (TTFB)", ttfb], ["Element render delay", fcp - ttfb + load]];
        const detail = parts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
        out.push({ metric: "LCP", value: Math.max(fcp, fcp + load), target, detail });
    }

    // CLS: a late ad slot on blog posts, a reviews widget on product pages.
    if (rnd() < 0.92) {
        let cls = Math.max(0, logNormal(0.012, 0.9) - 0.004);
        let shiftTarget = "main";
        if (path.startsWith("/blog/") && rnd() < (v.device === "desktop" ? 0.15 : 0.45)) [cls, shiftTarget] = [0.08 + rnd() * 0.3, "div.ad-slot"];
        else if (path.startsWith("/products/") && rnd() < 0.2) [cls, shiftTarget] = [0.03 + rnd() * 0.09, "section.reviews-widget"];
        out.push({ metric: "CLS", value: cls, target: cls > 0.01 ? shiftTarget : undefined });
    }

    // INP: only when the visitor interacts.
    if (rnd() < 0.62) {
        let [median, el] = [80, "a.nav-link"];
        if (path === "/products" || path === "/search") [median, el] = [v.device === "desktop" ? 110 : 210, "button.filter-toggle"];
        else if (path.startsWith("/products/")) [median, el] = [130, pick([["button.add-to-cart", 3], ["button.variant-option", 2]])];
        else if (path === "/cart") [median, el] = [150, "button.qty-stepper"];
        else if (path === "/checkout") [median, el] = [120, "input#card-number"];
        const lowEnd = v.os === "Android" && v.browser === "Samsung Internet" ? 1.5 : 1;
        const keyboard = el.startsWith("input");
        out.push({ metric: "INP", value: logNormal(median, 0.5) * devF * lowEnd, target: el, detail: keyboard ? "keyboard" : "pointer" });
    }
    return out;
}

// ---------- Errors ----------

const ERRORS = {
    price: n => ({
        type: "TypeError",
        message: "Cannot read properties of undefined (reading 'price')",
        stack: `TypeError: Cannot read properties of undefined (reading 'price')\n    at ProductPrice (${asset(n, "index")}:1:48213)\n    at renderWithHooks (${asset(n, "vendor")}:1:21874)\n    at updateFunctionComponent (${asset(n, "vendor")}:1:52519)`
    }),
    chunk: n => ({
        type: "TypeError",
        message: `Failed to fetch dynamically imported module: ${asset(n - 1, "Checkout")}`,
        stack: `TypeError: Failed to fetch dynamically imported module: ${asset(n - 1, "Checkout")}\n    at lazyLoad (${asset(n - 1, "index")}:1:9921)`
    }),
    network: n => ({
        type: "TypeError",
        message: "Failed to fetch",
        stack: `TypeError: Failed to fetch\n    at submitOrder (${asset(n, "Checkout")}:1:3107)\n    at onSubmit (${asset(n, "Checkout")}:1:4410)`
    }),
    safari: n => ({
        type: "TypeError",
        message: "undefined is not an object (evaluating 'navigator.share.call')",
        stack: `shareProduct@${asset(n, "index")}:1:30544\nonClick@${asset(n, "index")}:1:30871`
    }),
    abort: n => ({
        type: "AbortError",
        message: "The user aborted a request.",
        stack: `AbortError: The user aborted a request.\n    at searchProducts (${asset(n, "index")}:1:12002)`
    })
};

function errorsFor(path, v, n, msSinceDeploy) {
    const out = [];
    if (regressed(n) && path.startsWith("/products/") && rnd() < 0.07) out.push(["price", "fetch"]);
    if (path === "/checkout" && msSinceDeploy < 8 * HOUR && rnd() < 0.08) out.push(["chunk", "nav"]);
    if (path === "/checkout" && rnd() < (v.conn === "4g" ? 0.006 : 0.05)) out.push(["network", "click"]);
    if (path.startsWith("/products/") && v.browser === "Safari" && rnd() < 0.012) out.push(["safari", "click"]);
    if ((path === "/products" || path === "/search") && rnd() < 0.008) out.push(["abort", "fetch"]);
    return out;
}

function breadcrumbsFor(history, kind, path) {
    const crumbs = [];
    let at = 0;
    for (const p of history.slice(-4, -1)) crumbs.push({ at: (at += 25000 + rnd() * 40000), type: "nav", text: p });
    const api = path.startsWith("/products/") ? `GET /api${path}` : path === "/checkout" ? "POST /api/orders" : "GET /api/products?q=…";
    crumbs.push({ at: (at += 3000 + rnd() * 9000), type: "nav", text: path });
    if (kind === "click" || rnd() < 0.5) crumbs.push({ at: (at += 2000 + rnd() * 6000), type: "click", text: path.startsWith("/products/") ? 'button.share-button "Share"' : path === "/checkout" ? 'button[type=submit] "Place order"' : 'button.filter-toggle "Filters"' });
    if (kind === "fetch" || path === "/checkout") crumbs.push({ at: (at += 300 + rnd() * 900), type: "fetch", text: `${api} → ${kind === "fetch" && rnd() < 0.5 ? "200" : path === "/checkout" ? "failed" : "200"}`, level: path === "/checkout" ? "error" : undefined });
    if (kind === "fetch" && path.startsWith("/products/")) crumbs.push({ at: (at += 40), type: "console", text: "Warning: Each child in a list should have a unique \"key\" prop.", level: "warn" });
    // Make "at" mean "ms before the error".
    return crumbs.map(c => ({ ...c, at: Math.round(at + 50 - c.at) }));
}

// ---------- Generation ----------

async function flush(site, buf) {
    const siteId = site._id;
    const jobs = [];
    if (buf.pv.length) jobs.push(PageView.insertMany(buf.pv.splice(0), { ordered: false }));
    if (buf.v.length) jobs.push(Vital.insertMany(buf.v.splice(0), { ordered: false }));
    await Promise.all(jobs);
    if (buf.e.length) await recordErrors(site, buf.e.splice(0));
}

export async function generate(site, fromMs, toMs) {
    const buf = { pv: [], v: [], e: [] };
    const siteId = site._id;
    let nextSettle = Math.floor(fromMs / DAY + 1) * DAY;
    for (let h = Math.floor(fromMs / HOUR) * HOUR; h < toMs; h += HOUR) {
        // Replay the team's triage day by day, so history has resolves and
        // regressions in the right places.
        if (h >= nextSettle) {
            await flush(site, buf);
            await settleIssues(site, h);
            await checkBudgets(site, h);
            nextSettle += DAY;
        }
        const start = Math.max(h, fromMs);
        const end = Math.min(h + HOUR, toMs);
        if (end <= start) continue;
        const ist = new Date(h + 5.5 * HOUR);
        const weekend = [0, 6].includes(ist.getUTCDay()) ? 1.25 : 1;
        const lambda = (SESSIONS_PER_DAY * (HOURLY[ist.getUTCHours()] / HOURLY_SUM) * weekend * (end - start)) / HOUR;
        for (let s = poisson(lambda); s > 0; s--) {
            const v = visitor();
            let t = start + rnd() * (end - start);
            let path = resolvePath(pick([["/", 35], [product, 30], [post, 20], ["/products", 15]]));
            const referrer = pick([["google.com", 45], [null, 30], ["instagram.com", 12], ["t.co", 4], ["duckduckgo.com", 3], ["bing.com", 3], ["newsletter.demo-store.example", 3]]);
            const history = [];
            for (let i = 0; path && i < 8 && t < toMs; i++) {
                const n = releaseIndex(t);
                const ctx = { site: siteId, session: v.session, device: v.device, browser: v.browser, os: v.os, country: v.country, conn: v.conn, release: releaseName(n), path };
                history.push(path);
                buf.pv.push({ ...ctx, ts: new Date(t), referrer: i === 0 ? referrer || undefined : undefined });
                for (const m of measure(path, v, n)) {
                    const value = m.metric === "CLS" ? Math.round(m.value * 1e4) / 1e4 : Math.round(m.value);
                    buf.v.push({ ...ctx, ts: new Date(t + 4000), metric: m.metric, value, rating: rate(m.metric, value), target: m.target, detail: m.detail });
                }
                for (const [key, kind] of errorsFor(path, v, n, t - releaseStart(n))) {
                    buf.e.push({ ...ctx, ts: new Date(t + 2000 + rnd() * 8000), ...ERRORS[key](n), breadcrumbs: breadcrumbsFor(history, kind, path) });
                }
                t += 20_000 + rnd() * 70_000;
                path = resolvePath(nextPage(path));
            }
            if (buf.v.length > 4000) await flush(site, buf);
        }
    }
    await flush(site, buf);
    await settleIssues(site, toMs);
}

// The demo "team" resolves the crash when the fix ships and ignores the
// harmless AbortError, so the Issues tab shows every status, including a
// regression when the crash comes back.
async function settleIssues(site, nowMs) {
    const n = releaseIndex(nowMs);
    const lastFix = n - ((n - 1 + 4) % 4); // most recent x.y.1
    const fp = key => describeError(ERRORS[key](n)).fingerprint;
    if (!regressed(n)) {
        await Issue.updateOne({ site: site._id, fingerprint: fp("price"), status: "open", lastSeen: { $lt: new Date(releaseStart(lastFix)) } }, { $set: { status: "resolved", resolvedAt: new Date(releaseStart(lastFix) + HOUR) } });
    }
    await Issue.updateOne({ site: site._id, fingerprint: fp("abort"), status: "open" }, { $set: { status: "ignored" } });
}

// Called before any read of the demo site: fills in traffic since the last
// top-up. The conditional update is a lock, so two requests never both do it.
export async function topUpSimulated(site) {
    const now = Date.now();
    const since = site.simulatedUntil?.getTime() || now - RETENTION_DAYS * DAY;
    if (now - since < 60_000) return;
    const claimed = await Site.updateOne({ _id: site._id, simulatedUntil: site.simulatedUntil ?? null }, { $set: { simulatedUntil: new Date(now) } });
    if (!claimed.modifiedCount) return;
    site.simulatedUntil = new Date(now);
    await generate(site, Math.max(since, now - RETENTION_DAYS * DAY), now);
}

export async function resetSimulated(site) {
    const filter = { site: site._id };
    await Promise.all([PageView.deleteMany(filter), Vital.deleteMany(filter), ErrorEvent.deleteMany(filter), Issue.deleteMany(filter), Alert.deleteMany(filter), Insight.deleteMany(filter)]);
    site.simulatedUntil = null;
    site.alerts = { ...(site.alerts?.toObject?.() || {}), overBudget: [] };
    await site.save();
    await topUpSimulated(site);
}
