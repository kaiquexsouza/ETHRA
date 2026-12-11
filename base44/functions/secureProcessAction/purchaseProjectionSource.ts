import { sha256 } from './audit.ts';
import { deny, readAll } from './unitAccess.ts';
import {
  PURCHASE_ATTESTATION_RULES,
  selectedPurchaseMap,
  hasPurchaseWinner,
  isSelectedPurchaseQuotation,
  hasPostedPurchaseReceipt,
  blockingPurchaseReceipts,
} from './purchaseAttestationPolicy.ts';

const conflict = (label: string) =>
  deny(
    'Atesto bloqueado: ' +
      label +
      '. Confira os vínculos de origem do processo; nenhuma projeção foi iniciada.',
    409,
  );
function scoped(row: any, process: any, processKey?: string, shared = false) {
  return (
    row?.id &&
    row.organization_id === process.organization_id &&
    (row.unit_id === process.unit_id || (shared && !row.unit_id)) &&
    (!processKey || row[processKey] === process.id)
  );
}
async function reference(db: any, entity: string, id: string, process: any, shared = false) {
  const rows = await db[entity].filter({ id }, 'id', 2);
  if (
    !Array.isArray(rows) ||
    rows.length !== 1 ||
    rows[0].id !== id ||
    !scoped(rows[0], process, undefined, shared)
  )
    throw conflict('referência ausente ou incompatível com a organização/unidade');
  return rows[0];
}

// All reads and validation precede any financial or process write. This is a
// bounded preflight, not a database transaction or a cross-request lock.
export async function loadPurchaseProjectionSource(db: any, process: any) {
  const maps = await readAll(
    db.QuotationMap,
    { process_id: process.id, process_type: 'purchase', status: 'approved' },
    'id',
    undefined,
    200,
  );
  if (maps.some((row: any) => !scoped(row, process, 'process_id') || row.status !== 'approved'))
    throw conflict('mapa com origem incompatível');
  if (maps.length > 1) {
    const dates = maps.map((row: any) => Date.parse(row.generated_at || ''));
    if (
      dates.some((value: number) => !Number.isFinite(value)) ||
      dates.filter((value: number) => value === Math.max(...dates)).length !== 1
    )
      throw conflict('não foi possível determinar o mapa aprovado vigente');
  }
  const map = selectedPurchaseMap(maps);
  if (!hasPurchaseWinner(map)) throw deny(PURCHASE_ATTESTATION_RULES.map.message, 409);
  const quotation = await reference(db, 'Quotation', map.selected_quotation_id, process);
  if (quotation.process_id !== process.id) throw conflict('cotação de outro processo');
  if (!isSelectedPurchaseQuotation(quotation))
    throw deny(PURCHASE_ATTESTATION_RULES.quotation.message, 409);
  if (
    !quotation.supplier_id ||
    (map.selected_supplier_id && map.selected_supplier_id !== quotation.supplier_id)
  )
    throw conflict('fornecedor divergente entre mapa e cotação');

  const receipts = await readAll(
    db.InventoryPurchaseReceipt,
    { purchase_process_id: process.id, status: 'posted' },
    'id',
    undefined,
    200,
  );
  if (
    receipts.some(
      (row: any) =>
        !scoped(row, process, 'purchase_process_id') ||
        row.status !== 'posted' ||
        (row.supplier_id && row.supplier_id !== quotation.supplier_id),
    )
  )
    throw conflict('recebimento com origem ou fornecedor incompatível');
  if (!hasPostedPurchaseReceipt(receipts))
    throw deny(PURCHASE_ATTESTATION_RULES.receipt.message, 409);
  const blocked = blockingPurchaseReceipts(receipts);
  if (blocked.length)
    throw Object.assign(deny(PURCHASE_ATTESTATION_RULES.fiscal.message, 409), {
      blockingReceiptIds: blocked.map((row: any) => row.id),
    });

  const funding = process.funding_source_id
    ? await reference(db, 'FundingSource', process.funding_source_id, process, true)
    : null;
  if (
    process.parliamentary_amendment_id &&
    funding?.parliamentary_amendment_id &&
    process.parliamentary_amendment_id !== funding.parliamentary_amendment_id
  )
    throw conflict('emenda divergente da fonte de recurso');
  const amendmentId = process.parliamentary_amendment_id || funding?.parliamentary_amendment_id;
  const amendment = amendmentId
    ? await reference(db, 'ParliamentaryAmendment', amendmentId, process, true)
    : null;
  if (funding && amendment?.funding_source_id && amendment.funding_source_id !== funding.id)
    throw conflict('fonte de recurso divergente da emenda');
  return { map, quotation, receipts, funding, amendment };
}

