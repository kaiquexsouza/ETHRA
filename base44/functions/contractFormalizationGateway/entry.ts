import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { PROCESS_TO_SUPPLIER_DOCUMENT, requiredDocuments } from './policy.ts';

const nowIso = () => new Date().toISOString();
const normalizeCnpj = (value = '') =>
  String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 14);

function stableJson(value: any) {
  const seen = new WeakSet();
  const normalize = (input: any): any => {
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[circular]';
    seen.add(input);
    if (Array.isArray(input)) return input.map(normalize);
    return Object.keys(input)
      .sort()
      .reduce((acc: any, key) => {
        if (input[key] !== undefined) acc[key] = normalize(input[key]);
        return acc;
      }, {});
  };
  return JSON.stringify(normalize(value));
}

async function sha256(value: any) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value)),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      status: 'active',
    })
  )[0];
  return profile?.permissions || [];
}

const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);

async function startCommand(
  db: any,
  user: any,
  orgId: string,
  processId: string,
  commandId: string,
) {
  const existing = (
    await db.CommandExecution.filter(
      {
        command_id: commandId,
        command_type: 'contract_formalization',
        actor_user_id: user.id,
      },
      '-created_at',
      1,
    )
  )[0];
  if (existing?.status === 'completed') return { execution: existing, completed: true };
  if (existing?.status === 'processing')
    throw Object.assign(new Error('Esta formalização já está em processamento.'), { status: 409 });

  if (existing) {
    await db.CommandExecution.update(existing.id, {
      status: 'processing',
      error_message: '',
      completed_at: null,
      entity_id: processId,
    });
    return { execution: { ...existing, status: 'processing' }, completed: false };
  }

  const execution = await db.CommandExecution.create({
    organization_id: orgId,
    command_id: commandId,
    command_type: 'contract_formalization',
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    entity_type: 'process',
    entity_id: processId,
    status: 'processing',
    result: {},
    created_at: nowIso(),
  });
  return { execution, completed: false };
}

async function audit(
  db: any,
  user: any,
  contract: any,
  process: any,
  commandId: string,
  snapshot: any,
) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const payload = {
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: process.id,
    action_type: 'contract_created_from_process',
    action_label: 'Formalização do contrato a partir do protocolo',
    signed_at: signedAt,
    actor,
    data: snapshot,
  };
  const payloadHash = await sha256(payload);
  const signature = await db.ActionSignature.create({
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: process.id,
    movement_id: '',
    action_type: 'contract_created_from_process',
    action_label: 'Formalização do contrato a partir do protocolo',
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Contrato formalizado por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: payload,
  });

  // sequence and previous_hash are assigned by the append protocol.
  const ledger = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: 'contract_created_from_process',
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: process.id,
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: 'Formalização do contrato a partir do protocolo',
    snapshot: payload,
  };
  await appendLedgerEvent(db, ledger);
  return signature;
}

async function signProcessTransition(db: any, user: any, process: any, contract: any) {
  const signedAt = nowIso();
  const snapshot = {
    process_id: process.id,
    protocol_number: process.protocol_number,
    from_stage: process.current_stage,
    to_stage: 'contract_monitoring',
    contract_id: contract.id,
    contract_number: contract.contract_number,
    supplier_id: contract.supplier_id,
  };
  const payloadHash = await sha256(snapshot);
  return db.ActionSignature.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    entity_type: 'process',
    entity_id: process.id,
    process_id: process.id,
    movement_id: '',
    action_type: 'contract_formalized',
    action_label: 'Contrato formalizado e processo encaminhado para acompanhamento',
    user_id: user.id,
    user_name: user.full_name || user.email,
    user_email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Movimentação registrada por ${user.full_name || user.email} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot,
  });
}

