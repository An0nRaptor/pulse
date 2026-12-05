import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { ChevronDown, LogOut, Moon, Sun } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { useDemoId } from "../demo.js";
import { setTheme, useTheme } from "../theme.js";

function ThemeToggle() {
    const theme = useTheme();
    const next = theme === "dark" ? "light" : "dark";
    return (
        <button onClick={() => setTheme(next)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
            {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
    );
}

export function Logo({ className = "" }) {
    return (
        <Link to="/" className={`flex items-center gap-2 font-bold text-slate-900 ${className}`}>
            <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
                <rect width="32" height="32" rx="8" fill="#5a3bd0" />
                <path d="M5 17h5l3-7 5 13 3-6h6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-lg tracking-tight">Pulse</span>
        </Link>
    );
}

function UserMenu({ user, logout }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    const navigate = useNavigate();
    useEffect(() => {
        if (!open) return;
        const close = e => !ref.current?.contains(e.target) && setOpen(false);
        const esc = e => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", esc);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", esc);
        };
    }, [open]);
    return (
        <div ref={ref} className="relative">
            <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-surface">{user.name[0]?.toUpperCase()}</span>
                <span className="hidden text-sm font-medium sm:inline">{user.name}</span>
                <ChevronDown className="h-4 w-4 text-slate-500" />
            </button>
            {open && (
                <div className="animate-pop absolute right-0 top-11 z-40 w-56 rounded-xl border border-slate-200 bg-surface p-1.5 shadow-lg">
                    <p className="truncate px-3 py-2 text-xs text-slate-500">{user.email}</p>
                    <button
                        onClick={() => {
                            logout();
                            navigate("/");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100"
                    >
                        <LogOut className="h-4 w-4" /> Log out
                    </button>
                </div>
            )}
        </div>
    );
}

export default function Header() {
    const { user, logout, ready } = useAuth();
    const demoId = useDemoId();
    const link = ({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:text-slate-900"}`;
    return (
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-surface/90 backdrop-blur">
            <div className="page flex h-14 items-center gap-4">
                <Logo />
                <nav className="flex items-center gap-1">
                    {user && (
                        <NavLink to="/sites" end className={link}>
                            Sites
                        </NavLink>
                    )}
                    {demoId && (
                        <NavLink to={`/sites/${demoId}`} className={link}>
                            Live demo
                        </NavLink>
                    )}
                </nav>
                <div className="ml-auto flex items-center gap-1 sm:gap-2">
                    <ThemeToggle />
                    {ready && user && <UserMenu user={user} logout={logout} />}
                    {ready && !user && (
                        <>
                            <Link to="/login" className="btn-ghost">
                                Log in
                            </Link>
                            <Link to="/register" className="btn-primary hidden sm:inline-flex">
                                Add your site
                            </Link>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}
