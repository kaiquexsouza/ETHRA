import { appendLedgerEvent } from './auditLedger.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();

function stableJson(value: any) {
  const seen = new WeakSet();
  const normalize = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(normalize);
    return Object.keys(v)
      .sort()
      .reduce((acc: any, key) => {
        if (v[key] !== undefined) acc[key] = normalize(v[key]);
        return acc;
      }, {});
  };
  return JSON.stringify(normalize(value));
}

async function sha256(value: any) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const {
      organizationId,
      unitId = '',
      entityType = 'other',
      entityId,
      processId = '',
      movementId = '',
      actionType,
      actionLabel,
      signedAt = nowIso(),
      snapshot = {},
      commandId = '',
    } = body || {};

    if (!organizationId || !entityId || !actionType || !actionLabel) {
      return Response.json(
        { error: 'Dados insuficientes para registrar auditoria.' },
        { status: 400 },
      );
    }
    if (user.role !== 'admin' && user.organization_id && user.organization_id !== organizationId) {
      return Response.json(
        { error: 'Organização incompatível com a sessão autenticada.' },
        { status: 403 },
      );
    }

    // Organization-level records (supplier, catalogue product, stock taxonomy) have no
    // unit of their own, but ActionSignature/AuditLedgerEvent require one. Use a unit
    // the actor is actually linked to in that organization and say so in the snapshot.
    const db = base44.asServiceRole.entities;
    let effectiveUnitId = String(unitId || '');
    let unitScope = 'unit';
    if (!effectiveUnitId) {
      unitScope = 'organization';
      const units = await db.Unit.filter(
        { organization_id: organizationId, status: 'active' },
        'code',
        50,
      );
      const unitIds = new Set(units.map((row: any) => row.id));
      if (user.role === 'admin') effectiveUnitId = units[0]?.id || '';
      else {
        const links = await db.UserUnit.filter(
          { user_id: user.id, organization_id: organizationId, status: 'active' },
          'id',
          50,
        );
        effectiveUnitId =
          links.map((row: any) => row.unit_id).find((id: string) => unitIds.has(id)) || '';
      }
      if (!effectiveUnitId)
        return Response.json(
          {
            error:
              'Nenhuma unidade ativa vinculada ao usuário nesta organização para registrar a auditoria.',
          },
          { status: 403 },
        );
    } else {
      const unit = (await db.Unit.filter({ id: effectiveUnitId }, 'id', 1))[0];
      if (!unit || unit.organization_id !== organizationId)
        return Response.json({ error: 'Unidade incompatível com a organização.' }, { status: 403 });
    }

    const actor = {
      id: user.id,
      name: user.full_name || user.email,
      email: user.email || '',
      department_id: user.department_id || '',
      access_profile_id: user.access_profile_id || '',
      role: user.role || '',
    };
    const signatureSnapshot = {
      entity_type: entityType,
      entity_id: entityId,
      process_id: processId,
      movement_id: movementId,
      action_type: actionType,
      action_label: actionLabel,
      signed_at: signedAt,
      actor,
      unit_scope: unitScope,
      data: snapshot,
    };
    const payloadHash = await sha256(signatureSnapshot);
    const statement = `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`;

    const signature = await db.ActionSignature.create({
      organization_id: organizationId,
      unit_id: effectiveUnitId,
      entity_type: entityType,
      entity_id: entityId,
      process_id: processId,
      movement_id: movementId,
      action_type: actionType,
      action_label: actionLabel,
      user_id: actor.id,
      user_name: actor.name,
      user_email: actor.email,
      department_id: actor.department_id,
      access_profile_id: actor.access_profile_id,
      signed_at: signedAt,
      signature_method: 'authenticated_session',
      statement,
      payload_hash: payloadHash,
      snapshot: signatureSnapshot,
    });

    // sequence and previous_hash are assigned by the append protocol.
    const ledgerPayload = {
      organization_id: organizationId,
      unit_id: effectiveUnitId,
      event_type: actionType,
      entity_type: entityType,
      entity_id: entityId,
      process_id: processId,
      command_id: commandId,
      actor_user_id: actor.id,
      actor_name: actor.name,
      actor_email: actor.email,
      occurred_at: signedAt,
      payload_hash: payloadHash,
      summary: actionLabel,
      snapshot: signatureSnapshot,
    };
    const ledger = await appendLedgerEvent(db, ledgerPayload);

    return Response.json({ signature, ledger });
  } catch (error) {
    console.error('secureAudit', error);
    return Response.json(
      { error: error?.message || 'Falha ao registrar auditoria segura.' },
      { status: 500 },
    );
  }
});
