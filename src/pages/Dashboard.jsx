import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingCart,
  FileSignature,
  FileCheck2,
  AlertTriangle,
  Scale,
  Plus,
  ArrowRight,
  Clock3,
  CalendarClock,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { daysUntil, deadlineLabel } from '@/lib/deadlines';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  PROCESS_STAGE_LABELS,
  PROCESS_STATUS_LABELS,
} from '@/modules/processes/config/processConfig';
import { loadDashboardWorkspace } from '@/modules/governance/services/oversightService';
import PersonaDashboard from '@/modules/administration/components/PersonaDashboard';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';

export default function Dashboard() {
  const { experiencePersona } = useAuth();
  return experiencePersona ? (
    <PersonaDashboard persona={experiencePersona} />
  ) : (
    <InstitutionalDashboard />
  );
}

function InstitutionalDashboard() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const { unitId: unit } = useActiveUnit();
  const [processes, setProcesses] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [docs, setDocs] = useState([]);
  const [supplierCertificates, setSupplierCertificates] = useState([]);
  const [units, setUnits] = useState([]);
  const [error, setError] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const load = () =>
    loadDashboardWorkspace()
      .then(({ processes, contracts, documents, supplierCertificates, units }) => {
        setProcesses(processes);
        setContracts(contracts);
        setDocs(documents);
        setSupplierCertificates(supplierCertificates || []);
        setUnits(units);
      })
      .catch(() => setError('Não foi possível atualizar todos os indicadores agora.'));
  useEffect(() => {
    load();
  }, []);
  const selectedUnit = units.find((u) => u.id === unit);
  const scopedProcesses = useMemo(
    () =>
      processes.filter((p) => (!unit || p.unit_id === unit) && (!year || String(p.year) === year)),
    [processes, unit, year],
  );
  const contractTouchesYear = (contract, selectedYear) => {
    if (!selectedYear) return true;
    const start = contract.start_date || contract.signature_date || '';
    const end = contract.end_date || '';
    const yearStart = `${selectedYear}-01-01`;
    const yearEnd = `${selectedYear}-12-31`;
    return (!start || start <= yearEnd) && (!end || end >= yearStart);
  };
  const scopedContracts = useMemo(
    () => contracts.filter((c) => (!unit || c.unit_id === unit) && contractTouchesYear(c, year)),
    [contracts, unit, year],
  );
  const organizationActiveContracts = useMemo(
    () =>
      contracts.filter(
        (c) => ['active', 'renewal'].includes(c.status) && contractTouchesYear(c, year),
      ),
    [contracts, year],
  );
  const activeByUnit = useMemo(
    () =>
      units.map((u) => ({
        ...u,
        count: organizationActiveContracts.filter((c) => c.unit_id === u.id).length,
      })),
    [units, organizationActiveContracts],
  );
  const activePurchases = scopedProcesses.filter(
    (p) =>
      p.process_type === 'purchase' && !['completed', 'cancelled', 'rejected'].includes(p.status),
  );
  const activeContracting = scopedProcesses.filter(
    (p) =>
      p.process_type === 'contracting' &&
      !['completed', 'cancelled', 'rejected'].includes(p.status),
  );
  const activeContracts = scopedContracts.filter(
    (c) => c.status === 'active' || c.status === 'renewal',
  );
  const legal = scopedProcesses.filter((p) =>
    ['legal_review', 'legal_adjustment'].includes(p.current_stage),
  );
  const deadlineItems = useMemo(
    () =>
      [
        ...contracts
          .filter((c) => !unit || c.unit_id === unit)
          .map((c) => ({
            id: c.id,
            type: 'Contrato',
            name: `Contrato ${c.contract_number}`,
            detail: c.supplier_name,
            date: c.end_date,
            days: daysUntil(c.end_date),
          })),
        ...docs
          .filter((d) => !unit || d.unit_id === unit)
          .map((d) => ({
            id: d.id,
            type: 'Institucional',
            name: d.name,
            detail: d.document_type,
            date: d.expiry_date,
            days: daysUntil(d.expiry_date),
          })),
        ...supplierCertificates.map((certificate) => ({
          id: certificate.id,
          type: 'Certidão fornecedor',
          name: certificate.supplier_name || 'Fornecedor',
          detail:
            {
              municipal_rio_verde: 'CND Municipal — Rio Verde',
              state_goias: 'CND Estadual — Goiás',
              federal: 'CND Federal — RFB/PGFN',
              labor: 'CNDT — Trabalhista',
            }[certificate.certificate_type] || 'Certidão',
          date: certificate.expiry_date,
          days: daysUntil(certificate.expiry_date),
        })),
      ]
        .filter((x) => x.days != null && x.days <= 90)
        .sort((a, b) => a.days - b.days),
    [contracts, docs, supplierCertificates, unit],
  );
  const critical = deadlineItems.filter((x) => x.days <= 30);
  const expired = deadlineItems.filter((x) => x.days < 0);
  const recent = [...scopedProcesses]
    .sort((a, b) => Date.parse(b.last_movement_at) - Date.parse(a.last_movement_at))
    .slice(0, 6);
  // "[DEMO] Sofia Aquarela" greets as "Sofia", not "[DEMO]".
  const firstName =
    (user?.full_name || '')
      .replace(/^\s*\[[^\]]*\]\s*/, '')
      .trim()
      .split(' ')[0] || 'Olá';
  const isAdmin = effectiveIsAdmin;
  const departmentProcesses = scopedProcesses.filter(
    (process) =>
      process.requester_user_id === user?.id ||
      process.current_responsible_user_id === user?.id ||
      (user?.department_id &&
        [
          process.requester_department_id,
          process.target_department_id,
          process.current_department_id,
        ].includes(user.department_id)),
  );
  const myRequests = departmentProcesses.filter(
    (process) => process.requester_user_id === user?.id,
  );
  const awaitingCorrection = myRequests.filter((process) => process.status === 'returned');
  const awaitingApproval = departmentProcesses.filter(
    (process) =>
      (process.coordinator_user_id === user?.id &&
        process.coordinator_approval_status === 'pending') ||
      (process.current_responsible_user_id === user?.id &&
        process.current_stage === 'coordinator_approval'),
  );
  const departmentPurchases = departmentProcesses.filter(
    (process) =>
      process.process_type === 'purchase' &&
      !['completed', 'cancelled', 'rejected'].includes(process.status),
  );
  const departmentContracting = departmentProcesses.filter(
    (process) =>
      process.process_type === 'contracting' &&
      !['completed', 'cancelled', 'rejected'].includes(process.status),
  );
  const awaitingReceipt = departmentPurchases.filter((process) =>
    ['awaiting_delivery', 'receiving', 'awaiting_attestation'].includes(process.current_stage),
  );
  const departmentProcessIds = new Set(departmentProcesses.map((process) => process.id));
  const departmentContracts = scopedContracts.filter(
    (contract) =>
      departmentProcessIds.has(contract.process_id) &&
      ['active', 'renewal'].includes(contract.status),
  );
  const myWorkRecent = [...departmentProcesses]
    .sort((a, b) => Date.parse(b.last_movement_at || 0) - Date.parse(a.last_movement_at || 0))
    .slice(0, 8);

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        eyebrow="Visão institucional"
        title={`Olá, ${firstName}.`}
        description={`Acompanhe a operação ${selectedUnit ? `da ${selectedUnit.code}` : 'consolidada'} em um único lugar.`}
        action={
          <div className="flex gap-2">
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="h-10 rounded-lg border bg-card px-3 text-sm font-medium"
            >
              <option value="">Todos os anos</option>
              {[2026, 2027, 2028, 2029, 2030].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <Button asChild>
              <Link to="/protocolos/novo">
                <Plus className="mr-2 h-4 w-4" />
                Novo processo
              </Link>
            </Button>
          </div>
        }
      />
      {error && (
        <div className="mb-5 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {!isAdmin && (
        <AdministrativeMyWork
          user={user}
          processes={myWorkRecent}
          myRequests={myRequests.length}
          awaitingCorrection={awaitingCorrection.length}
          awaitingApproval={awaitingApproval.length}
          purchases={departmentPurchases.length}
          contracting={departmentContracting.length}
          awaitingReceipt={awaitingReceipt.length}
          contracts={departmentContracts.length}
          canCreate={hasPermission('process.create')}
        />
      )}

      {isAdmin && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            icon={ShoppingCart}
            label="Compras em andamento"
            value={activePurchases.length}
            detail="Processos ativos"
            to="/compras"
            tone="blue"
          />
          <Metric
            icon={FileSignature}
            label="Contratações em andamento"
            value={activeContracting.length}
            detail={`${legal.length} no Jurídico`}
            to="/contratos"
            tone="teal"
          />
          <Metric
            icon={FileCheck2}
            label="Contratos vigentes"
            value={activeContracts.length}
            detail={`${organizationActiveContracts.length} no total das unidades`}
            to="/contratos"
            tone="green"
          />
          <Metric
            icon={AlertTriangle}
            label="Vencimentos críticos"
            value={critical.length}
            detail={expired.length ? `${expired.length} vencido(s)` : 'Nenhum vencido'}
            to="/vencimentos"
            tone={critical.length ? 'red' : 'neutral'}
          />
        </section>
      )}

      {isAdmin && (
        <section className="mt-6 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold">Carteira contratual vigente</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Contratos cuja vigência alcança {year || 'o período selecionado'}, independentemente
                do ano em que foram assinados.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link to="/contratos/vigentes">Abrir contratos</Link>
            </Button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <ContractCount
              label="Total das unidades"
              value={organizationActiveContracts.length}
              detail="Unidades cadastradas"
            />
            {activeByUnit.map((row) => (
              <ContractCount key={row.id} label={row.code} value={row.count} detail={row.name} />
            ))}
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_.75fr]">
          <div className="surface-card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="font-heading text-lg font-semibold">Processos recentes</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Últimas movimentações da unidade e período selecionados.
                </p>
              </div>
              <Link
                to="/protocolos"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Ver todos <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-muted/45 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Protocolo</th>
                    <th className="px-5 py-3">Assunto</th>
                    <th className="px-5 py-3">Etapa</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Atualizado</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                        Nenhum processo neste filtro.
                      </td>
                    </tr>
                  ) : (
                    recent.map((p) => (
                      <tr key={p.id} className="border-t transition-colors hover:bg-muted/25">
                        <td className="px-5 py-3.5">
                          <Link
                            to={`/protocolos/${p.id}`}
                            className="font-semibold text-foreground hover:text-primary"
                          >
                            {p.protocol_number}
                          </Link>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            {p.process_type === 'purchase' ? 'Compra' : 'Contratação'}
                          </span>
                        </td>
                        <td className="max-w-sm px-5 py-3.5">
                          <p className="break-words font-medium leading-5">{p.subject}</p>
                        </td>
                        <td className="px-5 py-3.5 text-muted-foreground">
                          {PROCESS_STAGE_LABELS[p.current_stage] || p.current_stage}
                        </td>
                        <td className="w-px whitespace-nowrap px-5 py-3.5">
                          <StatusBadge className="rounded-full border bg-background px-2.5 py-1 text-xs font-medium">
                            {PROCESS_STATUS_LABELS[p.status] || p.status}
                          </StatusBadge>
                        </td>
                        <td className="w-px whitespace-nowrap px-5 py-3.5 text-muted-foreground">
                          {new Date(p.last_movement_at).toLocaleDateString('pt-BR')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="surface-card overflow-hidden">
            <div className="border-b px-5 py-4">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" />
                <h2 className="font-heading text-lg font-semibold">Radar de vencimentos</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Próximos 90 dias, ordenados por urgência.
              </p>
            </div>
            <div className="p-3">
              {deadlineItems.length === 0 ? (
                <div className="rounded-lg bg-muted/35 p-5 text-sm text-muted-foreground">
                  Nenhuma obrigação próxima do vencimento.
                </div>
              ) : (
                deadlineItems.slice(0, 6).map((item) => (
                  <div
                    key={`${item.type}-${item.id}`}
                    className="flex items-start gap-3 rounded-lg px-3 py-3 transition hover:bg-muted/35"
                  >
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.days < 0 ? 'bg-destructive' : item.days <= 30 ? 'bg-orange-500' : item.days <= 60 ? 'bg-amber-400' : 'bg-[#6ab54c]'}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold leading-5">{item.name}</p>
                          <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                            {item.detail || item.type}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-semibold ${item.days < 0 ? 'text-destructive' : item.days <= 30 ? 'text-orange-600' : 'text-muted-foreground'}`}
                        >
                          {deadlineLabel(item.days)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="border-t px-5 py-3">
              <Link
                to="/vencimentos"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Abrir radar completo <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="mt-6 grid gap-4 md:grid-cols-3">
          <Quick
            icon={Plus}
            title="Abrir solicitação"
            description="Inicie uma compra ou contratação."
            to="/protocolos/novo"
          />
          <Quick
            icon={Scale}
            title="Acompanhar Jurídico"
            description={`${legal.length} processo(s) aguardando análise ou ajuste.`}
            to="/contratos"
          />
          <Quick
            icon={Clock3}
            title="Revisar pendências"
            description={`${critical.length} vencimento(s) crítico(s) exigindo atenção.`}
            to="/vencimentos"
          />
        </section>
      )}
    </div>
  );
}

function AdministrativeMyWork({
  user,
  processes,
  myRequests,
  awaitingCorrection,
  awaitingApproval,
  purchases,
  contracting,
  awaitingReceipt,
  contracts,
  canCreate,
}) {
  return (
    <div className="space-y-5">
      <section className="surface-card p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
          Meu trabalho administrativo
        </p>
        <div className="mt-1 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold">O que precisa do seu setor agora</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Solicitações e processos vinculados a você ou ao seu setor. Informações financeiras e
              clínicas permanecem fora desta visão quando não fazem parte das suas permissões.
            </p>
          </div>
          {canCreate && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to="/protocolos/novo?type=purchase">
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  Nova compra
                </Link>
              </Button>
              <Button asChild>
                <Link to="/protocolos/novo?type=contracting">
                  <FileSignature className="mr-2 h-4 w-4" />
                  Nova contratação
                </Link>
              </Button>
            </div>
          )}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <WorkMetric label="Minhas solicitações" value={myRequests} />
          <WorkMetric label="Aguardando minha aprovação" value={awaitingApproval} attention />
          <WorkMetric label="Devolvidas para correção" value={awaitingCorrection} attention />
          <WorkMetric label="Aguardando recebimento" value={awaitingReceipt} />
          <WorkMetric label="Compras em andamento" value={purchases} />
          <WorkMetric label="Contratações em andamento" value={contracting} />
          <WorkMetric label="Contratos do setor" value={contracts} />
          <WorkMetric
            label="Meu setor"
            value={user?.department_id ? 'Vinculado' : 'Não definido'}
            compact
            attention={!user?.department_id}
          />
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h3 className="font-heading text-lg font-semibold">Minha fila de processos</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Processos recentes em que você ou seu setor participam.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to="/protocolos">Abrir todos</Link>
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/45 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Protocolo</th>
                <th className="px-5 py-3">Assunto</th>
                <th className="px-5 py-3">Etapa</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {processes.length ? (
                processes.map((process) => (
                  <tr key={process.id} className="border-t hover:bg-muted/25">
                    <td className="px-5 py-3">
                      <Link
                        className="font-semibold text-foreground hover:text-primary"
                        to={'/protocolos/' + process.id}
                      >
                        {process.protocol_number}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {process.process_type === 'purchase' ? 'Compra' : 'Contratação'}
                      </p>
                    </td>
                    <td className="max-w-sm px-5 py-3 font-medium">{process.subject}</td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {PROCESS_STAGE_LABELS[process.current_stage] || process.current_stage}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge>
                        {PROCESS_STATUS_LABELS[process.status] || process.status}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {process.last_movement_at
                        ? new Date(process.last_movement_at).toLocaleDateString('pt-BR')
                        : '—'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                    Nenhum processo do seu trabalho neste recorte.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function WorkMetric({ label, value, attention = false, compact = false }) {
  return (
    <div
      className={
        'rounded-xl border p-4 ' +
        (attention && Number(value || 0) > 0 ? 'status-warning' : 'bg-background')
      }
    >
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className={compact ? 'mt-2 text-base font-semibold' : 'mt-2 text-2xl font-semibold'}>
        {value}
      </p>
    </div>
  );
}

function Metric({ icon: Icon, label, value, detail, to, tone }) {
  const styles = {
    blue: 'bg-[#189bd2]/10 text-[#1689b9]',
    teal: 'bg-[#46ad7e]/10 text-[#328c68]',
    green: 'bg-[#6ab54c]/12 text-[#579b3f]',
    red: 'bg-destructive/10 text-destructive',
    neutral: 'bg-muted text-muted-foreground',
  };
  return (
    <Link to={to} className="metric-card group">
      <div className="flex items-start justify-between">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-lg ${styles[tone] || styles.neutral}`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <ArrowRight className="h-4 w-4 text-muted-foreground/40 transition group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>
      <p className="mt-5 text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tracking-tight">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{detail}</p>
    </Link>
  );
}
function ContractCount({ label, value, detail }) {
  return (
    <div className="rounded-xl border bg-muted/15 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground" title={detail}>
        {detail}
      </p>
    </div>
  );
}
function Quick({ icon: Icon, title, description, to }) {
  return (
    <Link
      to={to}
      className="surface-card group flex items-center gap-4 p-4 transition hover:border-primary/30"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg brand-gradient-soft text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <ArrowRight className="h-4 w-4 text-muted-foreground/50 transition group-hover:translate-x-0.5 group-hover:text-primary" />
    </Link>
  );
}
