import { Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import AccessSetupRequired from '@/components/AccessSetupRequired';

const Loading = () => (
  <div className="fixed inset-0 flex items-center justify-center" role="status">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
    <span className="sr-only">Carregando acesso...</span>
  </div>
);

export default function ProtectedRoute({ fallback = <Loading />, unauthenticatedElement }) {
  const {
    user,
    isAuthenticated,
    isLoadingAuth,
    isLoadingAccess,
    accessReady,
    authChecked,
    authError,
  } = useAuth();

  if (isLoadingAuth || isLoadingAccess || !authChecked) return fallback;
  if (authError?.type === 'user_not_registered') return <UserNotRegisteredError />;
  if (!isAuthenticated) return unauthenticatedElement;
  if (user?.role !== 'admin' && !accessReady)
    return <AccessSetupRequired error={authError?.message} />;
  return <Outlet />;
}
