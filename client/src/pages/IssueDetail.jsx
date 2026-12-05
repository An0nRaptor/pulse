import { useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { ArrowLeft, ArrowLeftRight, CircleCheck, Compass, EyeOff, MousePointerClick, RotateCcw, Terminal, Zap } from "lucide-react";
import { api } from "../api.js";
import { fmtDateTime, fmtInt, timeAgo, TZ, useApi, useFilters } from "../lib.js";
import { Card, ErrorBox, PageLoader, Skeleton, Spinner } from "../components/ui.jsx";
import { DailyBars, ShareBar } from "../charts/small.jsx";
import { INK } from "../charts/scale.js";
import AiExplain from "../components/AiExplain.jsx";
import { IssueBadges, IssueTitle } from "./Issues.jsx";

const FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$|^(.*?)@(.+?):(\d+):(\d+)\s*$/;

function Stack({ stack }) {
    const [raw, setRaw] = useState(false);
    const frames = String(stack || "")
        .split("\n")
        .map(line => {
            const m = line.match(FRAME);
            if (!m) return null;
            return { fn: (m[1] || m[5] || "").trim() || "<anonymous>", file: (m[2] || m[6]).split("/").pop(), line: m[3] || m[7], col: m[4] || m[8] };
        })
        .filter(Boolean);
    if (!stack) return <p className="text-sm text-slate-500">No stack trace was captured.</p>;
    return (
        <div>
            <div className="mb-2 flex justify-end">
                <button className="text-xs font-medium text-slate-600 underline" onClick={() => setRaw(r => !r)}>
                    {raw ? "Show frames" : "Show raw"}
                </button>
            </div>
            {raw || !frames.length ? (
                <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">{stack}</pre>
            ) : (
                <ol className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                    {frames.map((f, i) => (
                        <li key={i} className={`flex flex-wrap items-baseline gap-x-2 px-3 py-2 font-mono text-xs ${i === 0 ? "bg-red-50/60" : ""}`}>
                            <span className="font-semibold text-slate-900">{f.fn}</span>
                            <span className="text-slate-500">
                                {f.file}:{f.line}:{f.col}
                            </span>
                            {i === 0 && <span className="ml-auto font-sans text-[11px] font-semibold text-red-700">Thrown here</span>}
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

const CRUMB = {
    nav: [Compass, "Navigation"],
    click: [MousePointerClick, "Click"],
    fetch: [ArrowLeftRight, "Request"],
    console: [Terminal, "Console"]
};
const secs = ms => (ms >= 60000 ? `−${(ms / 60000).toFixed(1)} min` : `−${(ms / 1000).toFixed(1)} s`);

function Breadcrumbs({ event }) {
    const crumbs = event.breadcrumbs || [];
    return (
        <ol className="relative space-y-3 border-l border-slate-200 pl-5">
            {crumbs.map((c, i) => {
                const [Icon, label] = CRUMB[c.type] || CRUMB.console;
                const bad = c.level === "error";
                return (
                    <li key={i} className="relative">
                        <span className={`absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full bg-surface ring-1 ${bad ? "text-red-600 ring-red-300" : "text-slate-500 ring-slate-200"}`}>
                            <Icon className="h-3 w-3" />
                        </span>
                        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
                            {c.level && <span className={`text-xs font-semibold ${bad ? "text-red-700" : "text-amber-700"}`}>{c.level}</span>}
                            <span className="ml-auto font-mono text-xs tabular text-slate-400">{secs(c.at)}</span>
                        </div>
                        <p className="font-mono text-xs text-slate-800 [overflow-wrap:anywhere]">{c.text}</p>
                    </li>
                );
            })}
            <li className="relative">
                <span className="absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white">
                    <Zap className="h-3 w-3" />
                </span>
                <div className="flex items-baseline gap-2 text-sm">
                    <span className="text-xs font-semibold uppercase tracking-wide text-red-700">Error</span>
                    <span className="ml-auto font-mono text-xs text-slate-400">0 s</span>
                </div>
                <p className="font-mono text-xs text-slate-900 [overflow-wrap:anywhere]">{event.message}</p>
            </li>
        </ol>
    );
}

function TagList({ title, rows, total }) {
    return (
        <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
            <ul className="mt-2 space-y-2">
                {rows.map(r => (
                    <li key={r.key}>
                        <div className="flex justify-between gap-2 text-sm">
                            <span className={`truncate ${title === "Page" || title === "Release" ? "font-mono text-xs" : ""}`}>{title === "Release" && r.key !== "Unknown" ? `v${r.key}` : r.key}</span>
                            <span className="tabular text-slate-500">{Math.round((r.n / Math.max(1, total)) * 100)}%</span>
                        </div>
                        <ShareBar value={r.n / Math.max(1, total)} color={INK.bar} />
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default function IssueDetail() {
    const { site } = useOutletContext();
    const { issueId } = useParams();
    const { search } = useFilters();
    const { data, error, loading, setData, reload } = useApi(`/issues/${issueId}?tz=${encodeURIComponent(TZ)}`);
    const [eventId, setEventId] = useState(null);
    const [event, setEvent] = useState(null);
    const [busy, setBusy] = useState("");
    const [actionError, setActionError] = useState("");

    const selected = eventId || data?.events[0]?._id;
    useEffect(() => {
        if (!selected) return;
        let live = true;
        setEvent(null);
        api(`/issues/${issueId}/events/${selected}`)
            .then(d => live && setEvent(d.event))
            .catch(() => live && setEvent(false));
        return () => {
            live = false;
        };
    }, [issueId, selected]);

    if (loading && !data) return <PageLoader />;
    if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
    const { issue } = data;

    const setStatus = async status => {
        setBusy(status);
        setActionError("");
        try {
            const res = await api(`/issues/${issue._id}`, { method: "PATCH", body: { status } });
            setData({ ...data, issue: { ...issue, ...res.issue } });
        } catch (err) {
            setActionError(err.message);
        } finally {
            setBusy("");
        }
    };

    const actions =
        issue.status === "open"
            ? [
                  ["resolved", "Resolve", CircleCheck],
                  ["ignored", "Ignore", EyeOff]
              ]
            : [["open", "Reopen", RotateCcw]];

    return (
        <div className="space-y-6">
            <Link to={`/sites/${site.id}/issues${search ? "?" + search : ""}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
                <ArrowLeft className="h-4 w-4" /> All issues
            </Link>

            <div className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <h1 className="text-lg leading-snug">
                            <IssueTitle issue={issue} />
                        </h1>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                            {issue.file && (
                                <code className="font-mono text-xs">
                                    {issue.fn} · {issue.file}
                                </code>
                            )}
                            <IssueBadges issue={issue} />
                            {issue.status === "ignored" && <span className="text-xs font-semibold text-slate-600">Ignored</span>}
                        </p>
                    </div>
                    <div className="flex gap-2">
                        {actions.map(([status, label, Icon]) => (
                            <button key={status} className="btn-secondary" disabled={!data.canEdit || Boolean(busy)} onClick={() => setStatus(status)} title={data.canEdit ? undefined : "The demo is read-only"}>
                                {busy === status ? <Spinner className="h-4 w-4" /> : <Icon className="h-4 w-4" />} {label}
                            </button>
                        ))}
                    </div>
                </div>
                <ErrorBox className="mt-3">{actionError}</ErrorBox>
                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">
                    <div>
                        <dt className="text-slate-500">Events (30 days)</dt>
                        <dd className="mt-0.5 text-xl font-semibold tabular">{fmtInt(data.total.n)}</dd>
                    </div>
                    <div>
                        <dt className="text-slate-500">Visitors affected</dt>
                        <dd className="mt-0.5 text-xl font-semibold tabular">{fmtInt(data.total.users)}</dd>
                    </div>
                    <div>
                        <dt className="text-slate-500">First seen</dt>
                        <dd className="mt-0.5 font-medium">{timeAgo(issue.firstSeen)}</dd>
                        {issue.firstRelease && <dd className="font-mono text-xs text-slate-500">v{issue.firstRelease}</dd>}
                    </div>
                    <div>
                        <dt className="text-slate-500">Last seen</dt>
                        <dd className="mt-0.5 font-medium">{timeAgo(issue.lastSeen)}</dd>
                        {issue.lastRelease && <dd className="font-mono text-xs text-slate-500">v{issue.lastRelease}</dd>}
                    </div>
                </dl>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
                <div className="min-w-0 space-y-6">
                    <AiExplain siteId={site.id} params={{ kind: "issue", issueId: issue._id }} title="Why does this error happen?" canRefresh={data.canEdit} />
                    <Card title="Events per day" subtitle="Last 30 days">
                        <DailyBars days={data.daily} />
                    </Card>
                    <Card
                        title="Event details"
                        subtitle={event ? `${fmtDateTime(event.ts)} · ${event.browser} on ${event.os} · ${event.device} · ${event.path}${event.release ? ` · v${event.release}` : ""}` : "Loading…"}
                        actions={
                            data.events.length > 1 && (
                                <select aria-label="Choose an event" className="input w-auto py-1 text-xs" value={selected} onChange={e => setEventId(e.target.value)}>
                                    {data.events.map((e, i) => (
                                        <option key={e._id} value={e._id}>
                                            {i === 0 ? "Latest · " : ""}
                                            {fmtDateTime(e.ts)} · {e.browser}
                                        </option>
                                    ))}
                                </select>
                            )
                        }
                    >
                        {event === null ? (
                            <Skeleton className="h-64" />
                        ) : event === false ? (
                            <ErrorBox>Couldn’t load this event.</ErrorBox>
                        ) : (
                            <div className="grid gap-8 xl:grid-cols-2">
                                <div className="min-w-0">
                                    <h3 className="mb-3 text-sm font-semibold">What happened before</h3>
                                    <Breadcrumbs event={event} />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-sm font-semibold">Stack trace</h3>
                                    <Stack stack={event.stack || issue.stack} />
                                </div>
                            </div>
                        )}
                    </Card>
                </div>
                <Card title="Where it happens" subtitle="Share of events, 30 days">
                    <div className="space-y-6">
                        {[
                            ["Browser", "browser"],
                            ["OS", "os"],
                            ["Device", "device"],
                            ["Page", "path"],
                            ["Release", "release"]
                        ].map(([title, key]) => (
                            <TagList key={key} title={title} rows={data.tags[key]} total={data.total.n} />
                        ))}
                    </div>
                </Card>
            </div>
        </div>
    );
}
