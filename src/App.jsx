import { Suspense } from 'react';
import { Toaster } from '@/components/ui/toaster';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClientInstance } from '@/lib/query-client';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import PageNotFound from '@/lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from '@/components/ScrollToTop';
import InternalNavigationTracker from '@/components/InternalNavigationTracker';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminOnlyRoute from '@/components/AdminOnlyRoute';
import PermissionRoute from '@/components/PermissionRoute';
import AppLayout from '@/components/app/AppLayout';
import Login from '@/pages/Login';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import { ADMIN_ROUTES, PERMISSION_ROUTE_GROUPS } from '@/config/routes';
import { ThemeProvider } from 'next-themes';
import { ETHRA_THEME_STORAGE_KEY } from '@/lib/theme';
import FloatingTableHorizontalScroll from '@/components/common/FloatingTableHorizontalScroll';
import { AppDialogHost } from '@/components/common/AppDialog';

function AuthenticatedApp() {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();
  if (isLoadingPublicSettings || isLoadingAuth) {
    return <LoadingScreen />;
  }
  if (authError?.type === 'user_not_registered') return <UserNotRegisteredError />;

  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/acesso" element={<Navigate to="/login" replace />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/signup" element={<Navigate to="/login" replace />} />
        <Route path="/sign-up" element={<Navigate to="/login" replace />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}
        >
          <Route element={<AppLayout />}>
            <Route element={<AdminOnlyRoute />}>
              {ADMIN_ROUTES.map((route) => (
                <Route key={route.path} path={route.path} element={route.element} />
              ))}
            </Route>
            {PERMISSION_ROUTE_GROUPS.map((group) => (
              <Route
                key={group.permission}
                element={<PermissionRoute permission={group.permission} />}
              >
                {group.routes.map((route) => (
                  <Route key={route.path} path={route.path} element={route.element} />
                ))}
              </Route>
            ))}
          </Route>
        </Route>
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </Suspense>
  );
}

function LoadingScreen() {
  return (
    <div className="fixed inset-0 flex items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey={ETHRA_THEME_STORAGE_KEY}
      disableTransitionOnChange
    >
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <InternalNavigationTracker />
            <ScrollToTop />
            <AuthenticatedApp />
            <FloatingTableHorizontalScroll />
          </Router>
          <Toaster />
          <AppDialogHost />
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
