import {
  purchaseAttestationBody,
  purchaseAttestationStatus,
  validateAttestationRequest,
} from './purchaseAttestationSession.ts';
import {
  withProcessActionLock,
  attestationRecovery,
  createAttestationJournal,
  recoverAttestationMovement,
  rollbackAttestationIfOwned,
} from './processActionRecovery.ts';
import {
  loadPurchaseProjectionSource,
  preparePurchaseProjection,
  purchaseProjectionSourceHash,
} from './purchaseProjectionSource.ts';
import { sessionAccess, requireUnit } from './unitAccess.ts';
import { appendAudit, sha256 } from './audit.ts';
import { createProcess } from './processCreate.ts';
import { evaluateProcessTransition } from './processTransitionPolicy.ts';
import { expectedReceivingStage } from './purchaseReceiptStage.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();
const ALLOWED_PATCH_FIELDS = new Set([
  'status',
  'current_stage',
  'current_department_id',
  'current_responsible_user_id',
  'coordinator_approval_status',
  'coordinator_approved_by_user_id',
  'coordinator_approved_by_name',
  'coordinator_approved_at',
  'returned_reason',
  'rejection_reason',
  'closed_at',
]);

function has(perms: string[], code: string) {
  return perms.includes('*') || perms.includes(code);
}

function canAct(process: any, user: any, perms: string[]) {
  if (user.role === 'admin') return true;
  if (process.requester_user_id === user.id && process.status === 'returned') return true;
  if (process.current_responsible_user_id === user.id || process.coordinator_user_id === user.id)
    return true;
  if (process.current_department_id && process.current_department_id === user.department_id)
    return true;

  const stage = process.current_stage || '';
  if (stage === 'coordinator_approval') return has(perms, 'process.approve.origin');
  if (process.process_type === 'purchase') {
    if (
      [
        'department_analysis',
        'pricing',
        'quotations',
        'supplier_documents',
        'purchase_completed',
      ].includes(stage)
    )
      return has(perms, 'purchase.manage') || has(perms, 'purchase.approve');
    if (['finance_processing', 'finance_payment', 'paid'].includes(stage))
      return has(perms, 'finance.manage');
    if (['awaiting_delivery', 'receiving'].includes(stage))
      return has(perms, 'inventory.manage') || has(perms, 'inventory.approve');
    if (stage === 'awaiting_attestation')
      return has(perms, 'process.update') || process.requester_department_id === user.department_id;
  }
  if (process.process_type === 'contracting') {
    if (stage === 'legal_review') return has(perms, 'legal.opinion.create');
    if (
      [
        'department_analysis',
        'market_research',
        'contract_documents',
        'draft',
        'legal_adjustment',
        'formalization',
        'signatures',
        'active_contract',
        'contract_monitoring',
        'renewal',
      ].includes(stage)
    )
      return has(perms, 'contract.manage') || has(perms, 'contract.approve');
    if (stage === 'closed') return false;
  }
  return has(perms, 'process.update');
}

async function preparePurchaseFinancialObligations(db: any, process: any, source: any) {
  const { quotation, receipts } = source;
  const postedStructured = receipts.filter(
    (receipt: any) => receipt.match_status || Number(receipt.invoice_total_value || 0) > 0,
  );
  const units = postedStructured.length
    ? postedStructured.map((receipt: any, index: number) => ({
        receipt,
        key: receipt.id,
        payable: Number(receipt.invoice_total_value || receipt.received_total_value || 0),
        competence: receipt.invoice_date?.slice(0, 7) || new Date().toISOString().slice(0, 7),
        invoiceNumber: receipt.invoice_number || '',
        invoiceDate: receipt.invoice_date || '',
        invoiceFileUri: receipt.invoice_file_uri || '',
        invoiceFileName: receipt.invoice_file_name || '',
        suffix:
          receipt.invoice_number || receipt.receipt_number || String(index + 1).padStart(2, '0'),
        note:
          receipt.match_status === 'divergent'
            ? 'Obrigação criada no ateste após liberação justificada de divergência fiscal.'
            : 'Obrigação criada automaticamente no ateste da Nota Fiscal recebida.',
      }))
    : [
        {
          receipt: null,
          key: 'legacy',
          payable: Number(quotation.total_value || 0),
          competence: new Date().toISOString().slice(0, 7),
          invoiceNumber: '',
          invoiceDate: '',
          invoiceFileUri: '',
          invoiceFileName: '',
          suffix: 'COTACAO',
          note: 'Obrigação financeira legada criada automaticamente a partir da cotação aprovada.',
        },
      ];

  return {
    ...source,
    prepared: await preparePurchaseProjection(db, process, source, units),
  };
}

