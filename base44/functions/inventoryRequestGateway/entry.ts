import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { sessionAccess, requireUnit } from './unitAccess.ts';

const nowIso = () => new Date().toISOString();
function stableJson(value: any) {
  const seen = new WeakSet();
  const n = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(n);
    return Object.keys(v)
      .sort()
      .reduce((a: any, k) => {
        if (v[k] !== undefined) a[k] = n(v[k]);
        return a;
      }, {});
  };
  return JSON.stringify(n(value));
}
async function sha256(value: any) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);

async function appendAudit(
  db: any,
  user: any,
  request: any,
  actionType: string,
  actionLabel: string,
  snapshot: any,
  commandId: string,
) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const signatureSnapshot = {
    entity_type: 'inventory_request',
    entity_id: request.id,
    action_type: actionType,
    action_label: actionLabel,
    signed_at: signedAt,
    actor,
    data: snapshot,
  };
  const payloadHash = await sha256(signatureSnapshot);
  const signature = await db.ActionSignature.create({
    organization_id: request.organization_id,
    unit_id: request.unit_id,
    entity_type: 'inventory_request',
    entity_id: request.id,
    process_id: '',
    movement_id: '',
    action_type: actionType,
    action_label: actionLabel,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: signatureSnapshot,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: request.organization_id,
    unit_id: request.unit_id,
    event_type: actionType,
    entity_type: 'inventory_request',
    entity_id: request.id,
    process_id: '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: actionLabel,
    snapshot: signatureSnapshot,
  };
  await appendLedgerEvent(db, ledgerPayload);
  return signature;
}

