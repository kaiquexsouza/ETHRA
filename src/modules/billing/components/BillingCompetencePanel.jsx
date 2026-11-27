import StatusBadge from '@/components/common/StatusBadge';
import { useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  LockKeyhole,
  RefreshCcw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { BILLING_COMPETENCE_STATUS_LABELS } from '@/modules/billing/config/susBillingConfig';
import {
  closeBillingCompetence,
  evaluateBillingCompetence,
  reopenBillingCompetence,
} from '@/modules/billing/services/susBillingService';
import { appConfirm, appPrompt } from '@/components/common/AppDialog';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function BillingCompetencePanel({
  organizationId = '',
  unitId = '',
  competence = '',
  row = null,
  onChanged,
}) {
  const { hasPermission } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const canReady =
    !!row?.sigtap_synced &&
    !!row?.cnes_synced &&
    Number(row?.blocking_issues || 0) === 0 &&
    Number(row?.events_with_issue || 0) === 0 &&
    Number(row?.events_total || 0) > 0;
  const canClose =
    canReady &&
    Number(row?.batches_total || 0) > 0 &&
    Number(row?.batches_open || 0) === 0 &&
    Number(row?.transmissions_accepted || 0) > 0 &&
    Number(row?.transmissions_open || 0) === 0;
  const run = async (fn, success) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fn();
      setNotice(success);
      await onChanged?.();
      return result;
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a ação.');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const evaluate = () =>
    run(
      () => evaluateBillingCompetence({ organizationId, unitId, competence }),
      'Diagnóstico da competência atualizado.',
    );
  const close = async () => {
    if (
      !(await appConfirm(
        `Fechar a competência ${competence}? O fechamento exige referências sincronizadas, lotes encerrados e remessas concluídas.`,
      ))
    )
      return;
    return run(
      () =>
        closeBillingCompetence({
          organizationId,
          unitId,
          competence,
          note: 'Fechamento operacional da competência confirmado no cockpit SUS.',
        }),
      'Competência fechada.',
    );
  };
  const reopen = async () => {
    const reason = await appPrompt('Justificativa obrigatória para reabrir a competência:', '');
    if (!reason?.trim()) return;
    return run(
      () => reopenBillingCompetence({ organizationId, unitId, competence, reason: reason.trim() }),
      'Competência reaberta com justificativa registrada.',
    );
  };
  if (!unitId || !competence) return null;
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
            <CalendarCheck2 className="h-4 w-4 text-primary" />
            Fechamento de competência
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-lg font-semibold">Competência {competence}</h3>
            <StatusBadge className="rounded-full border bg-muted/30 px-2.5 py-1 text-[11px] font-semibold">
              {BILLING_COMPETENCE_STATUS_LABELS[row?.status] || 'Ainda não avaliada'}
            </StatusBadge>
          </div>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
            O fechamento fica bloqueado enquanto houver crítica impeditiva, referência SIGTAP/CNES
            pendente, lote em aberto ou remessa sem conclusão.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={evaluate}>
            <RefreshCcw className={`mr-2 h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Atualizar diagnóstico
          </Button>
          {row?.status === 'closed' && hasPermission?.('billing.manage') ? (
            <Button variant="outline" disabled={busy} onClick={reopen}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Reabrir
            </Button>
          ) : (
            <Button disabled={busy || !canClose || !row} onClick={close}>
              <LockKeyhole className="mr-2 h-4 w-4" />
              Fechar competência
            </Button>
          )}
        </div>
      </div>
      {error && (
        <div className="mt-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {!row ? (
        <div className="mt-5 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          Esta competência ainda não possui diagnóstico consolidado. Clique em{' '}
          <strong>Atualizar diagnóstico</strong> para criar o controle operacional.
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Card
              label="Produção"
              value={`${row.events_ready || 0}/${row.events_total || 0}`}
              detail="eventos aptos"
            />
            <Card
              label="Críticas impeditivas"
              value={row.blocking_issues || 0}
              detail={`${row.open_issues || 0} crítica(s) aberta(s)`}
              warn={Number(row.blocking_issues || 0) > 0}
            />
            <Card
              label="Lotes"
              value={row.batches_total || 0}
              detail={`${row.batches_open || 0} em aberto`}
              warn={Number(row.batches_open || 0) > 0}
            />
            <Card
              label="Remessas"
              value={row.transmissions_total || 0}
              detail={`${row.transmissions_open || 0} em aberto`}
              warn={Number(row.transmissions_open || 0) > 0}
            />
            <Card
              label="Valor bruto"
              value={money(row.gross_value)}
              detail={`aceito ${money(row.accepted_value)} • glosa ${money(row.denied_value)}`}
            />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Gate ok={!!row.sigtap_synced} label="SIGTAP da competência" />
            <Gate ok={!!row.cnes_synced} label="CNES da competência" />
          </div>
          <div
            className={`mt-4 rounded-xl border p-3 text-sm ${canClose ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
          >
            {canClose ? (
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Competência apta ao fechamento operacional.
              </span>
            ) : (
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4" />
                Ainda existem requisitos pendentes antes do fechamento.
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Card({ label, value, detail, warn = false }) {
  return (
    <div className="rounded-xl border bg-background/60 p-4">
      <p className={`text-xl font-semibold ${warn ? 'text-amber-700' : ''}`}>{value}</p>
      <p className="mt-1 text-xs font-semibold">{label}</p>
      <p className="mt-1 break-words text-[11px] leading-4 text-muted-foreground">{detail}</p>
    </div>
  );
}
function Gate({ ok, label }) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${ok ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}
    >
      <span className="text-sm font-medium">{label}</span>
      <span className={`text-xs font-semibold ${ok ? 'text-emerald-700' : 'text-amber-800'}`}>
        {ok ? 'Sincronizado' : 'Pendente'}
      </span>
    </div>
  );
}
