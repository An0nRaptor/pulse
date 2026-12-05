// Small charts: the good / needs-improvement / poor split, sparkbars for
// issues, a daily bar chart and share bars.
import { useState } from "react";
import { fmtInt, fmtPct, RATING } from "../lib.js";
import { RatingIcon } from "../components/ui.jsx";
import { fmtBucket, INK, linear, useWidth } from "./scale.js";

// Stacked 100% bar with 2px gaps; the labels underneath carry the meaning.
export function DistributionBar({ dist, labels = true }) {
    if (!dist) return <div className="h-2 rounded-full bg-slate-100" />;
    const parts = ["good", "ni", "poor"].map(r => [r, dist[r]]).filter(([, v]) => v > 0);
    return (
        <div>
            <div className="flex h-2 gap-0.5" role="img" aria-label={parts.map(([r, v]) => `${RATING[r].label} ${fmtPct(v)}`).join(", ")}>
                {parts.map(([r, v]) => (
                    <span key={r} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${v * 100}%`, background: RATING[r].color, minWidth: 2 }} />
                ))}
            </div>
            {labels && (
                <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                    {["good", "ni", "poor"].map(r => (
                        <li key={r} className="flex items-center gap-1">
                            <RatingIcon rating={r} className="h-3.5 w-3.5" />
                            <span className="font-semibold text-slate-800 tabular">{fmtPct(dist[r])}</span>
                            <span className="sr-only">{RATING[r].label}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

// Event counts per bucket across the selected range (issue rows).
export function Sparkbars({ buckets, from, to, bucketMs, width = 120, height = 28 }) {
    const start = new Date(from).getTime();
    const end = new Date(to).getTime();
    const n = Math.max(1, Math.ceil((end - start) / bucketMs));
    const counts = new Array(n).fill(0);
    for (const b of buckets) {
        const i = Math.floor((new Date(b.t).getTime() - start) / bucketMs);
        if (i >= 0 && i < n) counts[i] += b.n;
        else if (i === -1) counts[0] += b.n; // bucket started just before the range
    }
    const max = Math.max(1, ...counts);
    const w = width / n;
    return (
        <svg width={width} height={height} aria-hidden="true" className="block">
            <line x1="0" x2={width} y1={height - 0.5} y2={height - 0.5} stroke={INK.track} />
            {counts.map((c, i) => (c ? <rect key={i} x={i * w + 0.5} y={height - 1 - (c / max) * (height - 3)} width={Math.max(1, w - 1)} height={(c / max) * (height - 3)} rx="1" fill={INK.bar} /> : null))}
        </svg>
    );
}

// Events per day with a hover tooltip (issue detail).
export function DailyBars({ days, height = 120, label = "events" }) {
    const [ref, width] = useWidth();
    const [hover, setHover] = useState(null);
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const list = Array.from({ length: 30 }, (_, i) => {
        const t = end.getTime() - (29 - i) * 86_400_000;
        const hit = days.find(d => Math.abs(new Date(d.t).getTime() - t) < 3_600_000 * 2);
        return { t, n: hit?.n || 0 };
    });
    const max = Math.max(1, ...list.map(d => d.n));
    const pad = { l: 28, r: 4, t: 6, b: 18 };
    const x = linear(0, list.length, pad.l, width - pad.r);
    const y = linear(0, max, height - pad.b, pad.t);
    const bw = width ? x(1) - x(0) : 0;
    return (
        <div ref={ref} className="relative">
            {width > 0 && (
                <svg width={width} height={height} role="img" aria-label={`${label} per day, last 30 days`} onMouseLeave={() => setHover(null)}>
                    {[0, max].map(v => (
                        <g key={v}>
                            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={v ? INK.grid : INK.axis} />
                            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="10.5" fill="#666">
                                {v}
                            </text>
                        </g>
                    ))}
                    {list.map((d, i) => (
                        <g key={d.t} onMouseEnter={() => setHover(i)}>
                            <rect x={x(i)} y={pad.t} width={bw} height={height - pad.t - pad.b} fill="transparent" />
                            {d.n > 0 && <rect x={x(i) + 1} y={y(d.n)} width={Math.max(1, bw - 2)} height={y(0) - y(d.n)} rx={Math.min(3, bw / 3)} fill={hover === i ? INK.barHover : INK.bar} />}
                        </g>
                    ))}
                    {[0, 15, 29].map(i => (
                        <text key={i} x={x(i) + bw / 2} y={height - 4} textAnchor="middle" fontSize="10.5" fill="#666">
                            {new Date(list[i].t).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </text>
                    ))}
                </svg>
            )}
            {hover != null && (
                <div className="pointer-events-none absolute top-0 rounded-md border border-slate-200 bg-surface px-2 py-1 text-xs shadow" style={{ left: Math.min(x(hover), width - 130) }}>
                    <b className="tabular">{fmtInt(list[hover].n)}</b> {label} · {fmtBucket(list[hover].t, 86_400_000)}
                </div>
            )}
        </div>
    );
}

// Horizontal share bar for breakdown lists (single series: no legend).
export function ShareBar({ value, color = INK.marker }) {
    return (
        <span className="block h-1.5 w-full rounded-full bg-slate-100">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(1, value * 100)}%`, background: color }} />
        </span>
    );
}