async function advanceProcess(db: any, user: any, process: any, contract: any) {
  if (process.current_stage === 'contract_monitoring') return null;
  const occurredAt = nowIso();
  const processSignature = await signProcessTransition(db, user, process, contract);
  const movement = await db.ProcessMovement.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    movement_type: 'stage_changed',
    from_stage: process.current_stage,
    to_stage: 'contract_monitoring',
    from_department_id: process.current_department_id || '',
    to_department_id: process.target_department_id || process.current_department_id || '',
    user_id: user.id,
    user_name: user.full_name || user.email,
    user_email: user.email || '',
    department_id: user.department_id || '',
    note: `Contrato ${contract.contract_number} formalizado e vinculado ao protocolo ${process.protocol_number}.`,
    occurred_at: occurredAt,
    signature_id: processSignature.id,
    snapshot: {
      contract_id: contract.id,
      contract_number: contract.contract_number,
      supplier_id: contract.supplier_id,
      origin_protocol_number: process.protocol_number,
    },
  });
  await db.Process.update(process.id, {
    status: 'in_progress',
    current_stage: 'contract_monitoring',
    current_department_id: process.target_department_id || process.current_department_id || '',
    last_movement_at: occurredAt,
  });
  return movement;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let execution: any = null;
  try {
    const user = await base44.auth.me();
    if (!user?.id) return Response.json({ error: 'Sessão necessária.' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Utilize POST.' }, { status: 405 });

    const body = await req.json();
    if (body?.action !== 'formalize_from_process')
      return Response.json({ error: 'Ação de formalização não suportada.' }, { status: 400 });

    const db = base44.asServiceRole.entities;
    const permissions = await permissionsFor(db, user);
    if (
      user.role !== 'admin' &&
      !has(permissions, 'contract.manage') &&
      !has(permissions, 'contract.approve')
    )
      return Response.json(
        { error: 'Seu perfil não possui permissão para formalizar contratos.' },
        { status: 403 },
      );

    const processId = String(body.processId || '').trim();
    const commandId = String(body.commandId || '').trim();
    if (!processId || !commandId)
      return Response.json(
        { error: 'Processo e identificador idempotente são obrigatórios.' },
        { status: 400 },
      );

    const process = (await db.Process.filter({ id: processId }))[0];
    if (!process) return Response.json({ error: 'Protocolo não localizado.' }, { status: 404 });
    if (process.process_type !== 'contracting')
      return Response.json(
        { error: 'Somente protocolos de contratação podem gerar contratos.' },
        { status: 409 },
      );
    if (
      user.role !== 'admin' &&
      user.organization_id &&
      user.organization_id !== process.organization_id
    )
      return Response.json({ error: 'Protocolo fora da sua organização.' }, { status: 403 });
    if (!['signatures', 'contract_monitoring'].includes(process.current_stage))
      return Response.json(
        {
          error: 'O protocolo ainda não chegou à etapa de assinatura/formalização do contrato.',
        },
        { status: 409 },
      );

    const already = (
      await db.Contract.filter({
        process_id: process.id,
      })
    )[0];
    if (already)
      return Response.json({
        ok: true,
        contract: already,
        idempotent: true,
        origin_protocol_number: process.protocol_number,
      });

    const started = await startCommand(db, user, process.organization_id, process.id, commandId);
    execution = started.execution;
    if (started.completed)
      return Response.json(started.execution.result || { ok: true, idempotent: true });

    const map = (
      await db.QuotationMap.filter({
        process_id: process.id,
        process_type: 'contracting',
        status: 'approved',
      })
    ).sort(
      (a: any, b: any) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0),
    )[0];
    if (!map?.selected_quotation_id)
      throw Object.assign(
        new Error('A pesquisa de mercado precisa estar aprovada com proposta vencedora.'),
        { status: 409 },
      );
    const quotation = (
      await db.ContractQuotation.filter({
        id: map.selected_quotation_id,
        process_id: process.id,
      })
    )[0];
    if (!quotation || quotation.status !== 'selected')
      throw Object.assign(new Error('A proposta vencedora não está válida para formalização.'), {
        status: 409,
      });

    let supplier = map.selected_supplier_id
      ? (await db.Supplier.filter({ id: map.selected_supplier_id }))[0]
      : null;
    const cnpj = normalizeCnpj(supplier?.cnpj || quotation.supplier_cnpj);
    if (!cnpj || cnpj.length !== 14)
      throw Object.assign(new Error('O fornecedor vencedor precisa possuir CNPJ válido.'), {
        status: 409,
      });
    if (!supplier) {
      supplier = (
        await db.Supplier.filter({
          organization_id: process.organization_id,
          cnpj,
        })
      )[0];
    }
    if (supplier && supplier.organization_id !== process.organization_id)
      throw Object.assign(new Error('Fornecedor vencedor pertence a outra organização.'), {
        status: 409,
      });
    if (!supplier) {
      supplier = await db.Supplier.create({
        organization_id: process.organization_id,
        cnpj,
        legal_name: quotation.supplier_name || map.selected_supplier_name || 'Fornecedor',
        trade_name: '',
        service_type: process.subject,
        business_scopes: ['contracting'],
        registry_source: 'manual',
        registry_lookup_status: 'pending',
        created_from_process_id: process.id,
        created_from_module: 'contracting',
        status: 'active',
        created_by_id: user.id,
        created_at: nowIso(),
        notes: 'Fornecedor criado na formalização do protocolo de contratação.',
      });
    }

    const serviceKind = String(body.serviceKind || 'general');
    const docs = await db.ProcessDocument.filter({ process_id: process.id });
    const validDocs = docs.filter(
      (doc: any) =>
        doc.status === 'valid' &&
        doc.file_uri &&
        doc.document_type &&
        doc.document_type !== 'contrato_assinado',
    );
    const latestByType = new Map<string, any>();
    [...validDocs]
      .sort((a: any, b: any) => Date.parse(b.uploaded_at || 0) - Date.parse(a.uploaded_at || 0))
      .forEach((doc: any) => {
        if (!latestByType.has(doc.document_type)) latestByType.set(doc.document_type, doc);
      });
    const required = requiredDocuments(serviceKind);
    const missing = required.filter((code) => !latestByType.get(code));
    if (missing.length)
      throw Object.assign(new Error(`Documentação obrigatória pendente: ${missing.join(', ')}.`), {
        status: 409,
      });

    const contractNumber = String(body.contractNumber || '').trim();
    const signatureDate = String(body.signatureDate || '').trim();
    const startDate = String(body.startDate || '').trim();
    const endDate = String(body.endDate || '').trim();
    const signedFileUri = String(body.signedContractFileUri || '').trim();
    const signedFileName = String(body.signedContractFileName || 'Contrato assinado.pdf').trim();
    const currentValue = Number(body.currentValue || quotation.total_value || 0);
    const monthlyValue = Number(body.monthlyValue || quotation.monthly_value || 0);
    if (!contractNumber || !signatureDate || !startDate || !endDate || !signedFileUri)
      throw Object.assign(
        new Error('Número, assinatura, vigência e PDF assinado são obrigatórios.'),
        { status: 400 },
      );
    if (!(currentValue > 0))
      throw Object.assign(new Error('Informe o valor global contratual.'), { status: 400 });
    if (Date.parse(endDate) < Date.parse(startDate))
      throw Object.assign(new Error('Fim da vigência não pode anteceder o início.'), {
        status: 400,
      });

    const duplicateNumber = await db.Contract.filter({
      organization_id: process.organization_id,
      contract_number: contractNumber,
    });
    if (duplicateNumber.length)
      throw Object.assign(new Error('Já existe contrato com esta identificação.'), {
        status: 409,
      });

    const now = nowIso();
    const contract = await db.Contract.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      origin_mode: 'process',
      origin_protocol_number: process.protocol_number,
      formalization_command_id: commandId,
      partnership_id: process.partnership_id || '',
      work_plan_id: process.work_plan_id || '',
      goal_id: process.goal_id || '',
      funding_source_id: process.funding_source_id || '',
      parliamentary_amendment_id: process.parliamentary_amendment_id || '',
      funding_destination_confirmed: Boolean(process.funding_destination_confirmed),
      funding_destination_note: process.funding_destination_note || '',
      supplier_id: supplier.id,
      supplier_name: supplier.legal_name || quotation.supplier_name,
      supplier_cnpj: cnpj,
      contract_number: contractNumber,
      subject: process.subject,
      category: String(body.category || '').trim(),
      contract_type: String(body.contractType || 'Prestação de serviços').trim(),
      signature_date: signatureDate,
      start_date: startDate,
      end_date: endDate,
      original_value: currentValue,
      current_value: currentValue,
      monthly_value: Math.max(0, monthlyValue),
      payment_frequency: body.paymentFrequency || 'monthly',
      financial_model: body.financialModel || 'production_no_ceiling',
      monthly_ceiling:
        body.financialModel === 'monthly_ceiling' ? Number(body.monthlyCeiling || 0) : 0,
      ceiling_source: String(body.ceilingSource || '').trim(),
      ceiling_notes: String(body.ceilingNotes || '').trim(),
      billing_reconciliation_enabled: true,
      allow_overage: true,
      responsible_user_id: user.id,
      status: 'active',
      notes: String(body.notes || '').trim(),
    });

    await db.ContractDocument.create({
      organization_id: contract.organization_id,
      unit_id: contract.unit_id,
      contract_id: contract.id,
      process_id: process.id,
      document_type: 'signed_contract',
      document_name: 'Contrato assinado',
      file_uri: signedFileUri,
      file_name: signedFileName,
      issue_date: signatureDate,
      uploaded_by_id: user.id,
      uploaded_by_name: user.full_name || user.email,
      uploaded_at: now,
      status: 'active',
      notes: 'Documento final recebido na formalização do protocolo.',
    });
    await db.ProcessDocument.create({
      organization_id: contract.organization_id,
      unit_id: contract.unit_id,
      process_id: process.id,
      category: 'contract_requirement',
      document_type: 'contrato_assinado',
      document_name: 'Contrato assinado',
      file_uri: signedFileUri,
      file_name: signedFileName,
      mime_type: 'application/pdf',
      issue_date: signatureDate,
      status: 'valid',
      required_document: true,
      uploaded_by_id: user.id,
      uploaded_by_name: user.full_name || user.email,
      uploaded_at: now,
    });

    for (const [processType, supplierType] of Object.entries(PROCESS_TO_SUPPLIER_DOCUMENT)) {
      const doc = latestByType.get(processType);
      if (!doc?.file_uri) continue;
      const existingDoc = (
        await db.SupplierDocument.filter({
          supplier_id: supplier.id,
          process_id: process.id,
          document_type: supplierType,
          status: 'active',
        })
      )[0];
      if (!existingDoc)
        await db.SupplierDocument.create({
          organization_id: contract.organization_id,
          unit_id: contract.unit_id,
          supplier_id: supplier.id,
          contract_id: contract.id,
          process_id: process.id,
          document_type: supplierType,
          document_name: doc.document_name || processType,
          issue_date: doc.issue_date || undefined,
          expiry_date: doc.expiry_date || undefined,
          file_uri: doc.file_uri,
          file_name: doc.file_name || '',
          verification_status:
            doc.status === 'valid' && (!doc.expiry_date || doc.expiry_date >= startDate)
              ? 'valid'
              : 'pending',
          uploaded_by_id: doc.uploaded_by_id || user.id,
          uploaded_by_name: doc.uploaded_by_name || user.full_name || user.email,
          uploaded_at: doc.uploaded_at || now,
          source: 'process',
          status: 'active',
          notes: 'Referência criada automaticamente a partir do protocolo de contratação.',
        });
      await db.ContractDocument.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        process_id: process.id,
        document_type: 'supporting_document',
        document_name: doc.document_name || processType,
        file_uri: doc.file_uri,
        file_name: doc.file_name || '',
        issue_date: doc.issue_date || undefined,
        expiry_date: doc.expiry_date || undefined,
        uploaded_by_id: doc.uploaded_by_id || user.id,
        uploaded_by_name: doc.uploaded_by_name || user.full_name || user.email,
        uploaded_at: doc.uploaded_at || now,
        status: 'active',
        notes: `Documento referenciado do protocolo: ${processType}.`,
      });
    }

    const link = (
      await db.SupplierLink.filter({
        supplier_id: supplier.id,
        process_id: process.id,
        relation_type: 'contracted',
        status: 'active',
      })
    )[0];
    if (!link)
      await db.SupplierLink.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        supplier_id: supplier.id,
        process_id: process.id,
        process_type: 'contracting',
        relation_type: 'contracted',
        quotation_id: quotation.id,
        quotation_map_id: map.id,
        contract_id: contract.id,
        reference_number: contract.contract_number,
        reference_subject: contract.subject,
        reference_value: contract.current_value,
        linked_by_id: user.id,
        linked_by_name: user.full_name || user.email,
        linked_at: now,
        status: 'active',
        notes: 'Vínculo criado na formalização do contrato a partir do protocolo.',
      });

    let allocation: any = null;
    if (process.funding_source_id) {
      allocation = await db.ContractFundingAllocation.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        command_id: commandId + '-initial-funding',
        funding_source_id: process.funding_source_id,
        parliamentary_amendment_id: process.parliamentary_amendment_id || '',
        financial_account_id: '',
        funding_destination_confirmed: Boolean(process.funding_destination_confirmed),
        funding_destination_note: process.funding_destination_note || '',
        effective_from: startDate,
        reason: 'Fonte inicial herdada do protocolo de contratação.',
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: now,
        status: 'active',
        notes: process.funding_destination_note || '',
      });
      await db.Contract.update(contract.id, {
        current_funding_allocation_id: allocation.id,
      });
      contract.current_funding_allocation_id = allocation.id;
    }

    const snapshot = {
      contract_number: contract.contract_number,
      origin_protocol_number: process.protocol_number,
      supplier_id: supplier.id,
      supplier_name: contract.supplier_name,
      current_value: contract.current_value,
      monthly_value: contract.monthly_value,
      start_date: contract.start_date,
      end_date: contract.end_date,
      required_documents: required,
      service_kind: serviceKind,
      initial_funding_allocation_id: allocation?.id || '',
    };
    const signature = await audit(db, user, contract, process, commandId, snapshot);
    const movement = await advanceProcess(db, user, process, contract);

    const result = {
      ok: true,
      contract,
      supplier,
      allocation,
      movement,
      origin_protocol_number: process.protocol_number,
    };
    await db.CommandExecution.update(execution.id, {
      entity_type: 'contract',
      entity_id: contract.id,
      status: 'completed',
      result,
      completed_at: nowIso(),
    });
    return Response.json(result);
  } catch (error) {
    if (execution)
      try {
        const db = base44.asServiceRole.entities;
        await db.CommandExecution.update(execution.id, {
          status: 'failed',
          error_message: error?.message || 'Falha na formalização do contrato.',
          completed_at: nowIso(),
        });
      } catch {}
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('contractFormalizationGateway', error);
    return Response.json(
      { error: error?.message || 'Falha na formalização do contrato.' },
      { status },
    );
  }
});
