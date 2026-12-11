import { readAll, scopedRecord, unitFor } from './access.ts';
import { appendBillingAudit } from '../billingAudit.ts';
import { BillingError, text, EDITABLE_EVENT_STATUSES, validCompetence } from './policy.ts';

export async function verifyCareAuthorization(db: any, event: any, authorizationId: string) {
  const guide = (
    await db.CareAuthorization.filter({
      id: authorizationId,
      organization_id: event.organization_id,
      unit_id: event.unit_id,
    })
  )[0];
  if (
    !guide ||
    guide.patient_id !== event.patient_id ||
    (guide.visit_id && guide.visit_id !== event.visit_id)
  )
    throw new BillingError('Guia pertence a outro paciente, episódio ou unidade.', 409);
  if (guide.appointment_id) {
    const visit = (
      await db.ClinicalVisit.filter({
        id: event.visit_id,
        organization_id: event.organization_id,
        unit_id: event.unit_id,
        patient_id: event.patient_id,
      })
    )[0];
    if (!visit || visit.appointment_id !== guide.appointment_id)
      throw new BillingError('Guia vinculada a outra marcação.', 409);
  }
  const day = text(event.performed_at).slice(0, 10);
  if (
    guide.status !== 'authorized' ||
    !guide.authorization_number ||
    !guide.evidence_reference ||
    !guide.valid_from ||
    !guide.valid_to ||
    !day ||
    day < guide.valid_from ||
    day > guide.valid_to
  )
    throw new BillingError('Guia sem decisão documentada ou fora da vigência do atendimento.', 409);
  if (guide.procedure_code !== event.procedure_code || guide.payer_type !== event.payer_type)
    throw new BillingError('Código do procedimento ou pagador não corresponde à guia.', 409);
  const instrument = ['BPA_C', 'BPA_I'].includes(event.billing_type) ? 'BPA' : event.billing_type;
  if (guide.instrument !== instrument)
    throw new BillingError('Instrumento de faturamento diferente da guia.', 409);
  const quantity = Number(event.quantity),
    authorized = Number(guide.authorized_quantity);
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(authorized) ||
    authorized <= 0
  )
    throw new BillingError('Quantidade de produção ou autorização inválida.', 409);
  const usage = (
    await readAll(db.CareAuthorizationUsage, {
      organization_id: event.organization_id,
      unit_id: event.unit_id,
      authorization_id: guide.id,
    })
  ).filter((row) => row.status !== 'cancelled' && row.billing_event_id !== event.id);
  const reserved = usage.reduce((sum, row) => sum + Number(row.quantity), 0);
  if (quantity + reserved > authorized)
    throw new BillingError('Quantidade excede o saldo autorizado da guia.', 409);
  return { guide, quantity, available: authorized - reserved };
}
export async function careAuthorizationWorkspace(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId));
  if (!validCompetence(body.competence)) throw new BillingError('Selecione a competência.');
  const query = { organization_id: unit.organization_id, unit_id: unit.id };
  const events = (await readAll(db.BillingEvent, { ...query, competence: body.competence })).filter(
    (row) => !row.batch_id && EDITABLE_EVENT_STATUSES.includes(row.status),
  );
  const guides = await readAll(db.CareAuthorization, query);
  return {
    events: events.map((row) => ({
      id: row.id,
      patient_id: row.patient_id,
      visit_id: row.visit_id,
      procedure_code: row.procedure_code,
      procedure_name: row.procedure_name,
      quantity: row.quantity,
      payer_type: row.payer_type,
      billing_type: row.billing_type,
      care_authorization_id: row.care_authorization_id || '',
    })),
    guides: guides
      .filter((row) => row.status === 'authorized')
      .map((row) => ({
        id: row.id,
        patient_id: row.patient_id,
        visit_id: row.visit_id,
        authorization_number: row.authorization_number,
        procedure_code: row.procedure_code,
        authorized_quantity: row.authorized_quantity,
        valid_from: row.valid_from,
        valid_to: row.valid_to,
      })),
    official_submission: false,
  };
}
export async function bindCareAuthorization(db: any, access: any, body: any) {
  const { record: row, unit } = await scopedRecord(db, 'BillingEvent', text(body.eventId), access);
  if (body.unitId && body.unitId !== unit.id) throw new BillingError('Unidade divergente.', 403);
  if (
    row.batch_id ||
    !EDITABLE_EVENT_STATUSES.includes(row.status) ||
    ['sent_to_finance', 'paid'].includes(row.contract_finance_status)
  )
    throw new BillingError(
      'Produção já vinculada a lote ou obrigação financeira. Reabertura necessária.',
      409,
    );
  if (
    (
      await db.BillingCompetence.filter({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        competence: row.competence,
        status: 'closed',
      })
    ).length
  )
    throw new BillingError('Competência fechada.', 409);
  if (row.care_authorization_id && row.care_authorization_id !== body.authorizationId)
    throw new BillingError(
      'Produção já vinculada a outra guia. Não será substituída silenciosamente.',
      409,
    );
  const { guide, quantity } = await verifyCareAuthorization(db, row, text(body.authorizationId));
  const query = {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    authorization_id: guide.id,
    billing_event_id: row.id,
  };
  const existing = (await db.CareAuthorizationUsage.filter(query))[0];
  if (
    existing &&
    (existing.patient_id !== row.patient_id ||
      existing.visit_id !== row.visit_id ||
      Number(existing.quantity) !== quantity)
  )
    throw new BillingError('Uso anterior divergente. Concilie o vínculo.', 409);
  const usage =
    existing ||
    (await db.CareAuthorizationUsage.create({
      ...query,
      patient_id: row.patient_id,
      visit_id: row.visit_id,
      procedure_code: row.procedure_code,
      quantity,
      status: 'reserved',
      command_id: `billing-guide:${row.id}:${guide.id}`,
      created_by_id: access.user.id,
      created_at: new Date().toISOString(),
    }));
  await db.BillingEvent.update(row.id, {
    care_authorization_id: guide.id,
    authorization_number: guide.authorization_number,
    status: 'validation',
    validation_errors: [
      ...new Set([
        ...(row.validation_errors || []),
        'Guia vinculada: execute a revalidação normal da produção.',
      ]),
    ],
  });
  await db.CareAuthorizationUsage.update(usage.id, { status: 'active' });
  await appendBillingAudit(db, access.user, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    entity_type: 'billing_event',
    entity_id: row.id,
    event_type: 'care_authorization_bound',
    snapshot: {
      new_data: {
        authorization_id: guide.id,
        usage_id: usage.id,
        quantity,
        official_submission: false,
      },
    },
  });
  return {
    ok: true,
    usage_id: usage.id,
    idempotent: Boolean(existing),
    requires_revalidation: true,
    official_submission: false,
  };
}
