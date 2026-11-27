import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { daysUntil, deadlineLabel } from '@/lib/deadlines';
import { Button } from '@/components/ui/button';
import {
  acknowledgeDeadlineItems,
  loadCriticalDeadlineData,
} from '@/modules/governance/services/oversightService';

const dismissKey = (user) => `ethra.critical-alerts.dismissed.${user?.id || 'anon'}`;
const sessionDismissed = (user) => {
  try {
    return sessionStorage.getItem(dismissKey(user)) === '1';
  } catch {
    return false;
  }
};

export default function CriticalAlerts() {
  const [open, setOpen] = useState(false);
  const [contracts, setContracts] = useState([]);
  const [docs, setDocs] = useState([]);
  const [user, setUser] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    loadCriticalDeadlineData()
      .then(({ contracts, documents, user, acknowledged = [] }) => {
        setContracts(contracts);
        setDocs(documents);
        setUser(user);
        const seen = new Set(acknowledged);
        const unseen = [
          ...contracts.map((x) => [`contract:${x.id}`, daysUntil(x.end_date)]),
          ...documents.map((x) => [`institutional_document:${x.id}`, daysUntil(x.expiry_date)]),
        ].filter(([key, days]) => days != null && days <= 30 && !seen.has(key));
        // Only on the landing screen: elsewhere the user is in the middle of a task and a modal
        // would swallow their click. Never over an open dialog, nor again after a close in this
        // browser session; the list stays available in Vencimentos.
        const landing = ['/', '/dashboard'].includes(window.location.pathname);
        if (
          !unseen.length ||
          !landing ||
          sessionDismissed(user) ||
          document.querySelector('[role="dialog"]')
        )
          return;
        setOpen(true);
      })
      .catch(() => {});
  }, []);
  const close = () => {
    try {
      sessionStorage.setItem(dismissKey(user), '1');
    } catch {
      // Storage may be unavailable (private mode); closing still works for this page.
    }
    setOpen(false);
  };
  const items = useMemo(
    () =>
      [
        ...contracts.map((c) => ({
          id: c.id,
          type: 'contract',
          name: `Contrato ${c.contract_number} — ${c.supplier_name}`,
          unit_id: c.unit_id,
          organization_id: c.organization_id,
          days: daysUntil(c.end_date),
        })),
        ...docs.map((d) => ({
          id: d.id,
          type: 'institutional_document',
          name: d.name,
          unit_id: d.unit_id,
          organization_id: d.organization_id,
          days: daysUntil(d.expiry_date),
        })),
      ]
        .filter((x) => x.days != null && x.days <= 30)
        .sort((a, b) => a.days - b.days),
    [contracts, docs],
  );
  const acknowledge = async () => {
    if (!user) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await acknowledgeDeadlineItems({ items, user });
    } finally {
      setSaving(false);
      setOpen(false);
    }
  };
  if (!open || items.length === 0) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/45 p-4">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-start gap-3 border-b p-5">
          <div className="rounded-full bg-destructive/10 p-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl font-semibold">Atenção — vencimentos críticos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Existem {items.length} item(ns) vencido(s) ou com até 30 dias para vencer.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar"
            className="rounded-md p-2 hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-5">
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={`${item.type}-${item.id}`}
                className={`rounded-lg border p-4 ${item.days < 0 ? 'border-destructive/40 bg-destructive/5' : 'border-amber-300/60 bg-amber-50/60'}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {item.type === 'contract' ? 'Contrato' : 'Documento institucional'}
                </p>
                <p className="mt-1 font-medium">{item.name}</p>
                <p
                  className={`mt-1 text-sm font-semibold ${item.days < 0 ? 'text-destructive' : 'text-amber-700'}`}
                >
                  {deadlineLabel(item.days)}
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 p-4">
          <p className="max-w-md text-xs text-muted-foreground">
            “Estou ciente” registra apenas a visualização. A pendência continuará ativa até a
            regularização.
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false);
                window.location.href = '/vencimentos';
              }}
            >
              Ver todos
            </Button>
            <Button disabled={saving} onClick={acknowledge}>
              {saving ? 'Registrando...' : 'Estou ciente'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
