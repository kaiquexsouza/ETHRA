import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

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
async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' })
  )[0];
  return profile?.permissions || [];
}
const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);
async function resolveOrgId(db: any, user: any, requested = '') {
  if (user.role !== 'admin') return user.organization_id || '';
  for (const candidate of [requested, user.organization_id]) {
    const normalized = String(candidate || '').trim();
    if (!/^[a-f0-9]{24}$/i.test(normalized)) continue;
    const match = (await db.Organization.filter({ id: normalized, status: 'active' }))[0];
    if (match) return match.id;
  }
  const active = await db.Organization.filter({ status: 'active' });
  return active[0]?.id || '';
}

// Privacy records are organization-wide, but ActionSignature/AuditLedgerEvent require a unit.
// Same rule as secureAudit: sign with a unit the actor is linked to and say so in the snapshot.
async function signingUnit(db: any, user: any, organizationId: string) {
  const units = await db.Unit.filter(
    { organization_id: organizationId, status: 'active' },
    'code',
    50,
  );
  const unitIds = new Set(units.map((row: any) => row.id));
  if (user.role === 'admin') return units[0]?.id || '';
  const links = await db.UserUnit.filter(
    { user_id: user.id, organization_id: organizationId, status: 'active' },
    'id',
    50,
  );
  return links.map((row: any) => row.unit_id).find((id: string) => unitIds.has(id)) || '';
}

