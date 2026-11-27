import { useEffect, useMemo, useState } from 'react';
import { PackageCheck, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import StatusBadge from '@/components/common/StatusBadge';
import EthraEmptyState from '@/components/ethra/EthraEmptyState';
import EthraProcessStepper from '@/components/ethra/EthraProcessStepper';
import EthraSectionHeader from '@/components/ethra/EthraSectionHeader';
import { getSubgroupsForGroup } from '@/modules/inventory/services/taxonomyService';
import { PROCESS_STAGE_LABELS } from '@/modules/processes/config/processConfig';
import {
  loadPurchaseReceiptContext,
  registerPurchaseReceipt,
} from '@/modules/inventory/services/purchaseReceiptService';
import { loadPurchaseReceiptWorkspace } from '@/modules/inventory/services/inventoryQueryService';

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const qty = (value) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const newReceiptCommandId = () =>
  `PUR-REC-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export default function PurchaseReceiptPanel({ user, unit, locations, onChanged }) {
  const [processes, setProcesses] = useState([]),
    [maps, setMaps] = useState([]),
    [suppliers, setSuppliers] = useState([]),
    [groups, setGroups] = useState([]),
    [subgroups, setSubgroups] = useState([]),
    [receipts, setReceipts] = useState([]);
  const [processId, setProcessId] = useState(''),
    [locationId, setLocationId] = useState(''),
    [invoiceNumber, setInvoiceNumber] = useState(''),
    [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10)),
    [invoiceAccessKey, setInvoiceAccessKey] = useState(''),
    [invoiceTotalValue, setInvoiceTotalValue] = useState(''),
    [invoicePdf, setInvoicePdf] = useState(null),
    [invoiceXml, setInvoiceXml] = useState(null),
    [receiptCommandId, setReceiptCommandId] = useState(newReceiptCommandId());
  const [lines, setLines] = useState([]),
    [selectedQuote, setSelectedQuote] = useState(null),
    [selectedMap, setSelectedMap] = useState(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [queue, setQueue] = useState('waiting');

  const reloadWorkspace = async () => {
    if (!unit?.id) return;
    const workspace = await loadPurchaseReceiptWorkspace({
      unitId: unit.id,
      organizationId: unit.organization_id,
    });
    setProcesses(workspace.processes || []);
    setMaps(workspace.maps || []);
    setSuppliers(workspace.suppliers || []);
    setGroups(workspace.groups || []);
    setSubgroups(workspace.subgroups || []);
    setReceipts(workspace.receipts || []);
    setLocationId(
      (current) =>
        current ||
        locations.find((location) => location.location_type === 'central')?.id ||
        locations[0]?.id ||
        '',
    );
  };

  useEffect(() => {
    reloadWorkspace().catch(() => setError('Não foi possível carregar a fila de recebimentos.'));
  }, [unit?.id, unit?.organization_id, locations]);

  const purchasePool = useMemo(
    () =>
      processes.filter(
        (process) =>
          maps.some((map) => map.process_id === process.id) &&
          !['cancelled', 'rejected'].includes(process.status),
      ),
    [processes, maps],
  );
  const eligible = useMemo(
    () =>
      purchasePool.filter((process) =>
        ['awaiting_delivery', 'receiving'].includes(process.current_stage),
      ),
    [purchasePool],
  );
  const receiptsFor = (processId) =>
    receipts.filter((receipt) => receipt.purchase_process_id === processId);
  const hasBlockingDivergence = (processId) =>
    receiptsFor(processId).some(
      (receipt) => receipt.match_status === 'divergent' && receipt.review_status !== 'accepted',
    );
  const queueDefinitions = [
    ['waiting', 'Aguardando entrega / NF'],
    ['partial', 'Recebimento parcial'],
    ['divergence', 'Divergência'],
    ['attestation', 'Aguardando ateste'],
    ['completed', 'Concluídos'],
  ];
  const queueRows = purchasePool.filter((process) => {
    if (queue === 'waiting') return process.current_stage === 'awaiting_delivery';
    if (queue === 'partial') return process.current_stage === 'receiving';
    if (queue === 'divergence') return hasBlockingDivergence(process.id);
    if (queue === 'attestation') return process.current_stage === 'awaiting_attestation';
    if (queue === 'completed')
      return (
        ['finance_payment', 'paid'].includes(process.current_stage) ||
        process.status === 'completed'
      );
    return false;
  });
  const queueCount = (key) => {
    if (key === 'waiting')
      return purchasePool.filter((process) => process.current_stage === 'awaiting_delivery').length;
    if (key === 'partial')
      return purchasePool.filter((process) => process.current_stage === 'receiving').length;
    if (key === 'divergence')
      return purchasePool.filter((process) => hasBlockingDivergence(process.id)).length;
    if (key === 'attestation')
      return purchasePool.filter((process) => process.current_stage === 'awaiting_attestation')
        .length;
    return purchasePool.filter(
      (process) =>
        ['finance_payment', 'paid'].includes(process.current_stage) ||
        process.status === 'completed',
    ).length;
  };

  const loadProcess = async (id) => {
    setProcessId(id);
    setLines([]);
    setSelectedQuote(null);
    setSelectedMap(null);
    setError('');
    setNotice('');
    setReceiptCommandId(newReceiptCommandId());
    setInvoiceNumber('');
    setInvoiceAccessKey('');
    setInvoiceTotalValue('');
    setInvoicePdf(null);
    setInvoiceXml(null);
    if (!id) return;
    setLoading(true);
    try {
      const process = processes.find((p) => p.id === id),
        map = maps.find((m) => m.process_id === id);
      if (!process || !map)
        throw new Error('Este processo ainda não possui resultado de compra aprovado.');
      const context = await loadPurchaseReceiptContext({ process, map });
      setSelectedMap(map);
      setSelectedQuote(context.quote);
      setLines(context.lines);
      if (context.progress.complete)
        setNotice('Esta compra já foi integralmente recebida no Almoxarifado.');
    } catch (err) {
      setError(err.message || 'Não foi possível carregar os itens da compra.');
    } finally {
      setLoading(false);
    }
  };

  const updateLine = (index, patch) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const receive = async (e) => {
    e.preventDefault();
    if (!unit || !user || !processId || !locationId || !lines.length || !selectedMap) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const process = processes.find((p) => p.id === processId);
      const result = await registerPurchaseReceipt({
        process,
        map: selectedMap,
        locationId,
        invoiceNumber,
        invoiceDate,
        invoiceAccessKey,
        invoiceTotalValue: Number(invoiceTotalValue || 0),
        invoicePdf,
        invoiceXml,
        commandId: receiptCommandId,
        lines,
        user,
      });
      setNotice(
        (result.progress.complete
          ? result.fiscal?.match_status === 'divergent'
            ? `Recebimento ${result.receipt.receipt_number} concluído com divergência fiscal. O ateste ficará bloqueado até análise autorizada.`
            : `Recebimento ${result.receipt.receipt_number} concluído e conferido. Compra encaminhada para ateste.`
          : `Recebimento ${result.receipt.receipt_number} registrado. Ainda existem quantidades pendentes.`) +
          (result.resumed
            ? ' Uma tentativa anterior interrompida foi retomada sem duplicar estoque.'
            : ''),
      );
      setInvoiceNumber('');
      setInvoiceAccessKey('');
      setInvoiceTotalValue('');
      setInvoicePdf(null);
      setInvoiceXml(null);
      setReceiptCommandId(newReceiptCommandId());
      await reloadWorkspace();
      await loadProcess(processId);
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar o recebimento.');
    } finally {
      setBusy(false);
    }
  };

  const supplier = suppliers.find(
    (s) => s.id === (selectedQuote?.supplier_id || selectedMap?.selected_supplier_id),
  );
  const selectedProcess = processes.find((process) => process.id === processId) || null;
  const hasReceivable = lines.some((line) => Number(line.remaining || 0) > 0);

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <EthraSectionHeader
        eyebrow="Supply • Purchase-to-Stock"
        title="Central de recebimentos"
        description="A Compra chega com protocolo, vencedor e itens. O Almoxarifado registra entrega, NF, classificação, lote e destino sem redigitar a origem."
        action={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border bg-background shadow-sm">
            <PackageCheck className="h-5 w-5 text-primary" />
          </div>
        }
      />
      {error && (
        <div className="mt-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && <div className="status-success mt-4 rounded-lg border p-3 text-sm">{notice}</div>}

      <section className="mt-5 rounded-xl border bg-muted/10 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
              Central de recebimentos
            </p>
            <h3 className="mt-1 font-heading text-base font-semibold">
              Compras que precisam do Almoxarifado
            </h3>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              A fila reutiliza protocolo, vencedor, itens e mapa. NF, lote, validade e destino são
              registrados somente no momento do recebimento.
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={reloadWorkspace}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar fila
          </Button>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {queueDefinitions.map(([key, label]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              className="ethra-chip"
              variant={queue === key ? 'default' : 'outline'}
              onClick={() => setQueue(key)}
            >
              {label}
              <span className="ml-1.5 rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] text-foreground">
                {queueCount(key)}
              </span>
            </Button>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border bg-background">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Protocolo</th>
                <th className="px-3 py-2.5">Compra</th>
                <th className="px-3 py-2.5">Fornecedor</th>
                <th className="px-3 py-2.5">NF(s)</th>
                <th className="px-3 py-2.5">Situação</th>
                <th className="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {queueRows.length ? (
                queueRows.map((process) => {
                  const map = maps.find((item) => item.process_id === process.id);
                  const processReceipts = receiptsFor(process.id);
                  const latestReceipt = [...processReceipts].sort((a, b) =>
                    String(b.received_at || '').localeCompare(String(a.received_at || '')),
                  )[0];
                  const divergent = hasBlockingDivergence(process.id);
                  const stageLabel =
                    process.current_stage === 'awaiting_delivery'
                      ? 'Aguardando entrega / NF'
                      : process.current_stage === 'receiving'
                        ? 'Recebimento parcial'
                        : process.current_stage === 'awaiting_attestation'
                          ? 'Aguardando ateste'
                          : process.current_stage === 'finance_payment'
                            ? 'No Financeiro'
                            : process.current_stage === 'paid'
                              ? 'Pago'
                              : process.status === 'completed'
                                ? 'Concluído'
                                : process.current_stage;
                  return (
                    <tr key={process.id} className="border-t align-top">
                      <td className="px-3 py-3 font-semibold">{process.protocol_number}</td>
                      <td className="max-w-sm px-3 py-3">{process.subject}</td>
                      <td className="px-3 py-3">
                        {map?.selected_supplier_name || 'Fornecedor vencedor'}
                      </td>
                      <td className="px-3 py-3">
                        {processReceipts.length ? (
                          <div>
                            <span>{processReceipts.length} registrada(s)</span>
                            {latestReceipt?.invoice_number && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Última: NF {latestReceipt.invoice_number}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Nenhuma</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge className={divergent ? 'status-warning' : ''}>
                          {divergent ? 'Divergência pendente' : stageLabel}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => loadProcess(process.id)}
                        >
                          {['awaiting_delivery', 'receiving'].includes(process.current_stage)
                            ? 'Receber / continuar'
                            : 'Ver conferência'}
                        </Button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EthraEmptyState
                      compact
                      icon={PackageCheck}
                      eyebrow="Fila sem pendências"
                      title="Nenhuma compra nesta etapa"
                      description="As compras aparecerão aqui automaticamente quando alcançarem a etapa correspondente."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedProcess && (
        <EthraProcessStepper
          className="mt-5"
          stages={[
            'awaiting_delivery',
            'receiving',
            'awaiting_attestation',
            'finance_payment',
            'paid',
          ]}
          currentStage={selectedProcess.current_stage}
          labels={PROCESS_STAGE_LABELS}
        />
      )}

      <form onSubmit={receive} className="mt-5 space-y-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium lg:col-span-2">
            Processo de compra
            <select
              value={processId}
              onChange={(e) => loadProcess(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            >
              <option value="">Selecione uma compra com resultado aprovado</option>
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.protocol_number} — {p.subject}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Estoque de entrada
            <select
              required
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            >
              <option value="">Selecione</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} — {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Data NF / recebimento
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-medium">
            Número da Nota Fiscal
            <input
              required
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Número da NF"
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-medium">
            Valor total da NF
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={invoiceTotalValue}
              onChange={(e) => setInvoiceTotalValue(e.target.value)}
              placeholder="0,00"
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-medium md:col-span-2">
            Chave de acesso NF-e
            <input
              inputMode="numeric"
              maxLength={44}
              value={invoiceAccessKey}
              onChange={(e) => setInvoiceAccessKey(e.target.value.replace(/\D/g, '').slice(0, 44))}
              placeholder="44 dígitos — opcional"
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-medium">
            DANFE / NF em PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setInvoicePdf(e.target.files?.[0] || null)}
              className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-xs font-normal"
            />
          </label>
          <label className="text-sm font-medium">
            XML da NF-e
            <input
              type="file"
              accept="application/xml,text/xml,.xml"
              onChange={(e) => setInvoiceXml(e.target.files?.[0] || null)}
              className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-xs font-normal"
            />
          </label>
          <div className="rounded-lg border bg-muted/20 p-3 text-sm md:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Fornecedor vencedor
            </p>
            <p className="mt-1 font-semibold">
              {selectedQuote?.supplier_name || supplier?.legal_name || '—'}
            </p>
            {selectedQuote && (
              <p className="mt-1 text-xs text-muted-foreground">
                Proposta global {money(selectedQuote.total_value)}
              </p>
            )}
          </div>
        </div>
        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin" />
            Carregando saldo a receber...
          </div>
        )}
        {lines.length > 0 && (
          <div className="space-y-3">
            {lines.map((line, index) => {
              const needsClassification = !line.product;
              const product = line.product;
              const availableSubgroups = getSubgroupsForGroup(subgroups, line.group_id);
              return (
                <div
                  key={line.purchase_item.id}
                  className={`rounded-xl border p-4 ${line.remaining <= 0 ? 'bg-muted/20 opacity-70' : ''}`}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{line.purchase_item.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {line.purchase_item.specification || '—'} • {line.purchase_item.unit}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full border px-2 py-1">
                          Comprado: {qty(line.requested)}
                        </span>
                        <span className="rounded-full border px-2 py-1">
                          Já recebido: {qty(line.previously_received)}
                        </span>
                        <span className="rounded-full border px-2 py-1 font-semibold">
                          Pendente: {qty(line.remaining)}
                        </span>
                      </div>
                      {product ? (
                        <p className="mt-3 text-xs text-emerald-700">
                          Vinculado ao produto {product.code} — {product.description}
                        </p>
                      ) : (
                        <p className="mt-3 text-xs font-medium text-amber-700">
                          Novo item: classifique antes do primeiro recebimento.
                        </p>
                      )}
                    </div>
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:w-[620px] lg:grid-cols-3">
                      <label className="text-xs font-medium">
                        Receber agora
                        <input
                          disabled={line.remaining <= 0}
                          type="number"
                          min="0"
                          max={line.remaining}
                          step="0.001"
                          value={line.quantity}
                          onChange={(e) => updateLine(index, { quantity: e.target.value })}
                          className="input"
                        />
                      </label>
                      <label className="text-xs font-medium">
                        Quantidade na NF
                        <input
                          disabled={line.remaining <= 0}
                          type="number"
                          min="0"
                          step="0.001"
                          value={line.invoice_quantity}
                          onChange={(e) => updateLine(index, { invoice_quantity: e.target.value })}
                          className="input"
                        />
                      </label>
                      <label className="text-xs font-medium">
                        Valor unitário na NF
                        <input
                          disabled={line.remaining <= 0}
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.invoice_unit_cost}
                          onChange={(e) => updateLine(index, { invoice_unit_cost: e.target.value })}
                          className="input"
                        />
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          Cotado: {money(line.quoted_unit_cost)}
                        </span>
                      </label>
                      {needsClassification && (
                        <>
                          <label className="text-xs font-medium">
                            Grupo
                            <select
                              required
                              value={line.group_id}
                              onChange={(e) =>
                                updateLine(index, { group_id: e.target.value, subgroup_id: '' })
                              }
                              className="input"
                            >
                              <option value="">Selecione</option>
                              {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="text-xs font-medium">
                            Subgrupo
                            <select
                              required
                              value={line.subgroup_id}
                              onChange={(e) => updateLine(index, { subgroup_id: e.target.value })}
                              className="input"
                            >
                              <option value="">Selecione</option>
                              {availableSubgroups.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                      {(product?.lot_control || product?.expiration_control) && (
                        <>
                          <label className="text-xs font-medium">
                            Lote
                            <input
                              required={product?.lot_control}
                              value={line.lot_number}
                              onChange={(e) => updateLine(index, { lot_number: e.target.value })}
                              className="input"
                            />
                          </label>
                          <label className="text-xs font-medium">
                            Validade
                            <input
                              required={product?.expiration_control}
                              type="date"
                              value={line.expiration_date}
                              onChange={(e) =>
                                updateLine(index, { expiration_date: e.target.value })
                              }
                              className="input"
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex justify-end">
          <Button
            disabled={
              busy ||
              !processId ||
              !locationId ||
              !hasReceivable ||
              !invoiceNumber.trim() ||
              Number(invoiceTotalValue || 0) <= 0
            }
          >
            {busy ? 'Registrando entrada...' : 'Confirmar recebimento'}
          </Button>
        </div>
      </form>
    </div>
  );
}
