import {
  receptionRecord,
  regulationArrivalFields,
  assertRegulationArrival,
} from './receptionPreflight.ts';
import { CareError, record, scope, createOnce, nowIso } from './common.ts';

export async function linkRegulation(
  db: any,
  access: any,
  unit: any,
  appointment: any,
  visit: any = null,
) {
  if (!appointment.regulation_request_id) return;
  const request = visit
    ? await receptionRecord(
        db,
        'RegulationRequest',
        appointment.regulation_request_id,
        unit,
        regulationArrivalFields,
      )
    : await record(db, 'RegulationRequest', appointment.regulation_request_id, unit);
  if (visit) assertRegulationArrival(request, appointment, visit);
  if (
    request.patient_id !== appointment.patient_id ||
    (request.appointment_id && request.appointment_id !== appointment.id)
  )
    throw new CareError('Origem regulatória já vinculada a outro paciente ou marcação.', 409);
  const status = visit ? 'attended' : 'scheduled';
  if (
    visit &&
    (visit.patient_id !== request.patient_id ||
      visit.unit_id !== unit.id ||
      visit.organization_id !== unit.organization_id ||
      visit.appointment_id !== appointment.id)
  )
    throw new CareError('Comparecimento não corresponde à origem regulatória.', 409);
  if (
    (!visit && !['authorized', 'scheduled'].includes(request.status)) ||
    (visit && !['scheduled', 'attended'].includes(request.status))
  )
    throw new CareError('Origem regulatória mudou de situação; concilie antes de prosseguir.', 409);
  if (request.visit_id && visit && request.visit_id !== visit.id)
    throw new CareError('Regulação já vinculada a outro episódio.', 409);
  const patch: any = {
    status,
    appointment_id: appointment.id,
    scheduled_at: appointment.scheduled_start,
  };
  if (visit) {
    patch.visit_id = visit.id;
    patch.attended_at = request.attended_at || nowIso();
  }
  await db.RegulationRequest.update(request.id, patch);
  await createOnce(db, 'RegulationEvent', unit, `care:${appointment.id}:${status}`, {
    regulation_request_id: request.id,
    event_type: visit ? 'attendance_linked' : 'appointment_linked',
    from_status: request.status,
    to_status: status,
    occurred_at: nowIso(),
    user_id: access.user.id,
    user_name: access.user.full_name || access.user.email || '',
    note: visit
      ? 'Comparecimento vinculado ao episódio existente; sem confirmação de transmissão externa.'
      : 'Horário interno vinculado à solicitação regulatória já autorizada.',
    external_reference: '',
  });
}
