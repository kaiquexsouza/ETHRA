import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Landmark,
  Network,
  RefreshCcw,
  Send,
  ServerCog,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  loadSusBillingCockpit,
  prepareSusTransmission,
  resolveSusIssue,
  runSusPreAudit,
  syncBillingReferenceData,
} from '@/modules/billing/services/susBillingService';
import {
  SUS_AUTHORITY_LABELS,
  SUS_SOURCE_STATUS_CLASS,
  SUS_SOURCE_STATUS_LABELS,
  SUS_TRANSMISSION_STATUS_LABELS,
  SUS_VALIDATION_SEVERITY_CLASS,
} from '@/modules/billing/config/susBillingConfig';
import BillingImportCenter from '@/modules/billing/components/BillingImportCenter';
import BillingCompetencePanel from '@/modules/billing/components/BillingCompetencePanel';
import BillingIntegrationMatrix from '@/modules/billing/components/BillingIntegrationMatrix';

export default function SusBillingCockpit({
  organizationId = '',
  unitId = '',
  competence = '',
  batches = [],
  onChanged,
}) {
  const [data, setData] = useState({
    sources: [],
    issues: [],
    imports: [],
    references: [],
    transmissions: [],
    profiles: [],
    competences: [],
    competence: null,
    summary: {},
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [selectedBatch, setSelectedBatch] = useState(''),
    [selectedDestination, setSelectedDestination] = useState('');
  const load = async () => {
    if (!organizationId) return;
    try {
      const r = await loadSusBillingCockpit({ organizationId, unitId, competence });
      setData(r);
    } catch (err) {
      setError(err.message || 'Não foi possível carregar o cockpit SUS.');
    }
  };
  useEffect(() => {
    load();
  }, [organizationId, unitId, competence]);
  useEffect(() => {
    if (!selectedBatch && batches[0]) setSelectedBatch(batches[0].id);
  }, [batches, selectedBatch]);
  const openIssues = useMemo(() => data.issues.filter((i) => i.status === 'open'), [data.issues]);
  const federalDestinations = useMemo(
    () => data.sources.filter((s) => ['processing', 'interoperability'].includes(s.system_role)),
    [data.sources],
  );
  const run = async (fn, success) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fn();
      if (success) setNotice(typeof success === 'function' ? success(r) : success);
      await load();
      onChanged?.();
      return r;
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a operação.');
    } finally {
      setBusy(false);
    }
  };
  const preaudit = () =>
    run(
      () => runSusPreAudit({ organizationId, unitId, competence }),
      (r) =>
        `Pré-auditoria concluída: ${r.events || 0} evento(s), ${r.open_issues || 0} crítica(s) aberta(s).`,
    );
  const syncReference = (type) =>
    run(
      () => syncBillingReferenceData({ organizationId, unitId, competence, referenceType: type }),
      (r) =>
        `${type} ${competence} sincronizado: ${(r.records || 0).toLocaleString('pt-BR')} registro(s) processado(s).`,
    );
  const prepare = () => {
    if (!selectedBatch || !selectedDestination) {
      setError('Selecione um lote e um destino antes de preparar a remessa.');
      return;
    }
    const batch = batches.find((b) => b.id === selectedBatch);
    return run(
      () =>
        prepareSusTransmission({
          batchId: selectedBatch,
          destinationSystemId: selectedDestination,
          transmissionType: batch?.billing_type || 'other',
        }),
      (r) =>
        r.blocking_issues
          ? `Remessa criada como rascunho: ${r.blocking_issues} crítica(s) impeditiva(s).`
          : 'Rascunho interno criado. Nenhum arquivo oficial foi gerado ou transmitido.',
    );
  };
  const connected = data.sources.filter((s) =>
    ['connected', 'production'].includes(s.status),
  ).length;
  return (
    <section className="mb-6 space-y-4">
      <div className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.15em] text-muted-foreground">
              <Network className="h-4 w-4 text-primary" />
              Faturamento SUS Unificado
            </div>
            <h2 className="mt-2 font-heading text-xl font-semibold">
              Cockpit de regulação, produção e remessas
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              O ETHRA organiza o preparo e o acompanhamento do faturamento. Os aplicativos oficiais
              de captação e processamento continuam no fluxo até a homologação de cada adaptador.
            </p>
          </div>
          <Button variant="outline" disabled={busy || !competence} onClick={preaudit}>
            <RefreshCcw className={`mr-2 h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Rodar pré-auditoria
          </Button>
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
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <Mini label="Sistemas mapeados" value={data.sources.length} icon={ServerCog} />
          <Mini label="Integrações em produção" value={connected} icon={CheckCircle2} />
          <Mini
            label="Arquivos em homologação"
            value={data.summary?.imports_pending || 0}
            icon={Database}
          />
          <Mini
            label="Críticas abertas"
            value={data.summary?.open_issues || 0}
            icon={AlertTriangle}
            warn={(data.summary?.open_issues || 0) > 0}
          />
          <Mini
            label="Bloqueantes"
            value={data.summary?.blocking_issues || 0}
            icon={AlertTriangle}
            warn={(data.summary?.blocking_issues || 0) > 0}
          />
          <Mini
            label="Remessas em aberto"
            value={data.summary?.transmissions_open || 0}
            icon={Send}
          />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_.65fr]">
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" />
            <div>
              <h3 className="font-heading font-semibold">Mapa das integrações</h3>
              <p className="text-xs text-muted-foreground">Municipal → Estadual → Federal</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {data.sources.map((s) => (
              <div key={s.id} className="rounded-xl border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{s.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {SUS_AUTHORITY_LABELS[s.authority_level] || s.authority_level} •{' '}
                      {s.authority_name}
                    </p>
                  </div>
                  <StatusBadge
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SUS_SOURCE_STATUS_CLASS[s.status] || 'bg-muted text-muted-foreground'}`}
                  >
                    {SUS_SOURCE_STATUS_LABELS[s.status] || s.status}
                  </StatusBadge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {(s.supported_flows || []).map((x) => (
                    <span
                      key={x}
                      className="rounded-md bg-muted/60 px-2 py-1 text-[10px] font-medium"
                    >
                      {x}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">{s.notes}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-primary" />
            <h3 className="font-heading font-semibold">Bases de referência</h3>
          </div>
          <div className="mt-4 space-y-3">
            {['SIGTAP', 'CNES', 'MIRA', 'RIRA'].map((type) => {
              const row = data.references.find(
                (r) =>
                  r.reference_type === type &&
                  (!competence || !r.competence || r.competence === competence),
              );
              const required = ['SIGTAP', 'CNES'].includes(type);
              const synced = row?.status === 'synced';
              const label = synced ? 'Sincronizado' : required ? 'Pendente' : 'Planejado';
              const badge = synced
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : required
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600';
              return (
                <div key={type} className="rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{type}</p>
                      <p className="text-xs text-muted-foreground">
                        {row?.competence || competence || 'Sem competência'}
                        {row?.records_count
                          ? ` • ${row.records_count.toLocaleString('pt-BR')} registro(s)`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge}`}
                    >
                      {label}
                    </span>
                  </div>
                  {required && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2 h-7 px-2 text-[11px]"
                      disabled={busy || !competence}
                      onClick={() => syncReference(type)}
                    >
                      <RefreshCcw className={`mr-1.5 h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                      {synced ? 'Atualizar referência' : 'Sincronizar agora'}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            <strong>SIGTAP e CNES</strong> são os gates obrigatórios da competência. MIRA/RIRA
            permanecem planejados para interoperabilidade regulatória e não bloqueiam o faturamento
            nesta fase.
          </p>
        </div>
      </div>

      <BillingIntegrationMatrix
        organizationId={organizationId}
        unitId={unitId}
        sources={data.sources}
        onChanged={load}
      />

      <BillingCompetencePanel
        organizationId={organizationId}
        unitId={unitId}
        competence={competence}
        row={data.competence}
        onChanged={load}
      />

      <BillingImportCenter
        organizationId={organizationId}
        unitId={unitId}
        competence={competence}
        sources={data.sources}
        profiles={data.profiles || []}
        imports={data.imports}
        onChanged={load}
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_.8fr]">
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-heading font-semibold">Críticas da pré-auditoria</h3>
              <p className="text-xs text-muted-foreground">
                Correções antes da geração de BPA/APAC/AIH.
              </p>
            </div>
            <span className="rounded-full border px-2 py-1 text-xs font-semibold">
              {openIssues.length} aberta(s)
            </span>
          </div>
          <div className="mt-4 space-y-2">
            {openIssues.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Nenhuma crítica aberta para esta competência.
              </div>
            ) : (
              openIssues.slice(0, 8).map((issue) => (
                <div key={issue.id} className="rounded-xl border p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SUS_VALIDATION_SEVERITY_CLASS[issue.severity] || ''}`}
                        >
                          {issue.severity}
                        </span>
                        <strong className="text-sm">{issue.title}</strong>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {issue.message}
                      </p>
                      <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {issue.rule_source} • {issue.code}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () =>
                            resolveSusIssue({
                              issueId: issue.id,
                              resolutionNote: 'Revisado e resolvido no cockpit SUS.',
                            }),
                          'Crítica encerrada.',
                        )
                      }
                    >
                      Resolver
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <h3 className="font-heading font-semibold">Preparar rascunho de remessa</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Cria somente um rascunho interno a partir de um lote conferido. Geração, envio e
            confirmação oficiais permanecem bloqueados até a homologação do formato e do fluxo
            utilizado pelo faturamento.
          </p>
          <div className="mt-4 grid gap-3">
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
            >
              <option value="">Selecione o lote</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_number} — {b.competence} — {b.billing_type}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={selectedDestination}
              onChange={(e) => setSelectedDestination(e.target.value)}
            >
              <option value="">Sistema de destino</option>
              {federalDestinations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button disabled={busy || !selectedBatch || !selectedDestination} onClick={prepare}>
              <Send className="mr-2 h-4 w-4" />
              Preparar remessa
            </Button>
          </div>
          <div className="mt-4 space-y-2">
            {data.transmissions.slice(0, 5).map((t) => (
              <div key={t.id} className="rounded-lg border px-3 py-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold">
                      {t.transmission_type} • {t.competence}
                    </span>
                    <p className="mt-1 break-words text-[11px] leading-4 text-muted-foreground">
                      {t.external_protocol
                        ? `Protocolo ${t.external_protocol}`
                        : 'Sem protocolo externo'}
                      {t.response_summary ? ` • ${t.response_summary}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {SUS_TRANSMISSION_STATUS_LABELS[t.status] || t.status}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                  A alteração de envio, aceite e encerramento oficial está bloqueada até homologação
                  do adaptador e conferência das evidências de processamento.
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Mini({ label, value, icon: Icon, warn = false }) {
  return (
    <div className="rounded-xl border bg-background/60 p-4">
      <Icon className={`h-4 w-4 ${warn ? 'text-amber-600' : 'text-primary'}`} />
      <p className="mt-2 text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs leading-4 text-muted-foreground">{label}</p>
    </div>
  );
}
