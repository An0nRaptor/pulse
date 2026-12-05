import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FlaskConical, Globe, Plus } from "lucide-react";
import { api } from "../api.js";
import { fmtInt, useApi } from "../lib.js";
import { EmptyState, ErrorBox, Modal, PageLoader, Spinner } from "../components/ui.jsx";

function SiteCard({ site }) {
    return (
        <Link to={`/sites/${site.id}`} className="card group flex flex-col p-5 transition hover:border-slate-300 hover:shadow-md">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="truncate font-semibold text-slate-900 group-hover:underline">{site.name}</h2>
                    <p className="mt-0.5 truncate text-sm text-slate-500">{site.domains.join(", ")}</p>
                </div>
                {site.simulated ? (
                    <span className="inline-flex flex-none items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                        <FlaskConical className="h-3 w-3" /> Simulated
                    </span>
                ) : (
                    site.public && (
                        <span className="inline-flex flex-none items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            <Globe className="h-3 w-3" /> Public
                        </span>
                    )
                )}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div>
                    <dt className="text-slate-500">Visits, 24 h</dt>
                    <dd className="text-lg font-semibold tabular">{fmtInt(site.last24h.sessions)}</dd>
                </div>
                <div>
                    <dt className="text-slate-500">Page views, 24 h</dt>
                    <dd className="text-lg font-semibold tabular">{fmtInt(site.last24h.views)}</dd>
                </div>
            </dl>
        </Link>
    );
}

function AddSite({ open, onClose }) {
    const navigate = useNavigate();
    const [name, setName] = useState("");
    const [domains, setDomains] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const submit = async e => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            const { site } = await api("/sites", { method: "POST", body: { name, domains } });
            navigate(`/sites/${site.id}/settings`, { state: { justCreated: true } });
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };
    return (
        <Modal open={open} onClose={onClose} title="Add a site">
            <form onSubmit={submit} className="space-y-4">
                <label className="block">
                    <span className="label">Name</span>
                    <input className="input" required maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="My portfolio" />
                </label>
                <label className="block">
                    <span className="label">Domain</span>
                    <input className="input" required value={domains} onChange={e => setDomains(e.target.value)} placeholder="example.com" />
                    <span className="hint block">Only pages on these domains (and their subdomains) can send data. Separate several with commas; add localhost to test locally.</span>
                </label>
                <ErrorBox>{error}</ErrorBox>
                <div className="flex justify-end gap-2">
                    <button type="button" className="btn-ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn-primary min-w-[110px]" disabled={busy}>
                        {busy ? <Spinner className="h-4 w-4" /> : "Add site"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

export default function Sites() {
    const { data, error, loading, reload } = useApi("/sites");
    const [adding, setAdding] = useState(false);
    if (loading && !data) return <PageLoader />;
    return (
        <div className="page py-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">Your sites</h1>
                    <p className="mt-1 text-slate-500">Real-user performance and errors for every site you add.</p>
                </div>
                <button className="btn-brand" onClick={() => setAdding(true)}>
                    <Plus className="h-4 w-4" /> Add site
                </button>
            </div>
            <ErrorBox className="mt-6" onRetry={reload}>
                {error}
            </ErrorBox>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data?.sites.map(s => (
                    <SiteCard key={s.id} site={s} />
                ))}
            </div>
            {data && !data.sites.length && (
                <EmptyState className="mt-2 bg-surface" icon={Globe} title="Add your first site" action={<button className="btn-brand" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add site</button>}>
                    You’ll get a one-line script tag. Paste it into your site’s HTML and data shows up within a minute.
                </EmptyState>
            )}
            {data?.demo && (
                <section className="mt-10">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Demo</h2>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <SiteCard site={data.demo} />
                    </div>
                </section>
            )}
            <AddSite open={adding} onClose={() => setAdding(false)} />
        </div>
    );
}
