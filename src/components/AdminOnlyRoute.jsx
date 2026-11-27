import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';

export default function AdminOnlyRoute() {
  const { effectiveIsAdmin, isLoadingAuth, authChecked } = useAuth();

  if (isLoadingAuth || !authChecked) {
    return <div className="p-8 text-sm text-muted-foreground">Verificando permissão...</div>;
  }

  if (!effectiveIsAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
