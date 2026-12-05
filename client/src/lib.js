// Shared formatting and the Web Vitals thresholds (same values as server/vitals.js).
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "./api.js";

export const METRICS = {
    LCP: { name: "Largest Contentful Paint", short: "Loading", good: 2500, poor: 4000, core: true, help: "How long until the main content (the biggest image or text block) is visible." },
    INP: { name: "Interaction to Next Paint", short: "Responsiveness", good: 200, poor: 500, core: true, help: "How long the page takes to respond visibly after a click, tap or key press." },
    CLS: { name: "Cumulative Layout Shift", short: "Visual stability", good: 0.1, poor: 0.25, core: true, help: "How much content jumps around while the page is in use." },
    FCP: { name: "First Contentful Paint", short: "First paint", good: 1800, poor: 3000, core: false, help: "When the first text or image appears." },
    TTFB: { name: "Time to First Byte", short: "Server response", good: 800, poor: 1800, core: false, help: "How long the server takes to start sending the page." }
};
export const METRIC_KEYS = Object.keys(METRICS);

export function rate(metric, value) {
    if (value == null) return null;
    const m = METRICS[metric];
    return value <= m.good ? "good" : value <= m.poor ? "ni" : "poor";
}

export const RATING = {
    good: { label: "Good", color: "#0aac23" },
    ni: { label: "Needs improvement", short: "Needs work", color: "#fbb315" },
    poor: { label: "Poor", color: "#dc3c3d" }
};

// 180 → "180 ms", 2430 → "2.43 s", CLS 0.0812 → "0.08"
export function fmtMetric(metric, v, { unit = true } = {}) {
    if (v == null) return "–";
    if (metric === "CLS") return v < 0.01 && v > 0 ? "<0.01" : v.toFixed(2);
    if (v < 1000) return `${Math.round(v)}${unit ? " ms" : ""}`;
    return `${(v / 1000).toFixed(v < 10000 ? 2 : 1)}${unit ? " s" : ""}`;
}

export const fmtInt = n => (n == null ? "–" : n.toLocaleString("en-IN"));
export const fmtCompact = n => (n == null ? "–" : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n));
export const fmtPct = (x, digits = 0) => (x == null ? "–" : `${(x * 100).toFixed(digits)}%`);
export const plural = (n, word, many = word + "s") => `${fmtInt(n)} ${n === 1 ? word : many}`;

export function timeAgo(date) {
    const s = Math.round((Date.now() - new Date(date)) / 1000);
    if (s < 45) return "just now";
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    return d < 30 ? `${d} d ago` : new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const fmtDateTime = d => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtDay = d => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

// ---------- Data loading ----------

// GET with loading/error state; refetches when `path` changes and ignores
// responses that arrive after a newer request.
export function useApi(path, { poll } = {}) {
    const [state, setState] = useState({ data: null, error: "", loading: Boolean(path) });
    const latest = useRef(0);
    const load = useCallback(
        (quiet = false) => {
            if (!path) return;
            const id = ++latest.current;
            if (!quiet) setState(s => ({ ...s, loading: true, error: "" }));
            api(path)
                .then(data => id === latest.current && setState({ data, error: "", loading: false }))
                .catch(err => id === latest.current && setState(s => ({ ...s, error: err.message, loading: false })));
        },
        [path]
    );
    useEffect(() => {
        load();
        if (!poll) return;
        const timer = setInterval(() => document.visibilityState === "visible" && load(true), poll);
        return () => clearInterval(timer);
    }, [load, poll]);
    return { ...state, reload: load, setData: data => setState(s => ({ ...s, data })) };
}

// ---------- Filters (kept in the URL so views can be shared) ----------

export const RANGES = [
    ["24h", "24 hours"],
    ["7d", "7 days"],
    ["30d", "30 days"]
];
export const DEVICES = [
    ["", "All devices"],
    ["mobile", "Mobile"],
    ["tablet", "Tablet"],
    ["desktop", "Desktop"]
];

export function useFilters() {
    const [params, setParams] = useSearchParams();
    const range = ["24h", "7d", "30d"].includes(params.get("range")) ? params.get("range") : "7d";
    const device = params.get("device") || "";
    const path = params.get("path") || "";
    const metric = METRICS[params.get("metric")] ? params.get("metric") : "LCP";
    const set = useCallback(
        changes =>
            setParams(
                prev => {
                    const next = new URLSearchParams(prev);
                    for (const [k, v] of Object.entries(changes)) v ? next.set(k, v) : next.delete(k);
                    return next;
                },
                { replace: true }
            ),
        [setParams]
    );
    const query = q => {
        const p = new URLSearchParams({ range, tz: TZ, ...q });
        if (device) p.set("device", device);
        if (path) p.set("path", path);
        return p.toString();
    };
    return { range, device, path, metric, set, query, search: params.toString() };
}

// ---------- Countries ----------

const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export const countryName = code => {
    if (!code || code === "Unknown") return "Unknown";
    try {
        return regionNames?.of(code) || code;
    } catch {
        return code;
    }
};
// "IN" → 🇮🇳 (regional indicator letters)
export const flag = code => (/^[A-Z]{2}$/.test(code || "") ? String.fromCodePoint(...[...code].map(c => 0x1f1a5 + c.charCodeAt(0))) : "🌐");

// The <script> tag a customer pastes into their site.
export const snippetFor = (key, release = "") =>
    `<script defer src="${location.origin}/pulse.js" data-key="${key}"${release ? ` data-release="${release}"` : ""}></script>`;

// ---------- Server features (AI on/off) ----------

let metaPromise = null;
// Fetched once per page load and shared.
export function useMeta() {
    const [meta, setMeta] = useState(null);
    useEffect(() => {
        metaPromise ||= api("/meta").catch(() => ({ ai: false }));
        let live = true;
        metaPromise.then(m => live && setMeta(m));
        return () => {
            live = false;
        };
    }, []);
    return meta;
}
