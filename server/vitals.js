// Core Web Vitals thresholds (web.dev): [good up to, needs improvement up to].
// Shared by the API and the dashboard (the client imports a copy in lib.js).
export const METRICS = {
    LCP: { name: "Largest Contentful Paint", good: 2500, poor: 4000, unit: "ms", core: true },
    INP: { name: "Interaction to Next Paint", good: 200, poor: 500, unit: "ms", core: true },
    CLS: { name: "Cumulative Layout Shift", good: 0.1, poor: 0.25, unit: "", core: true },
    FCP: { name: "First Contentful Paint", good: 1800, poor: 3000, unit: "ms", core: false },
    TTFB: { name: "Time to First Byte", good: 800, poor: 1800, unit: "ms", core: false }
};
export const METRIC_NAMES = Object.keys(METRICS);

export function rate(metric, value) {
    const m = METRICS[metric];
    if (value <= m.good) return "good";
    if (value <= m.poor) return "ni";
    return "poor";
}

// Upper bounds that throw away obviously broken measurements (a tab left in
// the background for an hour, a clock jump).
export const MAX_VALUE = { LCP: 60000, INP: 30000, CLS: 10, FCP: 60000, TTFB: 60000 };
