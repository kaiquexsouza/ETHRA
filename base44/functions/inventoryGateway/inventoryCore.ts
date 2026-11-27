const nowIso = () => new Date().toISOString();

export async function getInventoryBalance(db: any, locationId: string, productId: string) {
  return (
    (await db.InventoryBalance.filter({ location_id: locationId, product_id: productId }))[0] ||
    null
  );
}

export async function getInventoryLocation(db: any, id: string) {
  return (await db.InventoryLocation.filter({ id }))[0] || null;
}

export async function getInventoryProduct(db: any, id: string) {
  return (await db.InventoryProduct.filter({ id }))[0] || null;
}

export async function changeInventoryBalance(
  db: any,
  { orgId, unitId, locationId, productId, delta, unitCost = 0, inbound = false }: any,
) {
  const current = await getInventoryBalance(db, locationId, productId);
  const oldQty = Number(current?.quantity || 0);
  const next = oldQty + Number(delta || 0);
  let avg = Number(current?.average_cost || 0);
  if (inbound && Number(delta) > 0) {
    const incoming = Number(delta) * Number(unitCost || 0);
    avg = next > 0 ? (oldQty * avg + incoming) / next : 0;
  }
  const patch = { quantity: next, average_cost: avg, last_movement_at: nowIso() };
  if (current) {
    await db.InventoryBalance.update(current.id, patch);
    return { ...current, ...patch };
  }
  return db.InventoryBalance.create({
    organization_id: orgId,
    unit_id: unitId,
    location_id: locationId,
    product_id: productId,
    ...patch,
  });
}

export async function adjustInventoryBatch(
  db: any,
  {
    orgId,
    unitId,
    locationId,
    productId,
    batchId = '',
    lotNumber = '',
    expirationDate = '',
    delta,
    unitCost = 0,
    supplierId = '',
    purchaseProcessId = '',
  }: any,
) {
  let batch = batchId ? (await db.InventoryBatch.filter({ id: batchId }))[0] : null;
  if (!batch && lotNumber)
    batch =
      (
        await db.InventoryBatch.filter({
          location_id: locationId,
          product_id: productId,
          lot_number: lotNumber,
        })
      )[0] || null;
  if (!batch && Number(delta) < 0) throw new Error('Lote não localizado para esta saída.');
  if (!batch)
    return db.InventoryBatch.create({
      organization_id: orgId,
      unit_id: unitId,
      location_id: locationId,
      product_id: productId,
      lot_number: lotNumber,
      expiration_date: expirationDate || undefined,
      quantity: Number(delta),
      unit_cost: Number(unitCost || 0),
      supplier_id: supplierId || '',
      purchase_process_id: purchaseProcessId || '',
      received_at: nowIso(),
      status: Number(delta) > 0 ? 'active' : 'depleted',
    });
  const qty = Number(batch.quantity || 0) + Number(delta || 0);
  if (qty < -0.000001) throw new Error(`Saldo insuficiente no lote ${batch.lot_number || ''}.`);
  const patch: any = {
    quantity: Math.max(0, qty),
    unit_cost: Number(unitCost || batch.unit_cost || 0),
    status: qty > 0 ? 'active' : 'depleted',
  };
  if (expirationDate) patch.expiration_date = expirationDate;
  if (supplierId) patch.supplier_id = supplierId;
  if (purchaseProcessId) patch.purchase_process_id = purchaseProcessId;
  await db.InventoryBatch.update(batch.id, patch);
  return { ...batch, ...patch };
}
