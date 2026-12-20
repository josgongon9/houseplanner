import React, { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useMatch } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { StoreProvider, useStore } from './context/StoreContext';
import { DeviceTheme } from './context/Theme';
import BottomNav from './components/BottomNav';
import Login from './pages/Login';
import { LeavePageWarning } from './hooks/useLeavePageWarning';
import { pageImports, preloadPage, whenIdle } from './lib/pageImports';

const Planner = lazy(pageImports['/']);
const Meals = lazy(pageImports['/meals']);
const Admin = lazy(pageImports['/admin']);
const Expenses = lazy(pageImports['/expenses']);
const HouseholdSetup = lazy(() => import('./pages/HouseholdSetup'));
const Profile = lazy(pageImports['/profile']);
const Finances = lazy(pageImports['/finances']);
const House = lazy(pageImports['/house']);
const PlannerPreview = import.meta.env.DEV ? lazy(() => import('./dev/PlannerPreview')) : null;

function Loading({ fullScreen = false }) {
    return (
        <div className={fullScreen ? 'app-loading app-loading--full' : 'app-loading'} role="status">
            <Loader2 className="animate-spin" size={22} />
            <span>Cargando…</span>
        </div>
    );
}

function ProtectedRoute({ requireAdmin = false }) {
    const { user, userRole, household, isLoading, loadError, logout } = useStore();

    if (isLoading) return <Loading fullScreen />;
    if (!user) return <Login />;
    if (loadError) return <main className="app-setup">
        <section className="app-panel">
            <p role="alert" className="app-alert-banner">{loadError}</p>
            <button type="button" className="app-action" onClick={() => window.location.reload()}>Reintentar</button>
            <button type="button" className="app-control" onClick={logout}>Cerrar sesión</button>
        </section>
    </main>;
    if (!household) {
        return <Suspense fallback={<Loading fullScreen />}><HouseholdSetup /></Suspense>;
    }
    if (requireAdmin && userRole !== 'admin') return <Navigate to="/" replace />;

    return <AppLayout><Outlet /></AppLayout>;
}

// Inside Suspense so downloads start only after the current page is ready.
function WarmPages() {
    const { pathname } = useLocation();
    const { userData } = useStore();
    useEffect(() => {
        const pages = ['/expenses', '/', '/meals'];
        if (userData?.financeEnabled) pages.push('/finances');
        if (userData?.houseEnabled) pages.push('/house');
        const cancel = pages.filter(path => path !== pathname)
            .map((path, i) => whenIdle(() => preloadPage(path), 600 + i * 800));
        return () => cancel.forEach(stop => stop());
    }, [pathname, userData?.financeEnabled, userData?.houseEnabled]);
    return null;
}

export function AppLayout({ children }) {
    const { pathname } = useLocation();
    const [exitWarning, setExitWarning] = useState('');

    useEffect(() => {
        if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    }, [pathname]);

    return (
        <div className="app-layout">
            <BottomNav exitWarning={exitWarning} />
            <div className="app-content">
                <LeavePageWarning.Provider value={setExitWarning}>
                    <Suspense fallback={<Loading />}>{children}<WarmPages /></Suspense>
                </LeavePageWarning.Provider>
            </div>
        </div>
    );
}

function AppRoutes() {
    const { search } = useLocation();
    const expensesOpen = Boolean(useMatch('/expenses'));

    if (PlannerPreview && new URLSearchParams(search).get('demo') === '1') {
        return <Suspense fallback={<Loading fullScreen />}><PlannerPreview Layout={AppLayout} /></Suspense>;
    }

    return <DeviceTheme><ConnectedApp expensesOpen={expensesOpen} /></DeviceTheme>;
}

function ConnectedApp({ expensesOpen }) {
    return (
        <StoreProvider expensesOpen={expensesOpen}>
            <Routes>
                <Route element={<ProtectedRoute />}>
                    <Route index element={<Planner />} />
                    <Route path="/meals" element={<Meals />} />
                    <Route path="/expenses" element={<Expenses />} />
                    <Route path="/profile" element={<Profile />} />
                    <Route path="/finances" element={<Finances />} />
                    <Route path="/house" element={<House />} />
                </Route>
                <Route element={<ProtectedRoute requireAdmin />}>
                    <Route path="/admin" element={<Admin />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </StoreProvider>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AppRoutes />
        </BrowserRouter>
    );
}
