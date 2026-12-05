// Pulse browser SDK. Add one tag to a site:
//   <script defer src="https://<pulse>/pulse.js" data-key="pk_…" data-release="1.4.0"></script>
// It measures Core Web Vitals (with attribution), page views and JavaScript
// errors with breadcrumbs, and sends them in small batches with sendBeacon.
// No cookies and nothing personal: a random per-tab session id, the path
// without its query string, and the visitor's device class.
import { onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals/attribution";

(function () {
    const script = document.currentScript;
    if (!script || window.Pulse) return;
    const key = script.dataset.key;
    if (!key) return;
    const endpoint = script.dataset.endpoint || new URL("/api/collect", script.src).href;
    const release = script.dataset.release || undefined;

    const sid = (() => {
        const make = () => Math.random().toString(36).slice(2, 12);
        try {
            let s = sessionStorage.getItem("pulse_sid");
            if (!s) sessionStorage.setItem("pulse_sid", (s = make()));
            return s;
        } catch {
            return make();
        }
    })();

    const now = () => Date.now();
    const clip = (s, n) => (s == null ? undefined : String(s).slice(0, n));

    // ---------- Sending ----------

    const queue = [];
    let timer = 0;

    function flush() {
        clearTimeout(timer);
        timer = 0;
        while (queue.length) {
            const t = now();
            const q = queue.splice(0, 40).map(({ at, ...e }) => ({ ...e, a: t - at }));
            const body = JSON.stringify({ k: key, s: sid, r: release, w: innerWidth, t: navigator.maxTouchPoints > 0 ? 1 : 0, c: navigator.connection && navigator.connection.effectiveType, q });
            let sent = false;
            try {
                sent = navigator.sendBeacon(endpoint, body);
            } catch {
                /* fall back to fetch */
            }
            if (!sent) send(endpoint, { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
        }
    }

    function push(event, delay = 5000) {
        event.at = now();
        queue.push(event);
        if (queue.length >= 30) flush();
        else if (!timer) timer = setTimeout(flush, delay);
    }

    addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
    addEventListener("pagehide", flush);

    // ---------- Pages (including single-page-app route changes) ----------

    const landing = location.pathname;
    // [time, path] for every route change, to find which page an
    // interaction happened on.
    const routes = [[0, landing]];
    let current = landing;
    let referrer;
    try {
        const ref = document.referrer && new URL(document.referrer);
        if (ref && ref.hostname !== location.hostname) referrer = ref.origin;
    } catch {
        /* no referrer */
    }
    push({ k: "pv", p: landing, ref: referrer });

    function onRoute() {
        const path = location.pathname;
        if (path === current) return;
        crumb("nav", path);
        current = path;
        routes.push([performance.now(), path]);
        push({ k: "pv", p: path });
    }
    for (const method of ["pushState", "replaceState"]) {
        const original = history[method];
        history[method] = function (...args) {
            const result = original.apply(this, args);
            onRoute();
            return result;
        };
    }
    addEventListener("popstate", onRoute);

    const pathAt = time => {
        let path = landing;
        for (const [t, p] of routes) if (t <= time) path = p;
        return path;
    };

    // ---------- Web Vitals ----------

    const LCP_PARTS = [
        ["Server response (TTFB)", "timeToFirstByte"],
        ["Resource load delay", "resourceLoadDelay"],
        ["Resource load time", "resourceLoadDuration"],
        ["Element render delay", "elementRenderDelay"]
    ];

    function report(metric) {
        const a = metric.attribution || {};
        const event = { k: "v", n: metric.name, v: metric.value, p: landing };
        if (metric.name === "LCP") {
            event.tg = a.target;
            let best = LCP_PARTS[0];
            for (const part of LCP_PARTS) if ((a[part[1]] || 0) > (a[best[1]] || 0)) best = part;
            event.d = best[0];
        } else if (metric.name === "INP") {
            event.tg = a.interactionTarget;
            event.d = a.interactionType;
            event.p = pathAt(a.interactionTime || 0);
        } else if (metric.name === "CLS") {
            event.tg = a.largestShiftTarget;
        }
        event.tg = clip(event.tg, 160);
        push(event);
    }
    for (const on of [onLCP, onINP, onCLS, onFCP, onTTFB]) on(report);

    // ---------- Breadcrumbs ----------

    const crumbs = [];
    function crumb(type, text, level) {
        crumbs.push({ y: type, x: clip(text, 200), l: level, time: now() });
        if (crumbs.length > 20) crumbs.shift();
    }

    function describe(el) {
        if (!el || el.nodeType !== 1) return "";
        const target = el.closest("button,a,[role=button],input,select,textarea,label,summary") || el;
        let s = target.tagName.toLowerCase();
        if (target.id) s += "#" + target.id;
        else if (typeof target.className === "string" && target.className.trim()) s += "." + target.className.trim().split(/\s+/).slice(0, 2).join(".");
        // Visible labels of buttons and links only; never what's typed in a field.
        if (/^(button|a|summary)$/.test(target.tagName.toLowerCase()) || target.getAttribute("role") === "button") {
            const label = target.getAttribute("aria-label") || target.textContent.trim().replace(/\s+/g, " ");
            if (label) s += ` "${label.slice(0, 40)}"`;
        }
        return s;
    }
    addEventListener("click", e => crumb("click", describe(e.target)), true);

    const shortUrl = url => {
        try {
            const u = new URL(url, location.href);
            return (u.origin === location.origin ? "" : u.host) + u.pathname;
        } catch {
            return String(url).split("?")[0];
        }
    };
    const own = url => String(url).indexOf(endpoint) === 0;

    const send = window.fetch ? window.fetch.bind(window) : () => Promise.reject(new Error("no fetch"));
    if (window.fetch) {
        window.fetch = function (input, init) {
            const url = typeof input === "string" ? input : (input && input.url) || String(input);
            const method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
            const p = send(input, init);
            if (own(url)) return p;
            p.then(
                res => crumb("fetch", `${method} ${shortUrl(url)} → ${res.status}`, res.status >= 500 ? "error" : res.status >= 400 ? "warn" : undefined),
                () => crumb("fetch", `${method} ${shortUrl(url)} → failed`, "error")
            );
            return p;
        };
    }
    const xhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this.addEventListener("loadend", () => {
            const status = this.status;
            crumb("fetch", `${String(method).toUpperCase()} ${shortUrl(url)} → ${status || "failed"}`, !status || status >= 500 ? "error" : status >= 400 ? "warn" : undefined);
        });
        return xhrOpen.call(this, method, url, ...rest);
    };

    for (const level of ["error", "warn"]) {
        const original = console[level];
        console[level] = function (...args) {
            crumb("console", args.map(a => (a instanceof Error ? a.message : typeof a === "object" ? safeJson(a) : String(a))).join(" "), level);
            return original.apply(this, args);
        };
    }
    function safeJson(v) {
        try {
            return JSON.stringify(v).slice(0, 200);
        } catch {
            return String(v);
        }
    }

    // ---------- Errors ----------

    const seen = new Map();
    function captureError(error, fallbackMessage, type) {
        const message = clip((error && error.message) || fallbackMessage || "Unknown error", 500);
        // A loop that throws on every frame shouldn't send thousands of events.
        const n = (seen.get(message) || 0) + 1;
        seen.set(message, n);
        if (n > 5) return;
        const t = now();
        push(
            {
                k: "e",
                ty: clip((error && error.name) || type || "Error", 60),
                m: message,
                st: clip(error && error.stack, 4000),
                p: location.pathname,
                bc: crumbs.map(c => ({ y: c.y, x: c.x, l: c.l, a: t - c.time }))
            },
            1000
        );
    }

    addEventListener(
        "error",
        e => {
            const el = e.target;
            // A script or stylesheet that failed to load (often a stale chunk after a deploy).
            if (el && el !== window && (el.tagName === "SCRIPT" || (el.tagName === "LINK" && el.rel === "stylesheet"))) {
                captureError(null, `Failed to load ${el.tagName === "SCRIPT" ? "script" : "stylesheet"} ${shortUrl(el.src || el.href)}`, "ResourceError");
                return;
            }
            if (e.error || e.message) captureError(e.error, e.message);
        },
        true
    );
    addEventListener("unhandledrejection", e => {
        const r = e.reason;
        if (r instanceof Error) captureError(r);
        else captureError(null, typeof r === "string" ? r : safeJson(r), "UnhandledRejection");
    });

    // For errors an app catches itself, e.g. in a React error boundary.
    window.Pulse = { captureError: error => captureError(error instanceof Error ? error : null, String(error)), flush };
})();
