import { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import PhysicianDashboard from '@/modules/clinical/components/PhysicianDashboard';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  ClipboardList,
  FileSignature,
  HeartPulse,
  Landmark,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  WalletCards,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { loadPersonaWorkspace } from '@/modules/administration/services/personaWorkspaceService';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';

const ICONS = {
  contracts_analyst: FileSignature,
  purchases_analyst: ShoppingCart,
  finance_analyst: WalletCards,
  warehouse_assistant: Boxes,
  accountability_analyst: Landmark,
  physician: HeartPulse,
  billing_analyst: ReceiptText,
};

const PROCESS_STAGE_LABELS = {
  department_analysis: 'Novas solicitações',
  pricing: 'Pesquisa de preços',
  supplier_documents: 'Documentação do vencedor',
  purchase_completed: 'Compra formalizada',
  awaiting_delivery: 'Aguardando entrega',
  market_research: 'Pesquisa de mercado',
  contract_documents: 'Documentos do vencedor',
  draft: 'Minutas em elaboração',
  legal_review: 'Em análise jurídica',
  legal_adjustment: 'Retorno do Jurídico',
  signatures: 'Aguardando assinatura',
  contract_monitoring: 'Em acompanhamento',
};

function countByStage(processes, stage) {
  return processes.filter((row) => row.current_stage === stage).length;
}

function Metric({ label, value, attention = false }) {
  return (
    <div className={`rounded-xl border p-4 ${attention ? 'status-warning' : 'bg-card'}`}>
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Carregando meu trabalho">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-24 animate-pulse rounded-xl border bg-muted/30" />
      ))}
    </div>
  );
}

export default function PersonaDashboard({ persona }) {
  return persona.code === 'physician' ? (
    <PhysicianDashboard />
  ) : (
    <AdministrativePersonaDashboard persona={persona} />
  );
}

