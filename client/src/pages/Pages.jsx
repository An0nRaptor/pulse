import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { fmtInt, fmtMetric, fmtPct, rate, useApi, useFilters } from "../lib.js";
import { Card, EmptyState, ErrorBox, RatingIcon, Skeleton } from "../components/ui.jsx";

const COLUMNS = [
    ["views", "Views"],
    ["LCP", "LCP"],
    ["INP", "INP"],
    ["CLS", "CLS"]
];

export default function Pages() {
    const { site } = useOutletContext();
    const { query, search: qs } = useFilters();
    const navigate = useNavigate();
    const { data, error, loading, reload } = useApi(`/sites/${site.id}/pages?${query()}`);
    const [sort, setSort] = useState(["views", "desc"]);
    const [filter, setFilter] = useState("");

    const rows = useMemo(() => {
        const list = (data?.pages || []).filter(p => p.path.toLowerCase().includes(filter.trim().toLowerCase()));
        const [key, dir] = sort;
        const val = p => (key === "views" ? p.views : (p[key]?.p75 ?? -1));
        return list.sort((a, b) => (dir === "desc" ? val(b) - val(a) : val(a) - val(b)));
    }, [data, sort, filter]);

    // Open the overview filtered to one page.
    const open = path => {
        const p = new URLSearchParams(qs);
        p.set("path", path);
        navigate(`/sites/${site.id}?${p}`);
    };

    const header = (key, label) => {
        const active = sort[0] === key;
        const Arrow = sort[1] === "desc" ? ArrowDown : ArrowUp;
        return (
            <th key={key} className="py-2 pr-5 text-right font-medium" aria-sort={active ? (sort[1] === "desc" ? "descending" : "ascending") : "none"}>
                <button onClick={() => setSort(([k, d]) => [key, k === key && d === "desc" ? "asc" : "desc"])} className={`inline-flex items-center gap-1 ${active ? "text-slate-900" : "hover:text-slate-800"}`}>
                    {label}
                    {active && <Arrow className="h-3.5 w-3.5" />}
                </button>
            </th>
        );
    };

    return (
        <Card
            title="Pages"
            subtitle="IDs in URLs are grouped (/place/:id), and query strings are dropped. Select a page to filter the overview."
            actions={
                <label className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                    <input className="input w-56 pl-8" placeholder="Filter pages" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter pages" />
                </label>
            }
            bodyClass="overflow-x-auto"
        >
            {error && <ErrorBox className="m-5" onRetry={reload}>{error}</ErrorBox>}
            {loading && !data ? (
                <Skeleton className="m-5 h-72" />
            ) : rows.length === 0 ? (
                <EmptyState className="m-5" title={filter ? "No matching pages" : "No page views yet"}>
                    {filter ? "Try a different filter." : "Pages show up here as soon as the snippet sends data."}
                </EmptyState>
            ) : (
                <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                        <tr>
                            <th className="px-5 py-2 font-medium">Page</th>
                            {COLUMNS.map(([k, l]) => header(k, l))}
                            <th className="py-2 pr-5 text-right font-medium">Poor LCP</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map(p => (
                            <tr key={p.path} className="cursor-pointer hover:bg-slate-50" onClick={() => open(p.path)}>
                                <td className="max-w-0 px-5 py-2.5">
                                    <button onClick={() => open(p.path)} className="block max-w-full truncate font-mono text-xs text-slate-800 hover:underline">
                                        {p.path}
                                    </button>
                                </td>
                                <td className="py-2.5 pr-5 text-right tabular">{fmtInt(p.views)}</td>
                                {["LCP", "INP", "CLS"].map(m => (
                                    <td key={m} className="whitespace-nowrap py-2.5 pr-5 text-right tabular">
                                        <span className="inline-flex items-center gap-1" title={p[m] ? `${fmtInt(p[m].n)} samples` : "No samples"}>
                                            {p[m] && <RatingIcon rating={rate(m, p[m].p75)} className="h-3.5 w-3.5" />}
                                            {fmtMetric(m, p[m]?.p75)}
                                        </span>
                                    </td>
                                ))}
                                <td className="py-2.5 pr-5 text-right tabular text-slate-600">{p.LCP ? fmtPct(p.LCP.poorShare) : "–"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </Card>
    );
}
