// Single server command for a purchase receipt (Compras → Almoxarifado → ateste).
//
// One commandId covers: validation, stock entries, receipt header, receipt lines,
// receipt signature and the process stage change. Each step is idempotent and the
// plan is journaled in CommandExecution.result before any write, so a failure in
// the middle is resumed by repeating the same commandId (no double stock entry, no
// second header). The browser no longer orchestrates these writes.

const round = (value: any, places: number) => {
  const factor = 10 ** places;
  return Math.round(Number(value || 0) * factor) / factor;
};
const money = (value: any) => round(value, 2);
const qty = (value: any) => round(value, 6);
const moneyDiff = (a: any, b: any) => Math.abs(money(a) - money(b)) >= 0.01;
const qtyDiff = (a: any, b: any) => Math.abs(qty(a) - qty(b)) > 0.000001;

function lineStatus(quantityVariance: number, priceVariance: number) {
  const q = qtyDiff(quantityVariance, 0);
  const p = moneyDiff(priceVariance, 0);
  if (q && p) return 'quantity_and_price_divergence';
  if (q) return 'quantity_divergence';
  if (p) return 'price_divergence';
  return 'matched';
}

type Deps = {
  db: any;
  base44: any;
  user: any;
  orgId: string;
  unitId: string;
  commandId: string;
  execution: any;
  body: any;
  nowIso: () => string;
  fail: (message: string, status?: number) => Error;
  appendAudit: (...args: any[]) => Promise<any>;
  postStockEntry: (input: any) => Promise<any>;
  getLocation: (db: any, id: string) => Promise<any>;
  getProduct: (db: any, id: string) => Promise<any>;
};

async function receiptProgress(db: any, processId: string) {
  const [items, lines] = await Promise.all([
    db.PurchaseItem.filter({ process_id: processId }),
    db.InventoryPurchaseReceiptLine.filter({ purchase_process_id: processId, status: 'posted' }),
  ]);
  const active = items.filter((item: any) => (item.status || 'active') === 'active');
  const received: Record<string, number> = {};
  for (const line of lines)
    received[line.purchase_item_id] = qty(
      (received[line.purchase_item_id] || 0) + Number(line.quantity_received || 0),
    );
  const detail = active.map((item: any) => ({
    item,
    received: received[item.id] || 0,
    remaining: Math.max(0, qty(Number(item.quantity || 0) - (received[item.id] || 0))),
  }));
  return {
    detail,
    hasLines: lines.length > 0,
    complete: detail.length > 0 && detail.every((row: any) => row.remaining <= 0.000001),
  };
}

export async function purchaseReceiptTargetStage(db: any, processId: string) {
  const progress = await receiptProgress(db, processId);
  if (!progress.hasLines) return '';
  return progress.complete ? 'awaiting_attestation' : 'receiving';
}

