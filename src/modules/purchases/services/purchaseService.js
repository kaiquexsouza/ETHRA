import { ethraData } from '@/platform/data';
import { signRelatedAction, signedProcessMovement } from '@/lib/signedActions';
import {
  ensureSupplierFromWinner,
  isValidCnpj,
} from '@/modules/suppliers/services/supplierService';

const nowIso = () => new Date().toISOString();

export async function loadPurchaseItemsContext(processId) {
  const [items, units, quotes, maps] = await Promise.all([
    ethraData.PurchaseItem.filter({ process_id: processId }),
    ethraData.UnitOfMeasure.filter({ status: 'active' }),
    ethraData.Quotation.filter({ process_id: processId }),
    ethraData.QuotationMap.filter({ process_id: processId, process_type: 'purchase' }),
  ]);
  return {
    items: items
      .filter((x) => x.status !== 'cancelled')
      .sort((a, b) => (a.sequence || 0) - (b.sequence || 0)),
    units,
    quotes: quotes.filter((x) => x.status !== 'disqualified'),
    maps: maps.filter((x) => x.status !== 'superseded'),
  };
}

export async function addPurchaseItem({ process, user, items, payload }) {
  const nextSequence = Math.max(0, ...items.map((i) => Number(i.sequence) || 0)) + 1;
  const item = await ethraData.PurchaseItem.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    requester_user_id: process.requester_user_id,
    sequence: nextSequence,
    ...payload,
    status: 'active',
  });
  const changedAt = nowIso();
  await Promise.allSettled([
    ethraData.PurchaseItemChange.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      purchase_item_id: item.id,
      action: 'created',
      user_id: user.id,
      user_name: user.full_name || user.email,
      changed_at: changedAt,
      after: {
        description: item.description,
        specification: item.specification,
        quantity: item.quantity,
        unit: item.unit,
      },
    }),
    signRelatedAction({
      process,
      user,
      actionType: 'purchase_item_added',
      actionLabel: 'Inclusão de item na solicitação de compra',
      entityType: 'purchase_item',
      entityId: item.id,
      snapshot: {
        description: item.description,
        specification: item.specification,
        quantity: item.quantity,
        unit: item.unit,
      },
    }),
  ]);
  return item;
}

export async function updatePurchaseItem({ process, user, item, payload }) {
  const before = {
    description: item.description,
    specification: item.specification,
    quantity: item.quantity,
    unit: item.unit,
  };
  await ethraData.PurchaseItem.update(item.id, payload);
  const changedAt = nowIso();
  await Promise.allSettled([
    ethraData.PurchaseItemChange.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      purchase_item_id: item.id,
      action: 'updated',
      user_id: user.id,
      user_name: user.full_name || user.email,
      changed_at: changedAt,
      before,
      after: payload,
    }),
    signRelatedAction({
      process,
      user,
      actionType: 'purchase_item_updated',
      actionLabel: 'Correção de item da solicitação de compra',
      entityType: 'purchase_item',
      entityId: item.id,
      snapshot: { before, after: payload },
    }),
  ]);
  return { ...item, ...payload };
}

export async function cancelPurchaseItem({ process, user, item }) {
  await ethraData.PurchaseItem.update(item.id, { status: 'cancelled' });
  const changedAt = nowIso();
  await Promise.allSettled([
    ethraData.PurchaseItemChange.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      purchase_item_id: item.id,
      action: 'cancelled',
      user_id: user.id,
      user_name: user.full_name || user.email,
      changed_at: changedAt,
      before: {
        description: item.description,
        specification: item.specification,
        quantity: item.quantity,
        unit: item.unit,
      },
    }),
    signRelatedAction({
      process,
      user,
      actionType: 'purchase_item_cancelled',
      actionLabel: 'Remoção de item da solicitação de compra',
      entityType: 'purchase_item',
      entityId: item.id,
      snapshot: { description: item.description, quantity: item.quantity, unit: item.unit },
    }),
  ]);
}

