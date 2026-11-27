import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { permissionLanding } from '@/config/permissionLanding';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

export default function PermissionRoute({ permission, redirectTo = undefined }) {
  const { hasPermission, isLoadingAccess } = useAuth();
  const location = useLocation();
  if (isLoadingAccess)
    return <div className="p-8 text-sm text-muted-foreground">Verificando permissão...</div>;
  if (hasPermission(permission)) return <Outlet />;
  // No unconditional redirect to Dashboard: restricted profiles may not have it.
  const destination = redirectTo === undefined ? permissionLanding(hasPermission) : redirectTo;
  if (destination && destination !== location.pathname)
    return <Navigate to={destination} replace />;
  return <AccessDenied />;
}

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center">
      <ShieldAlert className="mx-auto h-8 w-8 text-amber-600" />
      <h1 className="mt-4 font-heading text-xl font-semibold">Acesso não autorizado</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Seu perfil não possui permissão para acessar este módulo. O Superadmin pode revisar seu
        setor, função e perfil em Administração → Usuários.
      </p>
    </div>
  );
}
