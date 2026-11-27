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
async function audit(db: any, user: any, contract: any, document: any, commandId: string) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const data = {
    contract_number: contract.contract_number,
    contract_document_id: document.id,
    document_type: document.document_type,
    file_name: document.file_name,
  };
  const snap = {
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    action_type: 'signed_contract_uploaded',
    action_label: 'Inclusão do contrato assinado',
    signed_at: signedAt,
    actor,
    data,
  };
  const payloadHash = await sha256(snap);
  const signature = await db.ActionSignature.create({
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    movement_id: '',
    action_type: 'signed_contract_uploaded',
    action_label: 'Inclusão do contrato assinado',
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Documento contratual registrado por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: snap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const lp = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: 'signed_contract_uploaded',
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: 'Inclusão do contrato assinado',
    snapshot: snap,
  };
  await appendLedgerEvent(db, lp);
  return signature;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const action = body?.action || '';
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    if (user.role !== 'admin' && !has(perms, 'contract.manage') && !has(perms, 'contract.approve'))
      return Response.json(
        { error: 'Seu perfil não possui permissão para alterar documentos contratuais.' },
        { status: 403 },
      );
    if (action === 'upload_signed_contract') {
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      if (
        user.role !== 'admin' &&
        user.organization_id &&
        user.organization_id !== contract.organization_id
      )
        return Response.json({ error: 'Contrato fora da sua organização.' }, { status: 403 });
      const commandId = String(body.commandId || '').trim();
      if (!commandId)
        return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });
      if (!body.fileUri)
        return Response.json({ error: 'Arquivo privado obrigatório.' }, { status: 400 });
      const existing = (
        await db.CommandExecution.filter({ command_id: commandId }, '-created_at', 1)
      )[0];
      if (existing?.status === 'completed')
        return Response.json(existing.result || { ok: true, idempotent: true });
      let execution = existing;
      if (!execution)
        execution = await db.CommandExecution.create({
          organization_id: contract.organization_id,
          command_id: commandId,
          command_type: 'contract_document',
          actor_user_id: user.id,
          actor_name: user.full_name || user.email,
          entity_type: 'contract',
          entity_id: contract.id,
          status: 'processing',
          created_at: nowIso(),
          result: {},
        });
      const active = await db.ContractDocument.filter({
        contract_id: contract.id,
        document_type: 'signed_contract',
        status: 'active',
      });
      for (const doc of active) await db.ContractDocument.update(doc.id, { status: 'superseded' });
      const now = nowIso();
      const document = await db.ContractDocument.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        process_id: contract.process_id || '',
        document_type: 'signed_contract',
        document_name: 'Contrato assinado',
        file_uri: body.fileUri,
        file_name: body.fileName || '',
        issue_date: contract.signature_date || undefined,
        uploaded_by_id: user.id,
        uploaded_by_name: user.full_name || user.email,
        uploaded_at: now,
        status: 'active',
      });
      const signature = await audit(db, user, contract, document, commandId);
      const result = { ok: true, document, signature };
      await db.CommandExecution.update(execution.id, {
        status: 'completed',
        result,
        completed_at: nowIso(),
      });
      return Response.json(result);
    }
    return Response.json({ error: 'Ação documental contratual não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('contractDocumentGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no gateway documental contratual.' },
      { status: 500 },
    );
  }
});
