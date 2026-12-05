import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { Bug, CircleCheck, RotateCcw } from "lucide-react";
import { fmtInt, plural, timeAgo, useApi, useFilters } from "../lib.js";
import { Card, EmptyState, ErrorBox, Segmented, Skeleton } from "../components/ui.jsx";
import { Sparkbars } from "../charts/small.jsx";

export function IssueTitle({ issue, className = "" }) {
    return (
        <span className={`block min-w-0 ${className}`}>
            <span className="font-semibold text-slate-900">{issue.type}</span>
            <span className="text-slate-700">: {issue.message.replace(new RegExp(`^${issue.type}: `), "")}</span>
        </span>
    );
}

export function IssueBadges({ issue }) {
    return (
        <>
            {issue.regressedAt && issue.status === "open" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200" title={`Came back ${timeAgo(issue.regressedAt)} after being resolved`}>
                    <RotateCcw className="h-3 w-3" /> Regressed
                </span>
            )}
            {issue.status === "resolved" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                    <CircleCheck className="h-3 w-3" /> Resolved
                </span>
            )}
            {issue.firstRelease && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">since v{issue.firstRelease}</span>}
        </>
    );
}

const SORTS = [
    ["", "Last seen"],
    ["events", "Most events"],
    ["users", "Most visitors"]
];

export default function Issues() {
    const { site } = useOutletContext();
    const { query, search } = useFilters();
    const [params, setParams] = useSearchParams();
    const status = params.get("status") || "open";
    const sort = params.get("sort") || "";
    const setParam = (k, v) =>
        setParams(
            prev => {
                const next = new URLSearchParams(prev);
                v ? next.set(k, v) : next.delete(k);
                return next;
            },
            { replace: true }
        );
    const { data, error, loading, reload } = useApi(`/sites/${site.id}/issues?${query({ status, ...(sort && { sort }) })}`);
    const t = data?.totals;
    const statusTabs = [
        ["open", `Open${t ? ` (${t.open})` : ""}`],
        ["resolved", `Resolved${t ? ` (${t.resolved})` : ""}`],
        ["ignored", `Ignored${t ? ` (${t.ignored})` : ""}`]
    ];

    return (
        <Card
            title="Issues"
            subtitle="JavaScript errors grouped by cause. Counts are for the selected range."
            actions={
                <>
                    <Segmented size="sm" label="Status" options={statusTabs} value={status} onChange={v => setParam("status", v === "open" ? "" : v)} />
                    <select aria-label="Sort issues" className="input w-auto py-1 text-xs" value={sort} onChange={e => setParam("sort", e.target.value)}>
                        {SORTS.map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </select>
                </>
            }
            bodyClass=""
        >
            {error && <ErrorBox className="m-5" onRetry={reload}>{error}</ErrorBox>}
            {loading && !data ? (
                <div className="space-y-3 p-5">
                    {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-16" />
                    ))}
                </div>
            ) : !data?.issues.length ? (
                <EmptyState className="m-5" icon={status === "open" ? CircleCheck : Bug} title={status === "open" ? "No open issues in this period" : `No ${status} issues`}>
                    {status === "open" ? "Nothing has broken for your visitors. Errors appear here, grouped, within seconds." : "Issues you mark this way show up here."}
                </EmptyState>
            ) : (
                <ul className="divide-y divide-slate-100">
                    <li className="hidden grid-cols-[1fr_130px_80px_80px] gap-4 bg-slate-50 px-5 py-2 text-xs font-medium text-slate-500 md:grid">
                        <span>Issue</span>
                        <span>Trend</span>
                        <span className="text-right">Events</span>
                        <span className="text-right">Visitors</span>
                    </li>
                    {data.issues.map(issue => (
                        <li key={issue._id}>
                            <Link to={`/sites/${site.id}/issues/${issue._id}${search ? "?" + search : ""}`} className="grid gap-x-4 gap-y-2 px-5 py-3.5 hover:bg-slate-50 md:grid-cols-[1fr_130px_80px_80px] md:items-center">
                                <span className="min-w-0">
                                    <IssueTitle issue={issue} className="truncate text-sm" />
                                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                        {issue.file && (
                                            <code className="font-mono">
                                                {issue.fn} · {issue.file}
                                            </code>
                                        )}
                                        <span>
                                            {timeAgo(issue.lastSeen)} · first {timeAgo(issue.firstSeen)}
                                        </span>
                                        <IssueBadges issue={issue} />
                                    </span>
                                </span>
                                <Sparkbars buckets={issue.buckets} from={data.from} to={data.to} bucketMs={data.bucketMs} width={130} />
                                <span className="text-sm tabular md:text-right">
                                    {fmtInt(issue.events)}
                                    <span className="text-slate-500 md:hidden"> events</span>
                                </span>
                                <span className="text-sm tabular text-slate-600 md:text-right">
                                    {fmtInt(issue.users)}
                                    <span className="md:hidden"> {issue.users === 1 ? "visitor" : "visitors"}</span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
            {data && data.issues.length > 0 && <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{plural(data.issues.length, "issue")} seen in this period.</p>}
        </Card>
    );
}
