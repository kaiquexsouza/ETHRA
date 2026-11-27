import {
  ActiveUnitProvider,
  useActiveUnit,
} from '@/modules/administration/context/ActiveUnitContext';
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '@/components/app/Sidebar';
import { SectorInboxProvider } from '@/components/app/SectorInboxProvider';
import Topbar from '@/components/app/Topbar';
import CriticalAlerts from '@/components/app/CriticalAlerts';
import EthraPersonaBanner from '@/components/ethra/EthraPersonaBanner';
import EthraPageTransition from '@/components/ethra/EthraPageTransition';
import { useAuth } from '@/lib/AuthContext';
import CortexHostShell from '@/cortex/host/CortexHostShell';
import { ethraRuntimeMeta } from '@/platform/runtime';
import PageErrorBoundary from '@/components/app/PageErrorBoundary';

// A unit/persona change discards every previous workspace and pending local request.
function ScopedOutlet() {
  const { scopeKey, loading, hasScope, message } = useActiveUnit();
  const { pathname } = useLocation();
  if (loading)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Carregando unidade e permissões...
      </p>
    );
  if (!hasScope && !pathname.startsWith('/admin'))
    return (
      <p role="alert" className="text-sm text-destructive">
        {message || 'Selecione uma unidade autorizada no topo.'}
      </p>
    );
  return <Outlet key={scopeKey} />;
}

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const showCriticalAlerts =
    effectiveIsAdmin || hasPermission('screen.expirations') || hasPermission('screen.governance');

  return (
    <ActiveUnitProvider>
      <CortexHostShell>
        <SectorInboxProvider>
          <div className="min-h-screen bg-background">
            <a href="#main-content" className="skip-link">
              Ir para o conteúdo
            </a>
            <Sidebar open={open} onClose={() => setOpen(false)} />
            <div className="lg:pl-60">
              <Topbar onMenu={() => setOpen(true)} />
              {ethraRuntimeMeta.provider === 'local' && (
                <div
                  role="note"
                  className="border-b bg-amber-50 px-4 py-2 text-center text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100"
                >
                  Demonstração local · Use dados fictícios. Os cadastros ficam neste computador.
                </div>
              )}
              <EthraPersonaBanner />
              <main
                id="main-content"
                tabIndex={-1}
                // Bottom padding keeps the floating Cortex button from covering the
                // last action buttons of a page (e.g. "Aprovar resultado").
                className="min-w-0 p-4 pb-24 outline-none sm:p-5 sm:pb-24 lg:p-6 lg:pb-24"
              >
                <EthraPageTransition routeKey={location.pathname}>
                  <PageErrorBoundary resetKey={location.pathname}>
                    <ScopedOutlet />
                  </PageErrorBoundary>
                </EthraPageTransition>
              </main>
            </div>
            {showCriticalAlerts && <CriticalAlerts />}
          </div>
        </SectorInboxProvider>
      </CortexHostShell>
    </ActiveUnitProvider>
  );
}
