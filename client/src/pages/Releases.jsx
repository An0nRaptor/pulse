// Two deploys side by side: what got slower or faster, and which errors
// arrived or went away.
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { ArrowRight, Minus, Rocket, TrendingDown, TrendingUp } from "lucide-react";
import { fmtDay, fmtInt, fmtMetric, fmtPct, METRICS, rate, useApi } from "../lib.js";
import { Card, EmptyState, ErrorBox, PageLoader, RatingIcon, Skeleton } from "../components/ui.jsx";
import AiExplain from "../components/AiExplain.jsx";

const VERDICT = {
    worse: { Icon: TrendingUp, cls: "text-red-700", word: "slower" },
    better: { Icon: TrendingDown, cls: "text-success", word: "faster" },
    same: { Icon: Minus, cls: "text-slate-500", word: "" },
    unknown: { Icon: Minus, cls: "text-slate-400", word: "" }
};

function Change({ metric, verdict, change }) {
    const v = VERDICT[verdict];
    let text = verdict === "same" ? "No real change" : verdict === "unknown" ? "Too few samples" : `${Math.abs(Math.round((change || 0) * 100))}% ${metric === "CLS" ? (verdict === "worse" ? "more shifting" : "less shifting") : v.word}`;
    return (
        <span className={`inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium ${v.cls}`}>
            <v.Icon className="h-4 w-4" aria-hidden="true" /> {text}
        </span>
    );
}

function Value({ metric, v }) {
    return (
        <span className="inline-flex items-center justify-end gap-1 tabular">
            {v != null && <RatingIcon rating={rate(metric, v)} className="h-3.5 w-3.5" />}
            {fmtMetric(metric, v)}
        </span>
    );
}

function Summary({ data }) {
    const { a, b, summary } = data;
    const parts = [];
    for (const m of summary.worse) {
        const row = data.metrics.find(x => x.metric === m);
        parts.push(`${m} got ${Math.abs(Math.round(row.change * 100))}% worse`);
    }
    for (const m of summary.better) {
        const row = data.metrics.find(x => x.metric === m);
        parts.push(`${m} improved ${Math.abs(Math.round(row.change * 100))}%`);
    }
    if (summary.slowerPages) parts.push(`${summary.slowerPages} ${summary.slowerPages === 1 ? "page is" : "pages are"} slower`);
    if (summary.newIssues) parts.push(`${summary.newIssues} new ${summary.newIssues === 1 ? "error" : "errors"}`);
    if (summary.goneIssues) parts.push(`${summary.goneIssues} ${summary.goneIssues === 1 ? "error" : "errors"} gone`);
    const bad = summary.worse.length || summary.newIssues;
    return (
        <div className={`rounded-xl px-5 py-4 ring-1 ${bad ? "bg-red-50 ring-red-200" : "bg-emerald-50 ring-emerald-200"}`}>
            <p className="text-sm font-semibold text-slate-900">
                v{b.release} vs v{a.release}: {parts.length ? parts.join(", ") + "." : "no meaningful change."}
            </p>
            <p className="mt-1 text-sm text-slate-600">
                {fmtInt(b.views)} page views in v{b.release} ({fmtPct(b.errorSessionRate, 1)} of visits hit an error) vs {fmtInt(a.views)} in v{a.release} ({fmtPct(a.errorSessionRate, 1)}).
            </p>
        </div>
    );
}

const STATE = { new: ["New in", "text-red-700"], both: ["In both", "text-slate-600"], gone: ["Gone in", "text-success"] };