async function appendAudit(
  db: any,
  user: any,
  organizationId: string,
  unitId: string,
  entityId: string,
  actionType: string,
  actionLabel: string,
  snapshot: any,
  commandId: string,
) {
  const unitScope = unitId ? 'unit' : 'organization';
  if (!unitId) unitId = await signingUnit(db, user, organizationId);
  if (!unitId)
    throw new Error(
      'Nenhuma unidade ativa vinculada ao usuário nesta organização para registrar a auditoria.',
    );
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const signatureSnapshot = {
    entity_type: 'governance',
    entity_id: entityId,
    action_type: actionType,
    action_label: actionLabel,
    signed_at: signedAt,
    actor,
    unit_scope: unitScope,
    data: snapshot,
  };
  const payloadHash = await sha256(signatureSnapshot);
  const signature = await db.ActionSignature.create({
    organization_id: organizationId,
    unit_id: unitId || '',
    entity_type: 'governance',
    entity_id: entityId,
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
    assurance_level: 'session',
    signature_standard: '',
    certificate_subject: '',
    certificate_issuer: '',
    certificate_serial: '',
    certificate_chain_status: 'not_checked',
    revocation_status: 'not_checked',
    timestamp_status: 'not_checked',
    validation_status: 'not_applicable',
    external_signature_reference: '',
    paperless_eligible: false,
    statement: `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: signatureSnapshot,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: organizationId,
    unit_id: unitId || '',
    event_type: actionType,
    entity_type: 'governance',
    entity_id: entityId,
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
    entity_type: 'governance',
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
      error_message: error?.message || 'Falha na operação de transparência.',
      completed_at: nowIso(),
    }).catch(() => {});
}

// Transparency and publication queue. Queueing, approval and publication are decided here by
// the transparency.manage permission, never by who created the row; nothing is sent outside.
const STATUS = ['pending_review', 'approved', 'published', 'failed', 'not_applicable'];
const CHANNEL = ['not_applicable', 'pending', 'submitted', 'confirmed', 'failed'];
const text = (value: any) => String(value ?? '').trim();
const STATUS_LABEL: Record<string, string> = {
  approved: 'Item de transparência aprovado para publicação',
  published: 'Publicação de transparência registrada',
  failed: 'Falha de publicação registrada',
  not_applicable: 'Item de transparência marcado como não aplicável',
  pending_review: 'Item de transparência devolvido para revisão',
};

/** Allowed status changes; publication only after approval. */
export function planStatusChange(row: any, p: any, userId: string, now: string) {
  const status = text(p.status);
  if (!STATUS.includes(status)) throw new Error('Situação de publicação inválida.');
  if (row.status === 'published' && status !== 'published')
    throw new Error('Item já publicado não volta de situação.');
  if (status === 'published' && !['approved', 'published', 'failed'].includes(row.status))
    throw new Error('Aprove o item antes de registrar a publicação.');
  for (const [key, value] of [
    ['tce_status', p.tce_status],
    ['sgh_status', p.sgh_status],
  ])
    if (value !== undefined && !CHANNEL.includes(String(value)))
      throw new Error('Situação de envio ao TCE/SGH inválida.');
  const patch: any = { status, notes: text(p.notes) || row.notes || '' };
  if (status === 'approved') patch.approved_by_id = userId;
  if (status === 'published') {
    patch.published_by_id = userId;
    patch.portal_published_at = now;
    patch.portal_reference = text(p.portal_reference) || row.portal_reference || '';
  }
  if (p.tce_status !== undefined) patch.tce_status = p.tce_status;
  if (p.sgh_status !== undefined) patch.sgh_status = p.sgh_status;
  if (p.tce_reference !== undefined) patch.tce_reference = text(p.tce_reference);
  if (p.sgh_reference !== undefined) patch.sgh_reference = text(p.sgh_reference);
  return patch;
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
    const perms = await permissionsFor(db, user);
    if (!(user.role === 'admin' || has(perms, 'transparency.manage')))
      return Response.json(
        { error: 'Seu perfil não pode alterar a fila de transparência.' },
        { status: 403 },
      );
    const orgId = await resolveOrgId(db, user, String(body.organizationId || ''));
    if (!orgId)
      return Response.json(
        { error: 'Organização não configurada para a sessão.' },
        { status: 400 },
      );
    const commandId = String(body.commandId || '').trim();
    if (!commandId)
      return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });
    const start = await beginCommand(db, user, orgId, commandId, `transparency_${action}`);
    execution = start.execution;
    if (start.done) return Response.json(start.result);
    const p = body.payload || {};

    if (action === 'queue') {
      const sourceType = text(p.source_entity_type);
      const sourceId = text(p.source_entity_id);
      const title = text(p.title);
      if (!sourceType || !sourceId || !title)
        throw new Error(
          'Origem, documento e título são obrigatórios para a fila de transparência.',
        );
      const existing = (
        await db.PublicationQueue.filter({
          organization_id: orgId,
          source_entity_type: sourceType,
          source_entity_id: sourceId,
        })
      )[0];
      if (existing)
        return Response.json(
          await finishCommand(db, execution, { ok: true, row: existing, existing: true }),
        );
      const row = await db.PublicationQueue.create({
        organization_id: orgId,
        unit_id: text(p.unit_id),
        partnership_id: text(p.partnership_id),
        source_entity_type: sourceType,
        source_entity_id: sourceId,
        title,
        category: text(p.category),
        fact_date: p.fact_date || undefined,
        due_date: p.due_date || undefined,
        status: 'pending_review',
        tce_status: CHANNEL.includes(p.tce_status) ? p.tce_status : 'not_applicable',
        sgh_status: CHANNEL.includes(p.sgh_status) ? p.sgh_status : 'not_applicable',
        file_uri: text(p.file_uri),
        file_name: text(p.file_name),
        // Filled when someone approves or publishes, not when the item is queued.
        approved_by_id: '',
        published_by_id: '',
        notes: text(p.notes),
      });
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'publication_queued',
        'Inclusão na fila de transparência e publicação',
        {
          source_entity_type: sourceType,
          source_entity_id: sourceId,
          title,
          category: row.category,
          due_date: row.due_date || '',
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, row }));
    }

    if (action === 'update_status') {
      const row = (await db.PublicationQueue.filter({ organization_id: orgId, id: text(p.id) }))[0];
      if (!row) throw new Error('Item da fila de transparência não localizado.');
      const patch = planStatusChange(row, p, user.id, nowIso());
      await db.PublicationQueue.update(row.id, patch);
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'publication_status_updated',
        STATUS_LABEL[patch.status] || 'Atualização da fila de transparência e publicação',
        {
          from_status: row.status,
          status: patch.status,
          tce_status: patch.tce_status || row.tce_status,
          sgh_status: patch.sgh_status || row.sgh_status,
          portal_reference: patch.portal_reference || row.portal_reference || '',
          tce_reference: patch.tce_reference ?? row.tce_reference ?? '',
          sgh_reference: patch.sgh_reference ?? row.sgh_reference ?? '',
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, { ok: true, row: { ...row, ...patch } }),
      );
    }

    throw new Error('Ação de transparência não suportada.');
  } catch (error) {
    console.error('transparencyGateway', error);
    try {
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      { error: error?.message || 'Falha no gateway de transparência.' },
      { status: 500 },
    );
  }
});
