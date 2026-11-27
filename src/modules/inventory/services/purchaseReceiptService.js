import { ethraData } from '@/platform/data';
import { uploadPrivateFiscalFile } from '@/lib/privateFiles';
import {
  ensureProductFromPurchaseItem,
  resolveInventoryProductForPurchaseItem,
} from '@/modules/inventory/services/inventoryService';
import {
  postPurchaseReceiptSecure,
  reviewPurchaseReceiptSecure,
} from '@/modules/inventory/services/inventoryGatewayService';

const money = (value) => Math.round(Number(value || 0) * 100) / 100;
const quantity = (value) => Math.round(Number(value || 0) * 1000000) / 1000000;

export async function getPurchaseReceiptProgress(processId) {
  const [items, lines] = await Promise.all([
    ethraData.PurchaseItem.filter({ process_id: processId, status: 'active' }),
    ethraData.InventoryPurchaseReceiptLine.filter({
      purchase_process_id: processId,
      status: 'posted',
    }),
  ]);
  const receivedByItem = lines.reduce((acc, line) => {
    acc[line.purchase_item_id] =
      (acc[line.purchase_item_id] || 0) + Number(line.quantity_received || 0);
    return acc;
  }, {});
  const detail = items.map((item) => ({
    purchase_item: item,
    requested: Number(item.quantity || 0),
    received: Number(receivedByItem[item.id] || 0),
    remaining: Math.max(0, Number(item.quantity || 0) - Number(receivedByItem[item.id] || 0)),
  }));
  return {
    items: detail,
    complete: detail.length > 0 && detail.every((item) => item.remaining <= 0.000001),
    receivedByItem,
  };
}

export async function getPurchaseReceiptFiscalStatus(processId) {
  const receipts = await ethraData.InventoryPurchaseReceipt.filter({
    purchase_process_id: processId,
    status: 'posted',
  });
  const divergent = receipts.filter((row) => row.match_status === 'divergent');
  const blocking = divergent.filter((row) => row.review_status !== 'accepted');
  return {
    receipts,
    divergent,
    blocking,
    clear: blocking.length === 0,
  };
}

export async function acceptPurchaseReceiptDivergence({ receipt, notes }) {
  if (!receipt?.id || !receipt?.unit_id) throw new Error('Recebimento fiscal inválido.');
  return reviewPurchaseReceiptSecure({
    receiptId: receipt.id,
    unitId: receipt.unit_id,
    notes,
    decision: 'accepted',
  });
}

export async function loadPurchaseReceiptContext({ process, map }) {
  if (!process || !map) throw new Error('Processo ou mapa de cotação indisponível.');
  const [progress, quote, quoteItems] = await Promise.all([
    getPurchaseReceiptProgress(process.id),
    ethraData.Quotation.filter({ id: map.selected_quotation_id }).then((x) => x[0]),
    ethraData.QuotationItem.filter({ quotation_id: map.selected_quotation_id }),
  ]);
  const lines = [];
  for (const row of progress.items) {
    const qi = quoteItems.find((x) => x.purchase_item_id === row.purchase_item.id);
    const product = await resolveInventoryProductForPurchaseItem({
      organizationId: process.organization_id,
      purchaseItem: row.purchase_item,
    });
    const quotedUnitCost = Number(qi?.unit_price || 0);
    lines.push({
      purchase_item: row.purchase_item,
      requested: row.requested,
      previously_received: row.received,
      remaining: row.remaining,
      quantity: row.remaining,
      quoted_unit_cost: quotedUnitCost,
      invoice_quantity: row.remaining,
      invoice_unit_cost: quotedUnitCost,
      product,
      group_id: product?.group_id || '',
      subgroup_id: product?.subgroup_id || '',
      lot_number: '',
      expiration_date: '',
    });
  }
  return { progress, quote: quote || null, lines };
}

/**
 * Registers a purchase receipt through ONE server command (inventoryGateway
 * `purchase_receipt_post`): stock entries, receipt header/lines, signature and the
 * process stage are written and revalidated on the server, resumable by commandId.
 * The browser only prepares the catalogue product and the private fiscal files.
 */
