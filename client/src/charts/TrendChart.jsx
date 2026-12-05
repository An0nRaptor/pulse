// p75 of one metric over time: desktop vs mobile lines, the Good/Poor
// thresholds as reference lines, deploys as markers, and page views as a
// small bar strip underneath. Crosshair tooltip on hover; table view for
// screen readers and anyone who prefers numbers.
import { useMemo, useState } from "react";
import { Rocket } from "lucide-react";
import { fmtInt, fmtMetric, METRICS, rate } from "../lib.js";
import { RatingIcon } from "../components/ui.jsx";
import { fmtBucket, INK, linear, niceTicks, SERIES, timeTicks, useWidth } from "./scale.js";

const H = 250;
const STRIP = 54;
const M = { top: 26, right: 74, bottom: 26, left: 50 };

function linePath(points, x, y, bucketMs) {
    let d = "";
    let prev = null;
    for (const p of points) {
        const t = new Date(p.t).getTime();
        // Break the line over gaps with no data.
        d += `${prev == null || t - prev > bucketMs * 1.5 ? "M" : "L"}${x(t + bucketMs / 2).toFixed(1)},${y(p.p75).toFixed(1)}`;
        prev = t;
    }
    return d;
}

export default function TrendChart({ data, metric, view = "chart" }) {
    const [ref, width] = useWidth();
    const [hover, setHover] = useState(null);
    const m = METRICS[metric];
    const from = new Date(data.from).getTime();
    const to = new Date(data.to).getTime();
    const { bucketMs } = data;
    const keys = Object.keys(data.series).sort((a, b) => (a === "desktop" ? -1 : b === "desktop" ? 1 : 0));

    const geo = useMemo(() => {
        if (!width) return null;
        const values = keys.flatMap(k => data.series[k].map(p => p.p75));
        const maxV = Math.max(...values, 0);
        const { ticks, top } = niceTicks(Math.max(maxV * 1.12, m.good * 1.15));
        const x = linear(from, to, M.left, width - M.right);
        const y = linear(0, top, H - M.bottom, M.top);
        const maxViews = Math.max(1, ...data.traffic.map(b => b.views));
        const sy = linear(0, maxViews, STRIP - 4, 6);
        return { x, y, sy, ticks, top, time: timeTicks(from, to, bucketMs, width - M.left - M.right) };
    }, [width, data, keys, from, to, bucketMs, m.good]);

    // All bucket start times present in any series, for the tooltip.
    const buckets = useMemo(() => {
        const set = new Set();
        for (const k of keys) for (const p of data.series[k]) set.add(new Date(p.t).getTime());
        for (const b of data.traffic) set.add(new Date(b.t).getTime());
        return [...set].sort((a, b) => a - b);
    }, [data, keys]);

    const releases = data.releases.map(r => ({ ...r, at: new Date(r.at).getTime() }));
    const empty = !keys.some(k => data.series[k].length);

    if (view === "table") return <TrendTable data={data} keys={keys} metric={metric} buckets={buckets} />;

    const onMove = e => {
        if (!geo || !buckets.length) return;
        const box = e.currentTarget.getBoundingClientRect();
        const t = from + ((e.clientX - box.left - M.left) / (width - M.left - M.right)) * (to - from);
        let best = buckets[0];
        for (const b of buckets) if (Math.abs(b + bucketMs / 2 - t) < Math.abs(best + bucketMs / 2 - t)) best = b;
        setHover(best);
    };

    const tooltip = hover != null && geo && (
        <Tooltip
            x={geo.x(hover + bucketMs / 2)}
            width={width}
            title={fmtBucket(hover, bucketMs)}
            rows={keys.map(k => {
                const p = data.series[k].find(q => new Date(q.t).getTime() === hover);
                return { key: k, color: SERIES[k]?.color, label: SERIES[k]?.label || k, value: p?.p75, n: p?.n };
            })}
            views={data.traffic.find(b => new Date(b.t).getTime() === hover)?.views}
            deploys={releases.filter(r => r.at >= hover && r.at < hover + bucketMs)}
            metric={metric}
        />
    );

    // Direct labels at each line's end, nudged apart if they'd overlap.
    const endLabels = geo
        ? keys
              .map(k => {
                  const pts = data.series[k];
                  const last = pts[pts.length - 1];
                  return last && { k, y: geo.y(last.p75), x: geo.x(new Date(last.t).getTime() + bucketMs / 2) };
              })
              .filter(Boolean)
              .sort((a, b) => a.y - b.y)
        : [];
    for (let i = 1; i < endLabels.length; i++) if (endLabels[i].y - endLabels[i - 1].y < 14) endLabels[i].y = endLabels[i - 1].y + 14;

    let lastReleaseLabelX = -Infinity;

    return (
        <div ref={ref} className="relative select-none">
            {geo && (
                <svg width={width} height={H + STRIP + 18} role="img" aria-label={`${m.name} 75th percentile over time${keys.length > 1 ? ", desktop and mobile" : ""}. Use the table view for exact values.`} onMouseMove={onMove} onMouseLeave={() => setHover(null)} className="block overflow-visible">
                    {/* Grid + y axis */}
                    {geo.ticks.map(t => (
                        <g key={t}>
                            <line x1={M.left} x2={width - M.right} y1={geo.y(t)} y2={geo.y(t)} stroke={t === 0 ? INK.axis : INK.grid} />
                            <text x={M.left - 8} y={geo.y(t) + 4} textAnchor="end" fontSize="11" fill={INK.text} className="tabular">
                                {fmtMetric(metric, t)}
                            </text>
                        </g>
                    ))}
                    {/* Thresholds */}
                    {[
                        ["good", m.good, `Good ≤ ${fmtMetric(metric, m.good)}`],
                        ["poor", m.poor, `Poor > ${fmtMetric(metric, m.poor)}`]
                    ]
                        .filter(([, v]) => v <= geo.top)
                        .map(([r, v, label]) => (
                            <g key={r}>
                                <line x1={M.left} x2={width - M.right} y1={geo.y(v)} y2={geo.y(v)} stroke={r === "good" ? "#0aac23" : "#dc3c3d"} strokeDasharray="4 4" strokeWidth="1" opacity="0.8" />
                                <text x={width - M.right + 6} y={geo.y(v) + 4} fontSize="10.5" fill={INK.text}>
                                    {label}
                                </text>
                            </g>
                        ))}
                    {/* Deploys */}
                    {releases
                        .filter(r => r.at >= from && r.at <= to)
                        .map(r => {
                            const rx = geo.x(r.at);
                            const showLabel = rx - lastReleaseLabelX > 54;
                            if (showLabel) lastReleaseLabelX = rx;
                            return (
                                <g key={r.release}>
                                    <line x1={rx} x2={rx} y1={M.top - 6} y2={H + STRIP - 2} stroke={INK.marker} strokeDasharray="2 3" />
                                    {showLabel && (
                                        <text x={rx + 4} y={M.top - 10} fontSize="10.5" fill={INK.text} fontWeight="600">
                                            v{r.release}
                                        </text>
                                    )}
                                </g>
                            );
                        })}
                    {/* Lines */}
                    {keys.map(k => (
                        <path key={k} d={linePath(data.series[k], geo.x, geo.y, bucketMs)} fill="none" stroke={SERIES[k]?.color || INK.series1} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                    ))}
                    {keys.length > 1 &&
                        endLabels.map(l => (
                            <text key={l.k} x={Math.min(l.x + 6, width - M.right + 6)} y={l.y + 4} fontSize="11" fontWeight="600" fill={INK.strong}>
                                {SERIES[l.k]?.label}
                            </text>
                        ))}
                    {/* Hover */}
                    {hover != null && (
                        <g pointerEvents="none">
                            <line x1={geo.x(hover + bucketMs / 2)} x2={geo.x(hover + bucketMs / 2)} y1={M.top} y2={H + STRIP - 2} stroke={INK.strong} strokeOpacity="0.35" />
                            {keys.map(k => {
                                const p = data.series[k].find(q => new Date(q.t).getTime() === hover);
                                return p ? <circle key={k} cx={geo.x(hover + bucketMs / 2)} cy={geo.y(p.p75)} r="4.5" fill={SERIES[k]?.color} stroke="#fff" strokeWidth="2" /> : null;
                            })}
                        </g>
                    )}
                    {/* Page-view strip */}
                    <g transform={`translate(0 ${H})`}>
                        <text x={M.left - 8} y={STRIP / 2 + 4} textAnchor="end" fontSize="10.5" fill={INK.text}>
                            Views
                        </text>
                        {data.traffic.map(b => {
                            const t = new Date(b.t).getTime();
                            const x0 = geo.x(t) + 1;
                            const w = Math.max(1, geo.x(t + bucketMs) - geo.x(t) - 2);
                            return <rect key={t} x={x0} y={geo.sy(b.views)} width={w} height={Math.max(1, STRIP - 4 - geo.sy(b.views))} rx={Math.min(2, w / 2)} fill={hover === t ? INK.stripHover : INK.strip} />;
                        })}
                        <line x1={M.left} x2={width - M.right} y1={STRIP - 4} y2={STRIP - 4} stroke={INK.axis} />
                        {geo.time.ticks
                            .filter(t => t >= from && t <= to)
                            .map(t => (
                                <text key={t} x={geo.x(t)} y={STRIP + 12} textAnchor="middle" fontSize="11" fill={INK.text}>
                                    {geo.time.fmt(t)}
                                </text>
                            ))}
                    </g>
                </svg>
            )}
            {!geo && <div style={{ height: H + STRIP + 18 }} />}
            {empty && geo && <p className="absolute inset-x-0 top-24 text-center text-sm text-slate-500">No {metric} measurements in this period.</p>}
            {tooltip}
        </div>
    );
}

