import { lazy, Suspense, useEffect } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import { Skeleton, ToastContainer } from './components/ui'
import { homePath, loginPath, navigation } from './lib/nav'
import LoginPage from './pages/LoginPage'
import { useAuthStore } from './stores/useAuthStore'

const pages = {
  overview: lazy(() => import('./pages/OverviewPage')),
  proxies: lazy(() => import('./pages/ProxiesPage')),
  connections: lazy(() => import('./pages/ConnectionsPage')),
  providers: lazy(() => import('./pages/ProvidersPage')),
  logs: lazy(() => import('./pages/LogsPage')),
  settings: lazy(() => import('./pages/SettingsPage')),
}

function RouteSkeleton() {
  return <div role="status" className="space-y-4">
    <span className="sr-only">正在加载页面…</span>
    <Skeleton className="h-7 w-28" />
    <Skeleton className="h-10 w-full" />
    <Skeleton className="h-44 w-full" />
  </div>
}

function RequireSession() {
  const authenticated = useAuthStore(state => state.user !== null)
  const { pathname, search, hash } = useLocation()
  return authenticated
    ? <Outlet />
    : <Navigate to={loginPath} replace state={{ from: { pathname, search, hash } }} />
}

function LoginRoute() {
  const authenticated = useAuthStore(state => state.user !== null)
  const { state } = useLocation()
  useEffect(() => {
    if (!authenticated) document.title = '登录 · Mihomo Deck'
  }, [authenticated])
  return authenticated ? <Navigate to={state?.from ?? homePath} replace /> : <LoginPage />
}

const router = createBrowserRouter([
  { path: loginPath, element: <LoginRoute /> },
  {
    element: <RequireSession />,
    children: [
      {
        element: <AppShell />,
        children: navigation.map(({ id, path }) => {
          const Page = pages[id]
          return {
            ...(path === homePath ? { index: true as const } : { path }),
            element: <Suspense fallback={<RouteSkeleton />}><Page /></Suspense>,
          }
        }),
      },
    ],
  },
  { path: '*', element: <Navigate to={homePath} replace /> },
])

export default function App() {
  const checking = useAuthStore(state => state.checking)
  const checkAuth = useAuthStore(state => state.checkAuth)
  useEffect(() => { void checkAuth() }, [checkAuth])

  return <>
    <ToastContainer />
    {checking
      ? <div role="status" className="p-8 text-sm text-text-muted">正在检查登录状态…</div>
      : <RouterProvider router={router} />}
  </>
}
