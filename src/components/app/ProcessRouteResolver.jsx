import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { AccessDenied } from '@/components/PermissionRoute';

// Each sector opens the same process dossier through the route its profile can use.
// The order follows the most general view first. Authorization to read/act remains
// on the server; this only avoids sending someone to a screen they cannot open.
/** @type {Array<[string, (id: string) => string]>} */
export const PROCESS_DETAIL_ROUTES = [
  ['screen.protocols', (id) => `/protocolos/${id}`],
  ['screen.purchases', (id) => `/compras/processos/${id}`],
  ['screen.finance', (id) => `/financeiro/processos/${id}`],
  ['screen.inventory', (id) => `/almoxarifado/processos/${id}`],
  ['screen.contracts', (id) => `/contratos/processos/${id}`],
];

export function processDetailPath(id, hasPermission) {
  const match = PROCESS_DETAIL_ROUTES.find(([permission]) => hasPermission(permission));
  return match ? match[1](encodeURIComponent(id)) : '';
}

export default function ProcessRouteResolver() {
  const { id } = useParams();
  const { hasPermission, isLoadingAccess } = useAuth();
  if (isLoadingAccess)
    return <div className="p-8 text-sm text-muted-foreground">Abrindo processo…</div>;
  const target = processDetailPath(id, hasPermission);
  return target ? <Navigate to={target} replace /> : <AccessDenied />;
}