function Tooltip({ x, width, title, rows, views, deploys, metric }) {
    const left = x > width - 230 ? x - 222 : x + 14;
    return (
        <div className="pointer-events-none absolute top-4 z-10 w-52 rounded-lg border border-slate-200 bg-surface p-3 text-xs shadow-lg" style={{ left }}>
            <p className="font-semibold text-slate-900">{title}</p>
            <ul className="mt-2 space-y-1.5">
                {rows.map(r => (
                    <li key={r.key} className="flex items-center gap-2">
                        <span className="h-0.5 w-3 rounded-full" style={{ background: r.color }} />
                        <span className="text-slate-600">{r.label}</span>
                        <span className="ml-auto flex items-center gap-1 font-semibold text-slate-900 tabular">
                            {r.value != null && <RatingIcon rating={rate(metric, r.value)} className="h-3.5 w-3.5" />}
                            {fmtMetric(metric, r.value)}
                        </span>
                    </li>
                ))}
            </ul>
            <p className="mt-2 border-t border-slate-100 pt-2 text-slate-500">
                p75 of {fmtInt(rows.reduce((s, r) => s + (r.n || 0), 0))} samples · {fmtInt(views || 0)} views
            </p>
            {deploys.map(d => (
                <p key={d.release} className="mt-1.5 flex items-center gap-1.5 font-medium text-slate-700">
                    <Rocket className="h-3.5 w-3.5 text-slate-500" /> Deployed v{d.release}
                </p>
            ))}
        </div>
    );
}

