import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, CheckCircle2, Clock3, ReceiptText } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  loadPurchaseFinanceDashboard,
  payPurchaseProcess,
} from '@/modules/purchases/services/purchaseFinanceService';

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const stageLabel = {
  finance_processing: 'Trâmite financeiro',
  awaiting_delivery: 'Aguardando entrega',
  receiving: 'Recebimento parcial',
  awaiting_attestation: 'Aguardando ateste',
  finance_payment: 'Pronto para pagamento',
  paid: 'Pago',
};

export default function PurchaseFinanceDashboard() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const canFinance = effectiveIsAdmin || hasPermission('finance.manage');
  const [data, setData] = useState({
    processes: [],
    payments: [],
    quotation_maps: [],
    quotations: [],
    suppliers: [],
    units: [],
  });
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({
    invoice_number: '',
    payment_date: new Date().toISOString().slice(0, 10),
    proof: null,
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setError('');
    try {
      setData(await loadPurchaseFinanceDashboard(unitId));
    } catch (err) {
      setError(err.message || 'Não foi possível carregar o Financeiro de Compras.');
    }
  };
  useEffect(() => {
    if (canFinance) load();
  }, [unitId]);

  const quoteFor = (processId) =>
    data.quotations.find((row) => row.process_id === processId && row.status === 'selected');
  const paymentsFor = (processId) =>
    data.payments.filter((row) => row.process_id === processId && row.status !== 'cancelled');
  const paymentFor = (processId) => paymentsFor(processId)[0] || null;
  const supplierFor = (quote) =>
    data.suppliers.find(
      (supplier) =>
        supplier.id === quote?.supplier_id ||
        (supplier.cnpj && supplier.cnpj === quote?.supplier_cnpj),
    );

  const payable = data.processes.filter((row) => row.current_stage === 'finance_payment');
  const inFlow = data.processes.filter(
    (row) => !['finance_payment', 'paid'].includes(row.current_stage),
  );
  const paid = data.payments.filter((row) => row.status === 'paid');
  const paidTotal = paid.reduce((sum, row) => sum + Number(row.paid_value || 0), 0);
  const payableTotal = data.payments
    .filter((row) => ['pending', 'partial'].includes(row.status))
    .reduce(
      (sum, row) => sum + Math.max(0, Number(row.payable_value || 0) - Number(row.paid_value || 0)),
      0,
    );

  const _openPayment = (process) => {
    setSelected(process);
    setForm({
      invoice_number: '',
      payment_date: new Date().toISOString().slice(0, 10),
      proof: null,
      notes: '',
    });
  };

  const savePayment = async (event) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      let proofFileUri = '';
      let proofFileName = '';
      if (form.proof) {
        const uploaded = await uploadPrivatePdf(form.proof);
        proofFileUri = uploaded.file_uri;
        proofFileName = uploaded.file_name;
      }
      await payPurchaseProcess({
        processId: selected.id,
        competence: form.payment_date.slice(0, 7),
        invoiceNumber: form.invoice_number,
        paymentDate: form.payment_date,
        proofFileUri,
        proofFileName,
        notes: form.notes,
      });
      setSelected(null);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar o pagamento da compra.');
    } finally {
      setBusy(false);
    }
  };

  if (!canFinance)
    return (
      <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
        Seu perfil não possui permissão para operar o Financeiro.
      </div>
    );

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        eyebrow="Financeiro • Compras"
        title="Pagamentos de compras"
        description="Só aparecem como pagáveis compras que nasceram no ETHRA e chegaram à etapa de pagamento após cotação, fornecedor vencedor, recebimento e ateste."
        action={
          <Button variant="outline" asChild>
            <Link to="/financeiro">Visão geral do Financeiro</Link>
          </Button>
        }
      />
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-3 rounded-xl border bg-card p-4">
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Unidade
          <ActiveUnitSummary units={data.units} />
        </label>
        <Button variant="outline" className="self-end" onClick={load}>
          Atualizar
        </Button>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={Clock3} label="Em trâmite financeiro" value={inFlow.length} />
        <Metric
          icon={ReceiptText}
          label="Prontas para pagamento"
          value={payable.length}
          detail={money(payableTotal)}
          attention={payable.length > 0}
        />
        <Metric icon={CheckCircle2} label="Compras pagas" value={paid.length} />
        <Metric icon={Banknote} label="Total pago" value={money(paidTotal)} />
      </section>

      <section className="mt-6 overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">Fila financeira de Compras</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            O Financeiro não cria compras: apenas recebe processos que já tramitaram no fluxo
            oficial.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Compra</th>
                <th className="px-4 py-3">Fornecedor vencedor</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Regularidade</th>
                <th className="px-4 py-3">Etapa</th>
                <th className="px-4 py-3">Financeiro</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {data.processes.length ? (
                data.processes.map((process) => {
                  const quote = quoteFor(process.id);
                  const payments = paymentsFor(process.id);
                  const payment = paymentFor(process.id);
                  const supplier = supplierFor(quote);
                  const fiscal =
                    {
                      regular: 'Regular',
                      expiring: 'CND a vencer',
                      irregular: 'Irregular',
                      pending: 'Pendente',
                    }[supplier?.fiscal_regularity_status] || 'Pendente';
                  return (
                    <tr key={process.id} className="border-t align-top">
                      <td className="px-4 py-3 font-semibold">{process.protocol_number}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{process.subject}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {process.requester_name || 'Solicitante'}
                        </p>
                      </td>
                      <td className="px-4 py-3">{quote?.supplier_name || '—'}</td>
                      <td className="px-4 py-3 font-semibold">
                        {money(
                          payments.length
                            ? payments.reduce((sum, row) => sum + Number(row.payable_value || 0), 0)
                            : quote?.total_value,
                        )}
                        {payments.length > 1 && (
                          <p className="mt-1 text-xs font-normal text-muted-foreground">
                            {payments.length} notas fiscais
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          className={
                            supplier?.fiscal_regularity_status === 'regular'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : supplier?.fiscal_regularity_status === 'irregular'
                                ? 'border-red-200 bg-red-50 text-red-800'
                                : 'border-amber-200 bg-amber-50 text-amber-900'
                          }
                        >
                          {fiscal}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge>
                          {stageLabel[process.current_stage] || process.current_stage}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        {payments.length && payments.every((row) => row.status === 'paid') ? (
                          <div>
                            <StatusBadge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                              Pago
                            </StatusBadge>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {payments.length === 1
                                ? `NF ${payment?.invoice_number || '—'} • ${money(payment?.paid_value)}`
                                : `${payments.length} NFs • ${money(
                                    payments.reduce(
                                      (sum, row) => sum + Number(row.paid_value || 0),
                                      0,
                                    ),
                                  )}`}
                            </p>
                          </div>
                        ) : process.current_stage === 'finance_payment' ? (
                          <StatusBadge className="border-amber-200 bg-amber-50 text-amber-800">
                            Aguardando pagamento
                          </StatusBadge>
                        ) : (
                          <span className="text-xs text-muted-foreground">Ainda não pagável</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" asChild>
                            <Link to={`/protocolos/${process.id}`}>Abrir processo</Link>
                          </Button>
                          {process.current_stage === 'finance_payment' && (
                            <Button size="sm" asChild>
                              <Link to="/financeiro">Abrir no Financeiro</Link>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhuma compra chegou ao Financeiro nesta unidade.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TaskDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        title="Registrar pagamento da compra"
        description="O pagamento será vinculado ao protocolo, fornecedor vencedor e cotação aprovada."
        busy={busy}
      >
        {selected && (
          <form onSubmit={savePayment} className="space-y-5">
            <div className="rounded-xl border bg-muted/20 p-4">
              <p className="font-semibold">
                {selected.protocol_number} • {selected.subject}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Fornecedor: {quoteFor(selected.id)?.supplier_name || '—'} • Valor:{' '}
                <strong>{money(quoteFor(selected.id)?.total_value)}</strong>
              </p>
            </div>
            <label className="block text-sm font-medium">
              Nota Fiscal
              <input
                required
                value={form.invoice_number}
                onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="block text-sm font-medium">
              Data do pagamento
              <input
                required
                type="date"
                value={form.payment_date}
                onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="block text-sm font-medium">
              Comprovante de pagamento (PDF)
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setForm({ ...form, proof: e.target.files?.[0] || null })}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Observações
              <textarea
                rows={4}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <div className="flex justify-end border-t pt-4">
              <Button disabled={busy}>{busy ? 'Registrando...' : 'Confirmar pagamento'}</Button>
            </div>
          </form>
        )}
      </TaskDrawer>
    </div>
  );
}

function Metric({ icon: Icon, label, value, detail = '', attention = false }) {
  return (
    <div className={`metric-card ${attention ? 'border-amber-300 bg-amber-50/30' : ''}`}>
      <div className="flex h-10 w-10 items-center justify-center rounded-lg brand-gradient-soft text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}