export async function registerPurchaseReceipt({
  process,
  map,
  locationId,
  invoiceNumber = '',
  invoiceDate = '',
  invoiceAccessKey = '',
  invoiceTotalValue = 0,
  invoicePdf = null,
  invoiceXml = null,
  commandId = '',
  lines = [],
  user,
}) {
  if (!process || !map || !locationId || !user || !commandId)
    throw new Error('Dados insuficientes para o recebimento.');
  if (
    !['awaiting_delivery', 'receiving'].includes(process.current_stage) ||
    ['completed', 'cancelled', 'rejected'].includes(process.status)
  )
    throw new Error('Este processo não está liberado para recebimento físico no Almoxarifado.');

  const cleanInvoiceNumber = String(invoiceNumber || '').trim();
  const cleanInvoiceDate = String(invoiceDate || '').trim();
  const cleanAccessKey = String(invoiceAccessKey || '').replace(/\D/g, '');
  const invoiceTotal = money(invoiceTotalValue);
  if (!cleanInvoiceNumber) throw new Error('Informe o número da Nota Fiscal.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanInvoiceDate))
    throw new Error('Informe a data da Nota Fiscal.');
  if (!(invoiceTotal > 0)) throw new Error('Informe o valor total da Nota Fiscal.');
  if (cleanAccessKey && cleanAccessKey.length !== 44)
    throw new Error('A chave de acesso da NF-e deve possuir 44 dígitos.');

  const effective = lines.filter((line) => Number(line.quantity || 0) > 0);
  if (!effective.length) throw new Error('Informe ao menos uma quantidade recebida.');

  // Friendly checks before calling the server (which repeats all of them).
  const prepared = [];
  for (const line of effective) {
    const name = line.purchase_item.description;
    if (quantity(line.quantity) > Number(line.remaining ?? Infinity) + 0.000001)
      throw new Error(`A quantidade recebida de “${name}” ultrapassa o saldo pendente.`);
    if (!line.product && (!line.group_id || !line.subgroup_id))
      throw new Error(`Selecione Grupo e Subgrupo do novo item “${name}”.`);
    if (line.product?.lot_control && !String(line.lot_number || '').trim())
      throw new Error(`Informe o lote de “${name}”.`);
    if (line.product?.expiration_control && !line.expiration_date)
      throw new Error(`Informe a validade de “${name}”.`);
    const product =
      line.product ||
      (await ensureProductFromPurchaseItem({
        organizationId: process.organization_id,
        purchaseItem: line.purchase_item,
        groupId: line.group_id,
        subgroupId: line.subgroup_id,
        user,
      }));
    prepared.push({
      purchase_item_id: line.purchase_item.id,
      product_id: product.id,
      quantity: quantity(line.quantity),
      invoice_quantity: quantity(line.invoice_quantity ?? line.quantity),
      invoice_unit_cost: money(line.invoice_unit_cost ?? line.quoted_unit_cost),
      lot_number: String(line.lot_number || '').trim(),
      expiration_date: line.expiration_date || '',
    });
  }

  const [pdf, xml] = await Promise.all([
    invoicePdf
      ? uploadPrivateFiscalFile(invoicePdf, { kind: 'pdf' })
      : Promise.resolve({ file_uri: '', file_name: '' }),
    invoiceXml
      ? uploadPrivateFiscalFile(invoiceXml, { kind: 'xml' })
      : Promise.resolve({ file_uri: '', file_name: '' }),
  ]);

  const payload = {
    unitId: process.unit_id,
    processId: process.id,
    locationId,
    invoice: {
      number: cleanInvoiceNumber,
      date: cleanInvoiceDate,
      access_key: cleanAccessKey,
      total: invoiceTotal,
      pdf_uri: pdf.file_uri || '',
      pdf_name: pdf.file_name || '',
      xml_uri: xml.file_uri || '',
      xml_name: xml.file_name || '',
    },
    lines: prepared,
  };
  let result;
  try {
    result = await postPurchaseReceiptSecure({ ...payload, commandId });
  } catch (error) {
    // An earlier attempt for this NF stopped halfway: resume it (no new stock entry).
    if (!error.resumeCommandId) throw error;
    result = await postPurchaseReceiptSecure({ ...payload, commandId: error.resumeCommandId });
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('ethra:process-changed'));

  const receipt = result.receipt;
  return {
    receipt,
    resumed: Boolean(result.resumed),
    progress: {
      complete: result.stage === 'awaiting_attestation',
      items: result.progress || [],
    },
    posted: (result.lines || []).map((receiptLine) => ({ receiptLine })),
    fiscal: {
      match_status: receipt.match_status,
      divergence_types: receipt.divergence_types || [],
      review_status: receipt.review_status,
      invoice_total_value: Number(receipt.invoice_total_value || 0),
      quoted_total_value: Number(receipt.quoted_total_value || 0),
      received_total_value: Number(receipt.received_total_value || 0),
    },
  };
}
