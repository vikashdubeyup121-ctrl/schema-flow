import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { ROUTE_PATHS } from './routes';
import { ProtectedRoute } from './ProtectedRoute';
import { useAuth } from '@/app/providers/AuthProvider';

const LoginPage = lazy(() =>
  import('@/pages/login/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const DemoWorkspacePage = lazy(() =>
  import('@/pages/demo/DemoWorkspacePage').then((m) => ({ default: m.DemoWorkspacePage })),
);
const DashboardPage = lazy(() =>
  import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const WorkspacePage = lazy(() =>
  import('@/pages/workspace/WorkspacePage').then((m) => ({ default: m.WorkspacePage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ProfilePage = lazy(() =>
  import('@/pages/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);

function PageLoader(): ReactNode {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        background: 'hsl(var(--background))',
      }}
    />
  );
}

function RootEntry(): ReactNode {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (isAuthenticated) {
    return <Navigate to={ROUTE_PATHS.DASHBOARD} replace />;
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <DemoWorkspacePage />
    </Suspense>
  );
}

export const router = createBrowserRouter([
  {
    path: ROUTE_PATHS.ROOT,
    element: <RootEntry />,
  },
  {
    path: ROUTE_PATHS.DEMO,
    element: <RootEntry />,
  },
  {
    path: ROUTE_PATHS.LOGIN,
    element: (
      <Suspense fallback={<PageLoader />}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: ROUTE_PATHS.DASHBOARD,
        element: (
          <Suspense fallback={<PageLoader />}>
            <DashboardPage />
          </Suspense>
        ),
      },
      {
        path: ROUTE_PATHS.WORKSPACE,
        element: (
          <Suspense fallback={<PageLoader />}>
            <WorkspacePage />
          </Suspense>
        ),
      },
      {
        path: ROUTE_PATHS.SETTINGS,
        element: (
          <Suspense fallback={<PageLoader />}>
            <SettingsPage />
          </Suspense>
        ),
      },
      {
        path: ROUTE_PATHS.PROFILE,
        element: (
          <Suspense fallback={<PageLoader />}>
            <ProfilePage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to={ROUTE_PATHS.ROOT} replace />,
  },
]);
