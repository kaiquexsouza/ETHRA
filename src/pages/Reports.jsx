import StatusBadge from '@/components/common/StatusBadge';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { useAuth } from '@/lib/AuthContext';
import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  PROCESS_STAGE_LABELS,
  PROCESS_STATUS_LABELS,
} from '@/modules/processes/config/processConfig';
import { loadReportingWorkspace } from '@/modules/governance/services/oversightService';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (v) => String(v ?? '').replaceAll('"', '""');

export default function Reports() {
  const activeUnit = useActiveUnit();
  const { effectivePermissions, isExperienceSimulation } = useAuth();
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const query = useQuery({
    queryKey: ['accountability-report', activeUnit.scopeKey],
    queryFn: () =>
      loadReportingWorkspace({
        unitId: activeUnit.unitId,
        previewPermissions: isExperienceSimulation ? effectivePermissions : undefined,
      }),
    enabled: activeUnit.hasScope,
    retry: false,
    gcTime: 0,
  });
  const empty = {
    processes: [],
    contracts: [],
    payments: [],
    partnerships: [],
    funding: [],
    allocations: [],
    titles: [],
    settlements: [],
    production: [],
  };
  const data = query.isError ? empty : query.data || empty;
  const busy = activeUnit.loading || (activeUnit.hasScope && query.isPending);
  const error = activeUnit.error || query.error?.message || '';
  const load = () => query.refetch();
  const scoped = useMemo(
    () => data.processes.filter((p) => !year || String(p.year) === year),
    [data.processes, year],
  );
  const contracts = useMemo(
    () =>
      data.contracts.filter(
        (c) =>
          !year ||
          String(new Date(`${c.start_date || c.signature_date}T00:00:00`).getFullYear()) === year,
      ),
    [data.contracts, year],
  );
  const purchases = scoped.filter((p) => p.process_type === 'purchase');
  const contracting = scoped.filter((p) => p.process_type === 'contracting');
  const activeContracts = contracts.filter((c) => ['active', 'renewal'].includes(c.status));
  const paid = data.settlements
    .filter(
      (row) =>
        row.title_type === 'payable' && (!year || String(row.settlement_date).startsWith(year)),
    )
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const allocations = data.allocations.filter(
    (row) => !year || String(row.created_at).startsWith(year),
  );
  const allocated = allocations.reduce((sum, row) => sum + Number(row.allocated_value || 0), 0);
  const production = data.production.filter(
    (row) => !year || String(row.competence).startsWith(year),
  );
  const exportCsv = () => {
    const rows = [
      ['Protocolo', 'Tipo', 'Assunto', 'Status', 'Etapa', 'Ano'],
      ...scoped.map((p) => [
        p.protocol_number,
        p.process_type,
        p.subject,
        p.status,
        p.current_stage,
        p.year,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${esc(v)}"`).join(';')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ethra-processos-${year || 'todos'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Inteligência operacional"
        title="Relatórios e indicadores"
        description="Visão consolidada de processos, contratos, execução financeira e governança. Indicadores respeitam os dados acessíveis ao usuário autenticado."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={busy}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Atualizar
            </Button>
            <Button variant="outline" onClick={exportCsv}>
              <Download className="mr-2 h-4 w-4" />
              Exportar processos
            </Button>
          </div>
        }
      />
      <div className="mb-4">
        <ActiveUnitSummary />
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="mb-5 flex items-center gap-3">
        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="h-10 rounded-lg border bg-card px-3 text-sm"
        >
          <option value="">Todos os anos</option>
          {[2026, 2027, 2028, 2029, 2030].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Compras" value={purchases.length} />
        <Metric label="Contratações" value={contracting.length} />
        <Metric label="Contratos ativos" value={activeContracts.length} />
        <Metric label="Baixas financeiras no período" value={money(paid)} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-lg font-semibold">Processos por status</h2>
          </div>
          <div className="mt-4 space-y-3">
            {Object.entries(group(scoped, 'status')).map(([k, v]) => (
              <Bar key={k} label={PROCESS_STATUS_LABELS[k] || k} value={v} total={scoped.length} />
            ))}
          </div>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-heading text-lg font-semibold">Governança do recurso</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Small label="Parcerias" value={data.partnerships.length} />
            <Small label="Fontes de recurso" value={data.funding.length} />
            <Small label="Vínculos de execução" value={allocations.length} />
            <Small label="Valor vinculado" value={money(allocated)} />
          </div>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            Os vínculos de execução conectam processos, contratos e pagamentos à parceria, plano de
            trabalho, meta e fonte de recurso.
          </p>
        </section>
      </div>
      <section className="mt-5 overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">
            Produção contratual e prestação de contas
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Origem no Faturamento, obrigação contratual e título financeiro, sem expor o prontuário.
          </p>
        </div>
        {production.length ? (
          production.map((row) => {
            const contract = data.contracts.find((item) => item.id === row.contract_id);
            const title = data.titles.find((item) => item.id === row.financial_title_id);
            return (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4"
              >
                <div>
                  <p className="font-medium">
                    {contract?.contract_number || 'Contrato'} · {row.supplier_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.competence} · {row.billing_event_ids.length} lançamento(s) por paciente ·{' '}
                    {row.contract_billing_entry_ids.length} agregado(s) ·{' '}
                    {money(row.production_value)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {title
                      ? title.title_number + ' · baixado ' + money(title.settled_value)
                      : 'Obrigação disponível; aguarda projeção no Financeiro'}
                  </p>
                </div>
                <Link className="text-sm font-medium text-primary" to="/financeiro">
                  Abrir Financeiro →
                </Link>
              </div>
            );
          })
        ) : (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            {busy
              ? 'Carregando rastreabilidade...'
              : 'Nenhuma produção contratual encaminhada neste período.'}
          </p>
        )}
      </section>
      <section className="mt-5 overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">Processos no período</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Assunto</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Etapa</th>
              </tr>
            </thead>
            <tbody>
              {scoped.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{p.protocol_number}</td>
                  <td className="px-4 py-3">
                    {p.process_type === 'purchase' ? 'Compra' : 'Contratação'}
                  </td>
                  <td className="px-4 py-3">{p.subject}</td>
                  <td className="px-4 py-3">
                    <StatusBadge>{PROCESS_STATUS_LABELS[p.status] || p.status}</StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    {PROCESS_STAGE_LABELS[p.current_stage] || p.current_stage}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
function group(rows, key) {
  return rows.reduce((acc, row) => {
    const k = row[key] || 'sem_status';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
}
function Metric({ label, value }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}
function Small({ label, value }) {
  return (
    <div className="rounded-lg bg-muted/25 p-3">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}
function Bar({ label, value, total }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full brand-gradient" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
