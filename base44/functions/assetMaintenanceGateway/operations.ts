import {
  CareError,
  text,
  nowIso,
  scope,
  readAll,
  record,
  reason,
  createOnce,
  assignedUser,
  blockingOrder,
  assetEvent,
} from './common.ts';
export const ORDER_TRANSITIONS: any = {
  open: ['assigned', 'in_progress', 'cancelled'],
  assigned: ['in_progress', 'cancelled'],
  in_progress: ['waiting_parts', 'completed', 'cancelled'],
  waiting_parts: ['in_progress', 'cancelled'],
  completed: [],
  cancelled: [],
};
const enumValue = (value: any, values: string[]) => {
  const v = text(value);
  if (!values.includes(v)) throw new CareError('Opção inválida.');
  return v;
};

export async function assetOperations(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_asset') {
    const code = reason(body.assetCode).toUpperCase();
    const duplicate = await readAll(db.HospitalAsset, {
      organization_id: unit.organization_id,
      asset_code: code,
    });
    if (duplicate.some((row) => row.command_id !== command))
      throw new CareError('Código patrimonial já registrado.', 409);
    let source: any = {};
    if (body.receiptLineId) {
      const line = await record(db, 'InventoryPurchaseReceiptLine', text(body.receiptLineId), unit);
      const receipt = await record(db, 'InventoryPurchaseReceipt', line.receipt_id, unit);
      if (receipt.status !== 'posted' || line.status !== 'posted')
        throw new CareError('Vincule somente recebimento físico concluído.', 409);
      if (receipt.match_status === 'divergent' && receipt.review_status !== 'accepted')
        throw new CareError(
          'Recebimento com divergência pendente. Concilie antes de vincular o ativo.',
          409,
        );
      const index = Number(body.sourceItemIndex);
      if (!Number.isSafeInteger(index) || index < 1 || index > Number(line.quantity_received))
        throw new CareError('Informe o índice da unidade física dentro da quantidade recebida.');
      const assets = await readAll(db.HospitalAsset, {
        ...scope(unit),
        source_receipt_line_id: line.id,
        source_item_index: index,
      });
      if (assets.some((row) => row.command_id !== command))
        throw new CareError('Esta unidade recebida já possui identidade patrimonial.', 409);
      source = {
        source_receipt_id: receipt.id,
        source_receipt_line_id: line.id,
        source_item_index: index,
        inventory_product_id: line.product_id,
        purchase_process_id: receipt.purchase_process_id,
      };
    }
    const responsible = await assignedUser(db, unit, text(body.responsibleUserId));
    const asset = await createOnce(db, 'HospitalAsset', unit, command, {
      asset_code: code,
      name: reason(body.name),
      category: text(body.category),
      manufacturer: text(body.manufacturer),
      model: text(body.model),
      serial_number: text(body.serialNumber),
      location: reason(body.location),
      responsible_user_id: responsible,
      ...source,
      status: 'active',
      created_by_id: access.user.id,
      created_by_name: access.user.full_name || '',
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    await assetEvent(db, access, unit, asset, 'asset_registered', command, {
      reason:
        'Identidade física cadastrada; sem lançamento contábil ou baixa de estoque automática.',
      to_location: asset.location,
      to_responsible_user_id: responsible,
    });
    return { asset };
  }
  if (body.action === 'transfer_asset') {
    const asset = await record(db, 'HospitalAsset', text(body.assetId), unit);
    if (asset.status === 'disposed')
      throw new CareError('Ativo baixado não pode ser transferido.', 409);
    const location = reason(body.location),
      note = reason(body.reason);
    const responsible = await assignedUser(db, unit, text(body.responsibleUserId));
    const updated = await db.HospitalAsset.update(asset.id, {
      location,
      responsible_user_id: responsible,
      updated_at: nowIso(),
    });
    await assetEvent(db, access, unit, asset, 'physical_transfer', command, {
      reason: note,
      from_location: asset.location || '',
      to_location: location,
      from_responsible_user_id: asset.responsible_user_id || '',
      to_responsible_user_id: responsible,
    });
    return { asset: updated };
  }
  if (body.action === 'release_asset') {
    const asset = await record(db, 'HospitalAsset', text(body.assetId), unit);
    const orders = await readAll(db.MaintenanceWorkOrder, { ...scope(unit), asset_id: asset.id });
    if (orders.some(blockingOrder))
      throw new CareError('Ainda existe OS impeditiva em aberto para este ativo.', 409);
    if (asset.status === 'disposed')
      throw new CareError('Ativo baixado não pode ser liberado.', 409);
    const note = reason(body.reason);
    const updated = await db.HospitalAsset.update(asset.id, {
      status: 'active',
      availability_reason: note,
      updated_at: nowIso(),
    });
    await assetEvent(db, access, unit, asset, 'asset_explicitly_released', command, {
      reason: note,
    });
    return { asset: updated };
  }
  throw new CareError('Operação patrimonial inválida.');
}

export async function maintenanceOperations(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_plan') {
    const asset = await record(db, 'HospitalAsset', text(body.assetId), unit);
    const days = Number(body.intervalDays);
    if (!Number.isSafeInteger(days) || days < 1)
      throw new CareError('Periodicidade deve ser informada em dias inteiros positivos.');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(text(body.nextDueOn)) ||
      Number.isNaN(Date.parse(body.nextDueOn))
    )
      throw new CareError('Informe a próxima data programada.');
    const plan = await createOnce(db, 'MaintenancePlan', unit, command, {
      asset_id: asset.id,
      name: reason(body.name),
      maintenance_type: enumValue(body.maintenanceType, [
        'preventive',
        'calibration',
        'inspection',
      ]),
      interval_days: days,
      next_due_on: body.nextDueOn,
      blocks_use: Boolean(body.blocksUse),
      status: 'active',
      reference_note: reason(body.referenceNote),
      created_at: nowIso(),
      created_by_id: access.user.id,
    });
    await assetEvent(db, access, unit, asset, 'maintenance_plan_created', command, {
      reason: plan.reference_note,
    });
    return { plan };
  }
  if (['create_order', 'generate_plan_order'].includes(body.action)) {
    const plan =
      body.action === 'generate_plan_order'
        ? await record(db, 'MaintenancePlan', text(body.planId), unit)
        : null;
    if (plan && (plan.status !== 'active' || plan.next_due_on > nowIso().slice(0, 10)))
      throw new CareError('Plano não está ativo ou ainda não venceu.', 409);
    const asset = await record(db, 'HospitalAsset', plan?.asset_id || text(body.assetId), unit);
    if (['disposed', 'inactive'].includes(asset.status))
      throw new CareError('Ativo inativo ou baixado.', 409);
    const key = plan ? `plan:${plan.id}:${plan.next_due_on}` : command;
    const assigned = await assignedUser(db, unit, text(body.assignedTo));
    const order = await createOnce(db, 'MaintenanceWorkOrder', unit, key, {
      asset_id: asset.id,
      order_number: `OS-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      maintenance_type:
        plan?.maintenance_type ||
        enumValue(body.maintenanceType || 'corrective', [
          'corrective',
          'preventive',
          'calibration',
          'inspection',
          'other',
        ]),
      priority: enumValue(body.priority || 'normal', ['low', 'normal', 'high', 'urgent']),
      status: assigned ? 'assigned' : 'open',
      problem_description: plan
        ? `${plan.name} — ${plan.reference_note}`
        : reason(body.problemDescription),
      resolution: '',
      assigned_to: assigned,
      blocks_use: plan ? Boolean(plan.blocks_use) : Boolean(body.blocksUse),
      plan_id: plan?.id || '',
      plan_cycle_date: plan?.next_due_on || '',
      requested_by_id: access.user.id,
      requested_by_name: access.user.full_name || '',
      requested_at: nowIso(),
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    if (blockingOrder(order))
      await db.HospitalAsset.update(asset.id, {
        status: 'maintenance',
        availability_reason: `OS ${order.order_number} impede uso`,
        updated_at: nowIso(),
      });
    await assetEvent(db, access, unit, asset, 'maintenance_order_created', key, {
      work_order_id: order.id,
      reason: order.problem_description,
    });
    return { order };
  }
  if (body.action === 'set_order_status') {
    const row = await record(db, 'MaintenanceWorkOrder', text(body.orderId), unit);
    const next = text(body.status);
    if (!(ORDER_TRANSITIONS[row.status] || []).includes(next))
      throw new CareError('Transição de OS não permitida.', 409);
    const assigned = await assignedUser(db, unit, text(body.assignedTo) || row.assigned_to || '');
    if (['assigned', 'in_progress'].includes(next) && !assigned)
      throw new CareError('Selecione o responsável pela execução.');
    const resolution = ['completed', 'cancelled', 'waiting_parts'].includes(next)
      ? reason(body.resolution)
      : text(body.resolution) || row.resolution || '';
    const patch: any = { status: next, assigned_to: assigned, resolution, updated_at: nowIso() };
    if (next === 'in_progress' && !row.started_at) patch.started_at = nowIso();
    if (next === 'waiting_parts') patch.waiting_since = nowIso();
    if (next === 'completed') patch.completed_at = nowIso();
    const updated = await db.MaintenanceWorkOrder.update(row.id, patch);
    if (next === 'completed' && row.plan_id) {
      const plan = await record(db, 'MaintenancePlan', row.plan_id, unit);
      const due = new Date(`${row.plan_cycle_date}T00:00:00Z`);
      due.setUTCDate(due.getUTCDate() + Number(plan.interval_days));
      if (plan.next_due_on === row.plan_cycle_date)
        await db.MaintenancePlan.update(plan.id, { next_due_on: due.toISOString().slice(0, 10) });
    }
    const asset = await record(db, 'HospitalAsset', row.asset_id, unit);
    await assetEvent(db, access, unit, asset, 'maintenance_order_status_changed', command, {
      work_order_id: row.id,
      reason: resolution || `Situação: ${row.status} → ${next}`,
    });
    // Completing one work order never silently certifies availability or overrides another open order.
    return {
      order: updated,
      requires_explicit_release: next === 'completed' && asset.status === 'maintenance',
    };
  }
  throw new CareError('Operação de manutenção inválida.');
}
