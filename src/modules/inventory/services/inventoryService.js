import { ethraData } from '@/platform/data';
import { classifyInventoryProduct } from '@/modules/inventory/services/taxonomyService';
import {
  postReceiptSecure,
  postTransferSecure,
  postIssueSecure,
  postAdjustmentSecure,
} from '@/modules/inventory/services/inventoryGatewayService';
import {
  createInventoryRequestSecure,
  approveInventoryRequestSecure,
  finalizeInventoryRequestDeliverySecure,
} from '@/modules/inventory/services/inventoryRequestService';
import {
  openInventoryCountSecure,
  postInventoryCountSecure,
} from '@/modules/inventory/services/inventoryCountService';

export async function getInventoryBalance(locationId, productId) {
  return (
    (
      await ethraData.InventoryBalance.filter({
        location_id: locationId,
        product_id: productId,
      })
    )[0] || null
  );
}

// Compatibility inputs (user/skipSignature) do not authorize or disable auditing.
// Gateways use the authenticated server-side identity.
export async function postInventoryReceipt({
  organizationId,
  unitId,
  locationId,
  productId,
  quantity,
  unitCost = 0,
  lotNumber = '',
  expirationDate = '',
  supplierId = '',
  purchaseProcessId = '',
  invoiceNumber = '',
  documentReference = '',
  notes = '',
  commandId = '',
  user: _user,
}) {
  return postReceiptSecure({
    organizationId,
    unitId,
    locationId,
    productId,
    quantity: Number(quantity || 0),
    unitCost: Number(unitCost || 0),
    lotNumber,
    expirationDate,
    supplierId,
    purchaseProcessId,
    invoiceNumber,
    documentReference,
    notes,
    ...(commandId ? { commandId } : {}),
  });
}

export async function postInventoryTransfer({
  organizationId,
  unitId,
  sourceLocationId,
  destinationLocationId,
  productId,
  quantity,
  batchId = '',
  requestId = '',
  notes = '',
  user: _user,
  skipSignature: _skipSignature = false,
}) {
  return postTransferSecure({
    organizationId,
    unitId,
    sourceLocationId,
    destinationLocationId,
    productId,
    quantity: Number(quantity || 0),
    batchId,
    requestId,
    notes,
  });
}

export async function postInventoryIssue({
  organizationId,
  unitId,
  locationId,
  productId,
  quantity,
  batchId = '',
  notes = '',
  user: _user,
}) {
  return postIssueSecure({
    organizationId,
    unitId,
    locationId,
    productId,
    quantity: Number(quantity || 0),
    batchId,
    notes,
  });
}

export async function postInventoryAdjustment({
  organizationId,
  unitId,
  locationId,
  productId,
  difference,
  reason = '',
  notes = '',
  user: _user,
}) {
  return postAdjustmentSecure({
    organizationId,
    unitId,
    locationId,
    productId,
    difference: Number(difference || 0),
    reason,
    notes,
  });
}

const normalizeProductAlias = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export async function resolveInventoryProductForPurchaseItem({ organizationId, purchaseItem }) {
  const existingBySource = (
    await ethraData.InventoryProduct.filter({
      source_purchase_item_id: purchaseItem.id,
    })
  )[0];
  if (existingBySource) return existingBySource;

  const normalized = normalizeProductAlias(purchaseItem.description);
  const aliases = await ethraData.InventoryProductAlias.filter({
    organization_id: organizationId,
    normalized_alias: normalized,
    status: 'active',
  });
  if (aliases.length) {
    const aliased = (
      await ethraData.InventoryProduct.filter({
        id: aliases[0].product_id,
        status: 'active',
      })
    )[0];
    if (aliased) return aliased;
  }

  const all = await ethraData.InventoryProduct.filter({
    organization_id: organizationId,
    status: 'active',
  });
  return (
    all.find(
      (p) =>
        normalizeProductAlias(p.description) === normalized &&
        String(p.unit || '').toUpperCase() === String(purchaseItem.unit || '').toUpperCase(),
    ) || null
  );
}