export async function createPurchaseUom({ process, user, code, label }) {
  const normalized = String(code || '').toUpperCase();
  const existing = await ethraData.UnitOfMeasure.filter({
    organization_id: process.organization_id,
    code: normalized,
    status: 'active',
  });
  if (existing[0]) return existing[0];
  return ethraData.UnitOfMeasure.create({
    organization_id: process.organization_id,
    code: normalized,
    label,
    status: 'active',
    created_by_id: user.id,
    created_by_name: user.full_name || user.email,
  });
}

export async function loadPurchaseQuotationContext(processId) {
  const [items, quotes, quoteItems, suppliers, maps] = await Promise.all([
    ethraData.PurchaseItem.filter({ process_id: processId }),
    ethraData.Quotation.filter({ process_id: processId }),
    ethraData.QuotationItem.filter({ process_id: processId }),
    ethraData.Supplier.filter({ status: 'active' }),
    ethraData.QuotationMap.filter({ process_id: processId, process_type: 'purchase' }),
  ]);
  return {
    items: items
      .filter((x) => x.status !== 'cancelled')
      .sort((a, b) => (a.sequence || 0) - (b.sequence || 0)),
    quotes: [...quotes].sort((a, b) => Date.parse(a.quote_date) - Date.parse(b.quote_date)),
    quoteItems,
    suppliers,
    maps: [...maps].sort((a, b) => Date.parse(b.generated_at) - Date.parse(a.generated_at)),
  };
}

export async function registerPurchaseQuotation({ process, user, items, form, subtotal, total }) {
  const missing = items.filter(
    (it) =>
      form.prices[it.id] === '' ||
      form.prices[it.id] === undefined ||
      Number(form.prices[it.id]) < 0,
  );
  if (missing.length) throw new Error('Informe o valor unitário de todos os itens.');
  const quotation = await ethraData.Quotation.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    supplier_id: form.supplier_id || '',
    supplier_name: String(form.supplier_name || '').trim(),
    supplier_cnpj: String(form.supplier_cnpj || '').trim(),
    quote_date: form.quote_date,
    valid_until: form.valid_until || undefined,
    payment_terms: form.payment_terms,
    delivery_terms: form.delivery_terms,
    freight_value: Number(form.freight_value || 0),
    discount_value: Number(form.discount_value || 0),
    subtotal_value: subtotal,
    total_value: total,
    notes: form.notes,
    status: 'received',
  });
  await ethraData.QuotationItem.bulkCreate(
    items.map((it) => ({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      quotation_id: quotation.id,
      purchase_item_id: it.id,
      quantity: Number(it.quantity),
      unit_price: Number(form.prices[it.id] || 0),
      total_price: Number(form.prices[it.id] || 0) * Number(it.quantity),
    })),
  );
  await signRelatedAction({
    process,
    user,
    actionType: 'quotation_added',
    actionLabel: 'Registro de cotação',
    entityType: 'purchase',
    entityId: quotation.id,
    snapshot: {
      quotation_id: quotation.id,
      supplier_name: quotation.supplier_name,
      supplier_cnpj: quotation.supplier_cnpj,
      total_value: quotation.total_value,
      quote_date: quotation.quote_date,
    },
  });
  return quotation;
}