export default function Releases() {
    const { site } = useOutletContext();
    const [params, setParams] = useSearchParams();
    const list = useApi(`/sites/${site.id}/releases`);
    const releases = list.data?.releases || [];
    const names = releases.map(r => r.release);
    const b = names.includes(params.get("b")) ? params.get("b") : names[0];
    const a = names.includes(params.get("a")) && params.get("a") !== b ? params.get("a") : names[names.indexOf(b) + 1] || names.find(n => n !== b);
    const cmp = useApi(a && b ? `/sites/${site.id}/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}` : null);
    const pick = (key, value) =>
        setParams(
            prev => {
                const next = new URLSearchParams(prev);
                next.set(key, value);
                return next;
            },
            { replace: true }
        );

    if (list.loading && !list.data) return <PageLoader />;
    if (list.error) return <ErrorBox onRetry={list.reload}>{list.error}</ErrorBox>;
    if (releases.length < 2)
        return (
            <EmptyState icon={Rocket} title="No releases to compare yet">
                Add <code className="font-mono text-xs">data-release</code> with your version or commit to the snippet. Once two releases have traffic, you can compare them here.
            </EmptyState>
        );

    const data = cmp.data;
    const select = (key, value, label) => (
        <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">{label}</span>
            <select className="input w-auto py-1.5 font-mono" value={value} onChange={e => pick(key, e.target.value)}>
                {releases.map(r => (
                    <option key={r.release} value={r.release} disabled={key === "a" ? r.release === b : r.release === a}>
                        v{r.release} · {fmtDay(r.first)}
                    </option>
                ))}
            </select>
        </label>
    );

    return (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_260px]">
            <div className="min-w-0 space-y-6">
                <div className="flex flex-wrap items-center gap-3">
                    {select("a", a, "Compare")}
                    <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {select("b", b, "with")}
                </div>
                {cmp.error && <ErrorBox onRetry={cmp.reload}>{cmp.error}</ErrorBox>}
                {!data ? (
                    <Skeleton className="h-96" />
                ) : (
                    <div className={`space-y-6 transition-opacity ${cmp.loading ? "opacity-50" : ""}`} aria-busy={cmp.loading}>
                        <Summary data={data} />

                        <Card title="Web Vitals" subtitle="75th percentile of all visits in each release" bodyClass="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-xs font-medium text-slate-500">
                                        <th className="px-5 py-2 font-medium">Metric</th>
                                        <th className="py-2 pr-5 text-right font-medium">v{data.a.release}</th>
                                        <th className="py-2 pr-5 text-right font-medium">v{data.b.release}</th>
                                        <th className="py-2 pr-5 font-medium">Change</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.metrics.map(m => (
                                        <tr key={m.metric}>
                                            <td className="px-5 py-2.5">
                                                <span className="font-semibold">{m.metric}</span> <span className="hidden text-slate-500 sm:inline">{METRICS[m.metric].short}</span>
                                            </td>
                                            <td className="py-2.5 pr-5 text-right">
                                                <Value metric={m.metric} v={m.a.p75} />
                                            </td>
                                            <td className="py-2.5 pr-5 text-right">
                                                <Value metric={m.metric} v={m.b.p75} />
                                            </td>
                                            <td className="py-2.5 pr-5">
                                                <Change metric={m.metric} verdict={m.verdict} change={m.change} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>

                        <AiExplain siteId={site.id} params={{ kind: "release", a: data.a.release, b: data.b.release }} title={`What changed in v${data.b.release}?`} canRefresh={site.isOwner} />

                        <Card title="Pages" subtitle={`Busiest pages in v${data.b.release}, p75 before → after`} bodyClass="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-xs font-medium text-slate-500">
                                        <th className="px-5 py-2 font-medium">Page</th>
                                        {["LCP", "INP", "CLS"].map(m => (
                                            <th key={m} className="py-2 pr-5 text-right font-medium">
                                                {m}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.pages.map(p => (
                                        <tr key={p.path}>
                                            <td className="max-w-[14rem] truncate px-5 py-2 font-mono text-xs">{p.path}</td>
                                            {["LCP", "INP", "CLS"].map(m => {
                                                const c = p[m];
                                                const v = VERDICT[c.verdict];
                                                return (
                                                    <td key={m} className="whitespace-nowrap py-2 pr-5 text-right tabular">
                                                        <span className="text-slate-500">{fmtMetric(m, c.a)}</span> → <span className={c.verdict === "worse" || c.verdict === "better" ? `font-semibold ${v.cls}` : ""}>{fmtMetric(m, c.b)}</span>
                                                        {(c.verdict === "worse" || c.verdict === "better") && <v.Icon className={`ml-1 inline h-3.5 w-3.5 ${v.cls}`} aria-label={c.verdict} />}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>

                        <Card title="Errors" subtitle="Per 1,000 page views, so releases with different traffic compare fairly">
                            {data.issues.length === 0 ? (
                                <p className="text-sm text-slate-500">No errors in either release.</p>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {data.issues.map(i => (
                                        <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                                            <span className={`w-24 flex-none text-xs font-semibold ${STATE[i.state][1]}`}>
                                                {STATE[i.state][0]}
                                                {i.state !== "both" ? ` v${data.b.release}` : ""}
                                            </span>
                                            <Link to={`/sites/${site.id}/issues/${i.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                                                <span className="font-semibold">{i.type}</span>: {i.message}
                                            </Link>
                                            <span className="whitespace-nowrap text-xs tabular text-slate-500">
                                                {i.aRate.toFixed(1)} → <b className="text-slate-800">{i.bRate.toFixed(1)}</b>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>
                )}
            </div>

            <Card title="Releases" subtitle="Newest first. Pick one to compare it with the one before." bodyClass="p-2">
                <ul>
                    {releases.map((r, i) => {
                        const prev = releases[i + 1];
                        const active = r.release === b;
                        return (
                            <li key={r.release}>
                                <button
                                    disabled={!prev}
                                    onClick={() => setParams(p => {
                                        const next = new URLSearchParams(p);
                                        next.set("b", r.release);
                                        next.set("a", prev.release);
                                        return next;
                                    }, { replace: true })}
                                    className={`flex w-full items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${active ? "bg-brand-50 text-brand-800" : "hover:bg-slate-100"} disabled:cursor-default disabled:opacity-60`}
                                    aria-current={active || undefined}
                                >
                                    <span className="font-mono text-xs font-semibold">v{r.release}</span>
                                    <span className="text-xs text-slate-500">
                                        {fmtDay(r.first)} · {fmtInt(r.views)} views
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </Card>
        </div>
    );
}