function TrendTable({ data, keys, metric, buckets }) {
    return (
        <div className="max-h-[300px] overflow-auto">
            <table className="w-full text-sm">
                <caption className="sr-only">{METRICS[metric].name}, 75th percentile by period</caption>
                <thead className="sticky top-0 bg-surface text-left text-xs text-slate-500">
                    <tr>
                        <th className="py-2 pr-4 font-medium">Period</th>
                        {keys.map(k => (
                            <th key={k} className="py-2 pr-4 text-right font-medium">
                                {SERIES[k]?.label || k} p75
                            </th>
                        ))}
                        <th className="py-2 text-right font-medium">Views</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {[...buckets].reverse().map(b => (
                        <tr key={b}>
                            <td className="py-1.5 pr-4 text-slate-600">{fmtBucket(b, data.bucketMs)}</td>
                            {keys.map(k => {
                                const p = data.series[k].find(q => new Date(q.t).getTime() === b);
                                return (
                                    <td key={k} className="py-1.5 pr-4 text-right tabular">
                                        <span className="inline-flex items-center gap-1">
                                            {p && <RatingIcon rating={rate(metric, p.p75)} className="h-3.5 w-3.5" />}
                                            {fmtMetric(metric, p?.p75)}
                                        </span>
                                    </td>
                                );
                            })}
                            <td className="py-1.5 text-right tabular">{fmtInt(data.traffic.find(t => new Date(t.t).getTime() === b)?.views || 0)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
