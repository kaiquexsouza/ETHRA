import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { postPurchaseReceipt } from './purchaseReceiptPost.ts';
import {
  adjustInventoryBatch as adjustBatch,
  changeInventoryBalance as changeBalance,
  getInventoryBalance as getBalance,
  getInventoryLocation as getLocation,
  getInventoryProduct as getProduct,
} from './inventoryCore.ts';

const nowIso = () => new Date().toISOString();
const makeId = (p: string) => `${p}-${crypto.randomUUID()}`;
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
function businessError(message: string, status = 409) {
  const error: any = new Error(message);
  error.status = status;
  return error;
}
async function appendAudit(
  db: any,
  user: any,
  orgId: string,
  unitId: string,
  entityType: string,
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
    entity_type: entityType,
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
    entity_type: entityType,
    entity_id: entityId,
    process_id: snapshot?.purchase_process_id || '',
    movement_id: snapshot?.movement_id || '',
    action_type: actionType,
    action_label: label,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação de estoque registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: sigSnap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const lp = {
    organization_id: orgId,
    unit_id: unitId,
    event_type: actionType,
    entity_type: entityType,
    entity_id: entityId,
    process_id: snapshot?.purchase_process_id || '',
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
  // A command left "processing" by a crash/restart may be resumed after a grace
  // period; every step of the resumable commands is idempotent.
  const touched = Date.parse(existing?.updated_date || existing?.created_at || '');
  if (
    existing?.status === 'processing' &&
    !(Number.isFinite(touched) && Date.now() - touched > 120000)
  )
    throw new Error('Esta movimentação já está em processamento.');
  const row =
    existing ||
    (await db.CommandExecution.create({
      organization_id: orgId,
      command_id: commandId,
      command_type: `inventory_${action}`,
      actor_user_id: user.id,
      actor_name: user.full_name || user.email,
      entity_type: 'inventory',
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
      error_message: error?.message || 'Falha de estoque',
      completed_at: nowIso(),
    }).catch(() => {});
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let execution: any = null;
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    const body = await req.json();
    const action = String(body?.action || '');
    const commandId = String(body?.commandId || '');
    if (!action || !commandId)
      return Response.json({ error: 'Comando de estoque incompleto.' }, { status: 400 });
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    const canInventory =
      user.role === 'admin' || has(perms, 'inventory.manage') || has(perms, 'inventory.approve');
    const canReviewReceipt =
      user.role === 'admin' ||
      has(perms, 'purchase.manage') ||
      has(perms, 'purchase.approve') ||
      has(perms, 'finance.manage');
    if (action === 'purchase_receipt_review' ? !canReviewReceipt : !canInventory)
      return Response.json(
        {
          error:
            action === 'purchase_receipt_review'
              ? 'Seu perfil não possui permissão para liberar divergências fiscais de compras.'
              : 'Seu perfil não possui permissão para movimentar estoque.',
        },
        { status: 403 },
      );
    const unit = (await db.Unit.filter({ id: body.unitId }))[0];
    if (!unit) return Response.json({ error: 'Unidade não localizada.' }, { status: 404 });
    const orgId = unit.organization_id;
    if (user.role !== 'admin' && user.organization_id && user.organization_id !== orgId)
      return Response.json({ error: 'Unidade incompatível com sua organização.' }, { status: 403 });
    if (user.role !== 'admin') {
      const links = await db.UserUnit.filter({
        user_id: user.id,
        unit_id: body.unitId,
        status: 'active',
      });
      if (!links.length)
        return Response.json({ error: 'Unidade fora do seu acesso.' }, { status: 403 });
    }
    const begun = await beginCommand(
      db,
      user,
      orgId,
      commandId,
      action,
      body.productId || body.receiptId || '',
    );
    execution = begun.existing;
    if (begun.done) return Response.json(execution.result || { ok: true, idempotent: true });
    // Saldo, lote, movimento, assinatura e conclusão do comando gravam juntos ou não gravam,
    // e dois comandos paralelos não leem o mesmo saldo. O diário do comando (beginCommand e
    // failCommand) fica fora, para sobreviver ao desfazer.
    const atomic = <T>(work: () => Promise<T>): Promise<T> =>
      base44.asServiceRole.transaction(work);

    if (action === 'purchase_receipt_review')
      return await atomic(async () => {
        const receipt = (await db.InventoryPurchaseReceipt.filter({ id: body.receiptId }))[0];
        if (!receipt || receipt.organization_id !== orgId || receipt.unit_id !== body.unitId)
          throw businessError('Recebimento fiscal não localizado nesta unidade.', 404);
        if (receipt.status !== 'posted') throw businessError('O recebimento não está ativo.', 409);
        if (receipt.match_status !== 'divergent')
          return Response.json(
            await finishCommand(db, execution, {
              ok: true,
              receipt,
              idempotent: true,
            }),
          );
        if (String(body.decision || 'accepted') !== 'accepted')
          throw businessError(
            'A única decisão disponível nesta etapa é aceitar a divergência com justificativa.',
            400,
          );
        const notes = String(body.notes || '').trim();
        if (notes.length < 10)
          throw businessError(
            'Informe uma justificativa objetiva para a liberação da divergência fiscal.',
            400,
          );

        const patch = {
          review_status: 'accepted',
          reviewed_by_id: user.id,
          reviewed_by_name: user.full_name || user.email,
          reviewed_at: nowIso(),
          review_notes: notes,
        };
        await db.InventoryPurchaseReceipt.update(receipt.id, patch);
        const reviewed = { ...receipt, ...patch };
        const signature = await appendAudit(
          db,
          user,
          orgId,
          body.unitId,
          'inventory_purchase_receipt',
          receipt.id,
          'purchase_receipt_divergence_accepted',
          'Divergência fiscal de compra liberada com justificativa',
          {
            purchase_process_id: receipt.purchase_process_id || '',
            receipt_number: receipt.receipt_number,
            invoice_number: receipt.invoice_number || '',
            match_status: receipt.match_status,
            divergence_types: receipt.divergence_types || [],
            review_notes: notes,
          },
          commandId,
        );
        return Response.json(
          await finishCommand(db, execution, {
            ok: true,
            receipt: reviewed,
            signature,
          }),
        );
      });

    // Stock entry shared by the manual receipt and the purchase receipt command.
    // Each entry is atomic; the purchase receipt keeps its own resumable journal around them.
    const postStockEntry = (input: any) =>
      atomic(async () => {
        const location = await getLocation(db, input.locationId);
        const product = await getProduct(db, input.productId);
        const qty = Number(input.quantity || 0);
        if (!location || !product) throw new Error('Estoque ou produto não localizado.');
        if (location.organization_id !== orgId || product.organization_id !== orgId)
          throw new Error('Estoque/produto fora da organização.');
        if (qty <= 0) throw new Error('A quantidade de entrada deve ser maior que zero.');
        if (product.lot_control && !String(input.lotNumber || '').trim())
          throw new Error('Este produto exige número de lote.');
        if (product.expiration_control && !input.expirationDate)
          throw new Error('Este produto exige data de validade.');
        await changeBalance(db, {
          orgId,
          unitId: body.unitId,
          locationId: location.id,
          productId: product.id,
          delta: qty,
          unitCost: Number(input.unitCost || 0),
          inbound: true,
        });
        let batch = null;
        if (input.lotNumber || product.lot_control || product.expiration_control)
          batch = await adjustBatch(db, {
            orgId,
            unitId: body.unitId,
            locationId: location.id,
            productId: product.id,
            lotNumber: String(input.lotNumber || '').trim(),
            expirationDate: input.expirationDate || '',
            delta: qty,
            unitCost: Number(input.unitCost || 0),
            supplierId: input.supplierId || '',
            purchaseProcessId: input.purchaseProcessId || '',
          });
        const movement = await db.InventoryMovement.create({
          organization_id: orgId,
          unit_id: body.unitId,
          movement_group_id: makeId('ENT'),
          movement_type: 'receipt',
          source_location_id: '',
          destination_location_id: location.id,
          product_id: product.id,
          batch_id: batch?.id || '',
          lot_number: String(input.lotNumber || '').trim(),
          expiration_date: input.expirationDate || undefined,
          quantity: qty,
          unit_cost: Number(input.unitCost || 0),
          total_value: qty * Number(input.unitCost || 0),
          supplier_id: input.supplierId || '',
          purchase_process_id: input.purchaseProcessId || '',
          invoice_number: String(input.invoiceNumber || '').trim(),
          document_reference: String(input.documentReference || '').trim(),
          occurred_at: nowIso(),
          performed_by_id: user.id,
          performed_by_name: user.full_name || user.email,
          notes: String(input.notes || '').trim(),
          status: 'posted',
        });
        const sig = await appendAudit(
          db,
          user,
          orgId,
          body.unitId,
          'inventory_movement',
          movement.id,
          'inventory_receipt',
          'Entrada de estoque',
          {
            movement_id: movement.id,
            location_id: location.id,
            product_id: product.id,
            quantity: qty,
            unit_cost: Number(input.unitCost || 0),
            lot_number: input.lotNumber || '',
            expiration_date: input.expirationDate || '',
            supplier_id: input.supplierId || '',
            purchase_process_id: input.purchaseProcessId || '',
            invoice_number: input.invoiceNumber || '',
          },
          input.commandId || commandId,
        );
        await db.InventoryMovement.update(movement.id, { signature_id: sig.id });
        return { ...movement, signature_id: sig.id };
      });

    if (action === 'purchase_receipt_post') {
      const result = await postPurchaseReceipt({
        db,
        base44,
        user,
        orgId,
        unitId: body.unitId,
        commandId,
        execution,
        body,
        nowIso,
        fail: businessError,
        appendAudit,
        postStockEntry,
        getLocation,
        getProduct,
      });
      return Response.json(await finishCommand(db, execution, result));
    }

    if (action === 'receipt')
      return await atomic(async () => {
        const movement = await postStockEntry(body);
        return Response.json(await finishCommand(db, execution, { ok: true, movement }));
      });

    if (action === 'issue')
      return await atomic(async () => {
        const location = await getLocation(db, body.locationId);
        const product = await getProduct(db, body.productId);
        const qty = Number(body.quantity || 0);
        if (!location || !product) throw new Error('Estoque ou produto não localizado.');
        if (qty <= 0) throw new Error('A quantidade deve ser maior que zero.');
        const balance = await getBalance(db, location.id, product.id);
        if (!location.allow_negative && Number(balance?.quantity || 0) < qty)
          throw new Error('Saldo insuficiente.');
        let batch = null;
        if (product.lot_control || product.expiration_control) {
          if (!body.batchId) throw new Error('Selecione o lote para a baixa.');
          batch = (await db.InventoryBatch.filter({ id: body.batchId }))[0];
          if (!batch || batch.location_id !== location.id || Number(batch.quantity || 0) < qty)
            throw new Error('Saldo insuficiente no lote selecionado.');
        }
        const cost = Number(batch?.unit_cost || balance?.average_cost || 0);
        await changeBalance(db, {
          orgId,
          unitId: body.unitId,
          locationId: location.id,
          productId: product.id,
          delta: -qty,
          unitCost: cost,
        });
        if (batch)
          await adjustBatch(db, {
            orgId,
            unitId: body.unitId,
            locationId: location.id,
            productId: product.id,
            batchId: batch.id,
            delta: -qty,
            unitCost: cost,
          });
        const movement = await db.InventoryMovement.create({
          organization_id: orgId,
          unit_id: body.unitId,
          movement_group_id: makeId('BAI'),
          movement_type: 'issue',
          source_location_id: location.id,
          destination_location_id: '',
          product_id: product.id,
          batch_id: batch?.id || '',
          lot_number: batch?.lot_number || '',
          expiration_date: batch?.expiration_date || undefined,
          quantity: qty,
          unit_cost: cost,
          total_value: qty * cost,
          occurred_at: nowIso(),
          performed_by_id: user.id,
          performed_by_name: user.full_name || user.email,
          notes: String(body.notes || '').trim(),
          status: 'posted',
        });
        const sig = await appendAudit(
          db,
          user,
          orgId,
          body.unitId,
          'inventory_movement',
          movement.id,
          'inventory_issue',
          'Baixa de estoque',
          {
            movement_id: movement.id,
            location_id: location.id,
            product_id: product.id,
            quantity: qty,
            lot_number: batch?.lot_number || '',
          },
          commandId,
        );
        await db.InventoryMovement.update(movement.id, { signature_id: sig.id });
        return Response.json(
          await finishCommand(db, execution, {
            ok: true,
            movement: { ...movement, signature_id: sig.id },
          }),
        );
      });

    if (action === 'adjustment')
      return await atomic(async () => {
        const location = await getLocation(db, body.locationId);
        const product = await getProduct(db, body.productId);
        const delta = Number(body.difference || 0);
        if (!location || !product) throw new Error('Estoque ou produto não localizado.');
        if (!delta)
          return Response.json(await finishCommand(db, execution, { ok: true, movement: null }));
        const balance = await getBalance(db, location.id, product.id);
        if (
          !location.allow_negative &&
          delta < 0 &&
          Number(balance?.quantity || 0) < Math.abs(delta)
        )
          throw new Error('O ajuste deixaria o saldo negativo.');
        await changeBalance(db, {
          orgId,
          unitId: body.unitId,
          locationId: location.id,
          productId: product.id,
          delta,
          unitCost: Number(balance?.average_cost || 0),
          inbound: delta > 0,
        });
        const movement = await db.InventoryMovement.create({
          organization_id: orgId,
          unit_id: body.unitId,
          movement_group_id: makeId('AJU'),
          movement_type: delta > 0 ? 'adjustment_plus' : 'adjustment_minus',
          source_location_id: delta < 0 ? location.id : '',
          destination_location_id: delta > 0 ? location.id : '',
          product_id: product.id,
          quantity: Math.abs(delta),
          unit_cost: Number(balance?.average_cost || 0),
          total_value: Math.abs(delta) * Number(balance?.average_cost || 0),
          occurred_at: nowIso(),
          performed_by_id: user.id,
          performed_by_name: user.full_name || user.email,
          notes: `${body.reason ? `${body.reason}. ` : ''}${body.notes || ''}`.trim(),
          status: 'posted',
        });
        const sig = await appendAudit(
          db,
          user,
          orgId,
          body.unitId,
          'inventory_movement',
          movement.id,
          'inventory_adjustment',
          'Ajuste de estoque',
          {
            movement_id: movement.id,
            location_id: location.id,
            product_id: product.id,
            difference: delta,
            reason: body.reason || '',
          },
          commandId,
        );
        await db.InventoryMovement.update(movement.id, { signature_id: sig.id });
        return Response.json(
          await finishCommand(db, execution, {
            ok: true,
            movement: { ...movement, signature_id: sig.id },
          }),
        );
      });

    if (action === 'transfer')
      return await atomic(async () => {
        const source = await getLocation(db, body.sourceLocationId);
        const dest = await getLocation(db, body.destinationLocationId);
        const product = await getProduct(db, body.productId);
        const qty = Number(body.quantity || 0);
        if (!source || !dest || !product) throw new Error('Estoque ou produto não localizado.');
        if (source.id === dest.id)
          throw new Error('Informe estoques de origem e destino diferentes.');
        if (qty <= 0) throw new Error('A quantidade deve ser maior que zero.');
        if (body.requestId) {
          const already = await db.InventoryMovement.filter({
            request_id: body.requestId,
            product_id: product.id,
            movement_type: 'transfer_out',
            status: 'posted',
          });
          if (already.length) {
            const outMovement = already[0];
            const incoming =
              (
                await db.InventoryMovement.filter({
                  movement_group_id: outMovement.movement_group_id,
                  movement_type: 'transfer_in',
                  status: 'posted',
                })
              )[0] || null;
            return Response.json(
              await finishCommand(db, execution, {
                ok: true,
                idempotent: true,
                groupId: outMovement.movement_group_id,
                outMovement,
                inMovement: incoming,
              }),
            );
          }
        }
        const sourceBalance = await getBalance(db, source.id, product.id);
        if (!source.allow_negative && Number(sourceBalance?.quantity || 0) < qty)
          throw new Error('Saldo insuficiente no estoque de origem.');
        let sourceBatch = null;
        if (product.lot_control || product.expiration_control) {
          if (!body.batchId) throw new Error('Selecione o lote para esta transferência.');
          sourceBatch = (await db.InventoryBatch.filter({ id: body.batchId }))[0];
          if (
            !sourceBatch ||
            sourceBatch.location_id !== source.id ||
            Number(sourceBatch.quantity || 0) < qty
          )
            throw new Error('Saldo insuficiente no lote selecionado.');
        }
        const cost = Number(sourceBatch?.unit_cost || sourceBalance?.average_cost || 0);
        await changeBalance(db, {
          orgId,
          unitId: body.unitId,
          locationId: source.id,
          productId: product.id,
          delta: -qty,
          unitCost: cost,
        });
        await changeBalance(db, {
          orgId,
          unitId: body.unitId,
          locationId: dest.id,
          productId: product.id,
          delta: qty,
          unitCost: cost,
          inbound: true,
        });
        let destBatch = null;
        if (sourceBatch) {
          await adjustBatch(db, {
            orgId,
            unitId: body.unitId,
            locationId: source.id,
            productId: product.id,
            batchId: sourceBatch.id,
            delta: -qty,
            unitCost: cost,
          });
          destBatch = await adjustBatch(db, {
            orgId,
            unitId: body.unitId,
            locationId: dest.id,
            productId: product.id,
            lotNumber: sourceBatch.lot_number || '',
            expirationDate: sourceBatch.expiration_date || '',
            delta: qty,
            unitCost: cost,
            supplierId: sourceBatch.supplier_id || '',
            purchaseProcessId: sourceBatch.purchase_process_id || '',
          });
        }
        const groupId = makeId('TRF');
        const occurredAt = nowIso();
        const common = {
          organization_id: orgId,
          unit_id: body.unitId,
          movement_group_id: groupId,
          product_id: product.id,
          lot_number: sourceBatch?.lot_number || '',
          expiration_date: sourceBatch?.expiration_date || undefined,
          quantity: qty,
          unit_cost: cost,
          total_value: qty * cost,
          request_id: body.requestId || '',
          occurred_at: occurredAt,
          performed_by_id: user.id,
          performed_by_name: user.full_name || user.email,
          notes: String(body.notes || '').trim(),
          status: 'posted',
        };
        const outMovement = await db.InventoryMovement.create({
          ...common,
          movement_type: 'transfer_out',
          source_location_id: source.id,
          destination_location_id: dest.id,
          batch_id: sourceBatch?.id || '',
        });
        const inMovement = await db.InventoryMovement.create({
          ...common,
          movement_type: 'transfer_in',
          source_location_id: source.id,
          destination_location_id: dest.id,
          batch_id: destBatch?.id || '',
        });
        const sig = await appendAudit(
          db,
          user,
          orgId,
          body.unitId,
          'inventory_transfer',
          groupId,
          'inventory_transfer',
          'Transferência entre estoques',
          {
            movement_group_id: groupId,
            source_location_id: source.id,
            destination_location_id: dest.id,
            product_id: product.id,
            quantity: qty,
            lot_number: sourceBatch?.lot_number || '',
            request_id: body.requestId || '',
          },
          commandId,
        );
        await Promise.all([
          db.InventoryMovement.update(outMovement.id, { signature_id: sig.id }),
          db.InventoryMovement.update(inMovement.id, { signature_id: sig.id }),
        ]);
        return Response.json(
          await finishCommand(db, execution, {
            ok: true,
            groupId,
            outMovement: { ...outMovement, signature_id: sig.id },
            inMovement: { ...inMovement, signature_id: sig.id },
          }),
        );
      });

    throw businessError('Ação de estoque não suportada.', 400);
  } catch (error) {
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('inventoryGateway', error);
    try {
      const base44 = createClientFromRequest(req);
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      {
        error: error?.message || 'Falha no gateway de estoque.',
        ...(error?.resumeCommandId ? { resume_command_id: error.resumeCommandId } : {}),
      },
      { status },
    );
  }
});
