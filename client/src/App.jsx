import { lazy, Suspense, useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useDemoId } from "./demo.js";
import { useTheme } from "./theme.js";
import Header from "./components/Header.jsx";
import { EmptyState, PageLoader, RequireAuth } from "./components/ui.jsx";
import Landing from "./pages/Landing.jsx";

// Every other page is its own chunk.
const AuthPage = lazy(() => import("./pages/AuthPage.jsx"));
const Sites = lazy(() => import("./pages/Sites.jsx"));
const SiteLayout = lazy(() => import("./pages/SiteLayout.jsx"));
const Overview = lazy(() => import("./pages/Overview.jsx"));
const Pages = lazy(() => import("./pages/Pages.jsx"));
const Issues = lazy(() => import("./pages/Issues.jsx"));
const IssueDetail = lazy(() => import("./pages/IssueDetail.jsx"));
const Settings = lazy(() => import("./pages/Settings.jsx"));
const Live = lazy(() => import("./pages/Live.jsx"));
const Releases = lazy(() => import("./pages/Releases.jsx"));
const Alerts = lazy(() => import("./pages/Alerts.jsx"));

// /demo is a short link to the public demo dashboard.
function DemoRedirect() {
    const id = useDemoId();
    return id ? <Navigate to={`/sites/${id}`} replace /> : <PageLoader />;
}

function ScrollToTop() {
    const { pathname } = useLocation();
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);
    return null;
}

export default function App() {
    // Re-render everything on a theme switch: charts read their colours at render.
    useTheme();
    return (
        <div className="flex min-h-screen flex-col">
            <ScrollToTop />
            <Header />
            <main className="flex-1">
                <Suspense fallback={<PageLoader />}>
                    <Routes>
                        <Route path="/" element={<Landing />} />
                        <Route path="/login" element={<AuthPage mode="login" />} />
                        <Route path="/register" element={<AuthPage mode="register" />} />
                        <Route path="/sites" element={<RequireAuth><Sites /></RequireAuth>} />
                        <Route path="/sites/:id" element={<SiteLayout />}>
                            <Route index element={<Overview />} />
                            <Route path="pages" element={<Pages />} />
                            <Route path="issues" element={<Issues />} />
                            <Route path="issues/:issueId" element={<IssueDetail />} />
                            <Route path="live" element={<Live />} />
                            <Route path="releases" element={<Releases />} />
                            <Route path="alerts" element={<Alerts />} />
                            <Route path="settings" element={<Settings />} />
                        </Route>
                        <Route path="/demo" element={<DemoRedirect />} />
                        <Route
                            path="*"
                            element={
                                <div className="page py-16">
                                    <EmptyState title="Page not found" action={<Link to="/" className="btn-primary">Go home</Link>}>
                                        The page you’re looking for doesn’t exist.
                                    </EmptyState>
                                </div>
                            }
                        />
                    </Routes>
                </Suspense>
            </main>
            <footer className="border-t border-slate-200 bg-surface">
                <div className="page flex flex-col items-center justify-between gap-2 py-6 text-sm text-slate-500 sm:flex-row">
                    <p>Pulse · real-user monitoring</p>
                    <p>
                        A portfolio project by{" "}
                        <a href="https://my-portfoliosite07.netlify.app" className="font-semibold text-slate-700 underline">Rahul Yadav</a>
                    </p>
                </div>
            </footer>
        </div>
    );
}