export async function ensureProductFromPurchaseItem({
  organizationId,
  purchaseItem,
  groupId = '',
  subgroupId = '',
  user,
}) {
  const normalized = normalizeProductAlias(purchaseItem.description);
  const match = await resolveInventoryProductForPurchaseItem({ organizationId, purchaseItem });
  if (match) {
    if (
      !(
        await ethraData.InventoryProductAlias.filter({
          product_id: match.id,
          normalized_alias: normalized,
        })
      ).length
    ) {
      await ethraData.InventoryProductAlias.create({
        organization_id: organizationId,
        product_id: match.id,
        alias: purchaseItem.description,
        normalized_alias: normalized,
        source: 'purchase_item',
        status: 'active',
      });
    }
    return match;
  }

  if (!groupId || !subgroupId)
    throw new Error(
      `Classifique o novo item “${purchaseItem.description}” em Grupo → Subgrupo antes de recebê-lo.`,
    );
  const subgroup = (
    await ethraData.InventoryProductSubgroup.filter({
      id: subgroupId,
      status: 'active',
    })
  )[0];
  if (!subgroup || subgroup.group_id !== groupId)
    throw new Error(`Subgrupo inválido para o item “${purchaseItem.description}”.`);

  const created = await ethraData.InventoryProduct.create({
    organization_id: organizationId,
    code: `AUTO-${String(purchaseItem.id).slice(-8).toUpperCase()}`,
    description: purchaseItem.description,
    specification: purchaseItem.specification || '',
    category: '',
    group_id: '',
    subgroup_id: '',
    classification_status: 'pending',
    unit: String(purchaseItem.unit || '').toUpperCase(),
    minimum_stock: 0,
    maximum_stock: 0,
    reorder_point: 0,
    lot_control: false,
    expiration_control: false,
    source_purchase_item_id: purchaseItem.id,
    notes:
      'Produto criado a partir de item recebido de processo de compras; classificação obrigatória aplicada no recebimento.',
    status: 'active',
  });
  await classifyInventoryProduct({
    product: created,
    groupId,
    subgroupId,
    reason: 'Classificação obrigatória no primeiro recebimento de item oriundo de Compras.',
    user,
  });
  await ethraData.InventoryProductAlias.create({
    organization_id: organizationId,
    product_id: created.id,
    alias: purchaseItem.description,
    normalized_alias: normalized,
    source: 'purchase_item',
    status: 'active',
  });
  return {
    ...created,
    group_id: groupId,
    subgroup_id: subgroupId,
    classification_status: 'classified',
  };
}

export async function createInventoryRequest({
  organizationId,
  unitId,
  requesterDepartmentId,
  sourceLocationId,
  destinationLocationId,
  priority = 'normal',
  justification = '',
  items = [],
  user: _user,
}) {
  const result = await createInventoryRequestSecure({
    organizationId,
    unitId,
    requesterDepartmentId,
    sourceLocationId,
    destinationLocationId,
    priority,
    justification,
    items,
  });
  return result.request;
}

export async function approveInventoryRequest({ request, items, user: _user }) {
  return approveInventoryRequestSecure({
    requestId: request.id,
    items: items.map((i) => ({
      id: i.id,
      product_id: i.product_id,
      quantity_approved: Number(i.quantity_approved ?? i.quantity_requested),
    })),
  });
}

export async function deliverInventoryRequest({ request, items, batchesByProduct = {}, user }) {
  for (const item of items) {
    const qty = Number(item.quantity_approved || item.quantity_requested || 0);
    if (qty <= 0) continue;
    await postInventoryTransfer({
      organizationId: request.organization_id,
      unitId: request.unit_id,
      sourceLocationId: request.source_location_id,
      destinationLocationId: request.destination_location_id,
      productId: item.product_id,
      quantity: qty,
      batchId: batchesByProduct[item.product_id] || '',
      requestId: request.id,
      notes: `Atendimento da ${request.request_number}`,
      user,
      skipSignature: true,
    });
  }
  return finalizeInventoryRequestDeliverySecure({ requestId: request.id });
}

export async function openInventoryCount({
  organizationId: _organizationId,
  unitId,
  locationId,
  notes = '',
  user: _user,
}) {
  return openInventoryCountSecure({ unitId, locationId, notes });
}

export async function postInventoryCount({ count, items, user: _user }) {
  return postInventoryCountSecure({
    countId: count.id,
    items: items.map((item) => ({
      id: item.id,
      counted_quantity: Number(item.counted_quantity || 0),
      notes: item.notes || '',
    })),
  });
}