function AdministrativePersonaDashboard({ persona }) {
  const Icon = ICONS[persona.code] || ClipboardList;
  const { effectivePermissions, isExperienceSimulation } = useAuth();
  const activeUnit = useActiveUnit();
  const { unitId, scopeKey, hasScope } = activeUnit;
  const query = useQuery({
    queryKey: ['persona-workspace', persona.code, scopeKey],
    queryFn: () =>
      loadPersonaWorkspace({
        personaCode: persona.code,
        unitId,
        previewPermissions: isExperienceSimulation ? effectivePermissions : undefined,
      }),
    enabled: Boolean(hasScope),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const data = hasScope && !query.isError ? query.data : null;
  const error = activeUnit.error || query.error?.message || '';
  const loading = activeUnit.loading || (hasScope && query.isPending);
  const load = () => query.refetch();

  const cards = useMemo(() => {
    if (!data) return [];

    if (data.kind === 'processes') {
      return persona.worklists.slice(0, 5).map(([label, key]) => ({
        label,
        value: countByStage(data.processes || [], key),
      }));
    }

    if (data.kind === 'finance') {
      const titles = data.titles || [];
      return [
        ['Títulos em aberto', data.summary?.open_count || titles.length],
        ['Prontos para tratar', titles.filter((row) => row.status === 'ready').length],
        ['Pagamentos parciais', titles.filter((row) => row.status === 'partial').length],
        [
          'Vencidos',
          titles.filter(
            (row) =>
              Number(row.open_value || 0) > 0 &&
              row.due_date &&
              String(row.due_date) < new Date().toISOString().slice(0, 10),
          ).length,
        ],
      ].map(([label, value]) => ({ label, value }));
    }

    if (data.kind === 'warehouse') {
      const processes = data.processes || [];
      const receipts = data.receipts || [];
      return [
        ['Aguardando entrega', countByStage(processes, 'awaiting_delivery')],
        ['Em recebimento', countByStage(processes, 'receiving')],
        ['Aguardando conferência', countByStage(processes, 'awaiting_attestation')],
        ['Recebimentos registrados', receipts.length],
      ].map(([label, value]) => ({ label, value }));
    }

    if (data.kind === 'accountability') {
      return [
        ['Parcerias', data.partnerships?.length || 0],
        ['Fontes de recurso', data.funding?.length || 0],
        ['Alocações', data.allocations?.length || 0],
        ['Contratos rastreáveis', data.contracts?.length || 0],
      ].map(([label, value]) => ({ label, value }));
    }

    if (data.kind === 'clinical') {
      const summary = data.summary || {};
      return [
        ['Meus atendimentos', summary.my_open_visits || 0],
        ['Abertos na unidade', summary.open_visits || 0],
        ['Sem registro no episódio', summary.without_signed_record || 0],
        ['Resultados recentes', summary.recent_results || 0],
      ].map(([label, value]) => ({ label, value }));
    }

    if (data.kind === 'billing') {
      const candidates = data.candidates || [];
      const events = data.events || [];
      const batches = data.batches || [];
      const pendingEvents = events.filter(
        (row) =>
          ['captured', 'validation', 'rejected', 'glosa', 'reprocessed'].includes(row.status) ||
          (Array.isArray(row.validation_errors) && row.validation_errors.length > 0),
      );
      const readyEvents = events.filter((row) => row.status === 'ready');
      return [
        ['Candidatas clínicas', candidates.length],
        ['Pendências em aberto', pendingEvents.length],
        ['Prontas para lote', readyEvents.length],
        ['Lotes em acompanhamento', batches.length],
      ].map(([label, value]) => ({ label, value }));
    }

    return [];
  }, [data, persona]);

  const recentProcesses =
    data?.kind === 'processes'
      ? [...(data.processes || [])]
          .sort(
            (a, b) =>
              Date.parse(b.last_movement_at || b.opened_at || 0) -
              Date.parse(a.last_movement_at || a.opened_at || 0),
          )
          .slice(0, 6)
      : [];

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border bg-muted/30">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-muted-foreground">
                {persona.eyebrow}
              </p>
              <h1 className="mt-1 font-heading text-2xl font-semibold">
                O que precisa da sua atenção agora
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                {persona.description}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
            <Button asChild>
              <Link to={persona.primaryPath}>
                {persona.primaryLabel}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <Skeleton />
      ) : !error && data ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => (
            <Metric
              key={card.label}
              label={card.label}
              value={card.value}
              attention={
                Number(card.value || 0) > 0 && /venc|pend|diverg|sem registro/i.test(card.label)
              }
            />
          ))}
        </section>
      ) : null}

      {recentProcesses.length > 0 && (
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b px-5 py-4">
            <h2 className="font-heading text-lg font-semibold">Fila recente</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Processos em que este papel precisa atuar ou acompanhar.
            </p>
          </div>
          <div className="divide-y">
            {recentProcesses.map((process) => (
              <Link
                key={process.id}
                to={`/protocolos/${process.id}`}
                className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-muted/25"
              >
                <div className="min-w-0">
                  <p className="font-semibold">{process.protocol_number}</p>
                  <p className="mt-1 truncate text-sm text-muted-foreground">{process.subject}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-semibold">
                    {PROCESS_STAGE_LABELS[process.current_stage] || process.current_stage}
                  </p>
                  <ArrowRight className="ml-auto mt-1 h-4 w-4 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data?.kind === 'billing' && !loading && !error && (
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b px-5 py-4">
            <h2 className="font-semibold">Demandas de Faturamento</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Todas as competências da unidade. Selecione a competência ao tratar a produção.
            </p>
          </div>
          <div className="divide-y">
            {(data.candidates || []).slice(0, 10).map((row) => (
              <Link
                key={row.clinical_record_id}
                to="/faturamento?tab=candidates"
                className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-muted/30"
              >
                <div>
                  <p className="font-medium">
                    {row.procedure_code} · {row.procedure_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.visit_number || 'Atendimento'} ·{' '}
                    {row.professional_name || 'Executante registrado'} ·{' '}
                    {row.candidate_status === 'ready_for_billing_validation'
                      ? 'Aguardando validação'
                      : 'Correção de origem pendente'}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            ))}
            {(data.events || []).slice(0, 10).map((row) => (
              <Link
                key={row.id}
                to={'/faturamento?competence=' + encodeURIComponent(row.competence || '')}
                className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-muted/30"
              >
                <div>
                  <p className="font-medium">
                    {row.procedure_code} · {row.procedure_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.competence} ·{' '}
                    {row.validation_errors?.length
                      ? row.validation_errors.join(' · ')
                      : 'Produção em acompanhamento'}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            ))}
            {!data.candidates?.length && !data.events?.length && (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                Nenhuma demanda de produção pendente nesta unidade.
              </p>
            )}
          </div>
          <Link
            to="/faturamento"
            className="block border-t px-5 py-3 text-sm font-medium text-primary"
          >
            Ver todas as demandas e lotes →
          </Link>
        </section>
      )}

      {data?.message && (
        <div className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
          {data.message}
        </div>
      )}
    </div>
  );
}