async function beginCommand(
  db: any,
  user: any,
  organizationId: string,
  commandId: string,
  commandType: string,
) {
  const existing =
    (await db.CommandExecution.filter({ command_id: commandId }, '-created_at', 1))[0] || null;
  if (existing?.status === 'completed')
    return {
      execution: existing,
      done: true,
      result: existing.result || { ok: true, idempotent: true },
    };
  if (existing?.status === 'processing') throw new Error('Esta operação já está em processamento.');
  if (existing) {
    await db.CommandExecution.update(existing.id, { status: 'processing', error_message: '' });
    return { execution: existing, done: false };
  }
  const created = await db.CommandExecution.create({
    organization_id: organizationId,
    command_id: commandId,
    command_type: commandType,
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    entity_type: 'inventory_request',
    entity_id: '',
    status: 'processing',
    created_at: nowIso(),
    result: {},
  });
  return { execution: created, done: false };
}
async function finishCommand(db: any, execution: any, result: any) {
  await db.CommandExecution.update(execution.id, {
    status: 'completed',
    result,
    completed_at: nowIso(),
  });
  return result;
}
async function failCommand(db: any, execution: any, error: any) {
  if (execution?.id)
    await db.CommandExecution.update(execution.id, {
      status: 'failed',
      error_message: error?.message || 'Falha no fluxo de requisição de estoque.',
      completed_at: nowIso(),
    }).catch(() => {});
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let execution: any = null;
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const action = String(body?.action || '');
    const db = base44.asServiceRole.entities;
    const access = await sessionAccess(db, user);
    const perms = access.permissions;
    const canRequest =
      user.role === 'admin' || has(perms, 'inventory.request') || has(perms, 'inventory.manage');
    const canApprove = user.role === 'admin' || has(perms, 'inventory.approve');
    const canDeliver =
      user.role === 'admin' || has(perms, 'inventory.approve') || has(perms, 'inventory.manage');

    if (action === 'create') {
      if (!canRequest)
        return Response.json(
          { error: 'Seu perfil não possui permissão para criar requisições de materiais.' },
          { status: 403 },
        );
      const orgId =
        user.role === 'admin' ? body.organizationId || user.organization_id : user.organization_id;
      if (!orgId) return Response.json({ error: 'Organização não configurada.' }, { status: 400 });
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) throw new Error('Inclua pelo menos um item na requisição.');
      const source = (
        await db.InventoryLocation.filter({ id: body.sourceLocationId, status: 'active' })
      )[0];
      const destination = (
        await db.InventoryLocation.filter({ id: body.destinationLocationId, status: 'active' })
      )[0];
      if (!source || !destination) throw new Error('Estoque de origem ou destino não localizado.');
      const selectedUnit = requireUnit(access, body.unitId || source.unit_id);
      requireUnit(access, source.unit_id);
      requireUnit(access, destination.unit_id);
      if (selectedUnit.id !== source.unit_id || selectedUnit.organization_id !== orgId)
        throw Object.assign(new Error('Unidade incompatível com a origem da requisição.'), {
          status: 403,
        });
      if (source.organization_id !== orgId || destination.organization_id !== orgId)
        throw new Error('Estoque fora da organização da requisição.');
      for (const item of items) {
        if (Number(item.quantity_requested || 0) <= 0)
          throw new Error('Todas as quantidades solicitadas devem ser maiores que zero.');
        const product = (
          await db.InventoryProduct.filter({ id: item.product_id, status: 'active' })
        )[0];
        if (!product || product.organization_id !== orgId)
          throw new Error('Produto inválido na requisição.');
      }
      const commandId = String(body.commandId || '').trim();
      if (!commandId) throw new Error('Identificador idempotente obrigatório.');
      const start = await beginCommand(db, user, orgId, commandId, 'inventory_request_create');
      execution = start.execution;
      if (start.done) return Response.json(start.result);
      const requestNumber = `REQ-EST-${new Date().getFullYear()}-${String(Date.now()).slice(-7)}`;
      const request = await db.InventoryRequest.create({
        organization_id: orgId,
        unit_id: body.unitId || source.unit_id || destination.unit_id,
        request_number: requestNumber,
        requester_user_id: user.id,
        requester_name: user.full_name || user.email,
        requester_department_id:
          user.role === 'admin'
            ? body.requesterDepartmentId || user.department_id || ''
            : user.department_id || '',
        source_location_id: source.id,
        destination_location_id: destination.id,
        priority: body.priority === 'urgent' ? 'urgent' : 'normal',
        status: 'pending',
        requested_at: nowIso(),
        justification: String(body.justification || '').trim(),
        notes: String(body.notes || '').trim(),
      });
      const createdItems = await db.InventoryRequestItem.bulkCreate(
        items.map((item: any) => ({
          organization_id: orgId,
          unit_id: request.unit_id,
          request_id: request.id,
          product_id: item.product_id,
          quantity_requested: Number(item.quantity_requested),
          quantity_approved: 0,
          quantity_delivered: 0,
          notes: String(item.notes || '').trim(),
        })),
      );
      await appendAudit(
        db,
        user,
        request,
        'inventory_request_created',
        'Requisição de estoque criada',
        {
          request_number: request.request_number,
          source_location_id: source.id,
          destination_location_id: destination.id,
          priority: request.priority,
          items: createdItems.map((i: any) => ({
            product_id: i.product_id,
            quantity_requested: i.quantity_requested,
          })),
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, { ok: true, request, items: createdItems }),
      );
    }

    if (action === 'approve') {
      if (!canApprove)
        return Response.json(
          { error: 'Seu perfil não possui permissão para aprovar requisições de estoque.' },
          { status: 403 },
        );
      const request = (await db.InventoryRequest.filter({ id: body.requestId }))[0];
      if (!request) return Response.json({ error: 'Requisição não localizada.' }, { status: 404 });
      const authorizedUnit = requireUnit(access, request.unit_id);
      if (authorizedUnit.organization_id !== request.organization_id)
        throw Object.assign(new Error('Requisição fora do contexto autorizado.'), { status: 403 });
      if (user.role !== 'admin' && user.organization_id !== request.organization_id)
        return Response.json({ error: 'Requisição fora da sua organização.' }, { status: 403 });
      if (!['pending', 'approved'].includes(request.status))
        throw new Error('A requisição não está disponível para aprovação.');
      const commandId = String(body.commandId || '').trim();
      if (!commandId) throw new Error('Identificador idempotente obrigatório.');
      const start = await beginCommand(
        db,
        user,
        request.organization_id,
        commandId,
        'inventory_request_approve',
      );
      execution = start.execution;
      if (start.done) return Response.json(start.result);
      const currentItems = await db.InventoryRequestItem.filter({ request_id: request.id });
      const approvals = Array.isArray(body.items) ? body.items : [];
      for (const item of currentItems) {
        const supplied = approvals.find(
          (x: any) => x.id === item.id || x.product_id === item.product_id,
        );
        const approved = Number(supplied?.quantity_approved ?? item.quantity_requested);
        if (approved < 0 || approved > Number(item.quantity_requested || 0))
          throw new Error('Quantidade aprovada inválida.');
        await db.InventoryRequestItem.update(item.id, { quantity_approved: approved });
      }
      const approvedAt = nowIso();
      await db.InventoryRequest.update(request.id, {
        status: 'approved',
        approved_by_id: user.id,
        approved_by_name: user.full_name || user.email,
        approved_at: approvedAt,
      });
      const updatedItems = await db.InventoryRequestItem.filter({ request_id: request.id });
      const updated = {
        ...request,
        status: 'approved',
        approved_by_id: user.id,
        approved_by_name: user.full_name || user.email,
        approved_at: approvedAt,
      };
      await appendAudit(
        db,
        user,
        updated,
        'inventory_request_approved',
        'Requisição de estoque aprovada',
        {
          request_number: request.request_number,
          items: updatedItems.map((i: any) => ({
            product_id: i.product_id,
            quantity_approved: i.quantity_approved,
          })),
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, { ok: true, request: updated, items: updatedItems }),
      );
    }

    if (action === 'finalize_delivery') {
      if (!canDeliver)
        return Response.json(
          { error: 'Seu perfil não possui permissão para atender requisições de estoque.' },
          { status: 403 },
        );
      const request = (await db.InventoryRequest.filter({ id: body.requestId }))[0];
      if (!request) return Response.json({ error: 'Requisição não localizada.' }, { status: 404 });
      const authorizedUnit = requireUnit(access, request.unit_id);
      if (authorizedUnit.organization_id !== request.organization_id)
        throw Object.assign(new Error('Requisição fora do contexto autorizado.'), { status: 403 });
      if (user.role !== 'admin' && user.organization_id !== request.organization_id)
        return Response.json({ error: 'Requisição fora da sua organização.' }, { status: 403 });
      if (!['approved', 'partially_delivered', 'delivered'].includes(request.status))
        throw new Error('A requisição precisa estar aprovada antes do atendimento.');
      const commandId = String(body.commandId || '').trim();
      if (!commandId) throw new Error('Identificador idempotente obrigatório.');
      const start = await beginCommand(
        db,
        user,
        request.organization_id,
        commandId,
        'inventory_request_finalize',
      );
      execution = start.execution;
      if (start.done) return Response.json(start.result);
      const items = await db.InventoryRequestItem.filter({ request_id: request.id });
      const movements = await db.InventoryMovement.filter({
        request_id: request.id,
        movement_type: 'transfer_out',
        status: 'posted',
      });
      let complete = true;
      for (const item of items) {
        const moved = movements
          .filter((m: any) => m.product_id === item.product_id)
          .reduce((s: number, m: any) => s + Number(m.quantity || 0), 0);
        const target = Number(item.quantity_approved || item.quantity_requested || 0);
        const delivered = Math.min(moved, target);
        if (delivered + 0.000001 < target) complete = false;
        await db.InventoryRequestItem.update(item.id, { quantity_delivered: delivered });
      }
      const deliveredAt = complete ? nowIso() : request.delivered_at;
      const status = complete ? 'delivered' : 'partially_delivered';
      const patch: any = { status };
      if (complete) {
        patch.delivered_by_id = user.id;
        patch.delivered_by_name = user.full_name || user.email;
        patch.delivered_at = deliveredAt;
      }
      await db.InventoryRequest.update(request.id, patch);
      const updatedItems = await db.InventoryRequestItem.filter({ request_id: request.id });
      const updated = { ...request, ...patch };
      await appendAudit(
        db,
        user,
        updated,
        complete ? 'inventory_request_delivered' : 'inventory_request_partially_delivered',
        complete ? 'Requisição de estoque atendida' : 'Requisição de estoque atendida parcialmente',
        {
          request_number: request.request_number,
          source_location_id: request.source_location_id,
          destination_location_id: request.destination_location_id,
          status,
          items: updatedItems.map((i: any) => ({
            product_id: i.product_id,
            quantity_approved: i.quantity_approved,
            quantity_delivered: i.quantity_delivered,
          })),
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, {
          ok: true,
          request: updated,
          items: updatedItems,
          complete,
        }),
      );
    }

    return Response.json(
      { error: 'Ação de requisição de estoque não suportada.' },
      { status: 400 },
    );
  } catch (error) {
    console.error('inventoryRequestGateway', error);
    try {
      const base44 = createClientFromRequest(req);
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      { error: error?.message || 'Falha no fluxo de requisição de estoque.' },
      { status: Number(error?.status || 500) },
    );
  }
});
