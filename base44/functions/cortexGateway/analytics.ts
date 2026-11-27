import { CortexError } from './policy.ts';
export const round = (n, decimals = 2) => (Number.isFinite(n) ? Number(n.toFixed(decimals)) : null);
export const number = (n) =>
  Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : 'não calculável';
export const money = (n) =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : 'não informado';
export const day = (iso) => String(iso || '').slice(0, 10);
export const daysBetween = (a, b) =>
  (Date.parse(day(b) + 'T00:00:00Z') - Date.parse(day(a) + 'T00:00:00Z')) / 86400000;
export const daysInMonth = (month) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
export function previousMonths(month, count = 6) {
  const date = new Date(month + '-01T00:00:00Z');
  const result = [];
  for (let i = count; i >= 1; i--)
    result.push(
      new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - i, 1))
        .toISOString()
        .slice(0, 7),
    );
  return result;
}
export function validMonth(month, asOf) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > asOf.slice(0, 7))
    throw new CortexError(
      'Selecione uma competência válida, não posterior à data do recorte institucional.',
    );
  return month;
}
export function usableStock(product, balances, batches, asOf) {
  if (!balances.length)
    return {
      physical: null,
      usable: null,
      expired: null,
      blocked: null,
      unknown: null,
      complete: false,
      reason:
        'Não há saldo reconciliado para este produto no recorte. Ausência de saldo não foi tratada como zero.',
    };
  if (balances.some((row) => !Number.isFinite(row.quantity) || row.quantity < 0))
    return {
      physical: null,
      usable: null,
      complete: false,
      reason: 'Saldo inválido ou negativo exige conciliação.',
    };
  const physical = balances.reduce((s, row) => s + row.quantity, 0);
  if (!product.lot_control)
    return {
      physical,
      usable: physical,
      expired: 0,
      blocked: 0,
      unknown: 0,
      complete: true,
    };
  let expired = 0,
    blocked = 0,
    unknown = 0,
    usable = 0;
  for (const row of batches) {
    const q = Number(row.quantity);
    if (!Number.isFinite(q) || q < 0)
      return {
        physical,
        usable: null,
        complete: false,
        reason: 'Quantidade de lote inválida.',
      };
    if (q === 0) continue;
    if (row.status === 'blocked') blocked += q;
    else if (row.status !== 'active') unknown += q;
    else if (!row.expiration_date && product.expiration_control) unknown += q;
    else if (row.expiration_date && row.expiration_date < day(asOf)) expired += q;
    else usable += q;
  }
  if (Math.abs(usable + blocked + expired + unknown - physical) > 1e-6)
    return {
      physical,
      usable: null,
      expired,
      blocked,
      unknown,
      complete: false,
      reason: 'A soma dos lotes diverge do saldo físico; disponibilidade não calculada.',
    };
  return {
    physical,
    usable,
    expired,
    blocked,
    unknown,
    complete: unknown === 0,
    reason: unknown
      ? 'Lotes sem situação/validade confiável foram excluídos da disponibilidade.'
      : '',
  };
}
export function consumptionStats(
  product,
  movements,
  meta,
  month = meta.asOf.slice(0, 7),
  count = 6,
) {
  validMonth(month, meta.asOf);
  if (!Number.isInteger(count) || count < 3 || count > 12)
    throw new CortexError('Janela de consumo deve ter entre 3 e 12 meses completos.');
  const months = previousMonths(month, count),
    relevant = movements.filter(
      (row) =>
        row.product_id === product.id && row.status === 'posted' && row.movement_type === 'issue',
    );
  const invalid = relevant.some((row) => !Number.isFinite(row.quantity) || row.quantity < 0);
  const first = meta.historyStart?.[product.id] || meta.windowStart;
  const complete =
    !invalid &&
    months.every((key) => key + '-01' >= first && !(meta.missingMonths || []).includes(key)) &&
    day(meta.asOf) >= month + '-01';
  const rows = months.map((key) => {
    const items = relevant.filter((row) => row.occurred_at.slice(0, 7) === key);
    const known = key + '-01' >= first && !(meta.missingMonths || []).includes(key);
    return {
      month: key,
      quantity: known && !invalid ? items.reduce((sum, row) => sum + row.quantity, 0) : null,
      sourceIds: items.map((row) => row.id),
      complete: known && !invalid,
    };
  });
  const total = complete ? rows.reduce((sum, row) => sum + row.quantity, 0) : null,
    days = months.reduce((sum, m) => sum + daysInMonth(m), 0);
  const daily = total === null ? null : total / days,
    monthly = total === null ? null : total / count;
  const currentRows = relevant.filter(
    (row) => row.occurred_at.slice(0, 7) === month && row.occurred_at <= meta.asOf,
  );
  const last = rows.slice(-3),
    before = rows.slice(0, -3);
  const recent = complete ? last.reduce((sum, row) => sum + row.quantity, 0) / last.length : null;
  const past =
    complete && before.length
      ? before.reduce((sum, row) => sum + row.quantity, 0) / before.length
      : null;
  return {
    rows,
    complete,
    total,
    days,
    monthly,
    daily,
    current: invalid ? null : currentRows.reduce((sum, row) => sum + row.quantity, 0),
    currentPartial: month === meta.asOf.slice(0, 7),
    trend: complete && past > 0 ? ((recent - past) / past) * 100 : null,
    sourceRows: relevant.filter(
      (row) =>
        months.includes(row.occurred_at.slice(0, 7)) || row.occurred_at.slice(0, 7) === month,
    ),
    method:
      'Consumo operacional = saídas finais (issue) lançadas. Transferências internas, ajustes, entradas e estornos não entram. Mede saída de estoque, não administração clínica. Média mensal pelos meses completos; média diária pelos dias corridos desses meses. Devoluções não são abatidas sem vínculo verificável.',
  };
}
export function procurementStats(product, data, meta, month = meta.asOf.slice(0, 7)) {
  validMonth(month, meta.asOf);
  const months = previousMonths(month, 6);
  const processIds = new Set(data.items.map((row) => row.process_id));
  const orders = data.movements.filter(
    (row) =>
      processIds.has(row.process_id) &&
      row.to_stage === 'purchase_completed' &&
      row.signature_id &&
      row.occurred_at <= meta.asOf,
  );
  const validOrders = orders.filter(
    (row) =>
      !['cancelled', 'rejected'].includes(
        data.processes.find((p) => p.id === row.process_id)?.status,
      ),
  );
  const monthly = months.map((key) => ({
    month: key,
    processes: [
      ...new Set(
        validOrders
          .filter((row) => row.occurred_at.slice(0, 7) === key)
          .map((row) => row.process_id),
      ),
    ],
  }));
  const complete =
    meta.complete &&
    months.every((m) => m + '-01' >= meta.windowStart) &&
    !months.some((m) => (meta.missingMonths || []).includes(m));
  const current = [
    ...new Set(
      validOrders
        .filter((row) => row.occurred_at.slice(0, 7) === month)
        .map((row) => row.process_id),
    ),
  ];
  const pending = data.processes.filter(
    (row) => !['completed', 'cancelled', 'rejected'].includes(row.status),
  );
  let outstanding = 0,
    unitReliable = true;
  const approvedPending = [];
  for (const process of pending) {
    if (!validOrders.some((row) => row.process_id === process.id)) continue;
    approvedPending.push(process);
    for (const item of data.items.filter((row) => row.process_id === process.id)) {
      const link = data.links.find(
        (row) => row.purchase_item_id === item.id && row.product_id === product.id,
      );
      if (!link || !(link.factor > 0) || link.unit !== product.unit) {
        unitReliable = false;
        continue;
      }
      const received = data.receiptLines
        .filter((row) => row.purchase_item_id === item.id)
        .reduce((sum, row) => sum + Number(row.quantity_received || 0), 0);
      outstanding += Math.max(0, item.quantity * link.factor - received);
    }
  }
  const lead = [];
  for (const order of validOrders) {
    const receipt = data.receipts
      .filter(
        (row) =>
          row.purchase_process_id === order.process_id &&
          data.receiptLines.some((line) => line.receipt_id === row.id),
      )
      .sort((a, b) => a.received_at.localeCompare(b.received_at))[0];
    if (receipt) {
      const days = daysBetween(order.occurred_at, receipt.received_at);
      if (days >= 0) lead.push(days);
    }
  }
  lead.sort((a, b) => a - b);
  const median = lead.length
    ? (lead[Math.floor((lead.length - 1) / 2)] + lead[Math.floor(lead.length / 2)]) / 2
    : null;
  const recurring =
    complete &&
    monthly.filter((row) => row.processes.length).length >= meta.supplyPolicy.minRecurringMonths;
  return {
    monthly,
    complete,
    recurring,
    current,
    pending,
    approvedPending,
    outstanding: unitReliable ? outstanding : null,
    leadMedian: median,
    leadSamples: lead.length,
    orders: validOrders,
    month,
    method:
      'Compra registrada = evidência assinada de formalização do pedido (purchase_completed), não mera solicitação nem entrada da nota. Vínculos produto–item precisam estar verificados. Frequência em pelo menos 4 dos 6 meses é um sinal operacional do Cortex, não obrigação institucional.',
  };
}
