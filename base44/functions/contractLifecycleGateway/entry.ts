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
async function audit(db: any, user: any, contract: any, addendum: any, commandId: string) {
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
    addendum_id: addendum.id,
    addendum_number: addendum.addendum_number,
    addendum_type: addendum.addendum_type,
    previous_end_date: addendum.previous_end_date || '',
    new_end_date: addendum.new_end_date || '',
    value_before: contract.current_value,
    value_change: addendum.value_change,
    new_contract_value: addendum.new_contract_value,
    file_name: addendum.file_name,
  };
  const snap = {
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    action_type: 'contract_addendum_added',
    action_label: 'Inclusão de termo aditivo',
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
    action_type: 'contract_addendum_added',
    action_label: 'Inclusão de termo aditivo',
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação contratual registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: snap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const lp = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: 'contract_addendum_added',
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: 'Inclusão de termo aditivo',
    snapshot: snap,
  };
  await appendLedgerEvent(db, lp);
  return signature;
}

async function auditLifecycleEvent(
  db: any,
  user: any,
  contract: any,
  {
    commandId = '',
    actionType,
    actionLabel,
    data = {},
  }: { commandId?: string; actionType: string; actionLabel: string; data?: any },
) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const snap = {
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    action_type: actionType,
    action_label: actionLabel,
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
    action_type: actionType,
    action_label: actionLabel,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação contratual registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: snap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: actionType,
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: actionLabel,
    snapshot: snap,
  };
  await appendLedgerEvent(db, ledgerPayload);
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
        { error: 'Seu perfil não possui permissão para alterar contratos.' },
        { status: 403 },
      );
    if (action === 'update_contract') {
      if (user.role !== 'admin')
        return Response.json(
          { error: 'Somente o Super Admin pode alterar o cadastro-base do contrato.' },
          { status: 403 },
        );
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      const source = body?.patch || {};
      const patch: any = {};
      const strings = [
        'contract_number',
        'subject',
        'category',
        'contract_type',
        'payment_frequency',
        'financial_model',
        'ceiling_source',
        'ceiling_notes',
        'source_last_instrument',
        'notes',
      ];
      const dates = ['signature_date', 'start_date', 'end_date'];
      const numbers = ['original_value', 'current_value', 'monthly_value', 'monthly_ceiling'];
      for (const field of strings)
        if (Object.prototype.hasOwnProperty.call(source, field))
          patch[field] = String(source[field] ?? '').trim();
      for (const field of dates)
        if (Object.prototype.hasOwnProperty.call(source, field))
          patch[field] = source[field] ? String(source[field]) : null;
      for (const field of numbers)
        if (Object.prototype.hasOwnProperty.call(source, field)) {
          const value = Number(source[field] || 0);
          if (!Number.isFinite(value) || value < 0)
            return Response.json({ error: `Valor inválido em ${field}.` }, { status: 400 });
          patch[field] = value;
        }
      if (
        patch.financial_model &&
        !['production_no_ceiling', 'monthly_ceiling'].includes(patch.financial_model)
      )
        return Response.json({ error: 'Modelo financeiro inválido.' }, { status: 400 });
      if ((patch.financial_model || contract.financial_model) === 'production_no_ceiling')
        patch.monthly_ceiling = 0;
      if (!Object.keys(patch).length)
        return Response.json({ error: 'Nenhuma alteração informada.' }, { status: 400 });
      await db.Contract.update(contract.id, patch);
      const updated = { ...contract, ...patch };
      const signature = await auditLifecycleEvent(db, user, contract, {
        commandId: String(body.commandId || ''),
        actionType: 'contract_updated',
        actionLabel: 'Alteração do cadastro-base do contrato',
        data: { before: contract, patch },
      });
      return Response.json({ ok: true, contract: updated, signature });
    }

    if (action === 'terminate_contract') {
      if (user.role !== 'admin')
        return Response.json(
          { error: 'Somente o Super Admin pode formalizar o distrato do contrato.' },
          { status: 403 },
        );
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      const terminationDate = String(body.terminationDate || '').trim();
      const reason = String(body.reason || '').trim();
      const fileUri = String(body.fileUri || '').trim();
      const fileName = String(body.fileName || 'Distrato.pdf').trim();
      if (!terminationDate)
        return Response.json({ error: 'Informe a data do distrato.' }, { status: 400 });
      if (!reason)
        return Response.json(
          { error: 'Informe o motivo/observação do distrato.' },
          { status: 400 },
        );
      if (!fileUri)
        return Response.json({ error: 'Anexe o PDF formal do distrato.' }, { status: 400 });
      if (contract.status === 'terminated' && contract.termination_document_uri === fileUri)
        return Response.json({ ok: true, contract, idempotent: true });
      const now = nowIso();
      const existingDocs = await db.ContractDocument.filter({
        contract_id: contract.id,
        document_type: 'termination',
        status: 'active',
      });
      for (const doc of existingDocs)
        await db.ContractDocument.update(doc.id, { status: 'superseded' });
      const document = await db.ContractDocument.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        process_id: contract.process_id || '',
        document_type: 'termination',
        document_name: 'Distrato contratual',
        file_uri: fileUri,
        file_name: fileName,
        issue_date: terminationDate,
        uploaded_by_id: user.id,
        uploaded_by_name: user.full_name || user.email,
        uploaded_at: now,
        notes: reason,
        status: 'active',
      });
      const patch = {
        status: 'terminated',
        end_date: terminationDate,
        termination_date: terminationDate,
        termination_reason: reason,
        termination_document_uri: fileUri,
        termination_document_name: fileName,
        terminated_by_id: user.id,
        terminated_by_name: user.full_name || user.email,
        terminated_at: now,
      };
      await db.Contract.update(contract.id, patch);
      const signature = await auditLifecycleEvent(db, user, contract, {
        commandId: String(body.commandId || ''),
        actionType: 'contract_terminated',
        actionLabel: 'Distrato contratual formalizado',
        data: {
          termination_date: terminationDate,
          reason,
          file_name: fileName,
          previous_status: contract.status,
        },
      });
      return Response.json({ ok: true, contract: { ...contract, ...patch }, document, signature });
    }

    if (action === 'register_addendum') {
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
      const existing = (
        await db.CommandExecution.filter({ command_id: commandId }, '-created_at', 1)
      )[0];
      if (existing?.status === 'completed')
        return Response.json(existing.result || { ok: true, idempotent: true });
      if (existing?.status === 'processing')
        return Response.json(
          { error: 'Este termo aditivo já está em processamento.' },
          { status: 409 },
        );
      let execution = existing;
      if (!execution)
        execution = await db.CommandExecution.create({
          organization_id: contract.organization_id,
          command_id: commandId,
          command_type: 'contract_addendum',
          actor_user_id: user.id,
          actor_name: user.full_name || user.email,
          entity_type: 'contract',
          entity_id: contract.id,
          status: 'processing',
          created_at: nowIso(),
          result: {},
        });
      else
        await db.CommandExecution.update(execution.id, { status: 'processing', error_message: '' });
      try {
        const number = String(body.addendumNumber || '').trim();
        if (!number) throw new Error('Informe o número/identificação do termo aditivo.');
        if (!body.signatureDate) throw new Error('Informe a data de assinatura do termo aditivo.');
        if (!body.fileUri) throw new Error('O PDF do termo aditivo é obrigatório.');
        const duplicate = await db.ContractAddendum.filter({
          contract_id: contract.id,
          addendum_number: number,
          status: 'active',
        });
        if (duplicate.length)
          throw new Error('Já existe termo aditivo ativo com esta identificação.');
        const valueChange = Number(body.valueChange || 0);
        const requestedNewValue =
          body.newContractValue !== '' &&
          body.newContractValue !== null &&
          body.newContractValue !== undefined
            ? Number(body.newContractValue)
            : null;
        const calculated =
          requestedNewValue != null
            ? requestedNewValue
            : Number(contract.current_value || 0) + valueChange;
        if (calculated < 0) throw new Error('O valor contratual resultante não pode ser negativo.');
        const now = nowIso();
        const addendum = await db.ContractAddendum.create({
          organization_id: contract.organization_id,
          unit_id: contract.unit_id,
          contract_id: contract.id,
          process_id: contract.process_id || '',
          addendum_number: number,
          addendum_type: body.addendumType || 'term',
          signature_date: body.signatureDate,
          effective_from: body.effectiveFrom || undefined,
          previous_end_date: contract.end_date,
          new_end_date: body.newEndDate || undefined,
          value_change: valueChange,
          new_contract_value: calculated,
          subject_change: String(body.subjectChange || '').trim(),
          justification: String(body.justification || '').trim(),
          file_uri: body.fileUri,
          file_name: body.fileName || '',
          uploaded_by_id: user.id,
          uploaded_by_name: user.full_name || user.email,
          uploaded_at: now,
          status: 'active',
          notes: String(body.notes || '').trim(),
        });
        const patch: any = {};
        if (body.newEndDate) patch.end_date = body.newEndDate;
        if (
          ['value', 'term_and_value'].includes(addendum.addendum_type) ||
          valueChange !== 0 ||
          requestedNewValue != null
        )
          patch.current_value = calculated;
        const activeAddenda = await db.ContractAddendum.filter({
          contract_id: contract.id,
          status: 'active',
        });
        const latest = [...activeAddenda].sort((a: any, b: any) => {
          const bd = Date.parse(b.effective_from || b.signature_date || b.uploaded_at || 0) || 0;
          const ad = Date.parse(a.effective_from || a.signature_date || a.uploaded_at || 0) || 0;
          return bd - ad;
        })[0];
        patch.source_addenda_count = Math.max(
          Number(contract.source_addenda_count || 0),
          activeAddenda.length,
        );
        if (latest?.addendum_number) patch.source_last_instrument = latest.addendum_number;
        if (Object.keys(patch).length) await db.Contract.update(contract.id, patch);
        const signature = await audit(db, user, contract, addendum, commandId);
        const result = { ok: true, addendum, signature, contract: { ...contract, ...patch } };
        await db.CommandExecution.update(execution.id, {
          status: 'completed',
          result,
          completed_at: nowIso(),
        });
        return Response.json(result);
      } catch (error) {
        await db.CommandExecution.update(execution.id, {
          status: 'failed',
          error_message: error?.message || 'Falha no termo aditivo',
          completed_at: nowIso(),
        }).catch(() => {});
        throw error;
      }
    }
    return Response.json({ error: 'Ação de ciclo contratual não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('contractLifecycleGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no gateway contratual.' },
      { status: 500 },
    );
  }
});