async function projectPurchaseFinancialObligations(
  db: any,
  user: any,
  process: any,
  projection: any,
) {
  const { map, quotation, funding, amendment, prepared } = projection;
  const projected = [];
  const createdPaymentIds: string[] = [];
  const createdTitleIds: string[] = [];
  for (const candidate of prepared) {
    const { item } = candidate;
    let { payment, title } = candidate;
    if (!payment) {
      payment = await db.PurchasePayment.create({
        organization_id: process.organization_id,
        unit_id: process.unit_id,
        process_id: process.id,
        protocol_number: process.protocol_number,
        supplier_id:
          quotation.supplier_id || map.selected_supplier_id || item.receipt?.supplier_id || '',
        supplier_name: quotation.supplier_name || map.selected_supplier_name || '',
        supplier_cnpj: quotation.supplier_cnpj || '',
        quotation_map_id: map.id,
        quotation_id: quotation.id,
        competence: item.competence,
        invoice_number: item.invoiceNumber,
        invoice_date: item.invoiceDate || undefined,
        purchase_receipt_id: item.receipt?.id || '',
        invoice_file_uri: item.invoiceFileUri,
        invoice_file_name: item.invoiceFileName,
        payable_value: item.payable,
        paid_value: 0,
        status: 'pending',
        proof_file_uri: '',
        proof_file_name: '',
        funding_source_id: process.funding_source_id || '',
        parliamentary_amendment_id: process.parliamentary_amendment_id || '',
        funding_destination_confirmed: Boolean(process.funding_destination_confirmed),
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: nowIso(),
        notes: item.note,
      });
      createdPaymentIds.push(payment.id);
    }

    const settled = Number(payment.paid_value || 0);
    const open = Math.max(0, Number(payment.payable_value || item.payable) - settled);

    if (!title) {
      title = await db.FinancialTitle.create({
        organization_id: process.organization_id,
        unit_id: process.unit_id,
        title_type: 'payable',
        origin_type: 'purchase',
        origin_entity_id: payment.id,
        process_id: process.id,
        protocol_number: process.protocol_number,
        supplier_id: payment.supplier_id || '',
        supplier_name: payment.supplier_name || '',
        supplier_cnpj: payment.supplier_cnpj || '',
        title_number: `COMPRA-${process.protocol_number}-${item.suffix}`,
        document_type: item.invoiceNumber ? 'NF' : 'COTACAO',
        document_number: item.invoiceNumber,
        competence: payment.competence || item.competence,
        issue_date: item.invoiceDate || undefined,
        gross_value: Number(payment.payable_value || item.payable),
        discount_value: 0,
        addition_value: 0,
        withheld_tax_value: 0,
        net_value: Number(payment.payable_value || item.payable),
        settled_value: settled,
        open_value: open,
        status: open <= 0 ? 'paid' : settled > 0 ? 'partial' : 'ready',
        funding_source_id: payment.funding_source_id || process.funding_source_id || '',
        funding_source_name: funding?.name || '',
        amendment_id:
          payment.parliamentary_amendment_id ||
          process.parliamentary_amendment_id ||
          amendment?.id ||
          '',
        amendment_code: amendment?.code || '',
        amendment_purpose: amendment?.purpose || '',
        funding_destination_confirmed: Boolean(
          payment.funding_destination_confirmed || process.funding_destination_confirmed,
        ),
        funding_destination_note: process.funding_destination_note || '',
        partnership_id: process.partnership_id || '',
        work_plan_id: process.work_plan_id || '',
        goal_id: process.goal_id || '',
        approval_status: 'approved',
        approved_by_id: user.id,
        approved_by_name: user.full_name || user.email,
        approved_at: nowIso(),
        source_snapshot: {
          quotation_map_id: map.id,
          quotation_id: quotation.id,
          purchase_receipt_id: item.receipt?.id || '',
          invoice_number: item.invoiceNumber,
          invoice_date: item.invoiceDate,
          invoice_file_uri: item.invoiceFileUri,
          payable_value: Number(payment.payable_value || item.payable),
          projected_on_stage: 'finance_payment',
        },
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: nowIso(),
        updated_at: nowIso(),
        notes: item.note,
      });
      createdTitleIds.push(title.id);
    }

    if (payment.financial_title_id !== title.id)
      await db.PurchasePayment.update(payment.id, { financial_title_id: title.id });

    projected.push({
      purchase_payment_id: payment.id,
      financial_title_id: title.id,
      purchase_receipt_id: item.receipt?.id || '',
      payable_value: Number(payment.payable_value || item.payable),
    });
  }

  return { projected, createdPaymentIds, createdTitleIds };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    const body = await req.json();
    if (body?.action === 'create_process')
      return Response.json(await createProcess(base44.asServiceRole.entities, user, body));
    const db = base44.asServiceRole.entities;
    if (body?.action === 'purchase_attestation_status')
      return Response.json(await purchaseAttestationStatus(db, user, body, canAct));
    const commandBody =
      body?.action === 'purchase_attestation' ? purchaseAttestationBody(body) : body;
    return await withProcessActionLock(String(body?.processId || ''), () =>
      executeProcessAction(db, user, commandBody),
    );
  } catch (error) {
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('secureProcessAction', error);
    return Response.json(
      {
        error: error?.message || 'Falha ao executar comando processual seguro.',
        ...(error?.blockingReceiptIds ? { blocking_receipt_ids: error.blockingReceiptIds } : {}),
      },
      { status },
    );
  }
});