export async function generatePurchaseQuotationMap({
  process,
  user,
  unit,
  items,
  quotes,
  quoteItems,
  maps,
  recommended,
}) {
  const valid = quotes.filter((q) => !['draft', 'disqualified'].includes(q.status));
  if (valid.length < 3)
    throw new Error('Cadastre pelo menos 3 cotações válidas para gerar o mapa.');
  for (const map of maps.filter((m) => m.status !== 'superseded'))
    await ethraData.QuotationMap.update(map.id, { status: 'superseded' });
  const now = nowIso();
  const mapNumber = `MC-${process.protocol_number}-${String(maps.length + 1).padStart(2, '0')}`;
  const snapshot = {
    protocol_number: process.protocol_number,
    subject: process.subject,
    unit_code: unit?.code || '',
    criterion: 'Menor valor global',
    items: items.map((it) => ({
      id: it.id,
      sequence: it.sequence,
      description: it.description,
      specification: it.specification,
      quantity: it.quantity,
      unit: it.unit,
    })),
    quotations: valid.map((q) => ({
      id: q.id,
      supplier_id: q.supplier_id,
      supplier_name: q.supplier_name,
      supplier_cnpj: q.supplier_cnpj,
      quote_date: q.quote_date,
      valid_until: q.valid_until,
      payment_terms: q.payment_terms,
      delivery_terms: q.delivery_terms,
      freight_value: q.freight_value,
      discount_value: q.discount_value,
      subtotal_value: q.subtotal_value,
      total_value: q.total_value,
      items: quoteItems
        .filter((qi) => qi.quotation_id === q.id)
        .map((qi) => ({
          purchase_item_id: qi.purchase_item_id,
          unit_price: qi.unit_price,
          total_price: qi.total_price,
        })),
    })),
    recommended_quotation_id: recommended?.id || '',
  };
  const created = await ethraData.QuotationMap.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    process_type: 'purchase',
    map_number: mapNumber,
    criterion: 'lowest_global_price',
    quotation_ids: valid.map((q) => q.id),
    recommended_quotation_id: recommended.id,
    generated_by_id: user.id,
    generated_by_name: user.full_name || user.email,
    generated_at: now,
    snapshot,
    status: 'generated',
  });
  await signRelatedAction({
    process,
    user,
    actionType: 'quotation_map_generated',
    actionLabel: 'Geração do mapa de cotação',
    entityType: 'purchase',
    entityId: created.id,
    snapshot: {
      map_number: created.map_number,
      quotation_ids: created.quotation_ids,
      recommended_quotation_id: created.recommended_quotation_id,
    },
  });
  return created;
}

export async function approvePurchaseQuotationWinner({
  process,
  user,
  map,
  selected,
  quotes,
  justification = '',
}) {
  if (!isValidCnpj(selected?.supplier_cnpj))
    throw new Error(
      'O fornecedor vencedor precisa ter um CNPJ válido antes da aprovação do resultado.',
    );
  const override = selected.id !== map.recommended_quotation_id;
  if (override && !String(justification || '').trim())
    throw new Error(
      'Informe a justificativa para selecionar proposta diferente do menor valor global.',
    );
  const supplier = await ensureSupplierFromWinner({
    process,
    user,
    quotation: selected,
    moduleType: 'purchase',
    quotationMapId: map.id,
  });
  await ethraData.QuotationMap.update(map.id, {
    selected_quotation_id: selected.id,
    selected_supplier_id: supplier.id,
    selected_supplier_name: selected.supplier_name,
    selection_justification: String(justification || '').trim(),
    status: 'approved',
  });
  for (const q of quotes) {
    if (q.id === selected.id)
      await ethraData.Quotation.update(q.id, {
        status: 'selected',
        supplier_id: supplier.id,
      });
    else if (q.status === 'selected')
      await ethraData.Quotation.update(q.id, { status: 'received' });
  }
  await signRelatedAction({
    process,
    user,
    actionType: 'quotation_map_approved',
    actionLabel: 'Aprovação do mapa de cotação',
    entityType: 'purchase',
    entityId: map.id,
    snapshot: {
      map_number: map.map_number,
      selected_quotation_id: selected.id,
      selected_supplier_id: supplier.id,
      selected_supplier_name: selected.supplier_name,
      selected_total_value: selected.total_value,
      override,
      justification: String(justification || '').trim(),
    },
  });
  await signedProcessMovement({
    process,
    user,
    movementType: 'stage_changed',
    actionLabel: 'Aprovação do mapa de cotação e avanço de etapa',
    note: `Mapa de Cotação ${map.map_number} aprovado. Fornecedor vencedor: ${selected.supplier_name}. Cadastro vinculado automaticamente à Base de Fornecedores.${override ? ` Justificativa: ${String(justification || '').trim()}` : ''}`,
    patch: { status: 'in_progress', current_stage: 'supplier_documents' },
    snapshot: {
      map_id: map.id,
      map_number: map.map_number,
      selected_supplier_id: supplier.id,
      selected_supplier_name: selected.supplier_name,
      selected_total_value: selected.total_value,
    },
  });
  return { supplier, override };
}
