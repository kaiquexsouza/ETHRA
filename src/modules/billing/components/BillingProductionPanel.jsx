import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import PageNavigation from '@/components/common/PageNavigation';
import usePagination from '@/hooks/usePagination';
import { useState } from 'react';
import BillingEventCorrection from './BillingEventCorrection';
import BpaExportDrawer from './BpaExportDrawer';
import { Button } from '@/components/ui/button';
import {
  createBillingBatch,
  resumeBillingBatch,
  updateBillingBatchStatus,
  validateBillingEvent,
} from '@/modules/billing/services/billingService';
import {
  BILLING_BATCH_STATUS_LABELS,
  BILLING_EVENT_STATUS_LABELS,
} from '@/modules/billing/config/susBillingConfig';
import {
  INSTRUMENT_LABELS,
  formatBillingMoney,
} from '@/modules/billing/config/billingWorkflowConfig';

export default function BillingProductionPanel({
  unit,
  competence,
  instrument,
  payerType,
  events,
  batches,
  canWrite,
  onChanged,
  view = 'production',
}) {
  const [selectedEventId, setSelectedEventId] = useState('');
  const [exportBatch, setExportBatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [professionalFilter, setProfessionalFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('');
  const hasFilters = Boolean(professionalFilter || supplierFilter || specialtyFilter);
  const filteredEvents = events.filter(
    (e) =>
      (!professionalFilter || e.professional_id === professionalFilter) &&
      (!supplierFilter || e.supplier_id === supplierFilter) &&
      (!specialtyFilter || e.specialty_id === specialtyFilter),
  );
  const productionPage = usePagination(
    filteredEvents,
    `${professionalFilter}:${supplierFilter}:${specialtyFilter}`,
    10,
  );
  const batchesPage = usePagination(batches, '', 10);
  const distinct = (id, label) => [
    ...new Map(events.filter((e) => e[id]).map((e) => [e[id], e[label] || e[id]])).entries(),
  ];
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const ready = events.filter((event) => event.status === 'ready' && !event.batch_id).length;
  const operate = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      try {
        await onChanged();
      } finally {
        setBusy(false);
      }
    }
  };
  const create = () =>
    operate(async () => {
      await createBillingBatch({
        organizationId: unit.organization_id,
        unitId: unit.id,
        competence,
        payerType,
        billingType: instrument,
        requestKey,
        notes: 'Preparação interna segregada por unidade, competência, pagador e instrumento.',
      });
      setRequestKey(crypto.randomUUID());
    });
  return (
    <section className="space-y-5">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {view === 'production' && (
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold">
                Produção · {INSTRUMENT_LABELS[instrument]}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Somente {competence} · {unit.code}. Outros instrumentos não entram neste lote.
              </p>
            </div>
            <Button disabled={busy || !canWrite || !ready || hasFilters} onClick={create}>
              Montar lote {INSTRUMENT_LABELS[instrument]}
            </Button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {[
              {
                id: 'professional_id',
                label: 'professional_name',
                title: 'Profissional',
                value: professionalFilter,
                setValue: setProfessionalFilter,
              },
              {
                id: 'supplier_id',
                label: 'supplier_name',
                title: 'PJ prestadora',
                value: supplierFilter,
                setValue: setSupplierFilter,
              },
              {
                id: 'specialty_id',
                label: 'specialty_name',
                title: 'Especialidade',
                value: specialtyFilter,
                setValue: setSpecialtyFilter,
              },
            ].map(({ id, label, title, value, setValue }) => (
              <label key={id} className="text-xs font-medium">
                {title}
                <select
                  className="mt-1 h-10 w-full rounded-lg border bg-background px-2 text-sm"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                >
                  <option value="">Todos</option>
                  {distinct(id, label).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {hasFilters && (
            <p className="mt-3 text-xs text-muted-foreground">
              Exibindo {filteredEvents.length} de {events.length} lançamentos. Limpe os filtros de
              consulta para montar o lote completo deste instrumento; o sistema não inclui registros
              ocultos sem esse aviso.{' '}
              <button
                type="button"
                className="ml-2 underline font-semibold"
                onClick={() => {
                  setProfessionalFilter('');
                  setSupplierFilter('');
                  setSpecialtyFilter('');
                }}
              >
                Limpar filtros
              </button>
            </p>
          )}
          <div className="mt-4 space-y-3">
            {!filteredEvents.length && (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Nenhum lançamento neste recorte.
              </p>
            )}
            {productionPage.rows.map((event) => (
              <div
                key={event.id}
                className="flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {event.procedure_code} · {event.specialty_name || 'Sem especialidade vinculada'}
                  </p>
                  <p className="mt-1 text-sm font-semibold leading-5">{event.procedure_name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {event.professional_name || 'Profissional não vinculado'}
                    {event.supplier_name ? ` · ${event.supplier_name}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <div className="text-right">
                    <p className="text-sm font-semibold">
                      Contrato {formatBillingMoney(event.contract_total_value)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Referência SUS/TUSS{' '}
                      {formatBillingMoney(event.reference_total_value ?? event.total_value)}
                    </p>
                    <p
                      className={`mt-1 text-xs ${event.validation_errors?.length ? 'font-semibold text-amber-800' : 'text-muted-foreground'}`}
                    >
                      {event.validation_errors?.length
                        ? `${event.validation_errors.length} pendência(s)`
                        : BILLING_EVENT_STATUS_LABELS[event.status] || event.status}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedEventId(event.id)}
                    aria-label={`Ver lançamento ${event.procedure_code}`}
                  >
                    Ver detalhes
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <PageNavigation {...productionPage} label="lançamentos carregados" />
        </div>
      )}
      {view === 'batches' && (
        <div className="rounded-2xl border bg-card p-5">
          <h2 className="font-heading text-lg font-semibold">Lotes internos</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Montagem não é transmissão. Lotes incompletos não são liberados pela conferência.
          </p>
          <div className="mt-4 space-y-3">
            {!batches.length && (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Nenhum lote neste recorte.
              </p>
            )}
            {batchesPage.rows.map((batch) => (
              <div className="rounded-xl border p-4" key={batch.id}>
                <strong className="break-all text-sm">{batch.batch_number}</strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  {BILLING_BATCH_STATUS_LABELS[batch.status] || batch.status} · {batch.total_events}{' '}
                  lançamento(s) · {formatBillingMoney(batch.gross_value)}
                </p>
                <p className="mt-2 text-xs">
                  Montagem:{' '}
                  {batch.assembly_status === 'complete'
                    ? 'completa'
                    : batch.assembly_status === 'partial'
                      ? 'interrompida — retomar'
                      : batch.assembly_status === 'pending'
                        ? 'pendente'
                        : 'legada — revisar'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['pending', 'partial'].includes(batch.assembly_status) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || !canWrite}
                      onClick={() => operate(() => resumeBillingBatch(batch.id))}
                    >
                      Retomar montagem
                    </Button>
                  )}
                  {batch.status === 'validation' && batch.assembly_status === 'complete' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || !canWrite}
                      onClick={() =>
                        operate(() =>
                          updateBillingBatchStatus({ batchId: batch.id, status: 'ready' }),
                        )
                      }
                    >
                      Conferir lote interno
                    </Button>
                  )}
                  {batch.status === 'ready' &&
                    batch.billing_type === 'BPA_I' &&
                    batch.payer_type === 'SUS' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy || !canWrite}
                        onClick={() => setExportBatch(batch)}
                      >
                        Gerar arquivo BPA-I
                      </Button>
                    )}
                </div>
              </div>
            ))}
          </div>
          <PageNavigation {...batchesPage} label="lotes carregados" />
        </div>
      )}
      {exportBatch && (
        <BpaExportDrawer
          batch={exportBatch}
          open={Boolean(exportBatch)}
          onOpenChange={(open) => {
            if (!open) setExportBatch(null);
          }}
        />
      )}
      <TaskDrawer
        open={Boolean(selectedEventId)}
        onOpenChange={(open) => {
          if (!open) setSelectedEventId('');
        }}
        title="Conferir lançamento"
        description="Confira identificação, valores e pendências. Alterações exigem confirmação e permissão."
        busy={busy}
        resetKey={events.find((event) => event.id === selectedEventId)?.updated_date || ''}
      >
        {error && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {events
          .filter((event) => event.id === selectedEventId)
          .map((event) => (
            <div className="rounded-xl border p-4" key={event.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <strong className="text-sm">{event.procedure_code}</strong>
                <StatusBadge className="rounded-full border px-2 py-1 text-xs">
                  {event.status === 'ready'
                    ? 'Pré-conferido internamente'
                    : BILLING_EVENT_STATUS_LABELS[event.status] || event.status}
                </StatusBadge>
              </div>
              <p className="mt-1 text-sm">{event.procedure_name}</p>
              <p className="mt-2 text-xs font-semibold">
                {event.professional_name || 'Profissional ainda não vinculado ao cadastro'}
                {event.supplier_name ? ` · ${event.supplier_name}` : ''}
                {event.specialty_name ? ` · ${event.specialty_name}` : ''}
              </p>
              {event.professional_snapshot && (
                <details className="mt-2 rounded-lg border bg-muted/20 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold">
                    Dados profissionais pré-preenchidos para conferência
                  </summary>
                  <p className="mt-2 leading-5">
                    Executante: {event.professional_snapshot.professional_name} · CNS{' '}
                    {event.professional_snapshot.cns} · {event.professional_snapshot.council}{' '}
                    {event.professional_snapshot.council_number}/
                    {event.professional_snapshot.council_uf} · CBO {event.professional_snapshot.cbo}{' '}
                    · CNES {event.professional_snapshot.cnes}
                  </p>
                  <p className="mt-1">
                    PJ: {event.professional_snapshot.supplier_name} · Contrato:{' '}
                    {event.professional_snapshot.contract_number || 'Não vinculado'}
                  </p>
                  <p className="mt-1">
                    Solicitante:{' '}
                    {event.requesting_professional_snapshot?.professional_name ||
                      'Não informado — não presumido igual ao executante'}
                  </p>
                  <p className="mt-2 text-muted-foreground">
                    Cópia do cadastro na captura. Não é guia/APAC emitida, assinatura clínica ou
                    validação oficial CNES.
                  </p>
                </details>
              )}

              <div className="mt-3 grid gap-2 rounded-lg border bg-muted/15 p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-semibold">Referência SUS/TUSS</p>
                  <p className="mt-1 text-muted-foreground">
                    {event.quantity} ×{' '}
                    {formatBillingMoney(event.reference_unit_value ?? event.unit_value)} ={' '}
                    {formatBillingMoney(event.reference_total_value ?? event.total_value)} ·
                    referência {event.reference_competence || 'legada: conferir'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-emerald-800">Remuneração contratual da PJ</p>
                  <p className="mt-1 text-muted-foreground">
                    {event.contract_service_name || 'Item contratual não resolvido'} ·{' '}
                    {event.quantity} × {formatBillingMoney(event.contract_unit_value)} ={' '}
                    <strong>{formatBillingMoney(event.contract_total_value)}</strong>
                  </p>
                </div>
              </div>
              {event.contract_finance_status && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Fluxo financeiro:{' '}
                  <strong>
                    {{
                      pending_billing: 'no Faturamento',
                      ready_for_finance: 'pronto para o Financeiro',
                      sent_to_finance: 'enviado ao Financeiro',
                      paid: 'pago',
                      cancelled: 'cancelado',
                    }[event.contract_finance_status] || event.contract_finance_status}
                  </strong>
                </p>
              )}
              {!!event.validation_errors?.length && (
                <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                  {event.validation_errors.join(' • ')}
                </p>
              )}
              {!event.batch_id && ['captured', 'validation', 'ready'].includes(event.status) && (
                <>
                  <Button
                    className="mt-3"
                    size="sm"
                    variant="outline"
                    disabled={busy || !canWrite}
                    onClick={() =>
                      operate(() => validateBillingEvent({ eventId: event.id, patch: {} }))
                    }
                  >
                    Revalidar lançamento
                  </Button>
                  {canWrite && (
                    <BillingEventCorrection
                      key={`${event.id}:${event.updated_date || ''}`}
                      event={event}
                      unit={unit}
                      disabled={busy}
                      onCorrect={(patch) =>
                        operate(() => validateBillingEvent({ eventId: event.id, patch }))
                      }
                    />
                  )}
                </>
              )}
            </div>
          ))}
      </TaskDrawer>
    </section>
  );
}
