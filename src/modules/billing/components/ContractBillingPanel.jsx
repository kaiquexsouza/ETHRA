import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import TaskDrawer from '@/components/common/TaskDrawer';
import StatusBadge from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  cancelContractBillingEntry,
  createContractBillingEntry,
  loadContractBillingWorkspace,
} from '@/modules/billing/services/billingService';
import { appConfirm } from '@/components/common/AppDialog';

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ContractBillingPanel({
  unit,
  competence,
  canWrite,
  revision = 0,
  onChanged,
}) {
  const [workspace, setWorkspace] = useState({ contracts: [], rates: [], entries: [] });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    contract_id: '',
    service_rate_id: '',
    quantity: '1',
    performed_on: `${competence}-01`,
    notes: '',
  });

  const load = async () => {
    setError('');
    try {
      const data = await loadContractBillingWorkspace({
        organizationId: unit.organization_id,
        unitId: unit.id,
        competence,
      });
      setWorkspace(data);
    } catch (err) {
      setError(err.message || 'Não foi possível carregar a produção contratual.');
    }
  };
  useEffect(() => {
    load();
  }, [unit.id, unit.organization_id, competence, revision]);

  useEffect(() => {
    setForm({
      contract_id: '',
      service_rate_id: '',
      quantity: '1',
      performed_on: `${competence}-01`,
      notes: '',
    });
  }, [competence, unit.id]);

  const rates = useMemo(
    () => workspace.rates.filter((rate) => rate.contract_id === form.contract_id),
    [workspace.rates, form.contract_id],
  );
  const selectedRate = rates.find((rate) => rate.id === form.service_rate_id);
  const selectedContract = workspace.contracts.find((row) => row.id === form.contract_id);
  const contractsWithRates = workspace.contracts.filter((contract) =>
    workspace.rates.some((rate) => rate.contract_id === contract.id),
  );
  const contractsWithoutRates = workspace.contracts.length - contractsWithRates.length;
  const total = Number(form.quantity || 0) * Number(selectedRate?.unit_price || 0);
  const totalEntries = workspace.entries.reduce(
    (sum, entry) => sum + Number(entry.total_value || 0),
    0,
  );

  const chooseContract = (contractId) => {
    const contractRates = workspace.rates.filter((rate) => rate.contract_id === contractId);
    setForm((current) => ({
      ...current,
      contract_id: contractId,
      service_rate_id: contractRates.length === 1 ? contractRates[0].id : '',
      quantity: contractRates.length === 1 && contractRates[0].rate_kind === 'monthly' ? '1' : '1',
    }));
  };

  const chooseRate = (rateId) => {
    const rate = workspace.rates.find((row) => row.id === rateId);
    setForm((current) => ({
      ...current,
      service_rate_id: rateId,
      quantity: rate?.rate_kind === 'monthly' ? '1' : current.quantity || '1',
    }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canWrite || !form.contract_id || !form.service_rate_id) return;
    setBusy(true);
    setError('');
    try {
      await createContractBillingEntry({
        organizationId: unit.organization_id,
        unitId: unit.id,
        competence,
        contractId: form.contract_id,
        serviceRateId: form.service_rate_id,
        quantity: Number(form.quantity),
        performedOn: form.performed_on,
        notes: form.notes,
      });
      setShow(false);
      setForm({
        contract_id: '',
        service_rate_id: '',
        quantity: '1',
        performed_on: `${competence}-01`,
        notes: '',
      });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível lançar a produção contratual.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (entry) => {
    if (!canWrite || entry.status !== 'ready') return;
    if (!(await appConfirm('Cancelar este lançamento contratual antes do envio ao Financeiro?')))
      return;
    setBusy(true);
    setError('');
    try {
      await cancelContractBillingEntry({
        organizationId: unit.organization_id,
        unitId: unit.id,
        entryId: entry.id,
        reason: 'Cancelado pelo faturamento antes do envio ao Financeiro.',
      });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível cancelar o lançamento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-col gap-3 border-b p-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-heading text-lg font-semibold">Produção contratual</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
            Registre plantões, RT, sobreavisos e também produção mensal consolidada recebida do
            Faturamento. Quando houver lançamento individual por paciente para o mesmo item, o ETHRA
            impede o agregado para evitar cobrança em duplicidade.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setShow(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Novo lançamento
          </Button>
        )}
      </div>
      {error && (
        <div className="m-5 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {contractsWithoutRates > 0 && (
        <div className="mx-5 mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-950">
          <strong>
            {contractsWithoutRates} contrato(s) vigente(s) ainda sem tabela contratual.
          </strong>{' '}
          Eles ficam bloqueados para geração de obrigação financeira até que os valores do
          instrumento sejam parametrizados; o ETHRA não estima preço por conta própria.
        </div>
      )}
      <div className="grid gap-3 border-b p-5 sm:grid-cols-3">
        <Metric label="Lançamentos" value={workspace.entries.length} />
        <Metric label="Total contratual" value={money(totalEntries)} />
        <Metric label="Contratos disponíveis" value={contractsWithRates.length} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-4 py-3">Contrato / PJ</th>
              <th className="px-4 py-3">Serviço</th>
              <th className="px-4 py-3">Quantidade</th>
              <th className="px-4 py-3">Valor unitário</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Fluxo</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {workspace.entries.length ? (
              workspace.entries.map((entry) => {
                const contract = workspace.contracts.find((row) => row.id === entry.contract_id);
                return (
                  <tr key={entry.id} className="border-t">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{contract?.contract_number || '—'}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{entry.supplier_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{entry.service_name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {entry.service_code || 'Item contratual'} · {entry.billing_unit}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {Number(entry.quantity || 0).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3">{money(entry.unit_value)}</td>
                    <td className="px-4 py-3 font-semibold">{money(entry.total_value)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        className={
                          entry.status === 'paid'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : entry.status === 'sent_to_finance'
                              ? 'border-sky-200 bg-sky-50 text-sky-800'
                              : undefined
                        }
                      >
                        {{
                          ready: 'No Faturamento',
                          sent_to_finance: 'No Financeiro',
                          paid: 'Pago',
                        }[entry.status] || entry.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canWrite && entry.status === 'ready' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => cancel(entry)}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          Cancelar
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  Nenhum plantão, RT ou outro item contratual agregado lançado nesta competência.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <TaskDrawer
        open={show}
        onOpenChange={setShow}
        title="Lançar produção contratual"
        description="O valor é calculado pela tabela vigente do contrato. Use o agregado quando a produção chegar consolidada; se houver detalhe por paciente, utilize a captura individual."
        busy={busy}
      >
        <form onSubmit={save} className="space-y-5">
          <label className="block text-sm font-medium">
            Contrato / PJ
            <select
              required
              value={form.contract_id}
              onChange={(e) => chooseContract(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            >
              <option value="">Selecione</option>
              {workspace.contracts
                .filter((contract) =>
                  workspace.rates.some((rate) => rate.contract_id === contract.id),
                )
                .map((contract) => (
                  <option key={contract.id} value={contract.id}>
                    {contract.contract_number} · {contract.supplier_name}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Serviço previsto no contrato
            <select
              required
              value={form.service_rate_id}
              onChange={(e) => chooseRate(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            >
              <option value="">Selecione</option>
              {rates.map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.service_name} · {money(rate.unit_price)}/{rate.billing_unit}
                  {rate.requires_patient !== false ? ' · agregado' : ''}
                </option>
              ))}
            </select>
          </label>
          {selectedContract && selectedRate && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm">
              <p className="font-semibold">
                {selectedContract.contract_number} · {selectedContract.supplier_name}
              </p>
              <p className="mt-1 text-muted-foreground">
                {selectedRate.service_name} · {money(selectedRate.unit_price)}/
                {selectedRate.billing_unit}
                {selectedRate.source_instrument ? ` · ${selectedRate.source_instrument}` : ''}
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Quantidade
              <input
                required
                type="number"
                min="0.001"
                step="0.001"
                readOnly={selectedRate?.rate_kind === 'monthly'}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium">
              Data de referência
              <input
                required
                type="date"
                value={form.performed_on}
                onChange={(e) => setForm({ ...form, performed_on: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
          </div>
          <div className="rounded-xl border bg-muted/20 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Valor que irá para o Financeiro
            </p>
            <p className="mt-1 text-2xl font-semibold">{money(total)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {form.quantity || 0} × {money(selectedRate?.unit_price || 0)}
            </p>
          </div>
          <label className="block text-sm font-medium">
            Observações
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <div className="flex justify-end border-t pt-4">
            <Button
              disabled={
                busy ||
                !form.contract_id ||
                !form.service_rate_id ||
                Number(form.quantity || 0) <= 0
              }
            >
              {busy ? 'Salvando...' : 'Salvar produção contratual'}
            </Button>
          </div>
        </form>
      </TaskDrawer>
    </section>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded-xl border bg-muted/15 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}
