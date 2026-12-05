// What fired: budget breaches and recoveries, new errors, and fixed errors
// that came back.
import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Bell, BellRing, Bug, CircleCheck, RotateCcw, TriangleAlert } from "lucide-react";
import { fmtDateTime, timeAgo, useApi } from "../lib.js";
import { EmptyState, ErrorBox, PageLoader, Segmented } from "../components/ui.jsx";

const KIND = {
    budget: { Icon: TriangleAlert, cls: "text-red-700", label: "Over budget" },
    recovered: { Icon: CircleCheck, cls: "text-success", label: "Back within budget" },
    new_issue: { Icon: Bug, cls: "text-amber-700", label: "New error" },
    regression: { Icon: RotateCcw, cls: "text-red-700", label: "Error came back" },
    test: { Icon: Bell, cls: "text-brand-700", label: "Test" }
};
const GROUPS = { all: null, perf: ["budget", "recovered"], errors: ["new_issue", "regression"] };
const DELIVERY = { sent: ["Sent", "text-success"], failed: ["Not delivered", "text-red-700"], not_sent: ["Not sent (no webhook)", "text-slate-500"] };

export default function Alerts() {
    const { site } = useOutletContext();
    const { data, error, loading, reload } = useApi(`/sites/${site.id}/alerts`);
    const [group, setGroup] = useState("all");

    if (loading && !data) return <PageLoader />;
    if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
    const alerts = data.alerts.filter(a => !GROUPS[group] || GROUPS[group].includes(a.kind));

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-slate-600">
                    Pulse alerts when a Core Web Vital goes over its budget (and when it recovers), when a new kind of error appears, and when a resolved error comes back.{" "}
                    {site.isOwner ? (
                        <Link to={`/sites/${site.id}/settings#alerts`} className="font-semibold text-brand-700 underline">
                            Send them to Discord or Slack
                        </Link>
                    ) : site.simulated ? (
                        "On a real site they go to Discord or Slack."
                    ) : null}
                </p>
                <Segmented
                    size="sm"
                    label="Show"
                    options={[
                        ["all", "All"],
                        ["perf", "Performance"],
                        ["errors", "Errors"]
                    ]}
                    value={group}
                    onChange={setGroup}
                />
            </div>
            {alerts.length === 0 ? (
                <EmptyState icon={BellRing} title="No alerts yet">
                    {group === "all" ? "Nothing has fired in the last 62 days." : "None of this kind in the last 62 days."}
                </EmptyState>
            ) : (
                <ol className="card divide-y divide-slate-100">
                    {alerts.map(a => {
                        const k = KIND[a.kind];
                        return (
                            <li key={a._id} className="flex gap-3 px-5 py-3.5">
                                <k.Icon className={`mt-0.5 h-5 w-5 flex-none ${k.cls}`} aria-hidden="true" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                        <p className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
                                            <span className="sr-only">{k.label}: </span>
                                            {a.title}
                                        </p>
                                        <time dateTime={a.ts} title={fmtDateTime(a.ts)} className="whitespace-nowrap text-xs text-slate-500">
                                            {timeAgo(a.ts)}
                                        </time>
                                    </div>
                                    {a.text && <p className="mt-0.5 text-sm text-slate-600">{a.text}</p>}
                                    <div className="mt-1 flex flex-wrap gap-x-4 text-xs">
                                        <span className={`font-medium ${k.cls}`}>{k.label}</span>
                                        {a.link && (
                                            <Link to={a.link} className="font-medium text-slate-700 underline hover:text-slate-900">
                                                {a.kind === "budget" || a.kind === "recovered" ? "See the chart" : "Open the error"}
                                            </Link>
                                        )}
                                        {a.delivery && <span className={DELIVERY[a.delivery][1]}>{DELIVERY[a.delivery][0]}{a.deliveryError ? `: ${a.deliveryError}` : ""}</span>}
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}
