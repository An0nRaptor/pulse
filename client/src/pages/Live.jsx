// Right now: visitors in the last few minutes, where they are, and each page
// view as it arrives (refreshes every 10 seconds).
import { lazy, Suspense, useEffect, useRef } from "react";
import { useOutletContext } from "react-router-dom";
import { Eye, Globe, Monitor, Smartphone, Tablet, Users } from "lucide-react";
import { countryName, flag, fmtInt, timeAgo, useApi } from "../lib.js";
import { Card, ErrorBox, PageLoader, Skeleton } from "../components/ui.jsx";
import { ShareBar, Sparkbars } from "../charts/small.jsx";
import { INK, useWidth } from "../charts/scale.js";

const LiveMap = lazy(() => import("../components/LiveMap.jsx"));
const DEVICE_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Monitor };

function Tile({ icon: Icon, label, value, hint, live }) {
    return (
        <div className="card p-4">
            <p className="flex items-center gap-1.5 text-sm text-slate-500">
                <Icon className="h-4 w-4" /> {label}
            </p>
            <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular text-slate-900">
                {live && <span className={`h-2.5 w-2.5 rounded-full ${value ? "animate-pulse bg-emerald-500" : "bg-slate-300"}`} aria-hidden="true" />}
                {fmtInt(value)}
            </p>
            {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
    );
}

// Page views that weren't on screen at the last refresh get a highlight.
function useNewRows(rows) {
    const seen = useRef(null);
    const fresh = new Set();
    if (rows && seen.current) for (const r of rows) if (!seen.current.has(r._id)) fresh.add(r._id);
    useEffect(() => {
        if (rows) seen.current = new Set(rows.map(r => r._id));
    }, [rows]);
    return fresh;
}

// Sized to its tile, so it fits a phone.
function PerMinute({ data, now }) {
    const [ref, width] = useWidth();
    return (
        <div className="card col-span-2 p-4 lg:col-span-1">
            <p className="text-sm text-slate-500">Page views per minute</p>
            <div ref={ref} className="mt-2 h-11">
                {width > 0 && <Sparkbars buckets={data.perMinute} from={now - 30 * 60_000} to={now} bucketMs={60_000} width={width} height={44} />}
            </div>
            <p className="mt-1 text-xs text-slate-500">Last 30 minutes</p>
        </div>
    );
}

export default function Live() {
    const { site } = useOutletContext();
    const { data, error, loading, reload } = useApi(`/sites/${site.id}/live/feed`, { poll: 10_000 });
    const fresh = useNewRows(data?.recent);

    if (loading && !data) return <PageLoader />;
    if (error && !data) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;

    const now = new Date(data.now).getTime();
    const today = data.countries.reduce((s, c) => s + c.today, 0);
    return (
        <div className="space-y-6">
            {site.simulated && <p className="text-sm text-slate-500">Simulated visitors arrive every few minutes, more in the Indian evening. This page refreshes every 10 seconds.</p>}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Tile icon={Users} label="Visitors now" value={data.active} hint="Active in the last 5 minutes" live />
                <Tile icon={Eye} label="Page views" value={data.views30} hint="Last 30 minutes" />
                <Tile icon={Globe} label="Countries today" value={data.countries.filter(c => c.country).length} hint={`${fmtInt(today)} visits in 24 hours`} />
                <PerMinute data={data} now={now} />
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
                <Card title="Visitors on the map" subtitle="Circles: visits in the last 24 hours. Pulsing dots: browsing in the last 30 minutes." bodyClass="p-0">
                    <div className="h-[340px] overflow-hidden rounded-b-xl">
                        <Suspense fallback={<Skeleton className="h-full rounded-none" />}>
                            <LiveMap countries={data.countries} />
                        </Suspense>
                    </div>
                </Card>
                <Card title="Top countries" subtitle="Visits, last 24 hours">
                    {data.countries.length === 0 ? (
                        <p className="text-sm text-slate-500">No visits in the last 24 hours.</p>
                    ) : (
                        <ul className="space-y-2.5">
                            {data.countries.slice(0, 8).map(c => (
                                <li key={c.country || "unknown"}>
                                    <div className="flex justify-between gap-2 text-sm">
                                        <span className="truncate">
                                            {flag(c.country)} {countryName(c.country)}
                                            {c.now > 0 && <span className="ml-1.5 text-xs font-semibold text-success">● now</span>}
                                        </span>
                                        <span className="tabular text-slate-500">{fmtInt(c.today)}</span>
                                    </div>
                                    <ShareBar value={c.today / Math.max(1, today)} color={INK.bar} />
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>

            <Card title="Page views as they happen" subtitle="Last 30 minutes, newest first. Visitor ids are random and reset every visit." bodyClass="overflow-x-auto">
                {data.recent.length === 0 ? (
                    <p className="px-5 py-6 text-sm text-slate-500">Nobody in the last 30 minutes. New page views appear here automatically.</p>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-slate-500">
                                <th className="px-5 py-2 font-medium">When</th>
                                <th className="py-2 pr-4 font-medium">Page</th>
                                <th className="py-2 pr-4 font-medium">Visitor</th>
                                <th className="hidden py-2 pr-4 font-medium sm:table-cell">Device</th>
                                <th className="hidden py-2 pr-5 font-medium md:table-cell">From</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {data.recent.map(v => {
                                const Icon = DEVICE_ICON[v.device] || Monitor;
                                return (
                                    <tr key={v._id} className={fresh.has(v._id) ? "row-new" : ""}>
                                        <td className="whitespace-nowrap px-5 py-2 text-slate-500">{timeAgo(v.ts)}</td>
                                        <td className="max-w-[16rem] truncate py-2 pr-4 font-mono text-xs">{v.path}</td>
                                        <td className="whitespace-nowrap py-2 pr-4">
                                            <span title={countryName(v.country)}>{flag(v.country)}</span> <span className="font-mono text-xs text-slate-500">#{v.visitor}</span>
                                        </td>
                                        <td className="hidden whitespace-nowrap py-2 pr-4 sm:table-cell">
                                            <span className="inline-flex items-center gap-1.5 text-slate-600">
                                                <Icon className="h-3.5 w-3.5" /> {v.browser}
                                            </span>
                                        </td>
                                        <td className="hidden py-2 pr-5 text-slate-500 md:table-cell">{v.referrer || "Direct"}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </Card>
        </div>
    );
}
