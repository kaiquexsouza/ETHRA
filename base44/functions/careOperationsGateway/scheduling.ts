import {
  CareError,
  text,
  nowIso,
  scope,
  readAll,
  record,
  patientFor,
  timeRange,
  overlaps,
  positive,
  choose,
  requireReason,
  engagementFor,
  createOnce,
  event,
  has,
} from './common.ts';

import {
  receptionRecord,
  regulationArrivalFields,
  receptionPreflight,
  completeReceptionQueue,
} from './receptionPreflight.ts';
import { receptionResult } from './receptionResult.ts';
import { validateReceptionResponsible } from './receptionAccess.ts';
import { linkRegulation } from './regulationLink.ts';

export const APPOINTMENT_TRANSITIONS: any = {
  scheduled: ['confirmed', 'cancelled', 'no_show'],
  confirmed: ['cancelled', 'no_show'],
  arrived: [],
  in_service: [],
  completed: [],
  no_show: [],
  cancelled: [],
};
export async function availableResource(db: any, unit: any, id: string) {
  const resource = await record(db, 'CareResource', id, unit);
  if (resource.status !== 'active') throw new CareError('Recurso bloqueado ou inativo.', 409);
  if (resource.hospital_asset_id) await availableAsset(db, unit, resource.hospital_asset_id);
  return resource;
}
export async function availableAsset(db: any, unit: any, id: string) {
  const asset = await record(db, 'HospitalAsset', id, unit);
  const orders = await readAll(db.MaintenanceWorkOrder, { ...scope(unit), asset_id: id });
  if (
    asset.status !== 'active' ||
    orders.some(
      (order) =>
        !['completed', 'cancelled'].includes(order.status) &&
        (order.blocks_use === true ||
          (order.blocks_use == null &&
            ['corrective', 'calibration'].includes(order.maintenance_type))),
    )
  )
    throw new CareError('Equipamento indisponível ou com manutenção impeditiva em aberto.', 409);
  return asset;
}
export async function validateReference(
  db: any,
  entity: string,
  id: string,
  patientId: string,
  unit: any,
) {
  if (!id) return null;
  const row = await record(db, entity, id, unit);
  if (row.patient_id !== patientId)
    throw new CareError('Referência vinculada a outro paciente.', 409);
  return row;
}
export async function handleScheduling(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_resource') {
    const code = requireReason(body.code).toUpperCase(),
      name = requireReason(body.name);
    const type = choose(
      body.resourceType,
      ['consultation_room', 'operating_room', 'exam_room', 'equipment', 'other'],
      'Tipo de recurso',
    );
    if (body.assetId) await record(db, 'HospitalAsset', text(body.assetId), unit);
    const duplicates = await readAll(db.CareResource, { ...scope(unit), code });
    if (duplicates.some((row) => row.command_id !== command))
      throw new CareError('Código de recurso já cadastrado.', 409);
    const resource = await createOnce(db, 'CareResource', unit, command, {
      code,
      name,
      resource_type: type,
      hospital_asset_id: text(body.assetId),
      status: 'active',
      created_at: nowIso(),
      created_by_id: access.user.id,
    });
    await event(db, access, unit, 'CareResource', resource, 'resource_created', command);
    return { resource };
  }
  if (body.action === 'set_resource_status') {
    const resource = await record(db, 'CareResource', text(body.resourceId), unit);
    const status = choose(body.status, ['active', 'blocked', 'inactive'], 'Situação');
    const reason = requireReason(body.reason);
    const updated = await db.CareResource.update(resource.id, { status, reason });
    await event(
      db,
      access,
      unit,
      'CareResource',
      updated,
      'resource_status_changed',
      command,
      resource.status,
      reason,
    );
    return { resource: updated };
  }
  if (body.action === 'create_slot') {
    const resource = await availableResource(db, unit, text(body.resourceId));
    const range = timeRange(body.startsAt, body.endsAt);
    const capacity = positive(body.capacity, 'Capacidade', true);
    const status = choose(body.status || 'open', ['open', 'blocked'], 'Situação da oferta');
    const reason = status === 'blocked' ? requireReason(body.reason) : text(body.reason);
    if (body.engagementId) await engagementFor(db, unit, text(body.engagementId), range.start);
    const slots = await readAll(db.CareScheduleSlot, scope(unit));
    if (
      slots.some(
        (row) =>
          row.command_id !== command &&
          row.status !== 'cancelled' &&
          (row.resource_id === resource.id ||
            (body.engagementId && row.professional_engagement_id === body.engagementId)) &&
          overlaps(range.start, range.end, row.starts_at, row.ends_at),
      )
    )
      throw new CareError('Conflito de oferta ou bloqueio para este recurso/profissional.', 409);
    const slot = await createOnce(db, 'CareScheduleSlot', unit, command, {
      resource_id: resource.id,
      professional_engagement_id: text(body.engagementId),
      starts_at: range.start,
      ends_at: range.end,
      capacity,
      status,
      reason,
      created_at: nowIso(),
      created_by_id: access.user.id,
    });
    await event(
      db,
      access,
      unit,
      'CareScheduleSlot',
      slot,
      'schedule_offer_created',
      command,
      '',
      reason,
    );
    return { slot };
  }
  if (body.action === 'set_slot_status') {
    const slot = await record(db, 'CareScheduleSlot', text(body.slotId), unit);
    const status = choose(body.status, ['open', 'blocked', 'cancelled'], 'Situação da oferta'),
      reason = requireReason(body.reason);
    if (status === 'cancelled') {
      const appointments = await readAll(db.CareAppointment, {
        ...scope(unit),
        schedule_slot_id: slot.id,
      });
      if (appointments.some((row) => !['cancelled', 'no_show', 'completed'].includes(row.status)))
        throw new CareError(
          'A oferta possui marcações ativas. Reagende ou cancele cada marcação antes de encerrar a oferta.',
          409,
        );
    }
    if (status === 'open') await availableResource(db, unit, slot.resource_id);
    const updated = await db.CareScheduleSlot.update(slot.id, { status, reason });
    await event(
      db,
      access,
      unit,
      'CareScheduleSlot',
      updated,
      'schedule_offer_status_changed',
      command,
      slot.status,
      reason,
    );
    return { slot: updated };
  }
  if (body.action === 'create_appointment') {
    const previous = (await db.CareAppointment.filter({ ...scope(unit), command_id: command }))[0];
    if (previous) {
      await linkRegulation(db, access, unit, previous);
      await event(db, access, unit, 'CareAppointment', previous, 'appointment_created', command);
      return { appointment: previous };
    }
    const patient = await patientFor(db, text(body.patientId), unit);
    const slot = await record(db, 'CareScheduleSlot', text(body.slotId), unit);
    if (slot.status !== 'open') throw new CareError('Oferta bloqueada ou encerrada.', 409);
    await availableResource(db, unit, slot.resource_id);
    const range = timeRange(slot.starts_at, slot.ends_at);
    const type = choose(
      body.appointmentType || 'consultation',
      ['consultation', 'exam', 'procedure', 'surgery', 'other'],
      'Tipo de marcação',
    );
    const regulation = await validateReference(
      db,
      'RegulationRequest',
      text(body.regulationRequestId),
      patient.id,
      unit,
    );
    if (regulation && !['authorized', 'scheduled'].includes(regulation.status))
      throw new CareError('Solicitação regulatória ainda não está autorizada/agendada.', 409);
    if (
      regulation &&
      (regulation.appointment_id ||
        (
          await readAll(db.CareAppointment, {
            ...scope(unit),
            regulation_request_id: regulation.id,
          })
        ).length)
    )
      throw new CareError(
        'Origem regulatória já possui marcação. Revise o vínculo antes de remarcar.',
        409,
      );
    const authorization = await validateReference(
      db,
      'CareAuthorization',
      text(body.authorizationId),
      patient.id,
      unit,
    );
    if (authorization && ['denied', 'cancelled', 'expired', 'used'].includes(authorization.status))
      throw new CareError('Guia incompatível com novo agendamento.', 409);
    const appointments = (await readAll(db.CareAppointment, scope(unit))).filter(
      (row) => !['cancelled', 'no_show', 'completed'].includes(row.status),
    );
    const inSlot = appointments.filter((row) => row.schedule_slot_id === slot.id);
    const fitIn = Boolean(body.fitIn);
    if (fitIn && !has(access.permissions, 'scheduling.override'))
      throw new CareError('Encaixe exige permissão específica.', 403);
    const fitInReason = fitIn ? requireReason(body.fitInReason) : '';
    if (inSlot.length >= slot.capacity && !fitIn)
      throw new CareError(
        'Cota da oferta preenchida. Encaixe exige autorização e justificativa explícitas.',
        409,
      );
    if (
      appointments.some(
        (row) =>
          row.patient_id === patient.id &&
          overlaps(
            range.start,
            range.end,
            row.scheduled_start,
            row.scheduled_end || row.scheduled_start,
          ),
      )
    )
      throw new CareError('Paciente já possui marcação no mesmo horário.', 409);
    const engagement = slot.professional_engagement_id
      ? await engagementFor(db, unit, slot.professional_engagement_id, range.start)
      : null;
    const appointment = await createOnce(db, 'CareAppointment', unit, command, {
      patient_id: patient.id,
      appointment_number: `AGD-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      appointment_type: type,
      specialty: text(body.specialty) || regulation?.specialty || '',
      procedure_code: text(body.procedureCode) || regulation?.procedure_code || '',
      procedure_name: requireReason(body.procedureName),
      scheduled_start: range.start,
      scheduled_end: range.end,
      resource_id: slot.resource_id,
      schedule_slot_id: slot.id,
      health_professional_id: engagement?.professional.id || '',
      professional_engagement_id: engagement?.engagement.id || '',
      regulation_request_id: regulation?.id || '',
      authorization_id: authorization?.id || '',
      source: regulation ? 'regulation' : 'manual',
      status: 'scheduled',
      fit_in: fitIn,
      fit_in_reason: fitInReason,
      created_by_id: access.user.id,
      created_by_name: access.user.full_name || access.user.email || '',
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    await linkRegulation(db, access, unit, appointment);
    await event(
      db,
      access,
      unit,
      'CareAppointment',
      appointment,
      'appointment_created',
      command,
      '',
      fitInReason,
    );
    return { appointment };
  }
  if (body.action === 'set_appointment_status') {
    const row = await record(db, 'CareAppointment', text(body.appointmentId), unit);
    const next = text(body.status);
    if (!(APPOINTMENT_TRANSITIONS[row.status] || []).includes(next))
      throw new CareError(
        'Transição não permitida. A recepção abre o episódio; a conclusão clínica permanece no PEP.',
        409,
      );
    if (row.visit_id)
      throw new CareError(
        'Existe episódio vinculado. Não cancele a marcação para encerrar o atendimento clínico.',
        409,
      );
    const reason = ['cancelled', 'no_show'].includes(next)
      ? requireReason(body.reason)
      : text(body.reason);
    const updated = await db.CareAppointment.update(row.id, {
      status: next,
      cancellation_reason: reason,
      updated_at: nowIso(),
    });
    await event(
      db,
      access,
      unit,
      'CareAppointment',
      updated,
      'appointment_status_changed',
      command,
      row.status,
      reason,
    );
    return { appointment: updated };
  }
  if (body.action === 'check_in') return checkIn(db, access, unit, body);
  throw new CareError('Operação de agenda não implementada.');
}

async function checkIn(db: any, access: any, unit: any, body: any) {
  if (body.identityConfirmed !== true)
    throw new CareError('Confirme a identidade do paciente antes da recepção.');
  let appointment = await receptionRecord(db, 'CareAppointment', text(body.appointmentId), unit, [
    'patient_id',
    'appointment_number',
    'appointment_type',
    'scheduled_start',
    'scheduled_end',
    'status',
    'visit_id',
    'queue_ticket_id',
    'regulation_request_id',
    'authorization_id',
    'professional_engagement_id',
    'checked_in_at',
    'updated_at',
  ]);
  if (
    !['scheduled', 'confirmed', 'arrived', 'in_service', 'completed'].includes(appointment.status)
  )
    throw new CareError('Marcação cancelada ou sem comparecimento não pode ser recepcionada.', 409);
  const patient = await receptionRecord(db, 'Patient', appointment.patient_id, unit, [
    'status',
    'deceased',
  ]);
  if (patient.status !== 'active' || patient.deceased)
    throw new CareError('Paciente não está ativo para esta operação.', 409);
  const regulation = appointment.regulation_request_id
    ? await receptionRecord(
        db,
        'RegulationRequest',
        appointment.regulation_request_id,
        unit,
        regulationArrivalFields,
      )
    : null;
  const visitFields = [
    'id',
    'organization_id',
    'unit_id',
    'patient_id',
    'visit_number',
    'status',
    'appointment_id',
    'queue_ticket_id',
    'regulation_request_id',
    'primary_authorization_id',
  ];
  const existingVisits = await db.ClinicalVisit.filter(
    {
      ...scope(unit),
      appointment_id: appointment.id,
    },
    'id',
    2,
    0,
    visitFields,
  );
  if (existingVisits.length > 1)
    throw new CareError('Há mais de um episódio para a marcação. Requer conciliação.', 409);
  let visit = existingVisits[0] || null;
  if (appointment.visit_id) {
    const pointed = await db.ClinicalVisit.filter(
      { id: appointment.visit_id, ...scope(unit) },
      'id',
      2,
      0,
      visitFields,
    );
    if (pointed.length !== 1)
      throw new CareError(
        'Episódio vinculado não localizado na unidade. Solicite conciliação.',
        409,
      );
    if (visit && visit.id !== pointed[0].id)
      throw new CareError(
        'A marcação e o vínculo de origem indicam episódios diferentes. Solicite conciliação.',
        409,
      );
    visit = pointed[0];
  }
  if (visit && (visit.organization_id !== unit.organization_id || visit.unit_id !== unit.id))
    throw new CareError('Episódio fora da unidade autorizada.', 403);
  if (!visit && !['scheduled', 'confirmed'].includes(appointment.status))
    throw new CareError(
      'Marcação já recepcionada ou concluída sem episódio conciliado. Não será criado outro atendimento.',
      409,
    );
  if (visit && !['open', 'in_progress', 'completed'].includes(visit.status))
    throw new CareError(
      'Situação do episódio não permite conciliação automática na recepção.',
      409,
    );
  if (visit && visit.patient_id !== patient.id)
    throw new CareError('Episódio existente pertence a outro paciente.', 409);
  if (visit?.appointment_id && visit.appointment_id !== appointment.id)
    throw new CareError('Episódio pertence a outra marcação.', 409);
  const already = Boolean(visit);
  const queuePlan = await receptionPreflight(
    db,
    access,
    unit,
    appointment,
    visit,
    regulation,
    body,
  );
  let provider: any = null;
  if (!visit && appointment.professional_engagement_id)
    provider = await engagementFor(db, unit, appointment.professional_engagement_id, nowIso());
  const responsibleId = provider?.professional.user_id || '';
  await validateReceptionResponsible(db, unit, responsibleId);
  if (!visit)
    visit = await db.ClinicalVisit.create({
      ...scope(unit),
      patient_id: patient.id,
      // Same format as clinicalGateway visits (ATD-YYYY-XXXXXXXXXX).
      visit_number: `ATD-${new Date().getUTCFullYear()}-${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
      visit_type:
        appointment.appointment_type === 'consultation'
          ? 'outpatient'
          : appointment.appointment_type,
      status: 'open',
      started_at: nowIso(),
      responsible_user_id: responsibleId,
      care_team_user_ids: responsibleId ? [responsibleId] : [],
      professional_engagement_id: provider?.engagement.id || '',
      health_professional_id: provider?.professional.id || '',
      reason: 'Atendimento vinculado à agenda',
      regulation_request_id: appointment.regulation_request_id || '',
      appointment_id: appointment.id,
      queue_ticket_id: '',
      bed_occupancy_id: '',
      primary_authorization_id: appointment.authorization_id || '',
      created_by_id: access.user.id,
      created_at: nowIso(),
    });
  if (appointment.visit_id !== visit.id)
    appointment = await db.CareAppointment.update(appointment.id, {
      visit_id: visit.id,
      status:
        visit.status === 'open'
          ? 'arrived'
          : visit.status === 'in_progress'
            ? 'in_service'
            : 'completed',
      checked_in_at: appointment.checked_in_at || nowIso(),
      updated_at: nowIso(),
    });
  const queueResult = await completeReceptionQueue(db, access, unit, appointment, visit, queuePlan);
  appointment = queueResult.appointment;
  visit = queueResult.visit;
  const ticket = queueResult.ticket;
  await linkRegulation(db, access, unit, appointment, visit);
  await event(
    db,
    access,
    unit,
    'ClinicalVisit',
    visit,
    'appointment_checked_in',
    `arrival:${appointment.id}`,
  );
  await event(
    db,
    access,
    unit,
    'CareAppointment',
    appointment,
    'appointment_checked_in',
    `arrival:${appointment.id}`,
  );
  return receptionResult({ appointment, visit, ticket, idempotent: already });
}
