import {
  CareError,
  text,
  nowIso,
  scope,
  readAll,
  record,
  patientFor,
  visitFor,
  positive,
  choose,
  requireReason,
  createOnce,
  event,
} from './common.ts';
import { validateReference } from './scheduling.ts';

function date(value: any) {
  const result = text(value);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    Number.isNaN(Date.parse(`${result}T00:00:00Z`)) ||
    new Date(`${result}T00:00:00Z`).toISOString().slice(0, 10) !== result
  )
    throw new CareError('Informe datas válidas para a vigência da autorização.');
  return result;
}
export async function guideUsage(db: any, unit: any, guideId: string) {
  const usages = (
    await readAll(db.CareAuthorizationUsage, { ...scope(unit), authorization_id: guideId })
  ).filter((row) => row.status !== 'cancelled');
  return usages.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
}
export async function handleGuides(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_authorization') {
    const patient = await patientFor(db, text(body.patientId), unit);
    const appointment = await validateReference(
      db,
      'CareAppointment',
      text(body.appointmentId),
      patient.id,
      unit,
    );
    const visit = body.visitId ? await visitFor(db, text(body.visitId), patient.id, unit) : null;
    if (visit && appointment?.visit_id && appointment.visit_id !== visit.id)
      throw new CareError('Guia, marcação e episódio não correspondem.', 409);
    const regulation = await validateReference(
      db,
      'RegulationRequest',
      text(body.regulationRequestId),
      patient.id,
      unit,
    );
    if (body.status && body.status !== 'pending')
      throw new CareError(
        'Uma nova guia começa pendente. Registre a decisão recebida em uma ação própria.',
      );
    const row = await createOnce(db, 'CareAuthorization', unit, command, {
      patient_id: patient.id,
      visit_id: visit?.id || '',
      appointment_id: appointment?.id || '',
      regulation_request_id: regulation?.id || '',
      authorization_type: choose(
        body.authorizationType || 'procedure',
        ['consultation', 'exam', 'procedure', 'surgery', 'admission', 'other'],
        'Tipo de guia',
      ),
      procedure_code: requireReason(body.procedureCode),
      procedure_name: requireReason(body.procedureName),
      requested_quantity: positive(body.requestedQuantity, 'Quantidade solicitada'),
      authorized_quantity: 0,
      payer_type: choose(
        body.payerType || 'SUS',
        ['SUS', 'private_insurance', 'self_pay', 'other'],
        'Pagador',
      ),
      payer_name: text(body.payerName),
      instrument: choose(
        body.instrument || 'other',
        ['BPA', 'APAC', 'AIH', 'TISS', 'other'],
        'Instrumento',
      ),
      status: 'pending',
      authorization_number: '',
      evidence_reference: '',
      requested_at: nowIso(),
      created_by_id: access.user.id,
      created_by_name: access.user.full_name || '',
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    await event(db, access, unit, 'CareAuthorization', row, 'authorization_requested', command);
    return { authorization: row };
  }
  if (body.action === 'set_authorization_status') {
    const row = await record(db, 'CareAuthorization', text(body.authorizationId), unit);
    await patientFor(db, row.patient_id, unit);
    if (row.visit_id) await visitFor(db, row.visit_id, row.patient_id, unit);
    const next = choose(body.status, ['authorized', 'denied', 'cancelled'], 'Decisão recebida');
    const permitted: any = {
      pending: ['authorized', 'denied', 'cancelled'],
      authorized: ['cancelled'],
      denied: [],
      cancelled: [],
      expired: [],
      used: [],
    };
    if (!(permitted[row.status] || []).includes(next))
      throw new CareError(
        'A guia não permite essa transição. Crie uma nova solicitação para outra decisão.',
        409,
      );
    if (await guideUsage(db, unit, row.id))
      throw new CareError(
        'A guia já possui quantidades vinculadas ao faturamento. Concilie o uso antes de cancelar.',
        409,
      );
    const note = requireReason(body.decisionNote),
      evidence = requireReason(body.evidenceReference);
    const patch: any = {
      status: next,
      decision_note: note,
      evidence_reference: evidence,
      updated_at: nowIso(),
    };
    if (next === 'authorized') {
      patch.authorization_number = requireReason(body.authorizationNumber);
      patch.authorized_quantity = positive(body.authorizedQuantity, 'Quantidade autorizada');
      patch.valid_from = date(body.validFrom);
      patch.valid_to = date(body.validTo);
      if (patch.valid_from > patch.valid_to)
        throw new CareError('Término da autorização anterior ao início.');
      patch.authorized_at = nowIso();
    }
    const updated = await db.CareAuthorization.update(row.id, patch);
    await event(
      db,
      access,
      unit,
      'CareAuthorization',
      updated,
      'authorization_decision_recorded',
      command,
      row.status,
      'Registro humano de decisão documentada; sem consulta ou autorização externa pelo ETHRA.',
    );
    return { authorization: updated };
  }
  throw new CareError('Operação de guia não implementada.');
}