async function executeProcessAction(db: any, user: any, body: any) {
  const {
    processId,
    commandId,
    movementType,
    note = '',
    patch = {},
    actionLabel,
    snapshot = {},
    updateProcess = true,
  } = body || {};
  if (!processId || !commandId || !movementType || !actionLabel)
    return Response.json({ error: 'Comando processual incompleto.' }, { status: 400 });

  let process = (await db.Process.filter({ id: processId }))[0];
  if (!process) return Response.json({ error: 'Processo não localizado.' }, { status: 404 });
  const access = await sessionAccess(db, user);
  const unit = requireUnit(access, process.unit_id);
  if (unit.organization_id !== process.organization_id)
    return Response.json(
      { error: 'Organização incompatível com a unidade do processo.' },
      { status: 403 },
    );
  const perms = access.permissions;
  const fingerprint = await sha256({
    processId,
    movementType,
    patch,
    note,
    actionLabel,
    snapshot,
    updateProcess,
  });
  const existing = await db.CommandExecution.filter(
    {
      organization_id: process.organization_id,
      command_id: commandId,
    },
    'id',
    2,
  );
  if (existing.length > 1)
    return Response.json({ error: 'Comando duplicado. Solicite conciliação.' }, { status: 409 });
  const previous = existing[0];
  if (
    previous &&
    (previous.actor_user_id !== user.id ||
      previous.entity_id !== process.id ||
      (previous.result?.request_hash && previous.result.request_hash !== fingerprint))
  )
    return Response.json({ error: 'Identificador já usado por outro comando.' }, { status: 409 });
  if (previous?.status === 'completed')
    return Response.json({ ...previous.result, idempotent: true });
  if (previous?.status === 'processing')
    return Response.json({ error: 'Este comando já está em processamento.' }, { status: 409 });
  const recovery = attestationRecovery(process, previous, patch, fingerprint);
  process = recovery.process;
  // Optimistic concurrency: the browser states which stage it was looking at.
  // A decision taken on an obsolete screen must not move a process that another
  // person already advanced or returned.
  if (
    !previous &&
    body.expectedStage !== undefined &&
    String(body.expectedStage || '') !== String(process.current_stage || '')
  )
    return Response.json(
      {
        error:
          'Este processo foi movimentado por outra pessoa enquanto a tela estava aberta. Atualize a página e confira a etapa atual antes de decidir.',
        current_stage: process.current_stage,
      },
      { status: 409 },
    );
  const actorCanAct = canAct(process, user, perms);
  const departments = await db.Department.filter(
    { organization_id: process.organization_id },
    'id',
    1000,
  );
  let transition: any;
  try {
    transition = evaluateProcessTransition({
      process,
      user,
      permissions: perms,
      movementType,
      patch,
      note,
      updateProcess,
      departments,
      canAct: actorCanAct,
    });
  } catch (error) {
    return Response.json(
      { error: error?.message || 'Movimentação não permitida.' },
      { status: Number(error?.status || 403) },
    );
  }
  if (
    !previous &&
    process.process_type === 'purchase' &&
    ['awaiting_delivery', 'receiving'].includes(process.current_stage) &&
    ['receiving', 'awaiting_attestation'].includes(String(patch?.current_stage || ''))
  ) {
    const expected = await expectedReceivingStage(db, process.id);
    if (patch.current_stage !== expected)
      return Response.json(
        {
          error: expected
            ? `A etapa deve refletir o recebimento registrado (${expected === 'receiving' ? 'recebimento parcial' : 'recebimento total'}).`
            : 'Nenhum recebimento foi registrado no Almoxarifado para esta compra.',
        },
        { status: 409 },
      );
  }

  const isAttestation =
    process.process_type === 'purchase' &&
    process.current_stage === 'awaiting_attestation' &&
    patch?.current_stage === 'finance_payment';
  const journal =
    recovery.journal || (isAttestation ? createAttestationJournal(process, patch, nowIso()) : null);
  if (body.action === 'purchase_attestation') {
    await validateAttestationRequest(db, process, body, previous);
    journal.request_kind = 'purchase_attestation';
  }
  let executionResult = previous?.result || {
    request_hash: fingerprint,
    ...(journal ? { attestation_recovery: journal } : {}),
  };
  const recoveredMovement = journal
    ? await recoverAttestationMovement(db, process, user, commandId, fingerprint, journal, previous)
    : null;
  let purchaseProjection: any = null;
  if (
    process.process_type === 'purchase' &&
    process.current_stage === 'awaiting_attestation' &&
    patch?.current_stage === 'finance_payment'
  ) {
    if (updateProcess !== true)
      return Response.json(
        { error: 'O atesto exige atualização da etapa do processo.' },
        { status: 400 },
      );
    const source = await loadPurchaseProjectionSource(db, process);
    purchaseProjection = await preparePurchaseFinancialObligations(db, process, source);
    const sourceHash = await purchaseProjectionSourceHash(source, process);
    if (previous && journal.source_hash !== sourceHash)
      return Response.json(
        {
          error:
            'As origens da compra mudaram após a tentativa original. Concilie o atesto antes de continuar.',
        },
        { status: 409 },
      );
    journal.source_hash = sourceHash;
  }

  let execution = previous;
  if (!execution)
    execution = await db.CommandExecution.create({
      organization_id: process.organization_id,
      command_id: commandId,
      command_type: 'process_action',
      actor_user_id: user.id,
      actor_name: user.full_name || user.email,
      entity_type: 'process',
      entity_id: process.id,
      status: 'processing',
      created_at: nowIso(),
      result: executionResult,
    });
  else await db.CommandExecution.update(execution.id, { status: 'processing', error_message: '' });

  const now = journal?.occurred_at || nowIso();
  const safePatch: any = {};
  for (const [key, value] of Object.entries(patch || {}))
    if (ALLOWED_PATCH_FIELDS.has(key)) safePatch[key] = value;
  // Correction by the requester may also rewrite subject/description; the previous
  // values stay in the movement snapshot so the history is never overwritten.
  for (const key of transition.extraFields || []) {
    const value = String(patch?.[key] ?? '').trim();
    if (value) safePatch[key] = value.slice(0, key === 'subject' ? 300 : 20000);
  }
  const transitionSnapshot = {
    transition_kind: transition.kind,
    administrative_override: Boolean(transition.administrativeOverride),
    ...(transition.extraFields?.length
      ? {
          previous_subject: process.subject || '',
          previous_description: process.description || '',
        }
      : {}),
  };
  if (updateProcess) safePatch.last_movement_at = now;
  // Longitudinal dossier access: whoever acted and every sector the process passed
  // through keep reading it (Process RLS: participant_*_ids). Computed only here,
  // never accepted from the client patch.
  if (updateProcess) {
    const unique = (values: any[]) => [...new Set(values.filter(Boolean).map(String))];
    safePatch.participant_user_ids = unique([...(process.participant_user_ids || []), user.id]);
    safePatch.participant_department_ids = unique([
      ...(process.participant_department_ids || []),
      process.current_department_id,
      safePatch.current_department_id,
      user.role === 'admin' ? '' : user.department_id,
    ]);
  }
  const before = { ...process };
  const shouldProjectPurchase =
    process.process_type === 'purchase' &&
    process.current_stage === 'awaiting_attestation' &&
    safePatch.current_stage === 'finance_payment';
  let financialProjection: any = null;

  try {
    if (shouldProjectPurchase)
      financialProjection = await projectPurchaseFinancialObligations(
        db,
        user,
        process,
        purchaseProjection,
      );
    if (updateProcess) await db.Process.update(process.id, safePatch);
    const movement =
      recoveredMovement ||
      (await db.ProcessMovement.create({
        organization_id: process.organization_id,
        unit_id: process.unit_id,
        process_id: process.id,
        movement_type: movementType,
        from_stage: process.current_stage || '',
        to_stage: safePatch.current_stage || process.current_stage || '',
        from_department_id: process.current_department_id || '',
        to_department_id: safePatch.current_department_id || process.current_department_id || '',
        user_id: user.id,
        user_name: user.full_name || user.email,
        user_email: user.email || '',
        department_id: user.department_id || '',
        note,
        occurred_at: now,
        snapshot: {
          ...snapshot,
          ...transitionSnapshot,
          status_before: process.status,
          status_after: safePatch.status || process.status,
          ...(journal ? { command_id: commandId, request_hash: fingerprint } : {}),
        },
      }));
    if (journal) {
      executionResult = { ...executionResult, movement_id: movement.id };
      await db.CommandExecution.update(execution.id, { result: executionResult });
    }
    const signature = await appendAudit(db, user, {
      process,
      movement,
      actionType: movementType,
      actionLabel,
      signedAt: now,
      commandId,
      snapshot: {
        ...snapshot,
        ...transitionSnapshot,
        protocol_number: process.protocol_number,
        note,
        from_stage: process.current_stage || '',
        to_stage: safePatch.current_stage || process.current_stage || '',
        from_department_id: process.current_department_id || '',
        to_department_id: safePatch.current_department_id || process.current_department_id || '',
        status_before: process.status,
        status_after: safePatch.status || process.status,
        ...(journal ? { command_id: commandId, request_hash: fingerprint } : {}),
      },
    });
    const result = {
      ...executionResult,
      ok: true,
      request_hash: fingerprint,
      movement,
      signature,
      signedAt: now,
      financial_projection: financialProjection?.projected || [],
    };
    await db.CommandExecution.update(execution.id, {
      status: 'completed',
      result,
      completed_at: nowIso(),
    });
    return Response.json(result);
  } catch (error) {
    // A completed write may have succeeded although its acknowledgement was lost.
    // Do not downgrade the durable receipt or roll back a completed operation.
    if (journal) {
      const saved = await db.CommandExecution.filter({ id: execution.id }, 'id', 2);
      if (
        saved.length === 1 &&
        saved[0].status === 'completed' &&
        saved[0].result?.request_hash === fingerprint
      )
        throw error;
    }
    if (updateProcess && journal) {
      try {
        await rollbackAttestationIfOwned(db, process, journal);
      } catch {
        /* Preserve changed/uncertain state for explicit reconciliation. */
      }
    } else if (updateProcess) {
      const rollback: any = {};
      for (const key of Object.keys(safePatch))
        if (key !== 'last_movement_at') rollback[key] = before[key];
      rollback.last_movement_at = before.last_movement_at;
      try {
        await db.Process.update(process.id, rollback);
      } catch (rollbackError) {
        console.error('rollback process failed', rollbackError);
      }
    }
    await db.CommandExecution.update(execution.id, {
      status: 'failed',
      result: executionResult,
      error_message: error?.message || 'Falha processual',
      completed_at: nowIso(),
    }).catch(() => {});
    throw error;
  }
}
