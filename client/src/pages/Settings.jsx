import { useState } from "react";
import { Navigate, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { BellRing, CircleCheck, KeyRound, Loader2, Send, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { fmtMetric, METRIC_KEYS, METRICS, snippetFor, timeAgo, useApi } from "../lib.js";
import { Card, ErrorBox, Modal, Segmented, Spinner } from "../components/ui.jsx";
import Snippet from "../components/Snippet.jsx";

function InstallStatus({ siteId }) {
    const { data } = useApi(`/sites/${siteId}/status`, { poll: 5000 });
    const last = data?.lastEvent;
    return last ? (
        <p className="flex items-center gap-2 text-sm text-slate-700">
            <CircleCheck className="h-4 w-4 text-success" /> Receiving data. Last page view {timeAgo(last.ts)} on <code className="font-mono text-xs">{last.path}</code> ({last.browser}).
        </p>
    ) : (
        <p className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> Waiting for the first page view… Open your site in another tab once the snippet is live.
        </p>
    );
}

function useSave(site, setSite) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(false);
    const save = async body => {
        setBusy(true);
        setError("");
        setSaved(false);
        try {
            const res = await api(`/sites/${site.id}`, { method: "PATCH", body });
            setSite(res.site);
            setSaved(true);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };
    return { busy, error, saved, save };
}

function General({ site, setSite }) {
    const [name, setName] = useState(site.name);
    const [domains, setDomains] = useState(site.domains.join(", "));
    const [isPublic, setPublic] = useState(site.public);
    const [sample, setSample] = useState(Math.round(site.sampleRate * 100));
    const { busy, error, saved, save } = useSave(site, setSite);
    return (
        <Card title="General">
            <form
                className="space-y-4"
                onSubmit={e => {
                    e.preventDefault();
                    save({ name, domains, public: isPublic, sampleRate: sample / 100 });
                }}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                        <span className="label">Name</span>
                        <input className="input" required value={name} onChange={e => setName(e.target.value)} />
                    </label>
                    <label className="block">
                        <span className="label">Allowed domains</span>
                        <input className="input" required value={domains} onChange={e => setDomains(e.target.value)} />
                        <span className="hint block">Comma-separated. Subdomains are included.</span>
                    </label>
                </div>
                <label className="block max-w-xs">
                    <span className="label">Sample rate: {sample}% of visits</span>
                    <input type="range" min="1" max="100" value={sample} onChange={e => setSample(Number(e.target.value))} className="w-full accent-brand-600" />
                    <span className="hint block">Lower it for busy sites. Visits are kept or dropped whole.</span>
                </label>
                <label className="flex items-start gap-3">
                    <input type="checkbox" checked={isPublic} onChange={e => setPublic(e.target.checked)} className="mt-1 h-4 w-4 accent-brand-600" />
                    <span>
                        <span className="text-sm font-medium">Public dashboard</span>
                        <span className="hint block">Anyone with the link can view (not change) this dashboard. Your site key stays hidden.</span>
                    </span>
                </label>
                <ErrorBox>{error}</ErrorBox>
                <div className="flex items-center gap-3">
                    <button className="btn-primary" disabled={busy}>
                        {busy ? <Spinner className="h-4 w-4" /> : "Save"}
                    </button>
                    {saved && <span className="text-sm text-success">Saved</span>}
                </div>
            </form>
        </Card>
    );
}

function Budgets({ site, setSite }) {
    const [values, setValues] = useState(() => Object.fromEntries(METRIC_KEYS.map(k => [k, site.budgets[k]])));
    const { busy, error, saved, save } = useSave(site, setSite);
    return (
        <Card title="Performance budgets" subtitle="Targets for the 75th percentile. The overview flags any metric over budget. Defaults are Google’s “good” thresholds.">
            <form
                onSubmit={e => {
                    e.preventDefault();
                    save({ budgets: values });
                }}
            >
                <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
                    {METRIC_KEYS.map(k => (
                        <label key={k} className="block">
                            <span className="label">
                                {k} <span className="font-normal text-slate-500">{k === "CLS" ? "" : "(ms)"}</span>
                            </span>
                            <input className="input tabular" type="number" min="0" step={k === "CLS" ? "0.01" : "50"} value={values[k]} onChange={e => setValues(v => ({ ...v, [k]: e.target.value }))} />
                            <span className="hint block">Good ≤ {fmtMetric(k, METRICS[k].good)}</span>
                        </label>
                    ))}
                </div>
                <ErrorBox className="mt-4">{error}</ErrorBox>
                <div className="mt-4 flex items-center gap-3">
                    <button className="btn-primary" disabled={busy}>
                        {busy ? <Spinner className="h-4 w-4" /> : "Save budgets"}
                    </button>
                    {saved && <span className="text-sm text-success">Saved</span>}
                </div>
            </form>
        </Card>
    );
}

function AlertSettings({ site, setSite }) {
    const a = site.alerts;
    const [webhook, setWebhook] = useState(a.webhook);
    const [kinds, setKinds] = useState({ onBudget: a.onBudget, onNewIssue: a.onNewIssue, onRegression: a.onRegression });
    const { busy, error, saved, save } = useSave(site, setSite);
    const [test, setTest] = useState({ busy: false, error: "", ok: false });
    const sendTest = async () => {
        setTest({ busy: true, error: "", ok: false });
        try {
            await api(`/sites/${site.id}/alerts/test`, { method: "POST" });
            setTest({ busy: false, error: "", ok: true });
        } catch (err) {
            setTest({ busy: false, error: err.message, ok: false });
        }
    };
    const options = [
        ["onBudget", "A Core Web Vital goes over budget, or recovers", "Checked every hour on the last 24 hours."],
        ["onNewIssue", "A new kind of error appears", "Once per error, the first time it’s seen."],
        ["onRegression", "A resolved error comes back", "When an error you marked resolved happens again."]
    ];
    return (
        <Card title="Alerts" subtitle="Get a message in Discord or Slack when something needs a look. Every alert is also listed on the Alerts tab.">
            <form
                id="alerts"
                className="space-y-4"
                onSubmit={e => {
                    e.preventDefault();
                    save({ alerts: { webhook, ...kinds } });
                }}
            >
                <label className="block">
                    <span className="label">Webhook URL</span>
                    <input className="input font-mono text-xs" value={webhook} onChange={e => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" spellCheck="false" />
                    <span className="hint block">
                        Discord: Server settings → Integrations → Webhooks → New webhook → Copy URL. Slack: add the “Incoming Webhooks” app to a channel. Leave empty to turn off.
                    </span>
                </label>
                <fieldset className="space-y-2.5">
                    <legend className="label">Alert me when</legend>
                    {options.map(([k, label, hint]) => (
                        <label key={k} className="flex items-start gap-2.5">
                            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={kinds[k]} onChange={e => setKinds(v => ({ ...v, [k]: e.target.checked }))} />
                            <span className="text-sm">
                                <span className="font-medium text-slate-800">{label}</span>
                                <span className="block text-xs text-slate-500">{hint}</span>
                            </span>
                        </label>
                    ))}
                </fieldset>
                <ErrorBox>{error || test.error}</ErrorBox>
                <div className="flex flex-wrap items-center gap-3">
                    <button className="btn-primary" disabled={busy}>
                        {busy ? <Spinner className="h-4 w-4" /> : "Save alerts"}
                    </button>
                    <button type="button" className="btn-secondary" onClick={sendTest} disabled={!a.webhook || test.busy || webhook !== a.webhook} title={!a.webhook || webhook !== a.webhook ? "Save the webhook URL first" : undefined}>
                        {test.busy ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />} Send a test alert
                    </button>
                    {saved && <span className="text-sm text-success">Saved</span>}
                    {test.ok && (
                        <span className="inline-flex items-center gap-1 text-sm text-success">
                            <BellRing className="h-4 w-4" /> Sent. Check your channel.
                        </span>
                    )}
                </div>
            </form>
        </Card>
    );
}

const BADGES = [
    ["cwv", "Core Web Vitals"],
    ["LCP", "LCP"],
    ["INP", "INP"],
    ["CLS", "CLS"]
];

function Badge({ site }) {
    const [metric, setMetric] = useState("cwv");
    const src = `${location.origin}/api/badge/${site.id}.svg?metric=${metric}`;
    const href = `${location.origin}/sites/${site.id}`;
    const label = BADGES.find(b => b[0] === metric)[1];
    return (
        <Card title="README badge" subtitle="Show your real-user speed in a GitHub README or on your site. It updates every hour from the last 7 days.">
            {!site.public ? (
                <p className="text-sm text-slate-600">Badges only work for public dashboards. Turn on “Public dashboard” under General first.</p>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-4">
                        <Segmented size="sm" label="Badge metric" options={BADGES} value={metric} onChange={setMetric} />
                        <a href={href} target="_blank" rel="noreferrer">
                            <img src={src} alt={`${label} badge`} height="20" />
                        </a>
                    </div>
                    <Snippet code={`[![${label}](${src})](${href})`} label="Copy Markdown" />
                    <Snippet code={`<a href="${href}"><img src="${src}" alt="${label}" height="20"></a>`} label="Copy HTML" />
                </div>
            )}
        </Card>
    );
}

function Danger({ site, setSite }) {
    const navigate = useNavigate();
    const [confirm, setConfirm] = useState(false);
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const rotate = async () => {
        setBusy("key");
        setError("");
        try {
            setSite((await api(`/sites/${site.id}/key`, { method: "POST" })).site);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy("");
        }
    };
    const remove = async () => {
        setBusy("delete");
        try {
            await api(`/sites/${site.id}`, { method: "DELETE" });
            navigate("/sites", { replace: true });
        } catch (err) {
            setError(err.message);
            setBusy("");
        }
    };
    return (
        <Card title="Danger zone">
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-600">New site key: the old snippet stops working immediately.</p>
                    <button className="btn-secondary" onClick={rotate} disabled={Boolean(busy)}>
                        {busy === "key" ? <Spinner className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />} Regenerate key
                    </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <p className="text-sm text-slate-600">Delete the site and all its data. This can’t be undone.</p>
                    <button className="btn-danger" onClick={() => setConfirm(true)}>
                        <Trash2 className="h-4 w-4" /> Delete site
                    </button>
                </div>
                <ErrorBox>{error}</ErrorBox>
            </div>
            <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this site?">
                <p className="text-sm text-slate-600">
                    All page views, Web Vitals and issues for <b>{site.name}</b> will be deleted. Type the site name to confirm.
                </p>
                <input className="input mt-4" value={typed} onChange={e => setTyped(e.target.value)} aria-label="Site name" />
                <div className="mt-5 flex justify-end gap-2">
                    <button className="btn-ghost" onClick={() => setConfirm(false)}>
                        Cancel
                    </button>
                    <button className="btn bg-red-600 text-white hover:bg-red-700" disabled={typed !== site.name || busy === "delete"} onClick={remove}>
                        {busy === "delete" ? <Spinner className="h-4 w-4" /> : "Delete site"}
                    </button>
                </div>
            </Modal>
        </Card>
    );
}

export default function Settings() {
    const { site, setSite } = useOutletContext();
    const { state } = useLocation();
    if (!site.isOwner) return <Navigate to={`/sites/${site.id}`} replace />;
    return (
        <div className="space-y-6">
            <Card title={state?.justCreated ? "Install Pulse on your site" : "Install"} subtitle="Paste this into the <head> of every page. It’s 7 kB gzipped, loads after your page (defer) and sets no cookies.">
                <Snippet code={snippetFor(site.key)} />
                <details className="mt-3 text-sm text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-800">Track releases (recommended)</summary>
                    <p className="mt-2">Add your version or commit to tie regressions to the deploy that caused them. On Netlify, for example, put the build’s commit in the tag:</p>
                    <div className="mt-2">
                        <Snippet code={snippetFor(site.key, "%COMMIT_REF%")} label="Copy" />
                    </div>
                    <p className="mt-2">
                        Report errors your app catches itself (React error boundaries) with <code className="font-mono text-xs">window.Pulse?.captureError(error)</code>.
                    </p>
                </details>
                <div className="mt-4 border-t border-slate-100 pt-4">
                    <InstallStatus siteId={site.id} />
                </div>
            </Card>
            <General site={site} setSite={setSite} />
            <Budgets site={site} setSite={setSite} />
            <AlertSettings site={site} setSite={setSite} />
            <Badge site={site} />
            <Danger site={site} setSite={setSite} />
        </div>
    );
}