export async function preparePurchaseProjection(db: any, process: any, source: any, units: any[]) {
  // Validate every value before creating the first obligation (including later invoices).
  for (const item of units) {
    if (!Number.isFinite(item.payable) || item.payable <= 0)
      throw deny(
        item.receipt
          ? 'A Nota Fiscal recebida precisa possuir valor financeiro finito e maior que zero.'
          : 'A cotação vencedora precisa possuir valor global finito e maior que zero.',
        409,
      );
  }
  const payments = await readAll(
    db.PurchasePayment,
    { process_id: process.id },
    'id',
    undefined,
    200,
  );
  if (payments.some((row: any) => !scoped(row, process, 'process_id')))
    throw conflict('obrigação existente com origem incompatível');
  const prepared = [];
  for (const item of units) {
    const matches = payments.filter(
      (row: any) =>
        row.status !== 'cancelled' &&
        (item.receipt ? row.purchase_receipt_id === item.receipt.id : !row.purchase_receipt_id),
    );
    if (matches.length > 1) throw conflict('obrigações duplicadas para a mesma origem');
    const payment = matches[0] || null;
    let title = null;
    if (payment) {
      if (
        (payment.quotation_id && payment.quotation_id !== source.quotation.id) ||
        (payment.quotation_map_id && payment.quotation_map_id !== source.map.id) ||
        (payment.supplier_id && payment.supplier_id !== source.quotation.supplier_id) ||
        (payment.funding_source_id && payment.funding_source_id !== process.funding_source_id) ||
        (payment.parliamentary_amendment_id &&
          payment.parliamentary_amendment_id !== source.amendment?.id)
      )
        throw conflict('vínculos divergentes na obrigação existente');
      const value = Number(payment.payable_value);
      const paid = Number(payment.paid_value || 0);
      if (
        !Number.isFinite(value) ||
        Math.abs(value - item.payable) > 0.005 ||
        !Number.isFinite(paid) ||
        paid < 0 ||
        paid > value
      )
        throw conflict('valor incompatível na obrigação existente');
      const titles = await db.FinancialTitle.filter(
        {
          origin_type: 'purchase',
          origin_entity_id: payment.id,
          title_type: 'payable',
        },
        'id',
        2,
      );
      if (!Array.isArray(titles) || titles.length > 1)
        throw conflict('títulos duplicados para a mesma obrigação');
      title = titles[0] || null;
      if (
        title &&
        (!scoped(title, process, 'process_id') ||
          title.origin_type !== 'purchase' ||
          title.origin_entity_id !== payment.id ||
          title.title_type !== 'payable' ||
          title.status === 'cancelled' ||
          (title.supplier_id && title.supplier_id !== source.quotation.supplier_id))
      )
        throw conflict('título existente com origem incompatível');
      if (payment.financial_title_id && payment.financial_title_id !== title?.id)
        throw conflict('vínculo do título financeiro não conciliado');
    }
    prepared.push({ item, payment, title });
  }
  return prepared;
}

export async function purchaseProjectionSourceHash(source: any, process: any) {
  return sha256({
    map: source.map,
    quotation: source.quotation,
    receipts: source.receipts,
    funding: source.funding,
    amendment: source.amendment,
    governance: {
      partnership_id: process.partnership_id,
      work_plan_id: process.work_plan_id,
      goal_id: process.goal_id,
      funding_destination_confirmed: process.funding_destination_confirmed,
      funding_destination_note: process.funding_destination_note,
    },
  });
}
