import { useEffect, useId, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AlertCircle, Check, CircleCheck, Copy, Loader2, OctagonX, TriangleAlert, X } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { RATING } from "../lib.js";

export function Spinner({ className = "h-5 w-5" }) {
    return <Loader2 className={`animate-spin ${className}`} aria-hidden="true" />;
}

export function PageLoader() {
    return (
        <div className="flex min-h-[40vh] items-center justify-center text-slate-400" role="status">
            <Spinner className="h-7 w-7" />
            <span className="sr-only">Loading…</span>
        </div>
    );
}

export function ErrorBox({ children, className = "", onRetry }) {
    if (!children) return null;
    return (
        <div role="alert" className={`flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ${className}`}>
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
            <span className="flex-1">{children}</span>
            {onRetry && (
                <button onClick={() => onRetry()} className="font-semibold underline">
                    Try again
                </button>
            )}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, children, action, className = "" }) {
    return (
        <div className={`flex flex-col items-center rounded-2xl border border-dashed border-slate-300 px-6 py-12 text-center ${className}`}>
            {Icon && (
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                    <Icon className="h-5 w-5" />
                </span>
            )}
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}

// Sends logged-out visitors to /login and brings them back afterwards.
export function RequireAuth({ children }) {
    const { user, ready } = useAuth();
    const location = useLocation();
    if (!ready) return <PageLoader />;
    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
    return children;
}

// A rating is never colour alone: icon + label.
const RATING_ICON = { good: CircleCheck, ni: TriangleAlert, poor: OctagonX };

export function RatingIcon({ rating, className = "h-4 w-4" }) {
    if (!rating) return null;
    const Icon = RATING_ICON[rating];
    return <Icon className={`flex-none ${className}`} style={{ color: RATING[rating].color }} aria-hidden="true" />;
}

export function RatingBadge({ rating, short = false, className = "" }) {
    if (!rating) return <span className={`text-xs text-slate-400 ${className}`}>No data</span>;
    return (
        <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-700 ${className}`}>
            <RatingIcon rating={rating} className="h-3.5 w-3.5" />
            {short && RATING[rating].short ? RATING[rating].short : RATING[rating].label}
        </span>
    );
}

// A row of mutually exclusive options (range, device, chart/table).
export function Segmented({ options, value, onChange, label, size = "md" }) {
    const pad = size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm";
    return (
        <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-0.5">
            {options.map(([v, text]) => (
                <button
                    key={v}
                    role="radio"
                    aria-checked={value === v}
                    onClick={() => onChange(v)}
                    className={`rounded-md font-medium transition ${pad} ${value === v ? "bg-surface text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                >
                    {text}
                </button>
            ))}
        </div>
    );
}

export function Card({ title, subtitle, actions, children, className = "", bodyClass = "p-5" }) {
    return (
        <section className={`card ${className}`}>
            {(title || actions) && (
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div>
                        {title && <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>}
                        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                </header>
            )}
            <div className={bodyClass}>{children}</div>
        </section>
    );
}

export function Skeleton({ className = "" }) {
    return <div className={`animate-pulse rounded-lg bg-slate-100 ${className}`} />;
}

export function CopyButton({ text, label = "Copy", className = "" }) {
    const [done, setDone] = useState(false);
    useEffect(() => {
        if (!done) return;
        const t = setTimeout(() => setDone(false), 1800);
        return () => clearTimeout(t);
    }, [done]);
    return (
        <button
            type="button"
            className={`btn-secondary px-3 py-1.5 text-xs ${className}`}
            onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true))}
        >
            {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {done ? "Copied" : label}
        </button>
    );
}

// Accessible dialog: focus moves in, Escape closes, focus returns afterwards.
export function Modal({ open, onClose, title, children, wide = false }) {
    const titleId = useId();
    const ref = useRef(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        if (!open) return;
        const before = document.activeElement;
        const el = ref.current;
        el?.querySelector("input,select,textarea,button:not([data-close])")?.focus();
        const onKey = e => {
            if (e.key === "Escape") closeRef.current();
            if (e.key === "Tab" && el) {
                const items = [...el.querySelectorAll("a[href],button:not([disabled]),input,select,textarea")];
                if (!items.length) return;
                const [first, last] = [items[0], items[items.length - 1]];
                if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
                else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
            }
        };
        document.addEventListener("keydown", onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
            before?.focus?.();
        };
    }, [open]);
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`animate-pop max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
                <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                    <h2 id={titleId} className="text-base font-semibold">
                        {title}
                    </h2>
                    <button data-close onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </header>
                <div className="p-5">{children}</div>
            </div>
        </div>
    );
}
