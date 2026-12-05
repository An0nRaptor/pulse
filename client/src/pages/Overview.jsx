import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bug, Eye, Gauge, Target, Users } from "lucide-react";
import { countryName, flag, fmtCompact, fmtInt, fmtMetric, fmtPct, METRIC_KEYS, METRICS, rate, RANGES, useApi, useFilters } from "../lib.js";
import { Card, ErrorBox, RatingBadge, RatingIcon, Segmented, Skeleton } from "../components/ui.jsx";
import { DistributionBar, ShareBar } from "../charts/small.jsx";
import TrendChart from "../charts/TrendChart.jsx";
import { INK, SERIES } from "../charts/scale.js";
import AiExplain from "../components/AiExplain.jsx";

const rangeLabel = r => RANGES.find(([k]) => k === r)?.[1].replace(/^/, "previous ");

// "▲ 320 ms" — red when worse, green when better (lower is better for all).
function Delta({ now, before, metric, format, invert = false }) {
    if (now == null || before == null || before === 0) return null;
    const diff = now - before;
    const rel = Math.abs(diff) / before;
    if (rel < 0.02) return <span className="text-xs text-slate-500">No change</span>;
    const worse = invert ? diff < 0 : diff > 0;
    const Icon = diff > 0 ? ArrowUpRight : ArrowDownRight;
    const text = metric ? fmtMetric(metric, Math.abs(diff)) : format ? format(Math.abs(diff)) : fmtPct(rel);
    return (
        <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${worse ? "text-red-700" : "text-success"}`}>
            <Icon className="h-3.5 w-3.5" />
            {text}
        </span>
    );
}

function Kpi({ icon: Icon, label, value, delta, hint, to }) {
    const body = (
        <>
            <p className="flex items-center gap-1.5 text-sm text-slate-500">
                <Icon className="h-4 w-4" /> {label}
            </p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
            <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                {delta} {hint}
            </p>
        </>
    );
    return to ? (
        <Link to={to} className="card block p-4 transition hover:border-slate-300">
            {body}
        </Link>
    ) : (
        <div className="card p-4">{body}</div>
    );
}

function MetricCard({ metric, data, active, onSelect, range }) {
    const m = METRICS[metric];
    const r = rate(metric, data.p75);
    const overBudget = data.p75 != null && data.p75 > data.budget;
    return (
        <button
            onClick={() => onSelect(metric)}
            aria-pressed={active}
            className={`card flex h-full flex-col p-4 text-left transition ${active ? "border-brand-500 ring-2 ring-brand-500/20" : "hover:border-slate-300"}`}
        >
            <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                    <span className="block truncate text-xs font-medium uppercase tracking-wide text-slate-500">{m.short}</span>
                    <span className="block text-sm font-semibold text-slate-900" title={m.name}>
                        {metric}
                    </span>
                </span>
                <RatingBadge rating={r} short />
            </span>
            <span className={`mt-3 block font-semibold tabular text-slate-900 ${m.core ? "text-3xl" : "text-2xl"}`}>{fmtMetric(metric, data.p75)}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <Delta now={data.p75} before={data.prevP75} metric={metric} />
                <span>vs {rangeLabel(range)}</span>
            </span>
            <span className="mt-4 block">
                <DistributionBar dist={data.dist} />
            </span>
            <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Target className="h-3.5 w-3.5" />
                    Budget {fmtMetric(metric, data.budget)}
                    {data.p75 != null && <span className={overBudget ? "font-semibold text-red-700" : "font-semibold text-success"}>{overBudget ? "over" : "met"}</span>}
                </span>
                <span className="whitespace-nowrap tabular">{fmtCompact(data.count)} samples</span>
            </span>
        </button>
    );
}

// What to do about the biggest part of a slow LCP.
const LCP_ADVICE = {
    "Server response (TTFB)": "Cache the HTML at the CDN edge or speed up the server.",
    "Resource load delay": "Start loading the image sooner: preload it or add fetchpriority=\"high\".",
    "Resource load time": "Make the file smaller: resize, compress and serve AVIF/WebP.",
    "Element render delay": "Cut render-blocking CSS/JS, or render the element without waiting for JavaScript."
};

function Attribution({ siteId, metric, query }) {
    const supported = ["LCP", "INP", "CLS"].includes(metric);
    const { data, error, loading } = useApi(supported ? `/sites/${siteId}/attribution?${query({ metric })}` : null);
    if (!supported) return <p className="text-sm text-slate-500">Element attribution is available for LCP, INP and CLS. {metric} is measured for the whole page.</p>;
    if (error) return <ErrorBox>{error}</ErrorBox>;
    if (loading || !data) return <Skeleton className="h-48" />;
    const totalCauses = data.causes.reduce((s, c) => s + c.n, 0);
    const what = { LCP: "Largest element", INP: "Element interacted with", CLS: "Element that shifted most" }[metric];
    return (
        <div className="space-y-6">
            {metric === "LCP" && totalCauses > 0 && (
                <div>
                    <h3 className="text-sm font-semibold">Where LCP time goes</h3>
                    <p className="text-xs text-slate-500">The biggest part of each page load’s LCP</p>
                    <ul className="mt-3 space-y-3">
                        {data.causes.map(c => (
                            <li key={c.cause}>
                                <div className="flex items-baseline justify-between gap-3 text-sm">
                                    <span className="text-slate-700">{c.cause}</span>
                                    <span className="font-semibold tabular">{fmtPct(c.n / totalCauses)}</span>
                                </div>
                                <ShareBar value={c.n / totalCauses} color={INK.series1} />
                                {c.n / totalCauses >= 0.3 && <p className="mt-1 text-xs text-slate-500">{LCP_ADVICE[c.cause]}</p>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {metric === "INP" && totalCauses > 0 && (
                <p className="text-sm text-slate-600">
                    {data.causes.map(c => `${fmtPct(c.n / totalCauses)} ${c.cause}`).join(" · ")} interactions
                </p>
            )}
            <div>
                <h3 className="text-sm font-semibold">{what}</h3>
                {data.targets.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">No attribution data yet.</p>
                ) : (
                    <table className="mt-2 w-full text-sm">
                        <thead className="text-left text-xs text-slate-500">
                            <tr>
                                <th className="py-1.5 font-medium">Element</th>
                                <th className="py-1.5 text-right font-medium">p75</th>
                                <th className="py-1.5 text-right font-medium">Poor</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {data.targets.map(t => (
                                <tr key={t.target}>
                                    <td className="max-w-0 py-2 pr-3">
                                        <code className="block truncate font-mono text-xs text-slate-800" title={t.target}>
                                            {t.target}
                                        </code>
                                        <span className="block truncate text-xs text-slate-500" title={t.paths.join(", ")}>
                                            {t.paths.join(", ")}
                                        </span>
                                    </td>
                                    <td className="whitespace-nowrap py-2 text-right tabular">
                                        <span className="inline-flex items-center gap-1">
                                            <RatingIcon rating={rate(metric, t.p75)} className="h-3.5 w-3.5" />
                                            {fmtMetric(metric, t.p75)}
                                        </span>
                                    </td>
                                    <td className="py-2 pl-3 text-right tabular text-slate-600">{fmtPct(t.poorShare)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

const BREAKDOWNS = [
    ["device", "Device"],
    ["browser", "Browser"],
    ["country", "Country"],
    ["conn", "Network"]
];

function Breakdown({ siteId, metric, query }) {
    const [by, setBy] = useState("device");
    const { data, error, loading } = useApi(`/sites/${siteId}/breakdown?${query({ metric, by })}`);
    const label = key => (by === "country" ? `${flag(key)} ${countryName(key)}` : by === "conn" ? (key === "Unknown" ? "Unknown" : key.toUpperCase()) : key[0].toUpperCase() + key.slice(1));
    return (
        <Card title="Breakdown" subtitle={`Share of page views and ${metric} p75`} actions={<Segmented size="sm" label="Break down by" options={BREAKDOWNS} value={by} onChange={setBy} />}>
            {error && <ErrorBox>{error}</ErrorBox>}
            {loading && !data ? (
                <Skeleton className="h-48" />
            ) : (
                <table className="w-full text-sm">
                    <thead className="text-left text-xs text-slate-500">
                        <tr>
                            <th className="py-1.5 font-medium">{BREAKDOWNS.find(b => b[0] === by)[1]}</th>
                            <th className="w-2/5 py-1.5 font-medium">Views</th>
                            <th className="py-1.5 text-right font-medium">{metric} p75</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data?.rows.map(r => (
                            <tr key={r.key}>
                                <td className="py-2 pr-3 text-slate-700">{label(r.key)}</td>
                                <td className="py-2 pr-3">
                                    <div className="flex items-center gap-2">
                                        <ShareBar value={r.share} />
                                        <span className="w-10 text-right text-xs tabular text-slate-500">{fmtPct(r.share)}</span>
                                    </div>
                                </td>
                                <td className="whitespace-nowrap py-2 text-right tabular">
                                    <span className="inline-flex items-center gap-1">
                                        <RatingIcon rating={rate(metric, r.p75)} className="h-3.5 w-3.5" />
                                        {fmtMetric(metric, r.p75)}
                                    </span>
                                </td>
                            </tr>
                        ))}
                        {data && !data.rows.length && (
                            <tr>
                                <td colSpan="3" className="py-6 text-center text-slate-500">
                                    No data in this period.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            )}
        </Card>
    );
}

function TopPages({ siteId, query, search }) {
    const { data } = useApi(`/sites/${siteId}/pages?${query()}`);
    const { set } = useFilters();
    return (
        <Card title="Top pages" subtitle="p75 per page, by page views" actions={<Link to={`/sites/${siteId}/pages${search ? "?" + search : ""}`} className="btn-ghost text-sm">All pages <ArrowRight className="h-4 w-4" /></Link>} bodyClass="overflow-x-auto">
            {!data ? (
                <Skeleton className="m-5 h-40" />
            ) : (
                <table className="w-full min-w-[520px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                        <tr>
                            <th className="px-5 py-2 font-medium">Page</th>
                            <th className="py-2 pr-4 text-right font-medium">Views</th>
                            {["LCP", "INP", "CLS"].map(m => (
                                <th key={m} className="py-2 pr-5 text-right font-medium">
                                    {m}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {data.pages.slice(0, 8).map(p => (
                            <tr key={p.path} className="hover:bg-slate-50">
                                <td className="max-w-0 px-5 py-2">
                                    <button onClick={() => set({ path: p.path })} className="block max-w-full truncate font-mono text-xs text-slate-800 hover:underline" title={`Filter the dashboard to ${p.path}`}>
                                        {p.path}
                                    </button>
                                </td>
                                <td className="py-2 pr-4 text-right tabular">{fmtInt(p.views)}</td>
                                {["LCP", "INP", "CLS"].map(m => (
                                    <td key={m} className="whitespace-nowrap py-2 pr-5 text-right tabular">
                                        <span className="inline-flex items-center gap-1">
                                            {p[m] && <RatingIcon rating={rate(m, p[m].p75)} className="h-3.5 w-3.5" />}
                                            {fmtMetric(m, p[m]?.p75)}
                                        </span>
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </Card>
    );
}

export default function Overview() {
    const { site } = useOutletContext();
    const { range, device, path, metric, set, query, search } = useFilters();
    const [view, setView] = useState("chart");
    const summary = useApi(`/sites/${site.id}/summary?${query()}`);
    const trend = useApi(`/sites/${site.id}/trend?${query({ metric })}`);
    const s = summary.data;
    const seriesKeys = trend.data ? Object.keys(trend.data.series) : [];

    return (
        <div className="space-y-6">
            {summary.error && <ErrorBox onRetry={summary.reload}>{summary.error}</ErrorBox>}

            <div className={`grid grid-cols-2 gap-4 transition-opacity lg:grid-cols-4 ${summary.loading && s ? "opacity-50" : ""}`} aria-busy={summary.loading}>
                {s ? (
                    <>
                        <Kpi icon={Users} label="Visits" value={fmtInt(s.traffic.sessions)} delta={<Delta now={s.traffic.sessions} before={s.traffic.prevSessions} invert />} hint={`vs ${rangeLabel(range)}`} />
                        <Kpi icon={Eye} label="Page views" value={fmtInt(s.traffic.views)} delta={<Delta now={s.traffic.views} before={s.traffic.prevViews} invert />} hint={`${(s.traffic.views / Math.max(1, s.traffic.sessions)).toFixed(1)} per visit`} />
                        <Kpi icon={Bug} label="Visits with an error" value={fmtPct(s.errors.sessionRate, 1)} delta={<Delta now={s.errors.sessionRate} before={s.errors.prevSessionRate} format={v => fmtPct(v, 1)} />} hint={`${fmtInt(s.errors.events)} errors`} to={`/sites/${site.id}/issues${search ? "?" + search : ""}`} />
                        <Kpi icon={Gauge} label="Core Web Vitals" value={`${["LCP", "INP", "CLS"].filter(k => rate(k, s.metrics[k].p75) === "good").length} of 3 good`} hint="at the 75th percentile" />
                    </>
                ) : (
                    Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[106px]" />)
                )}
            </div>

            <section aria-labelledby="cwv">
                <div className="mb-3 flex items-end justify-between">
                    <div>
                        <h2 id="cwv" className="text-base font-semibold">
                            Web Vitals
                        </h2>
                        <p className="text-sm text-slate-500">75th percentile of real visits. Select a metric to chart it.</p>
                    </div>
                </div>
                <div className={`grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-5 ${summary.loading && s ? "opacity-50" : ""}`} aria-busy={summary.loading}>
                    {METRIC_KEYS.map(k => (s ? <MetricCard key={k} metric={k} data={s.metrics[k]} active={metric === k} onSelect={v => set({ metric: v })} range={range} /> : <Skeleton key={k} className="h-56" />))}
                </div>
            </section>

            <Card
                title={`${METRICS[metric].name} over time`}
                subtitle={`75th percentile${seriesKeys.length > 1 ? ", desktop vs mobile" : ""}. Dashed lines mark deploys.`}
                actions={
                    <>
                        {seriesKeys.length > 1 && (
                            <ul className="mr-2 flex items-center gap-3 text-xs text-slate-600" aria-label="Legend">
                                {seriesKeys.map(k => (
                                    <li key={k} className="flex items-center gap-1.5">
                                        <span className="h-0.5 w-4 rounded-full" style={{ background: SERIES[k]?.color }} />
                                        {SERIES[k]?.label}
                                    </li>
                                ))}
                            </ul>
                        )}
                        <Segmented size="sm" label="Metric" options={METRIC_KEYS.map(k => [k, k])} value={metric} onChange={v => set({ metric: v })} />
                        <Segmented
                            size="sm"
                            label="View"
                            options={[
                                ["chart", "Chart"],
                                ["table", "Table"]
                            ]}
                            value={view}
                            onChange={setView}
                        />
                    </>
                }
            >
                {trend.error && <ErrorBox onRetry={trend.reload}>{trend.error}</ErrorBox>}
                {trend.data && trend.data.metric === metric ? (
                    <div className={`transition-opacity ${trend.loading ? "opacity-50" : ""}`} aria-busy={trend.loading}>
                        <TrendChart data={trend.data} metric={metric} view={view} />
                    </div>
                ) : (
                    <Skeleton className="h-[322px]" />
                )}
                <p className="mt-2 text-xs text-slate-500">{METRICS[metric].help}</p>
            </Card>

            <AiExplain siteId={site.id} params={{ kind: "metric", metric, range, device, path }} title={s ? `Why is ${metric} ${fmtMetric(metric, s.metrics[metric].p75)}?` : `Explain ${metric}`} canRefresh={site.isOwner} />

            <div className="grid items-start gap-6 lg:grid-cols-2">
                <Card title={`What’s affecting ${metric}`} subtitle="Elements that show up most in poor visits">
                    <Attribution siteId={site.id} metric={metric} query={query} />
                </Card>
                <Breakdown siteId={site.id} metric={metric} query={query} />
            </div>

            <TopPages siteId={site.id} query={query} search={search} />
        </div>
    );
}
