import { useEffect, useRef, useState } from "react";

// Light and dark steps of the same palette (dark ones validated against the
// dark surface). Read at render time, so a theme switch re-colours charts.
const isDark = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
const pair = (light, dark) => ({ get: () => (isDark() ? dark : light) });
const themed = spec => Object.defineProperties({}, Object.fromEntries(Object.entries(spec).map(([k, p]) => [k, { get: p.get, enumerable: true }])));

// Series colours (validated categorical slots 1 and 2; see README).
const series = (label, light, dark) => themed({ label: { get: () => label }, color: pair(light, dark) });
export const SERIES = {
    desktop: series("Desktop", "#257de0", "#338ced"),
    mobile: series("Mobile", "#f47230", "#e76624"),
    tablet: series("Tablet", "#257de0", "#338ced")
};
export const INK = themed({
    grid: pair("#e7e7e7", "#303030"),
    axis: pair("#c2c2c2", "#474747"),
    text: pair("#666666", "#9c9c9c"),
    strong: pair("#191919", "#efefef"),
    marker: pair("#94a3b8", "#6b6e7b"),
    track: pair("#e2e8f0", "#2a2b33"),
    strip: pair("#cbd5e1", "#3d3f49"),
    stripHover: pair("#64748b", "#9c9c9c"),
    bar: pair("#6a4ce2", "#9887ef"),
    barHover: pair("#4a2fae", "#ad9ff2"),
    series1: pair("#257de0", "#338ced")
});

export function useWidth() {
    const ref = useRef(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, width];
}

export const linear = (d0, d1, r0, r1) => v => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);

// "Nice" axis ticks: 0, 500, 1000, … or 0, 0.05, 0.1, …
export function niceTicks(max, count = 4) {
    const raw = max / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
    const ticks = [];
    for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { ticks, top: ticks[ticks.length - 1] };
}

// Steps are picked so labels stay at least ~70px apart.
export function timeTicks(from, to, bucketMs, plotWidth = 800) {
    const span = to - from;
    const day = 86_400_000;
    const steps = [3, 4, 6, 12, 24, 48, 72, 120, 168, 240].map(h => h * 3_600_000);
    const maxTicks = Math.max(2, Math.floor(plotWidth / 70));
    const step = steps.find(s => span / s <= maxTicks && (span > 1.1 * day ? s >= day : true)) || steps[steps.length - 1];
    const first = Math.ceil(from / step) * step;
    const ticks = [];
    for (let t = first; t <= to; t += step) ticks.push(t);
    const fmt =
        step < day
            ? t => new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })
            : t => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    return { ticks: step >= day ? ticks.map(t => localMidnight(t)) : ticks, fmt, bucketMs };
}

// Day ticks sit on local midnight, not UTC midnight.
function localMidnight(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

export const fmtBucket = (t, bucketMs) =>
    bucketMs >= 86_400_000
        ? new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
        : `${new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })}${bucketMs > 3_600_000 ? `–${new Date(t + bucketMs).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })}` : ""}`;
