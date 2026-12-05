import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Activity } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { useDemoId } from "../demo.js";
import { ErrorBox, Spinner } from "../components/ui.jsx";

export default function AuthPage({ mode }) {
    const isLogin = mode === "login";
    const { user, login, register } = useAuth();
    const demoId = useDemoId();
    const navigate = useNavigate();
    const location = useLocation();
    const from = location.state?.from || "/sites";

    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    if (user) return <Navigate to={from} replace />;

    const submit = async e => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
            await (isLogin ? login(email, password) : register(name, email, password));
            navigate(from, { replace: true });
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <div className="page flex min-h-[70vh] items-center justify-center py-12">
            <div className="w-full max-w-md">
                <h1 className="text-center text-2xl font-semibold">{isLogin ? "Welcome back" : "Start monitoring your site"}</h1>
                <p className="mt-2 text-center text-slate-500">{isLogin ? "Log in to see your sites." : "Free. Add one script tag and see real-user data within minutes."}</p>

                <form onSubmit={submit} className="card mt-8 space-y-4 p-6 sm:p-8">
                    {!isLogin && (
                        <label className="block">
                            <span className="label">Name</span>
                            <input className="input" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
                        </label>
                    )}
                    <label className="block">
                        <span className="label">Email</span>
                        <input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
                    </label>
                    <label className="block">
                        <span className="label">Password</span>
                        <input className="input" type="password" required minLength={isLogin ? undefined : 6} value={password} onChange={e => setPassword(e.target.value)} autoComplete={isLogin ? "current-password" : "new-password"} />
                        {!isLogin && <span className="hint block">At least 6 characters.</span>}
                    </label>
                    <ErrorBox>{error}</ErrorBox>
                    <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
                        {busy ? <Spinner /> : isLogin ? "Log in" : "Create account"}
                    </button>
                    {demoId && (
                        <>
                            <div className="flex items-center gap-3 text-xs text-slate-400">
                                <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
                            </div>
                            <Link to={`/sites/${demoId}`} className="btn-secondary w-full py-2.5">
                                <Activity className="h-4 w-4 text-brand-600" /> Explore the live demo
                            </Link>
                            <p className="text-center text-xs text-slate-500">No account needed. The demo store runs on simulated traffic.</p>
                        </>
                    )}
                </form>

                <p className="mt-6 text-center text-sm text-slate-600">
                    {isLogin ? "New to Pulse? " : "Already have an account? "}
                    <Link to={isLogin ? "/register" : "/login"} state={location.state} className="font-semibold text-slate-900 underline">
                        {isLogin ? "Create an account" : "Log in"}
                    </Link>
                </p>
            </div>
        </div>
    );
}