export async function postPurchaseReceipt(deps: Deps) {
  const { db, user, orgId, unitId, commandId, execution, fail, nowIso } = deps;
  const previousJournal = execution?.result?.purchase_receipt_journal || null;
  // On resume, the original plan prevails over a resent (possibly edited) payload.
  const input = previousJournal?.input || deps.body;
  const processId = String(input.processId || '');

  const process = (await db.Process.filter({ id: processId }))[0];
  if (!process || process.organization_id !== orgId || process.unit_id !== unitId)
    throw fail('Processo de compra não localizado nesta unidade.', 404);
  if (process.process_type !== 'purchase')
    throw fail('O recebimento fiscal é exclusivo de processos de compra.', 400);
  const maps = (
    await db.QuotationMap.filter({ process_id: process.id, process_type: 'purchase' })
  ).filter((row: any) => row.selected_quotation_id);
  if (maps.length !== 1) throw fail('A compra precisa de um único mapa com vencedor aprovado.');
  const map = maps[0];

  const invoice = input.invoice || {};
  const invoiceNumber = String(invoice.number || '').trim();
  const invoiceDate = String(invoice.date || '').trim();
  const accessKey = String(invoice.access_key || '').replace(/\D/g, '');
  const invoiceTotal = money(invoice.total);
  if (!invoiceNumber) throw fail('Informe o número da Nota Fiscal.', 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) throw fail('Informe a data da Nota Fiscal.', 400);
  if (!(invoiceTotal > 0)) throw fail('Informe o valor total da Nota Fiscal.', 400);
  if (accessKey && accessKey.length !== 44)
    throw fail('A chave de acesso da NF-e deve possuir 44 dígitos.', 400);

  let receipt = (
    await db.InventoryPurchaseReceipt.filter({
      command_id: commandId,
      purchase_process_id: process.id,
    })
  )[0];

  if (!receipt) {
    if (
      !['awaiting_delivery', 'receiving'].includes(process.current_stage) ||
      ['completed', 'cancelled', 'rejected'].includes(process.status)
    )
      throw fail('Este processo não está liberado para recebimento no Almoxarifado.');
    const duplicates = await db.InventoryPurchaseReceipt.filter({
      organization_id: orgId,
      supplier_id: map.selected_supplier_id || '',
      invoice_number: invoiceNumber,
      status: 'posted',
    });
    if (duplicates.length) {
      const sameProcess = duplicates.find((row: any) => row.purchase_process_id === process.id);
      const owner = sameProcess?.command_id
        ? (await db.CommandExecution.filter({ command_id: sameProcess.command_id }, 'id', 1))[0]
        : null;
      if (sameProcess && owner && owner.status !== 'completed')
        throw Object.assign(
          fail(
            `O recebimento da NF ${invoiceNumber} ficou incompleto. Ele será retomado sem duplicar o estoque.`,
          ),
          { resumeCommandId: sameProcess.command_id },
        );
      throw fail('Esta Nota Fiscal já foi registrada para o fornecedor no ETHRA.');
    }
  }

  const location = await deps.getLocation(db, String(input.locationId || ''));
  if (!location || location.organization_id !== orgId)
    throw fail('Estoque de entrada fora da organização.', 400);

  // ---- Plan: validated lines with server-side prices and conference -------------
  const existingLines = receipt
    ? await db.InventoryPurchaseReceiptLine.filter({ receipt_id: receipt.id, status: 'posted' })
    : [];
  const doneItems = new Set(existingLines.map((line: any) => line.purchase_item_id));
  const progress = await receiptProgress(db, process.id);
  const quotedItems = await db.QuotationItem.filter({ quotation_id: map.selected_quotation_id });
  const plan: any[] = [];
  for (const raw of Array.isArray(input.lines) ? input.lines : []) {
    const received = qty(raw.quantity);
    if (!(received > 0)) continue;
    const row = progress.detail.find((entry: any) => entry.item.id === raw.purchase_item_id);
    if (!row) throw fail('Item não pertence a esta compra.', 400);
    const alreadyInThisReceipt = doneItems.has(row.item.id);
    if (!alreadyInThisReceipt && received > row.remaining + 0.000001)
      throw fail(
        `A quantidade recebida de “${row.item.description}” ultrapassa o saldo pendente (${row.remaining}).`,
      );
    const product = await deps.getProduct(db, String(raw.product_id || ''));
    if (!product || product.organization_id !== orgId || product.status === 'inactive')
      throw fail(`Produto do item “${row.item.description}” não localizado no catálogo.`, 400);
    const lot = String(raw.lot_number || '').trim();
    if (product.lot_control && !lot)
      throw fail(`Informe o lote de “${row.item.description}”.`, 400);
    if (product.expiration_control && !raw.expiration_date)
      throw fail(`Informe a validade de “${row.item.description}”.`, 400);
    const quoted = money(
      quotedItems.find((entry: any) => entry.purchase_item_id === row.item.id)?.unit_price || 0,
    );
    const invoiceQty = qty(raw.invoice_quantity ?? received);
    if (!(invoiceQty > 0))
      throw fail(`Informe a quantidade da NF para “${row.item.description}”.`, 400);
    const invoiceUnit = money(raw.invoice_unit_cost ?? quoted);
    if (invoiceUnit < 0) throw fail(`Valor unitário inválido para “${row.item.description}”.`, 400);
    const quantityVariance = qty(invoiceQty - received);
    const priceVariance = money(invoiceUnit - quoted);
    plan.push({
      purchase_item_id: row.item.id,
      description: row.item.description,
      ordered: qty(row.item.quantity),
      previously: alreadyInThisReceipt ? 0 : row.received,
      product_id: product.id,
      received,
      invoice_quantity: invoiceQty,
      quoted_unit_cost: quoted,
      invoice_unit_cost: invoiceUnit,
      quantity_variance: quantityVariance,
      price_variance_unit: priceVariance,
      price_variance_value: money(received * priceVariance),
      line_match_status: lineStatus(quantityVariance, priceVariance),
      lot_number: lot,
      expiration_date: raw.expiration_date || '',
    });
  }
  if (!plan.length) throw fail('Informe ao menos uma quantidade recebida.', 400);

  const quotedTotal = money(plan.reduce((s, l) => s + l.received * l.quoted_unit_cost, 0));
  const receivedTotal = money(plan.reduce((s, l) => s + l.received * l.invoice_unit_cost, 0));
  const invoiceLines = money(
    plan.reduce((s, l) => s + l.invoice_quantity * l.invoice_unit_cost, 0),
  );
  const types = new Set<string>();
  if (plan.some((l) => qtyDiff(l.quantity_variance, 0))) types.add('quantity');
  if (plan.some((l) => moneyDiff(l.price_variance_unit, 0))) types.add('price');
  if (moneyDiff(invoiceLines, invoiceTotal)) types.add('invoice_total');
  const divergent = types.size > 0;

  // Journal before the first write: a retry resumes this exact plan.
  if (!previousJournal)
    await db.CommandExecution.update(execution.id, {
      result: {
        purchase_receipt_journal: {
          input: { ...deps.body, action: undefined, commandId: undefined },
          process_id: process.id,
          started_at: nowIso(),
        },
      },
    });

  // ---- Header -------------------------------------------------------------------
  if (!receipt)
    receipt = await db.InventoryPurchaseReceipt.create({
      organization_id: orgId,
      unit_id: unitId,
      receipt_number: `REC-${process.protocol_number}-${commandId
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(-8)
        .toUpperCase()}`,
      purchase_process_id: process.id,
      supplier_id: map.selected_supplier_id || '',
      destination_location_id: location.id,
      invoice_number: invoiceNumber,
      invoice_date: invoiceDate,
      invoice_access_key: accessKey,
      invoice_total_value: invoiceTotal,
      quoted_total_value: quotedTotal,
      received_total_value: receivedTotal,
      price_variance_value: money(receivedTotal - quotedTotal),
      match_status: divergent ? 'divergent' : 'matched',
      divergence_types: [...types],
      review_status: divergent ? 'pending' : 'not_required',
      invoice_file_uri: String(invoice.pdf_uri || ''),
      invoice_file_name: String(invoice.pdf_name || ''),
      invoice_xml_file_uri: String(invoice.xml_uri || ''),
      invoice_xml_file_name: String(invoice.xml_name || ''),
      command_id: commandId,
      received_by_id: user.id,
      received_by_name: user.full_name || user.email,
      received_at: nowIso(),
      notes: divergent
        ? 'Recebimento integrado ao processo de Compras com divergência fiscal pendente de análise.'
        : 'Recebimento integrado ao processo de Compras com conferência Pedido × Recebimento × NF.',
      status: 'posted',
    });

  // ---- Stock entries + lines (each resumable) ----------------------------------
  const lines: any[] = [];
  for (const line of plan) {
    const existing = (
      await db.InventoryPurchaseReceiptLine.filter({
        receipt_id: receipt.id,
        purchase_item_id: line.purchase_item_id,
        status: 'posted',
      })
    )[0];
    if (existing) {
      lines.push(existing);
      continue;
    }
    // A movement posted before an interruption is reused instead of duplicated.
    const orphan = (
      await db.InventoryMovement.filter({
        purchase_process_id: process.id,
        product_id: line.product_id,
        document_reference: receipt.receipt_number,
        status: 'posted',
      })
    ).find((movement: any) => qty(movement.quantity) === line.received);
    const linked = orphan
      ? await db.InventoryPurchaseReceiptLine.filter({ movement_id: orphan.id })
      : [];
    const movement =
      orphan && !linked.length
        ? orphan
        : await deps.postStockEntry({
            locationId: location.id,
            productId: line.product_id,
            quantity: line.received,
            unitCost: line.invoice_unit_cost,
            lotNumber: line.lot_number,
            expirationDate: line.expiration_date,
            supplierId: map.selected_supplier_id || '',
            purchaseProcessId: process.id,
            invoiceNumber,
            documentReference: receipt.receipt_number,
            notes: `Entrada vinculada ao ${process.protocol_number} e à NF ${invoiceNumber}`,
            commandId: `${commandId}-${line.purchase_item_id}`,
          });
    lines.push(
      await db.InventoryPurchaseReceiptLine.create({
        organization_id: orgId,
        unit_id: unitId,
        receipt_id: receipt.id,
        purchase_process_id: process.id,
        purchase_item_id: line.purchase_item_id,
        product_id: line.product_id,
        location_id: location.id,
        quantity_received: line.received,
        unit_cost: line.invoice_unit_cost,
        ordered_quantity: line.ordered,
        previously_received: line.previously,
        quoted_unit_cost: line.quoted_unit_cost,
        invoice_quantity: line.invoice_quantity,
        invoice_unit_cost: line.invoice_unit_cost,
        quantity_variance: line.quantity_variance,
        price_variance_unit: line.price_variance_unit,
        price_variance_value: line.price_variance_value,
        line_match_status: line.line_match_status,
        divergence_notes:
          line.line_match_status === 'matched'
            ? ''
            : 'Divergência identificada automaticamente na conferência Pedido × Recebimento × NF.',
        lot_number: line.lot_number,
        expiration_date: line.expiration_date || undefined,
        movement_id: movement.id,
        status: 'posted',
      }),
    );
  }

  // ---- Receipt signature (once) ------------------------------------------------
  const signed = await db.ActionSignature.filter({
    entity_type: 'inventory_purchase_receipt',
    entity_id: receipt.id,
    action_type: 'inventory_purchase_receipt',
  });
  if (!signed.length)
    await deps.appendAudit(
      db,
      user,
      orgId,
      unitId,
      'inventory_purchase_receipt',
      receipt.id,
      'inventory_purchase_receipt',
      'Recebimento fiscal de compra no Almoxarifado',
      {
        purchase_process_id: process.id,
        receipt_number: receipt.receipt_number,
        protocol_number: process.protocol_number,
        invoice_number: invoiceNumber,
        invoice_total_value: receipt.invoice_total_value,
        quoted_total_value: receipt.quoted_total_value,
        received_total_value: receipt.received_total_value,
        match_status: receipt.match_status,
        divergence_types: receipt.divergence_types || [],
        command_id: commandId,
        items: lines.map((l: any) => ({
          purchase_item_id: l.purchase_item_id,
          product_id: l.product_id,
          quantity_received: l.quantity_received,
          invoice_quantity: l.invoice_quantity,
          quoted_unit_cost: l.quoted_unit_cost,
          invoice_unit_cost: l.invoice_unit_cost,
          line_match_status: l.line_match_status,
        })),
      },
      commandId,
    );

  // ---- Process stage, through the audited process command ----------------------
  const after = await receiptProgress(db, process.id);
  const targetStage = after.complete ? 'awaiting_attestation' : 'receiving';
  const current = (await db.Process.filter({ id: process.id }))[0];
  let stageChanged = false;
  if (current.current_stage !== targetStage) {
    const response = await deps.base44.functions.invoke('secureProcessAction', {
      processId: process.id,
      commandId: `PROC-${commandId}`,
      movementType: 'stage_changed',
      expectedStage: current.current_stage,
      actionLabel: after.complete
        ? 'Recebimento físico e fiscal concluído pelo Almoxarifado'
        : 'Recebimento parcial registrado pelo Almoxarifado',
      note: after.complete
        ? receipt.match_status === 'divergent'
          ? `Todos os itens da compra ${process.protocol_number} foram recebidos. Existem divergências fiscais que bloqueiam o ateste até análise autorizada.`
          : `Todos os itens da compra ${process.protocol_number} foram recebidos e a NF conferida. Processo encaminhado para ateste.`
        : `Recebimento parcial registrado no Almoxarifado para ${process.protocol_number}. Permanecem itens ou quantidades pendentes.`,
      patch: {
        status: 'in_progress',
        current_stage: targetStage,
        ...(after.complete && process.requester_department_id
          ? { current_department_id: process.requester_department_id }
          : {}),
      },
      snapshot: {
        inventory_receipt_id: receipt.id,
        receipt_number: receipt.receipt_number,
        complete: after.complete,
        match_status: receipt.match_status,
        divergence_types: receipt.divergence_types || [],
        remaining: after.detail
          .filter((row: any) => row.remaining > 0)
          .map((row: any) => ({ purchase_item_id: row.item.id, remaining: row.remaining })),
      },
    });
    const data = response?.data || response;
    if (data?.error) throw fail(data.error, 409);
    stageChanged = true;
  }

  return {
    ok: true,
    resumed: Boolean(previousJournal),
    receipt,
    lines,
    stage: targetStage,
    stage_changed: stageChanged,
    progress: after.detail.map((row: any) => ({
      purchase_item_id: row.item.id,
      received: row.received,
      remaining: row.remaining,
    })),
    purchase_receipt_journal: previousJournal || { process_id: process.id },
  };
}
