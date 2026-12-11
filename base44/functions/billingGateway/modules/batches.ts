import { readAll, scopedRecord, unitFor } from './access.ts';
import { auditBilling, ensureOpen, exactCatalogue, nowIso } from './production.ts';
import {
  BillingError,
  assessEvent,
  bpaConflictIds,
  roundMoney,
  selectBatchCandidates,
  text,
} from './policy.ts';

async function verifyRows(db: any, unit: any, events: any[]) {
  const cache = new Map<string, any>();
  for (const event of events) {
    const key = [
      event.procedure_catalog_id,
      event.procedure_code,
      event.reference_competence,
      event.performed_at,
      event.competence,
    ].join('|');
    if (!cache.has(key)) cache.set(key, await exactCatalogue(db, event));
    if (assessEvent(event, cache.get(key), unit).some((issue) => issue.severity === 'error'))
      throw new BillingError(
        'Há lançamento com pendência na conferência atual. Corrija-o antes de montar/validar o lote.',
        409,
      );
  }
  const peers = await readAll(db.BillingEvent, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    competence: events[0]?.competence,
  });
  const conflicts = bpaConflictIds(peers);
  if (events.some((event) => conflicts.has(event.id)))
    throw new BillingError(
      'O mesmo procedimento aparece em BPA-C e BPA-I nesta competência. Revise a forma de registro.',
      409,
    );
}
async function assemble(db: any, access: any, unit: any, batch: any) {
  const ids = batch.planned_event_ids;
  if (!Array.isArray(ids) || !ids.length)
    throw new BillingError('Lote sem plano de montagem. Revisão necessária.', 409);
  const rows = await readAll(db.BillingEvent, {
    id: { $in: ids },
    organization_id: unit.organization_id,
    unit_id: unit.id,
    competence: batch.competence,
  });
  if (
    rows.length !== ids.length ||
    rows.some(
      (row) =>
        row.payer_type !== batch.payer_type ||
        row.billing_type !== batch.billing_type ||
        (row.batch_id && row.batch_id !== batch.id) ||
        (!row.batch_id && row.status !== 'ready'),
    )
  )
    throw new BillingError(
      'O plano do lote mudou ou contém lançamento vinculado a outro lote. Revisão necessária.',
      409,
    );
  await verifyRows(db, unit, rows);
  try {
    for (const row of rows) {
      const current = (
        await db.BillingEvent.filter({
          id: row.id,
          organization_id: unit.organization_id,
          unit_id: unit.id,
        })
      )[0];
      if (
        !current ||
        (current.batch_id && current.batch_id !== batch.id) ||
        (!current.batch_id && current.status !== 'ready')
      )
        throw new Error('Lançamento alterado durante a montagem.');
      if (current.batch_id !== batch.id)
        await db.BillingEvent.update(row.id, { batch_id: batch.id, status: 'submitted' });
    }
    const attached = await readAll(db.BillingEvent, {
      batch_id: batch.id,
      organization_id: unit.organization_id,
      unit_id: unit.id,
    });
    if (attached.length !== ids.length || attached.some((row) => !ids.includes(row.id)))
      throw new Error('Contagem final divergente.');
    await auditBilling(db, access.user, batch, 'billing_batch', 'billing_batch_assembled', {
      billing_type: batch.billing_type,
      competence: batch.competence,
      event_count: ids.length,
      official_submission: false,
    });
    const patch = {
      status: 'validation',
      assembly_status: 'complete',
      total_events: attached.length,
      gross_value: roundMoney(attached.reduce((sum, row) => sum + Number(row.total_value || 0), 0)),
    };
    await db.BillingBatch.update(batch.id, patch);
    return { batch: { ...batch, ...patch }, events: attached.length, official_submission: false };
  } catch {
    await db.BillingBatch.update(batch.id, { status: 'open', assembly_status: 'partial' }).catch(
      () => {},
    );
    throw new BillingError(
      `Montagem interrompida no lote ${batch.batch_number}. Os vínculos já feitos foram preservados. Use Retomar montagem; não gere cópias.`,
      409,
    );
  }
}
export async function createBatch(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const selection = {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    competence: text(body.competence),
    payer_type: text(body.payer_type),
    billing_type: text(body.billing_type),
  };
  await ensureOpen(db, unit, selection.competence);
  const requestKey = text(body.request_key);
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(requestKey))
    throw new BillingError('Identificador de operação ausente. Atualize a tela e tente novamente.');
  const previous = await db.BillingBatch.filter({ ...selection, request_key: requestKey });
  if (previous.length > 1)
    throw new BillingError('Operação duplicada: revisão manual necessária.', 409);
  if (previous[0]) {
    if (previous[0].assembly_status === 'complete')
      return { batch: previous[0], reused: true, official_submission: false };
    return assemble(db, access, unit, previous[0]);
  }
  const rows = await readAll(db.BillingEvent, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    competence: selection.competence,
  });
  const candidates = selectBatchCandidates(rows, selection);
  if (!candidates.length)
    throw new BillingError('Nenhum evento pronto e sem lote para o instrumento selecionado.');
  if (candidates.length > 100)
    throw new BillingError(
      'O piloto suporta até 100 eventos por montagem. A montagem por filas ainda não está homologada.',
      413,
    );
  await verifyRows(db, unit, candidates);
  const batch = await db.BillingBatch.create({
    ...selection,
    batch_number: `FAT-${selection.competence.replace('-', '')}-${selection.billing_type}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    status: 'open',
    assembly_status: 'pending',
    request_key: requestKey,
    planned_event_ids: candidates.map((e) => e.id),
    total_events: 0,
    gross_value: 0,
    accepted_value: 0,
    denied_value: 0,
    created_by_id: access.user.id,
    created_at: nowIso(),
    notes: text(body.notes) || 'Lote interno de preparação; não é remessa oficial.',
  });
  return assemble(db, access, unit, batch);
}
export async function resumeBatch(db: any, access: any, body: any) {
  const { record: batch, unit } = await scopedRecord(
    db,
    'BillingBatch',
    text(body.batchId),
    access,
  );
  await ensureOpen(db, unit, batch.competence);
  if (batch.assembly_status === 'complete') return { batch, reused: true };
  if (!['open', 'validation'].includes(batch.status))
    throw new BillingError('Lote não pode ser remontado neste estado.', 409);
  return assemble(db, access, unit, batch);
}
export async function validateBatch(db: any, access: any, body: any) {
  const { record: batch, unit } = await scopedRecord(
    db,
    'BillingBatch',
    text(body.batchId),
    access,
  );
  await ensureOpen(db, unit, batch.competence);
  if (body.status !== 'ready')
    throw new BillingError(
      'Envio/processamento oficial está bloqueado até homologação do adaptador.',
      409,
    );
  if (!['validation', 'ready'].includes(batch.status) || batch.assembly_status !== 'complete')
    throw new BillingError(
      'Lote legado ou incompleto: finalize a montagem e a conferência antes de validar.',
      409,
    );
  const rows = await readAll(db.BillingEvent, {
    batch_id: batch.id,
    organization_id: unit.organization_id,
    unit_id: unit.id,
  });
  if (
    !rows.length ||
    rows.length !== batch.total_events ||
    rows.some(
      (e) =>
        e.billing_type !== batch.billing_type ||
        e.competence !== batch.competence ||
        e.payer_type !== batch.payer_type,
    )
  )
    throw new BillingError('Lote inconsistente: há mistura de escopo ou contagem divergente.', 409);
  await verifyRows(db, unit, rows);
  await auditBilling(db, access.user, batch, 'billing_batch', 'billing_batch_checked', {
    status: 'ready',
    official_submission: false,
  });
  await db.BillingBatch.update(batch.id, { status: 'ready' });
  return { batch: { ...batch, status: 'ready' }, official_submission: false };
}
