// README badges ("LCP 1.94 s") for public sites, drawn as SVG.
import { Router } from "express";
import { Vital } from "../models/events.js";
import { route } from "../lib.js";
import { readableSite } from "../access.js";
import { METRICS, rate } from "../vitals.js";

const router = Router();

// Status colours are fixed; dark text on the yellow one (see README).
const FILL = { good: ["#0aac23", "#fff"], ni: ["#fbb315", "#0b0b0b"], poor: ["#dc3c3d", "#fff"], none: ["#9f9f9f", "#fff"] };
const WORD = { good: "good", ni: "needs work", poor: "poor" };

// Rough Verdana 11px widths, enough to size the two halves.
const charWidth = ch => (/[ .,:·()]/.test(ch) ? 3.9 : /[il1|]/.test(ch) ? 4 : /[A-Z0-9]/.test(ch) ? 7.3 : /[mw]/.test(ch) ? 9.5 : 6.3);
const textWidth = s => [...s].reduce((w, ch) => w + charWidth(ch), 0);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function svg(label, value, state) {
    const [bg, ink] = FILL[state];
    const lw = Math.round(textWidth(label) + 12);
    const vw = Math.round(textWidth(value) + 12);
    const w = lw + vw;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${esc(label)}: ${esc(value)}"><title>${esc(label)}: ${esc(value)}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#3b3b44"/><rect x="${lw}" width="${vw}" height="20" fill="${bg}"/><rect width="${w}" height="20" fill="url(#s)"/></g><g text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="15" fill="#010101" fill-opacity=".3">${esc(label)}</text><text x="${lw / 2}" y="14" fill="#fff">${esc(label)}</text><text x="${lw + vw / 2}" y="15" fill="#010101" fill-opacity="${ink === "#fff" ? ".3" : "0"}">${esc(value)}</text><text x="${lw + vw / 2}" y="14" fill="${ink}">${esc(value)}</text></g></svg>`;
}

const fmt = (metric, v) => (metric === "CLS" ? v.toFixed(2) : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);

router.get("/badge/:id.svg", route(async (req, res) => {
    const metric = String(req.query.metric || "LCP").toUpperCase();
    const send = (label, value, state, maxAge = 3600) => {
        res.set({ "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` });
        res.send(svg(label, value, state));
    };
    let site;
    try {
        req.userId = null; // badges are for public sites only
        ({ site } = await readableSite(req));
    } catch {
        return send("Pulse", "site not found or private", "none", 300);
    }
    const since = new Date(Date.now() - 7 * 86_400_000);
    const wanted = metric === "CWV" ? ["LCP", "INP", "CLS"] : METRICS[metric] ? [metric] : ["LCP"];
    const rows = await Vital.aggregate([
        { $match: { site: site._id, metric: { $in: wanted }, ts: { $gte: since } } },
        { $group: { _id: "$metric", p75: { $percentile: { input: "$value", p: [0.75], method: "approximate" } }, n: { $sum: 1 } } }
    ]);
    if (metric === "CWV") {
        const ratings = wanted.map(m => rows.find(r => r._id === m)).map((r, i) => (r ? rate(wanted[i], r.p75[0]) : null));
        if (ratings.every(r => !r)) return send("Core Web Vitals", "no data", "none", 600);
        const good = ratings.filter(r => r === "good").length;
        const worst = ratings.includes("poor") ? "poor" : ratings.includes("ni") ? "ni" : "good";
        return send("Core Web Vitals", good === 3 ? "passing" : `${good} of 3 good`, worst);
    }
    const m = wanted[0];
    const r = rows[0];
    if (!r) return send(`${m} p75`, "no data", "none", 600);
    const rating = rate(m, r.p75[0]);
    return send(`${m} p75`, `${fmt(m, r.p75[0])} · ${WORD[rating]}`, rating);
}));

export default router;
