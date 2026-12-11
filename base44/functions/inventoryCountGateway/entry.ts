import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();
const makeCommandId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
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
  const d = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value)),
  );
  return Array.from(new Uint8Array(d))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const p = (await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' }))[0];
  return p?.permissions || [];
}
const has = (p: string[], c: string) => p.includes('*') || p.includes(c);
async function appendAudit(
  db: any,
  user: any,
  orgId: string,
  unitId: string,
  entityId: string,
  actionType: string,
  label: string,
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
  const sigSnap = {
    entity_type: 'inventory_count',
    entity_id: entityId,
    action_type: actionType,
    action_label: label,
    signed_at: signedAt,
    actor,
    data: snapshot,
  };
  const payloadHash = await sha256(sigSnap);
  const signature = await db.ActionSignature.create({
    organization_id: orgId,
    unit_id: unitId,
    entity_type: 'inventory_count',
    entity_id: entityId,
    process_id: '',
    movement_id: '',
    action_type: actionType,
    action_label: label,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação de inventário registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: sigSnap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const lp = {
    organization_id: orgId,
    unit_id: unitId,
    event_type: actionType,
    entity_type: 'inventory_count',
    entity_id: entityId,
    process_id: '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: label,
    snapshot: sigSnap,
  };
  await appendLedgerEvent(db, lp);
  return signature;
}
async function beginCommand(
  db: any,
  user: any,
  orgId: string,
  commandId: string,
  action: string,
  entityId = '',
) {
  const existing = (
    await db.CommandExecution.filter({ command_id: commandId }, '-created_at', 1)
  )[0];
  if (existing?.status === 'completed') return { existing, done: true };
  if (existing?.status === 'processing')
    throw new Error('Este inventário já está em processamento.');
  const row =
    existing ||
    (await db.CommandExecution.create({
      organization_id: orgId,
      command_id: commandId,
      command_type: `inventory_count_${action}`,
      actor_user_id: user.id,
      actor_name: user.full_name || user.email,
      entity_type: 'inventory_count',
      entity_id: entityId,
      status: 'processing',
      created_at: nowIso(),
      result: {},
    }));
  if (existing)
    await db.CommandExecution.update(existing.id, { status: 'processing', error_message: '' });
  return { existing: row, done: false };
}
async function finishCommand(db: any, row: any, result: any) {
  await db.CommandExecution.update(row.id, { status: 'completed', result, completed_at: nowIso() });
  return result;
}
async function failCommand(db: any, row: any, error: any) {
  if (row?.id)
    await db.CommandExecution.update(row.id, {
      status: 'failed',
      error_message: error?.message || 'Falha no inventário.',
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
    const commandId = String(body?.commandId || '');
    if (!action || !commandId)
      return Response.json({ error: 'Comando de inventário incompleto.' }, { status: 400 });
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    if (user.role !== 'admin' && !has(perms, 'inventory.count'))
      return Response.json(
        { error: 'Seu perfil não possui permissão para inventário físico.' },
        { status: 403 },
      );

    if (action === 'open') {
      const unit = (await db.Unit.filter({ id: body.unitId }))[0];
      const location = (
        await db.InventoryLocation.filter({ id: body.locationId, status: 'active' })
      )[0];
      if (!unit || !location)
        return Response.json({ error: 'Unidade ou estoque não localizado.' }, { status: 404 });
      const orgId = unit.organization_id;
      if (location.organization_id !== orgId || location.unit_id !== unit.id)
        throw new Error('Estoque incompatível com a unidade informada.');
      if (user.role !== 'admin' && user.organization_id && user.organization_id !== orgId)
        return Response.json({ error: 'Unidade fora da sua organização.' }, { status: 403 });
      const openExisting = (
        await db.InventoryCount.filter({ location_id: location.id, status: 'open' })
      )[0];
      if (openExisting)
        return Response.json(
          {
            error: `Já existe inventário aberto para este estoque (${openExisting.count_number}).`,
          },
          { status: 409 },
        );
      const begun = await beginCommand(db, user, orgId, commandId, action, location.id);
      execution = begun.existing;
      if (begun.done) return Response.json(execution.result || { ok: true, idempotent: true });
      return await base44.asServiceRole.transaction(async () => {
        // Dois pedidos paralelos passavam pela checagem acima juntos: confere de novo dentro da transação.
        const concurrentOpen = (
          await db.InventoryCount.filter({ location_id: location.id, status: 'open' })
        )[0];
        if (concurrentOpen)
          throw Object.assign(
            new Error(
              `Já existe inventário aberto para este estoque (${concurrentOpen.count_number}).`,
            ),
            { status: 409 },
          );
        const year = new Date().getFullYear();
        const sequence = await base44.asServiceRole.nextSequence(
          `inventory_count:${unit.id}:${year}`,
          {
            // Contagens anteriores à sequência: continua do maior número do ano nesta unidade.
            initial: async () =>
              (
                await db.InventoryCount.filter(
                  { unit_id: unit.id, count_number: { $regex: `^INV-${year}-` } },
                  '-count_number',
                  20,
                )
              ).reduce(
                (highest: number, row: any) =>
                  Math.max(highest, Number(String(row.count_number).split('-')[2]) || 0),
                0,
              ),
          },
        );
        const countNumber = `INV-${year}-${String(sequence).padStart(4, '0')}`;
        const openedAt = nowIso();
        const count = await db.InventoryCount.create({
          organization_id: orgId,
          unit_id: unit.id,
          location_id: location.id,
          count_number: countNumber,
          status: 'open',
          opened_by_id: user.id,
          opened_by_name: user.full_name || user.email,
          opened_at: openedAt,
          notes: String(body.notes || '').trim(),
        });
        const balances = await db.InventoryBalance.filter({ location_id: location.id });
        if (balances.length)
          await db.InventoryCountItem.bulkCreate(
            balances.map((b: any) => ({
              organization_id: orgId,
              unit_id: unit.id,
              count_id: count.id,
              location_id: location.id,
              product_id: b.product_id,
              system_quantity: Number(b.quantity || 0),
              counted_quantity: Number(b.quantity || 0),
              difference: 0,
              notes: '',
            })),
          );
        await appendAudit(
          db,
          user,
          orgId,
          unit.id,
          count.id,
          'inventory_count_opened',
          'Inventário físico aberto',
          {
            count_number: count.count_number,
            location_id: location.id,
            products: balances.length,
            opened_at: openedAt,
          },
          commandId,
        );
        return Response.json(
          await finishCommand(db, execution, { ok: true, count, items: balances.length }),
        );
      });
    }

    if (action === 'post') {
      const count = (await db.InventoryCount.filter({ id: body.countId }))[0];
      if (!count) return Response.json({ error: 'Inventário não localizado.' }, { status: 404 });
      if (count.status === 'posted') return Response.json({ ok: true, idempotent: true, count });
      if (count.status !== 'open' && count.status !== 'counted')
        return Response.json(
          { error: 'Este inventário não está disponível para fechamento.' },
          { status: 409 },
        );
      const orgId = count.organization_id;
      if (user.role !== 'admin' && user.organization_id && user.organization_id !== orgId)
        return Response.json({ error: 'Inventário fora da sua organização.' }, { status: 403 });
      const begun = await beginCommand(db, user, orgId, commandId, action, count.id);
      execution = begun.existing;
      if (begun.done) return Response.json(execution.result || { ok: true, idempotent: true });
      return await base44.asServiceRole.transaction(async () => {
        // Dois fechamentos paralelos viam o inventário aberto: relê o estado dentro da transação.
        const latest = (await db.InventoryCount.filter({ id: count.id }))[0];
        if (latest?.status === 'posted')
          return Response.json(
            await finishCommand(db, execution, { ok: true, idempotent: true, count: latest }),
          );
        if (latest?.status !== 'open' && latest?.status !== 'counted')
          throw Object.assign(new Error('Este inventário não está disponível para fechamento.'), {
            status: 409,
          });
        const location = (await db.InventoryLocation.filter({ id: count.location_id }))[0];
        if (!location) throw new Error('Estoque do inventário não localizado.');
        const currentItems = await db.InventoryCountItem.filter({ count_id: count.id });
        const supplied = Array.isArray(body.items) ? body.items : [];
        if (!supplied.length) throw new Error('Informe as quantidades contadas.');
        const byId = new Map(supplied.map((x: any) => [x.id, x]));
        const differences: any[] = [];
        const movements: any[] = [];
        for (const item of currentItems) {
          const input = byId.get(item.id);
          if (!input) continue;
          const counted = Number(input.counted_quantity);
          if (!Number.isFinite(counted) || counted < 0)
            throw new Error('Quantidade contada inválida.');
          const balance =
            (
              await db.InventoryBalance.filter({
                location_id: count.location_id,
                product_id: item.product_id,
              })
            )[0] || null;
          const lastMovement = balance?.last_movement_at
            ? new Date(balance.last_movement_at).getTime()
            : 0;
          const openedAt = new Date(count.opened_at).getTime();
          if (lastMovement > openedAt + 1000)
            throw new Error(
              'Houve movimentação de estoque após a abertura deste inventário. Reabra a contagem para evitar ajuste sobre saldo desatualizado.',
            );
          const systemQuantity = Number(item.system_quantity || 0);
          const diff = counted - systemQuantity;
          await db.InventoryCountItem.update(item.id, {
            counted_quantity: counted,
            difference: diff,
            notes: String(input.notes || item.notes || ''),
          });
          if (Math.abs(diff) < 0.000001) continue;
          const currentQty = Number(balance?.quantity || 0);
          const nextQty = currentQty + diff;
          if (!location.allow_negative && nextQty < -0.000001)
            throw new Error('O ajuste do inventário deixaria saldo negativo.');
          const averageCost = Number(balance?.average_cost || 0);
          if (balance)
            await db.InventoryBalance.update(balance.id, {
              quantity: nextQty,
              last_movement_at: nowIso(),
            });
          else
            await db.InventoryBalance.create({
              organization_id: orgId,
              unit_id: count.unit_id,
              location_id: count.location_id,
              product_id: item.product_id,
              quantity: nextQty,
              average_cost: averageCost,
              last_movement_at: nowIso(),
            });
          const movement = await db.InventoryMovement.create({
            organization_id: orgId,
            unit_id: count.unit_id,
            movement_group_id: `CNT-${count.id}`,
            movement_type: diff > 0 ? 'adjustment_plus' : 'adjustment_minus',
            source_location_id: diff < 0 ? count.location_id : '',
            destination_location_id: diff > 0 ? count.location_id : '',
            product_id: item.product_id,
            quantity: Math.abs(diff),
            unit_cost: averageCost,
            total_value: Math.abs(diff) * averageCost,
            occurred_at: nowIso(),
            performed_by_id: user.id,
            performed_by_name: user.full_name || user.email,
            notes: `Ajuste do inventário ${count.count_number}.`,
            status: 'posted',
          });
          movements.push(movement);
          differences.push({
            product_id: item.product_id,
            system_quantity: systemQuantity,
            counted_quantity: counted,
            difference: diff,
            movement_id: movement.id,
          });
        }
        const postedAt = nowIso();
        await db.InventoryCount.update(count.id, {
          status: 'posted',
          posted_by_id: user.id,
          posted_by_name: user.full_name || user.email,
          posted_at: postedAt,
        });
        const signature = await appendAudit(
          db,
          user,
          orgId,
          count.unit_id,
          count.id,
          'inventory_count_posted',
          'Inventário físico concluído e ajustado',
          {
            count_number: count.count_number,
            location_id: count.location_id,
            posted_at: postedAt,
            differences,
          },
          commandId,
        );
        for (const movement of movements)
          await db.InventoryMovement.update(movement.id, { signature_id: signature.id });
        const result = {
          ok: true,
          count: {
            ...count,
            status: 'posted',
            posted_by_id: user.id,
            posted_by_name: user.full_name || user.email,
            posted_at: postedAt,
          },
          differences,
        };
        return Response.json(await finishCommand(db, execution, result));
      });
    }

    return Response.json({ error: 'Ação de inventário não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('inventoryCountGateway', error);
    try {
      const base44 = createClientFromRequest(req);
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      { error: error?.message || 'Falha no gateway de inventário.' },
      { status: Number(error?.status) || 500 },
    );
  }
});
