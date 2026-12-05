import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bug, Code2, Gauge, Layers, Rocket, ShieldCheck, Target } from "lucide-react";
import { api } from "../api.js";
import { demoSite } from "../demo.js";
import { fmtMetric, METRICS, rate } from "../lib.js";
import { RatingBadge, Skeleton } from "../components/ui.jsx";
import { DistributionBar } from "../charts/small.jsx";
import Snippet from "../components/Snippet.jsx";

const FEATURES = [
    [Gauge, "Core Web Vitals, explained", "LCP, INP and CLS at the 75th percentile, with the element behind each one and which part of loading is slow."],
    [Rocket, "Tied to your deploys", "Tag the snippet with a release and every chart marks deploys, so you can see which one made things slower."],
    [Bug, "Errors with context", "JavaScript errors grouped by cause, with the clicks, requests and console messages that came before, and alerts when a fixed bug comes back."],
    [Layers, "Slice it any way", "Filter by page, device, browser, country or network to find who's having the worst time."],
    [Target, "Performance budgets", "Set a target per metric and see at a glance what's over budget."],
    [ShieldCheck, "Light and private", "7 kB, loads after your page, sends with sendBeacon. No cookies, no IP addresses, no query strings."]
];

function LivePreview() {
    const [state, setState] = useState(null);
    useEffect(() => {
        let live = true;
        demoSite()
            .then(demo => demo && api(`/sites/${demo.id}/summary?range=7d`).then(s => live && setState({ demo, s })))
            .catch(() => live && setState(false));
        return () => {
            live = false;
        };
    }, []);
    if (state === false) return null;
    return (
        <div className="card p-5 shadow-xl shadow-brand-900/5">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-semibold text-slate-900">Demo store · last 7 days</p>
                    <p className="text-xs text-slate-500">Live numbers from the demo dashboard (simulated visitors)</p>
                </div>
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> Live
                </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {["LCP", "INP", "CLS"].map(k =>
                    state ? (
                        <div key={k} className="rounded-lg border border-slate-200 p-3">
                            <p className="text-xs text-slate-500">{METRICS[k].short}</p>
                            <p className="mt-0.5 flex items-baseline justify-between gap-2">
                                <span className="text-sm font-semibold">{k}</span>
                                <span className="text-xl font-semibold tabular">{fmtMetric(k, state.s.metrics[k].p75)}</span>
                            </p>
                            <RatingBadge rating={rate(k, state.s.metrics[k].p75)} short className="mt-1" />
                            <div className="mt-3">
                                <DistributionBar dist={state.s.metrics[k].dist} labels={false} />
                            </div>
                        </div>
                    ) : (
                        <Skeleton key={k} className="h-[118px]" />
                    )
                )}
            </div>
            {state && (
                <Link to={`/sites/${state.demo.id}`} className="mt-4 flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">
                    Open the full dashboard <ArrowRight className="h-4 w-4" />
                </Link>
            )}
        </div>
    );
}

export default function Landing() {
    const [demoId, setDemoId] = useState(null);
    useEffect(() => {
        demoSite().then(d => setDemoId(d?.id || null));
    }, []);
    return (
        <div>
            <section className="border-b border-slate-200 bg-gradient-to-b from-white to-brand-50/40">
                <div className="page grid items-center gap-10 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
                    <div>
                        <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Real-user monitoring</p>
                        <h1 className="mt-3 text-4xl font-bold leading-tight sm:text-5xl">How fast is your site for the people actually using it?</h1>
                        <p className="mt-5 max-w-xl text-lg text-slate-600">Pulse measures Core Web Vitals and JavaScript errors in your visitors’ browsers, then shows you which page, element and deploy is to blame.</p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            {demoId && (
                                <Link to={`/sites/${demoId}`} className="btn-brand px-5 py-2.5 text-base">
                                    Explore the live demo <ArrowRight className="h-4 w-4" />
                                </Link>
                            )}
                            <Link to="/register" className="btn-secondary px-5 py-2.5 text-base">
                                Add your site
                            </Link>
                        </div>
                        <p className="mt-4 text-sm text-slate-500">Free. One script tag. No cookies.</p>
                    </div>
                    <LivePreview />
                </div>
            </section>

            <section className="page py-16">
                <h2 className="text-2xl font-semibold">Find the slow part, not just the slow page</h2>
                <p className="mt-2 max-w-2xl text-slate-600">Lab tests like Lighthouse run on one fast machine. Pulse shows what real phones on real networks get, and why.</p>
                <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {FEATURES.map(([Icon, title, text]) => (
                        <div key={title} className="card p-5">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                                <Icon className="h-5 w-5" />
                            </span>
                            <h3 className="mt-4 font-semibold">{title}</h3>
                            <p className="mt-1.5 text-sm text-slate-600">{text}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="border-y border-slate-200 bg-surface">
                <div className="page grid gap-10 py-16 lg:grid-cols-2">
                    <div>
                        <h2 className="flex items-center gap-2 text-2xl font-semibold">
                            <Code2 className="h-6 w-6 text-brand-700" /> One line to install
                        </h2>
                        <p className="mt-2 text-slate-600">Add the tag to your HTML. Data appears in the dashboard within seconds of the first visit.</p>
                        <div className="mt-6">
                            <Snippet code={`<script defer src="${location.origin}/pulse.js"\n        data-key="pk_your_site_key"\n        data-release="1.4.0"></script>`} label="Copy" />
                        </div>
                    </div>
                    <ol className="space-y-5">
                        {[
                            ["Measure", "The SDK uses Google’s web-vitals library for LCP, INP, CLS, FCP and TTFB with attribution, and records errors along with the clicks, requests and console messages before them."],
                            ["Send", "Events are batched and sent with sendBeacon when the page is hidden, so nothing slows the page or gets lost when a tab closes."],
                            ["Aggregate", "A serverless API stores raw events in MongoDB and computes 75th percentiles on demand, sliced by page, device, browser, country and release."]
                        ].map(([title, text], i) => (
                            <li key={title} className="flex gap-4">
                                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-surface">{i + 1}</span>
                                <div>
                                    <h3 className="font-semibold">{title}</h3>
                                    <p className="mt-1 text-sm text-slate-600">{text}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>
        </div>
    );
}
