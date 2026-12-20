// Navigation and React.lazy share the browser's module cache.
export const pageImports = {
    '/': () => import('../pages/Planner'),
    '/meals': () => import('../pages/Meals'),
    '/expenses': () => import('../pages/Expenses'),
    '/house': () => import('../pages/House'),
    '/finances': () => import('../pages/Finances'),
    '/profile': () => import('../pages/Profile'),
    '/admin': () => import('../pages/Admin'),
};

export function canPreload() {
    const connection = navigator.connection;
    return !document.hidden && navigator.onLine !== false && !connection?.saveData
        && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
}

export function preloadPage(path) {
    // A speculative failure must not block navigation or create an unhandled rejection.
    return pageImports[path]().catch(() => {});
}

export function whenIdle(callback, delay) {
    let idle;
    const run = () => { if (canPreload()) callback(); };
    const timer = setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(run, { timeout: 2000 });
        else run();
    }, delay);
    return () => {
        clearTimeout(timer);
        if (idle !== undefined) window.cancelIdleCallback(idle);
    };
}
