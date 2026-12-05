// "Explain with AI": Claude reads the numbers behind a metric, an error or a
// release comparison and suggests fixes. Saved answers load instantly; a new
// one takes a few seconds.
import { useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { api } from "../api.js";
import { timeAgo, useApi, useMeta } from "../lib.js";
import { CopyButton, ErrorBox, Skeleton, Spinner } from "./ui.jsx";

const CONFIDENCE = {
    high: "High confidence",
    medium: "Medium confidence",
    low: "Low confidence: check this first"
};
const EFFORT = { small: "Quick fix", medium: "Some work", large: "Bigger change" };

function Result({ insight }) {
    return (
        <div className="space-y-4">
            <div>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p className="text-[15px] font-semibold text-slate-900">{insight.headline}</p>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{CONFIDENCE[insight.confidence]}</span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{insight.cause}</p>
            </div>
            {insight.evidence?.length > 0 && (
                <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">What points to it</h3>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700 marker:text-slate-400">
                        {insight.evidence.map((e, i) => (
                            <li key={i}>{e}</li>
                        ))}
                    </ul>
                </div>
            )}
            <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">What to do</h3>
                <ol className="mt-2 space-y-3">
                    {insight.fixes.map((f, i) => (
                        <li key={i} className="flex gap-3">
                            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span>
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900">
                                    {f.title} <span className="ml-1 whitespace-nowrap text-xs font-medium text-slate-500">· {EFFORT[f.effort]}</span>
                                </p>
                                <p className="mt-0.5 text-sm text-slate-700">{f.detail}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            </div>
            {insight.code && (
                <div className="relative">
                    <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 pr-24 text-xs leading-relaxed text-slate-100 dark:bg-black dark:text-slate-800">{insight.code}</pre>
                    <CopyButton text={insight.code} className="absolute right-2 top-2" />
                </div>
            )}
        </div>
    );
}

// params: what to explain, e.g. { kind: "metric", metric: "LCP", range: "7d" }
export default function AiExplain({ siteId, params, title, canRefresh = false, className = "" }) {
    const meta = useMeta();
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
    const cached = useApi(`/sites/${siteId}/explain?${qs}`);
    const [state, setState] = useState({ for: "", insight: null, busy: false, error: "" });
    // A new question (other metric, range, issue…) clears the last answer.
    const mine = state.for === qs ? state : { insight: null, busy: false, error: "" };
    const insight = mine.insight || cached.data?.insight;

    const ask = async refresh => {
        setState({ for: qs, insight: null, busy: true, error: "" });
        try {
            const res = await api(`/sites/${siteId}/explain`, { method: "POST", body: { ...params, refresh: refresh || undefined } });
            setState({ for: qs, insight: res.insight, busy: false, error: "" });
        } catch (err) {
            setState({ for: qs, insight: null, busy: false, error: err.message });
        }
    };

    return (
        <section className={`card overflow-hidden ${className}`} aria-labelledby={`ai-${qs}`}>
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-brand-50 to-surface px-5 py-4">
                <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-brand-600 text-surface">
                        <Sparkles className="h-4 w-4" />
                    </span>
                    <div>
                        <h2 id={`ai-${qs}`} className="text-[15px] font-semibold text-slate-900">
                            {title}
                        </h2>
                        <p className="text-sm text-slate-600">Claude reads the data behind this view and suggests what to fix.</p>
                    </div>
                </div>
                {!insight && !mine.busy && meta && (
                    <button className="btn-brand" onClick={() => ask(false)} disabled={!meta.ai || cached.loading}>
                        <Sparkles className="h-4 w-4" /> Explain with AI
                    </button>
                )}
            </header>
            <div className="px-5 py-4">
                {cached.loading && !insight ? (
                    <Skeleton className="h-6 w-2/3" />
                ) : mine.busy ? (
                    <div className="space-y-3" role="status">
                        <p className="flex items-center gap-2 text-sm text-slate-600">
                            <Spinner className="h-4 w-4 text-brand-600" /> Claude is reading the numbers… this takes 5–20 seconds.
                        </p>
                        <Skeleton className="h-4 w-11/12" />
                        <Skeleton className="h-4 w-4/5" />
                        <Skeleton className="h-4 w-3/5" />
                    </div>
                ) : insight ? (
                    <>
                        <Result insight={insight} />
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                            <span>Written by Claude {timeAgo(insight.createdAt)}. AI can be wrong, so check before you ship a fix.</span>
                            {canRefresh && meta?.ai && (
                                <button className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900" onClick={() => ask(true)}>
                                    <RefreshCw className="h-3.5 w-3.5" /> Ask again
                                </button>
                            )}
                        </div>
                    </>
                ) : meta && !meta.ai ? (
                    <p className="text-sm text-slate-500">AI explanations aren’t switched on for this server yet.</p>
                ) : (
                    <p className="text-sm text-slate-500">Not explained yet. It uses the same numbers you see on this page.</p>
                )}
                <ErrorBox className="mt-3" onRetry={mine.error ? () => ask(false) : undefined}>
                    {mine.error}
                </ErrorBox>
            </div>
        </section>
    );
}
