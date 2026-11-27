import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  RefreshCw,
  ReceiptText,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import {
  CONTRACT_FINANCIAL_MODEL_LABELS,
  PAYMENT_STATUS_LABELS,
} from '@/modules/contracts/config/contractConfig';
import { formatBRL } from '@/modules/contracts/services/contractFinancials';
import {
  buildContractFinancialHealth,
  contractHealthLabel,
} from '@/modules/contracts/services/contractHealth';
import {
  loadContractFinanceDashboard,
  payContractObligation,
} from '@/modules/contracts/services/contractFinanceService';

const currentCompetence = () => {
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (value = '') => {
  const [y, m] = value.split('-');
  return m && y ? `${m}/${y}` : value;
};
const FINANCE_CONTRACT_STATE_KEY = 'ethra:finance:contracts:state';
const readFinanceContractState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(FINANCE_CONTRACT_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export default function ContractFinanceDashboard() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const [initialState] = useState(() => readFinanceContractState());
  const [competence, setCompetence] = useState(initialState.competence || currentCompetence());
  const [data, setData] = useState({
    contracts: [],
    suppliers: [],
    payments: [],
    reconciliations: [],
    reconciliation_history: [],
    monthly_limits: [],
    monthly_limit_history: [],
    payment_history: [],
    units: [],
  });
  const [busyId, setBusyId] = useState('');
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedContract, setSelectedContract] = useState(null);
  const [paymentForm, setPaymentForm] = useState({
    invoice_number: '',
    paid_value: '',
    payment_date: new Date().toISOString().slice(0, 10),
    invoice: null,
    proof: null,
    notes: '',
  });
  const [error, setError] = useState('');
  const canFinance = effectiveIsAdmin || hasPermission('finance.manage');

  const load = async () => {
    setError('');
    try {
      setData(
        await loadContractFinanceDashboard({
          organizationId: effectiveIsAdmin ? '' : user?.organization_id || '',
          unitId,
          competence,
        }),
      );
    } catch (e) {
      setError(e.message || 'Não foi possível carregar o painel financeiro.');
    }
  };
  useEffect(() => {
    if (canFinance) load();
  }, [competence, unitId, user?.organization_id, user?.role]);
  useEffect(() => {
    try {
      sessionStorage.setItem(FINANCE_CONTRACT_STATE_KEY, JSON.stringify({ competence, unitId }));
    } catch {
      // O painel continua funcional sem sessionStorage.
    }
  }, [competence, unitId]);

  const contracts = useMemo(
    () => data.contracts.filter((c) => !unitId || c.unit_id === unitId),
    [data.contracts, unitId],
  );
  const ids = useMemo(() => new Set(contracts.map((c) => c.id)), [contracts]);
  const reconciliations = data.reconciliations.filter((r) => ids.has(r.contract_id));
  const reconciliationHistory = (data.reconciliation_history || []).filter((r) =>
    ids.has(r.contract_id),
  );
  const monthlyLimitHistory = (data.monthly_limit_history || []).filter((r) =>
    ids.has(r.contract_id),
  );
  const payments = data.payments.filter((p) => ids.has(p.contract_id) && p.status !== 'cancelled');
  const production = reconciliations.reduce((s, r) => s + Number(r.production_value || 0), 0);
  const overage = reconciliations.reduce((s, r) => s + Number(r.overage_value || 0), 0);
  const paidFinance = payments
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + Number(p.paid_value || 0), 0);
  const pendingFinance = payments
    .filter((p) => ['pending', 'liquidated', 'partial'].includes(p.status))
    .reduce((s, p) => s + Math.max(0, Number(p.invoice_value || 0) - Number(p.paid_value || 0)), 0);
  const healthByContract = useMemo(
    () =>
      new Map(
        contracts.map((contract) => [
          contract.id,
          buildContractFinancialHealth(
            contract,
            reconciliationHistory,
            monthlyLimitHistory,
            competence,
          ),
        ]),
      ),
    [contracts, reconciliationHistory, monthlyLimitHistory, competence],
  );
  const riskContracts = contracts.filter((contract) => {
    if (contract.financial_model !== 'monthly_ceiling') return false;
    const status = healthByContract.get(contract.id)?.status;
    return ['insufficient', 'trend_risk'].includes(status);
  });
  const overageContracts = reconciliations.filter((row) => Number(row.overage_value || 0) > 0);
  const projectedShortfall = riskContracts.reduce((sum, contract) => {
    const health = healthByContract.get(contract.id);
    const worstBalance = Math.min(
      Number(health?.projectedBalance || 0),
      Number(health?.trendProjectedBalance || 0),
    );
    return sum + Math.max(0, -worstBalance);
  }, 0);
  const reconciliationFor = (id) => reconciliations.find((r) => r.contract_id === id);
  const limitFor = (id) => data.monthly_limits?.find((row) => row.contract_id === id);
  const unitFor = (id) => data.units.find((u) => u.id === id);
  const supplierFor = (contract) =>
    data.suppliers?.find(
      (supplier) =>
        supplier.id === contract.supplier_id ||
        (supplier.cnpj && supplier.cnpj === contract.supplier_cnpj),
    );

  const _openPayment = (payment, contract) => {
    const due = Math.max(0, Number(payment.invoice_value || 0) - Number(payment.paid_value || 0));
    setSelectedPayment(payment);
    setSelectedContract(contract);
    setPaymentForm({
      invoice_number: payment.invoice_number || '',
      paid_value: String(due || payment.invoice_value || ''),
      payment_date: new Date().toISOString().slice(0, 10),
      invoice: null,
      proof: null,
      notes: '',
    });
  };
  const savePayment = async (event) => {
    event.preventDefault();
    if (!selectedPayment) return;
    setBusyId(selectedPayment.id);
    setError('');
    try {
      const [invoice, proof] = await Promise.all([
        paymentForm.invoice
          ? uploadPrivatePdf(paymentForm.invoice)
          : Promise.resolve({ file_uri: '', file_name: '' }),
        paymentForm.proof
          ? uploadPrivatePdf(paymentForm.proof)
          : Promise.resolve({ file_uri: '', file_name: '' }),
      ]);
      await payContractObligation({
        paymentId: selectedPayment.id,
        invoiceNumber: paymentForm.invoice_number,
        paidValue: Number(String(paymentForm.paid_value || 0).replace(',', '.')),
        paymentDate: paymentForm.payment_date,
        invoiceFileUri: invoice.file_uri || '',
        invoiceFileName: invoice.file_name || '',
        proofFileUri: proof.file_uri || '',
        proofFileName: proof.file_name || '',
        notes: paymentForm.notes,
      });
      setSelectedPayment(null);
      setSelectedContract(null);
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível registrar o pagamento contratual.');
    } finally {
      setBusyId('');
    }
  };

  if (!canFinance)
    return (
      <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
        Seu perfil não possui acesso ao painel financeiro contratual.
      </div>
    );
  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        eyebrow="Contratos • Financeiro"
        title="Obrigações e pagamentos contratuais"
        description="O Financeiro recebe somente obrigações originadas no contrato: produção conferida pelo Faturamento ou valor mensal previsto no instrumento. Aqui o trabalho é conferir a demanda e pagar."
        action={
          <Button variant="outline" asChild>
            <Link to="/contratos/vigentes">Contratos vigentes</Link>
          </Button>
        }
      />
      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </div>
      )}
      <div className="mb-5 flex flex-wrap gap-3 rounded-xl border bg-card p-4">
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Competência
          <input
            type="month"
            value={competence}
            onChange={(e) => setCompetence(e.target.value)}
            className="mt-1 block h-10 rounded-lg border bg-background px-3 text-sm font-normal normal-case"
          />
        </label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Unidade
          <ActiveUnitSummary units={data.units} />
        </label>
        <Button className="self-end" variant="outline" onClick={load}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Atualizar
        </Button>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <Metric
          icon={Stethoscope}
          label="Contratos com movimento"
          value={reconciliations.length.toLocaleString('pt-BR')}
          detail={`Competência ${monthLabel(competence)}`}
        />
        <Metric
          icon={ReceiptText}
          label="Produção conferida"
          value={formatBRL(production)}
          detail={`${reconciliations.length} contrato(s) conciliado(s)`}
        />
        <Metric
          icon={AlertTriangle}
          label="Excedente de teto"
          value={formatBRL(overage)}
          detail={
            overage > 0
              ? `${overageContracts.length} contrato(s) acima do previsto/teto`
              : 'Nenhuma extrapolação conciliada'
          }
          attention={overage > 0}
        />
        <Metric
          icon={Banknote}
          label="Pago na competência"
          value={formatBRL(paidFinance)}
          detail={
            paidFinance > 0
              ? 'Valores informados como pagos e liquidados'
              : 'Nenhum pagamento registrado'
          }
        />
        <Metric
          icon={ReceiptText}
          label="Ainda a pagar"
          value={formatBRL(pendingFinance)}
          detail={
            pendingFinance > 0
              ? 'Liquidado, parcial ou pendente'
              : 'Nenhuma obrigação pendente nesta competência'
          }
          attention={pendingFinance > 0}
        />
        <Metric
          icon={ShieldAlert}
          label="Risco de saldo"
          value={riskContracts.length.toLocaleString('pt-BR')}
          detail={
            riskContracts.length
              ? `Déficit potencial até ${formatBRL(projectedShortfall)}`
              : 'Nenhuma insuficiência projetada'
          }
          attention={riskContracts.length > 0}
        />
      </section>

      <section className="mt-6 overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">
            Processos financeiros da competência
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Cruzamento do relatório de saldo com contrato, processo, Nota Fiscal, liquidação e
            pagamento. Pagamentos estimados por vigência não entram nesta tabela.
          </p>
        </div>
        {payments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="px-4 py-3">Processo</th>
                  <th className="px-4 py-3">Contrato / PJ</th>
                  <th className="px-4 py-3">NF</th>
                  <th className="px-4 py-3">Liquidado</th>
                  <th className="px-4 py-3">Pago</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {payments
                  .slice()
                  .sort((a, b) =>
                    String(a.source_process_number || '').localeCompare(
                      String(b.source_process_number || ''),
                      'pt-BR',
                      { numeric: true },
                    ),
                  )
                  .map((payment) => {
                    const contract = contracts.find((item) => item.id === payment.contract_id);
                    return (
                      <tr key={payment.id} className="border-t">
                        <td className="px-4 py-3 font-semibold">
                          {payment.source_process_number || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{contract?.contract_number || '—'}</p>
                          <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                            {contract?.supplier_name || 'Prestador'}
                          </p>
                        </td>
                        <td className="px-4 py-3">{payment.invoice_number || '—'}</td>
                        <td className="px-4 py-3 font-medium">
                          {formatBRL(payment.invoice_value)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">
                          {formatBRL(payment.paid_value)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            className={
                              payment.status === 'paid'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : undefined
                            }
                          >
                            {PAYMENT_STATUS_LABELS[payment.status] || payment.status}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {contract && (
                            <Button size="sm" variant="ghost" asChild>
                              <Link to={`/contratos/vigentes/${contract.id}`}>
                                Abrir <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-center text-sm text-muted-foreground">
            Nenhum processo financeiro registrado para esta competência.
          </div>
        )}
      </section>

      <section className="mt-6 rounded-xl border bg-card p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-heading text-lg font-semibold">Leitura rápida da competência</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              O texto explica o gráfico: CEMAB acompanha produção sem teto; contratos configurados
              com teto mostram consumo e eventual excedente.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {reconciliations.length ? (
            reconciliations.map((row) => (
              <div
                key={row.id}
                className={`finance-insight-enter rounded-xl border p-4 ${Number(row.overage_value || 0) > 0 ? 'border-amber-300 bg-amber-50/50' : 'bg-muted/15'}`}
              >
                <div className="flex items-start gap-3">
                  {Number(row.overage_value || 0) > 0 ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  )}
                  <div>
                    <p className="text-sm font-semibold">{row.supplier_name}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{row.summary}</p>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="lg:col-span-2 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Ainda não há contratos conciliados nesta competência. Use “Conferir produção” na lista
              abaixo.
            </div>
          )}
        </div>
      </section>

      <section className="mt-6 overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">Contratos e produção</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            O teto é informativo e de controle. Extrapolação não cancela nem descarta procedimentos.
          </p>
        </div>
        <div className="divide-y">
          {contracts.length ? (
            contracts.map((contract) => {
              const row = reconciliationFor(contract.id);
              const payment = payments.find((p) => p.contract_id === contract.id);
              const health = healthByContract.get(contract.id);
              const competenceLimit = limitFor(contract.id);
              const ceiling = Number(
                competenceLimit?.ceiling_amount ?? contract.monthly_ceiling ?? 0,
              );
              const value = Number(row?.production_value || 0);
              const pct =
                contract.financial_model === 'monthly_ceiling' && ceiling > 0
                  ? Math.min(130, (value / ceiling) * 100)
                  : 0;
              const selectedOveragePct =
                Number(row?.overage_percent || 0) ||
                (ceiling > 0 && Number(row?.overage_value || 0) > 0
                  ? (Number(row.overage_value) / ceiling) * 100
                  : 0);
              const unit = unitFor(contract.unit_id);
              const supplier = supplierFor(contract);
              const fiscalStatus =
                {
                  regular: 'Regular',
                  expiring: 'CND a vencer',
                  irregular: 'Irregular',
                  pending: 'Regularidade pendente',
                }[supplier?.fiscal_regularity_status] || 'Regularidade pendente';
              return (
                <div key={contract.id} className="p-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          className="font-semibold hover:underline"
                          to={`/contratos/vigentes/${contract.id}`}
                        >
                          {contract.contract_number} · {contract.supplier_name}
                        </Link>
                        <StatusBadge>{unit?.code || 'Unidade'}</StatusBadge>
                        <StatusBadge
                          className={
                            supplier?.fiscal_regularity_status === 'regular'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : supplier?.fiscal_regularity_status === 'irregular'
                                ? 'border-red-200 bg-red-50 text-red-800'
                                : 'border-amber-200 bg-amber-50 text-amber-900'
                          }
                        >
                          {fiscalStatus}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {
                          CONTRACT_FINANCIAL_MODEL_LABELS[
                            contract.financial_model || 'production_no_ceiling'
                          ]
                        }
                      </p>
                      {contract.billing_reconciliation_enabled === false ? (
                        <div className="mt-3 rounded-lg bg-muted/30 p-3 text-sm">
                          <p>
                            Valor contratual da competência:{' '}
                            <strong>
                              {ceiling > 0 ? formatBRL(ceiling) : formatBRL(contract.monthly_value)}
                            </strong>
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {payment
                              ? `Financeiro: ${formatBRL(payment.invoice_value || 0)} lançado • ${PAYMENT_STATUS_LABELS?.[payment.status] || payment.status}`
                              : row?.is_estimated
                                ? `Estimativa ETHRA por vigência/valor mensal: ${formatBRL(row.production_value || 0)}. Ainda sem relatório de saldo ou NF desta competência.`
                                : row
                                  ? `Execução controlada: ${formatBRL(row.production_value || 0)}.`
                                  : 'Ainda sem lançamento financeiro nesta competência.'}
                          </p>
                        </div>
                      ) : contract.financial_model === 'monthly_ceiling' ? (
                        <>
                          <div className="mt-3 flex items-center justify-between text-xs">
                            <span>Produção {formatBRL(value)}</span>
                            <span>
                              Teto {ceiling > 0 ? formatBRL(ceiling) : 'não informado'}
                              {competenceLimit ? ' • competência' : ''}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full transition-[width] duration-700 ease-out ${Number(row?.overage_value || 0) > 0 ? 'bg-amber-500' : 'brand-gradient'}`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          {Number(row?.overage_value || 0) > 0 && (
                            <p className="mt-1 text-xs font-semibold text-amber-700">
                              Excedente: {formatBRL(row.overage_value)} (+
                              {selectedOveragePct.toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                              %) — conferir, sem bloqueio automático.
                            </p>
                          )}
                          {health && (
                            <div
                              className={`mt-3 rounded-lg border p-3 text-xs leading-5 ${
                                health.status === 'insufficient'
                                  ? 'border-red-200 bg-red-50 text-red-900'
                                  : health.status === 'trend_risk'
                                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                                    : 'bg-muted/20 text-muted-foreground'
                              }`}
                            >
                              <p>
                                <strong>{contractHealthLabel(health.status)}.</strong> Saldo após{' '}
                                {health.lastCompetence
                                  ? monthLabel(health.lastCompetence)
                                  : 'a última competência'}
                                : <strong>{formatBRL(health.remainingBalance)}</strong>.
                              </p>
                              {health.status === 'insufficient' ? (
                                <p className="mt-1">
                                  Pela programação contratual, faltam{' '}
                                  <strong>{formatBRL(Math.abs(health.projectedBalance))}</strong>
                                  {health.exhaustionCompetence
                                    ? `; saldo tende a se esgotar em ${monthLabel(health.exhaustionCompetence)}`
                                    : ''}
                                  .
                                </p>
                              ) : health.status === 'trend_risk' ? (
                                <p className="mt-1">
                                  Pela média das 3 competências mais recentes, a projeção chega a{' '}
                                  <strong>
                                    {formatBRL(Math.abs(health.trendProjectedBalance))}
                                  </strong>{' '}
                                  de insuficiência
                                  {health.exhaustionCompetence
                                    ? ` em ${monthLabel(health.exhaustionCompetence)}`
                                    : ''}
                                  .
                                </p>
                              ) : (
                                <p className="mt-1">
                                  Saldo projetado ao fim da vigência:{' '}
                                  <strong>{formatBRL(health.projectedBalance)}</strong>.
                                </p>
                              )}
                              {health.overageMonths > 0 && (
                                <p className="mt-1">
                                  Excedentes acumulados:{' '}
                                  <strong>{formatBRL(health.totalOverage)}</strong> em{' '}
                                  {health.overageMonths} competência(s)
                                  {health.largestOverage
                                    ? `; maior ocorrência: +${Number(
                                        health.largestOverage.overage_percent || 0,
                                      ).toLocaleString('pt-BR', {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 2,
                                      })}% em ${monthLabel(health.largestOverage.competence)}`
                                    : ''}
                                  .
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="mt-3 text-sm text-muted-foreground">
                          Produção da competência:{' '}
                          <strong className="text-foreground">{formatBRL(value)}</strong> · sem teto
                          mensal.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {payment ? (
                        <>
                          <StatusBadge
                            className={
                              payment.status === 'paid'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : payment.status === 'partial'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : 'border-sky-200 bg-sky-50 text-sky-800'
                            }
                          >
                            {payment.status === 'paid'
                              ? 'Pago'
                              : payment.status === 'partial'
                                ? 'Pagamento parcial'
                                : 'Aguardando pagamento'}
                          </StatusBadge>
                          {['pending', 'partial'].includes(payment.status) && (
                            <Button asChild>
                              <Link to="/financeiro">
                                <Banknote className="mr-2 h-4 w-4" />
                                Pagar no Financeiro
                              </Link>
                            </Button>
                          )}
                        </>
                      ) : contract.billing_reconciliation_enabled === false ? (
                        <StatusBadge className="border-slate-200 bg-slate-50 text-slate-700">
                          Sem obrigação gerada nesta competência
                        </StatusBadge>
                      ) : (
                        <StatusBadge className="border-amber-200 bg-amber-50 text-amber-900">
                          Aguardando envio do Faturamento
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Nenhum contrato acessível nesta unidade.
            </div>
          )}
        </div>
      </section>

      <TaskDrawer
        open={Boolean(selectedPayment)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedPayment(null);
            setSelectedContract(null);
          }
        }}
        title="Pagar obrigação contratual"
        description="A obrigação já nasceu do contrato ou do Faturamento. O Financeiro apenas confere os documentos e registra o pagamento."
        busy={Boolean(selectedPayment && busyId === selectedPayment.id)}
      >
        {selectedPayment && selectedContract && (
          <form onSubmit={savePayment} className="space-y-5">
            <div className="rounded-xl border bg-muted/20 p-4">
              <p className="font-semibold">
                {selectedContract.contract_number} · {selectedContract.supplier_name}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Competência {monthLabel(selectedPayment.competence)} · obrigação{' '}
                <strong>{formatBRL(selectedPayment.invoice_value)}</strong>
              </p>
              {selectedPayment.source_type === 'billing_reconciliation' ? (
                <p className="mt-2 text-xs text-emerald-800">
                  Origem: produção contratual conferida no Faturamento.
                </p>
              ) : (
                <p className="mt-2 text-xs text-sky-800">
                  Origem: valor mensal previsto no contrato.
                </p>
              )}
              {supplierFor(selectedContract)?.fiscal_regularity_status !== 'regular' && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-950">
                  Regularidade fiscal atual:{' '}
                  <strong>
                    {supplierFor(selectedContract)?.fiscal_regularity_status || 'pendente'}
                  </strong>
                  . O ETHRA alerta, mas não bloqueia automaticamente uma obrigação existente.
                </p>
              )}
            </div>
            <label className="block text-sm font-medium">
              Nota Fiscal
              <input
                required
                value={paymentForm.invoice_number}
                onChange={(e) => setPaymentForm({ ...paymentForm, invoice_number: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Valor a pagar
                <input
                  required
                  type="number"
                  min="0.01"
                  max={Math.max(
                    0,
                    Number(selectedPayment.invoice_value || 0) -
                      Number(selectedPayment.paid_value || 0),
                  )}
                  step="0.01"
                  value={paymentForm.paid_value}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paid_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Data do pagamento
                <input
                  required
                  type="date"
                  value={paymentForm.payment_date}
                  onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
            </div>
            <label className="block text-sm font-medium">
              PDF da Nota Fiscal
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) =>
                  setPaymentForm({ ...paymentForm, invoice: e.target.files?.[0] || null })
                }
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Comprovante de pagamento
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) =>
                  setPaymentForm({ ...paymentForm, proof: e.target.files?.[0] || null })
                }
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Observações
              <textarea
                rows={3}
                value={paymentForm.notes}
                onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <div className="flex justify-end border-t pt-4">
              <Button
                disabled={
                  busyId === selectedPayment.id ||
                  !paymentForm.invoice_number.trim() ||
                  !paymentForm.payment_date ||
                  Number(paymentForm.paid_value || 0) <= 0
                }
              >
                {busyId === selectedPayment.id ? 'Pagando...' : 'Confirmar pagamento'}
              </Button>
            </div>
          </form>
        )}
      </TaskDrawer>
    </div>
  );
}

function Metric({ icon: Icon, label, value, detail, attention = false }) {
  return (
    <div
      className={`metric-card finance-insight-enter ${attention ? 'border-amber-300 bg-amber-50/30' : ''}`}
    >
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-lg ${attention ? 'bg-amber-100 text-amber-700' : 'brand-gradient-soft text-primary'}`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}
