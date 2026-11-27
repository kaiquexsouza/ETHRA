import { appendLedgerEvent } from './auditLedger.generated.ts';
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
export async function sha256(value: any) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function appendAudit(db: any, user: any, payload: any) {
  const signedAt = payload.signedAt || nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    role: user.role || '',
  };
  const signatureSnapshot = {
    entity_type: 'process',
    entity_id: payload.process.id,
    process_id: payload.process.id,
    movement_id: payload.movement.id,
    action_type: payload.actionType,
    action_label: payload.actionLabel,
    signed_at: signedAt,
    actor,
    data: payload.snapshot || {},
  };
  const payloadHash = await sha256(signatureSnapshot);
  const statement = `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`;
  const signatures = await db.ActionSignature.filter(
    { process_id: payload.process.id, movement_id: payload.movement.id },
    'id',
    2,
  );
  const ledgers = payload.commandId
    ? await db.AuditLedgerEvent.filter(
        { organization_id: payload.process.organization_id, command_id: payload.commandId },
        'id',
        2,
      )
    : [];
  const invalid = () =>
    Object.assign(
      new Error(
        'Trilha de assinatura divergente ou duplicada. Preserve os registros e solicite conciliação.',
      ),
      { status: 409 },
    );
  if (signatures.length > 1 || ledgers.length > 1) throw invalid();
  let signature = signatures[0] || null;
  const priorLedger = ledgers[0] || null;
  if (
    signature &&
    (signature.organization_id !== payload.process.organization_id ||
      signature.unit_id !== (payload.process.unit_id || '') ||
      signature.process_id !== payload.process.id ||
      signature.movement_id !== payload.movement.id ||
      signature.user_id !== actor.id ||
      signature.signed_at !== signedAt ||
      signature.payload_hash !== payloadHash)
  )
    throw invalid();
  if (
    priorLedger &&
    (!signature ||
      priorLedger.organization_id !== payload.process.organization_id ||
      priorLedger.occurred_at !== signedAt ||
      priorLedger.unit_id !== (payload.process.unit_id || '') ||
      priorLedger.process_id !== payload.process.id ||
      priorLedger.entity_id !== payload.process.id ||
      priorLedger.actor_user_id !== actor.id ||
      priorLedger.snapshot?.movement_id !== payload.movement.id ||
      priorLedger.payload_hash !== payloadHash)
  )
    throw invalid();
  if (signature && (await sha256(signature.snapshot)) !== payloadHash) throw invalid();
  if (priorLedger && (await sha256(priorLedger.snapshot)) !== payloadHash) throw invalid();
  if (!signature)
    signature = await db.ActionSignature.create({
      organization_id: payload.process.organization_id,
      unit_id: payload.process.unit_id || '',
      entity_type: 'process',
      entity_id: payload.process.id,
      process_id: payload.process.id,
      movement_id: payload.movement.id,
      action_type: payload.actionType,
      action_label: payload.actionLabel,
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
  if (priorLedger) {
    await db.ProcessMovement.update(payload.movement.id, { signature_id: signature.id });
    return signature;
  }
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: payload.process.organization_id,
    unit_id: payload.process.unit_id || '',
    event_type: payload.actionType,
    entity_type: 'process',
    entity_id: payload.process.id,
    process_id: payload.process.id,
    command_id: payload.commandId || '',
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: payload.actionLabel,
    snapshot: signatureSnapshot,
  };
  await appendLedgerEvent(db, ledgerPayload);
  await db.ProcessMovement.update(payload.movement.id, { signature_id: signature.id });
  return signature;
}
