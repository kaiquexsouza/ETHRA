import { CareError, scope, text, has, createOnce, nowIso } from './common.ts';

export async function receptionRecord(
  db: any,
  entity: string,
  id: string,
  unit: any,
  fields: string[],
) {
  if (!id) throw new CareError('Referência obrigatória para a recepção.', 409);
  const rows = await db[entity].filter({ id, ...scope(unit) }, 'id', 2, 0, [
    ...new Set(['id', 'organization_id', 'unit_id', ...fields]),
  ]);
  const row = rows.length === 1 ? rows[0] : null;
  if (
    !row ||
    row.id !== id ||
    row.unit_id !== unit.id ||
    row.organization_id !== unit.organization_id
  )
    throw new CareError(
      'Referência não localizada de forma única na unidade autorizada. Solicite conciliação.',
      409,
    );
  return row;
}
export const regulationArrivalFields = [
  'patient_id',
  'status',
  'appointment_id',
  'visit_id',
  'attended_at',
];
export function assertRegulationArrival(request: any, appointment: any, visit: any) {
  if (!request) return;
  if (
    request.patient_id !== appointment.patient_id ||
    !['scheduled', 'attended'].includes(request.status) ||
    (request.status === 'attended' && !visit) ||
    (request.appointment_id && request.appointment_id !== appointment.id) ||
    (request.visit_id && request.visit_id !== visit?.id)
  )
    throw new CareError(
      'Origem regulatória não corresponde ao paciente, marcação ou episódio. Solicite conciliação.',
      409,
    );
}
const ticketFields = [
  'queue_id',
  'patient_id',
  'visit_id',
  'appointment_id',
  'command_id',
  'ticket_code',
  'status',
  'issued_at',
  'attendance_reference',
];
export function assertTicketArrival(
  ticket: any,
  unit: any,
  appointment: any,
  visit: any,
  queueId = '',
) {
  if (
    ticket.organization_id !== unit.organization_id ||
    ticket.unit_id !== unit.id ||
    (ticket.patient_id && ticket.patient_id !== appointment.patient_id) ||
    (ticket.appointment_id && ticket.appointment_id !== appointment.id) ||
    (ticket.visit_id && ticket.visit_id !== visit?.id) ||
    (queueId && ticket.queue_id !== queueId)
  )
    throw new CareError(
      'Senha vinculada a outro contexto ou fila. Solicite conciliação antes de recepcionar.',
      409,
    );
}
export async function receptionPreflight(
  db: any,
  access: any,
  unit: any,
  appointment: any,
  visit: any,
  regulation: any,
  body: any,
) {
  if (visit && visit.appointment_id !== appointment.id)
    throw new CareError(
      'Episódio sem origem confirmada nesta marcação. Solicite conciliação.',
      409,
    );
  if (visit && (visit.regulation_request_id || '') !== (appointment.regulation_request_id || ''))
    throw new CareError('Episódio e marcação têm origens regulatórias diferentes.', 409);
  if (visit && (visit.primary_authorization_id || '') !== (appointment.authorization_id || ''))
    throw new CareError('Episódio e marcação têm guias diferentes.', 409);
  assertRegulationArrival(regulation, appointment, visit);
  if (appointment.authorization_id) {
    const guide = await receptionRecord(
      db,
      'CareAuthorization',
      appointment.authorization_id,
      unit,
      ['patient_id', 'status', 'visit_id', 'appointment_id'],
    );
    if (
      guide.patient_id !== appointment.patient_id ||
      (guide.appointment_id && guide.appointment_id !== appointment.id) ||
      (guide.visit_id && guide.visit_id !== visit?.id) ||
      !['pending', 'authorized', ...(visit ? ['used'] : [])].includes(guide.status)
    )
      throw new CareError(
        'Guia incompatível com este comparecimento. Revise a referência sem emitir nova autorização.',
        409,
      );
  }
  const sourceCommand = `arrival:${appointment.id}`;
  const recovered = await db.QueueTicket.filter(
    { ...scope(unit), $or: [{ command_id: sourceCommand }, { appointment_id: appointment.id }] },
    'id',
    2,
    0,
    ['id', 'organization_id', 'unit_id', ...ticketFields],
  );
  if (recovered.length > 1)
    throw new CareError('Há múltiplas senhas para a marcação. Conciliação necessária.', 409);
  const ids = [
    ...new Set(
      [appointment.queue_ticket_id, visit?.queue_ticket_id, recovered[0]?.id].filter(Boolean),
    ),
  ];
  if (ids.length > 1)
    throw new CareError(
      'Marcação, episódio e origem indicam senhas diferentes. Solicite conciliação.',
      409,
    );
  const ticket = ids.length
    ? recovered[0]?.id === ids[0]
      ? recovered[0]
      : await receptionRecord(db, 'QueueTicket', String(ids[0]), unit, ticketFields)
    : null;
  const requestedQueue = text(body.queueId);
  if (ticket) assertTicketArrival(ticket, unit, appointment, visit, requestedQueue);
  const needsBinding = Boolean(
    ticket &&
      (!visit ||
        ticket.visit_id !== visit.id ||
        ticket.patient_id !== appointment.patient_id ||
        ticket.appointment_id !== appointment.id ||
        appointment.queue_ticket_id !== ticket.id ||
        visit.queue_ticket_id !== ticket.id),
  );
  const needsQueueWrite = Boolean(
    requestedQueue || needsBinding || ticket?.command_id === sourceCommand,
  );
  if (needsQueueWrite && !has(access.permissions, 'queue.manage'))
    throw new CareError('Vincular ou emitir senha exige permissão de fila.', 403);
  const queueId = ticket?.queue_id || requestedQueue;
  if (ticket && !queueId)
    throw new CareError('Senha sem fila de origem. Solicite conciliação.', 409);
  const queue = queueId
    ? await receptionRecord(db, 'QueueDefinition', queueId, unit, ['code', 'status'])
    : null;
  if (queue && queue.status !== 'active' && (!ticket || needsBinding || requestedQueue))
    throw new CareError('Fila inativa para esta operação.', 409);
  if (ticket && needsBinding && !['waiting', 'calling', 'in_service'].includes(ticket.status))
    throw new CareError(
      'Senha encerrada ou cancelada não pode receber novo vínculo na recepção.',
      409,
    );
  if (!ticket && queue && visit && visit.status !== 'open')
    throw new CareError(
      'Não é possível emitir nova senha para episódio iniciado ou encerrado.',
      409,
    );
  return { ticket, queue, sourceCommand };
}

export async function completeReceptionQueue(
  db: any,
  access: any,
  unit: any,
  appointment: any,
  visit: any,
  plan: any,
) {
  let { ticket } = plan;
  const { queue, sourceCommand } = plan;
  if (!ticket && queue) {
    // Same daily numbering as queueGateway issue_ticket (CODE-001, CODE-002...), so a ticket
    // issued at reception and one issued at the panel never look like different systems.
    const timeZone = unit.time_zone || 'America/Sao_Paulo';
    const localDay = (value: any) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(value));
    const day = localDay(Date.now());
    const sequence =
      (
        await db.QueueTicket.filter({
          organization_id: unit.organization_id,
          unit_id: unit.id,
          queue_id: queue.id,
        })
      )
        .filter((row: any) => row.issued_at && localDay(row.issued_at) === day)
        .reduce((max: number, row: any) => Math.max(max, Number(row.daily_sequence || 0)), 0) + 1;
    ticket = await createOnce(db, 'QueueTicket', unit, sourceCommand, {
      queue_id: queue.id,
      priority_id: '',
      ticket_code: `${queue.code || 'ATD'}-${String(sequence).padStart(3, '0')}`,
      daily_sequence: sequence,
      attendance_reference: visit.visit_number,
      patient_id: appointment.patient_id,
      appointment_id: appointment.id,
      visit_id: visit.id,
      status: 'waiting',
      issued_at: nowIso(),
      entered_queue_at: nowIso(),
      issued_by_id: access.user.id,
      issued_by_name: access.user.full_name || '',
      last_action_by_id: access.user.id,
    });
  }
  if (ticket) {
    // Revalidate the result of createOnce too; this is not an atomic concurrency guarantee.
    assertTicketArrival(ticket, unit, appointment, visit, queue?.id);
    if (
      ticket.visit_id !== visit.id ||
      ticket.patient_id !== appointment.patient_id ||
      ticket.appointment_id !== appointment.id
    )
      ticket = await db.QueueTicket.update(ticket.id, {
        visit_id: visit.id,
        patient_id: appointment.patient_id,
        appointment_id: appointment.id,
        attendance_reference: ticket.attendance_reference || visit.visit_number,
        last_action_by_id: access.user.id,
        last_action_by_name: access.user.full_name || access.user.email || '',
      });
    if (ticket.command_id === sourceCommand)
      await createOnce(db, 'QueueEvent', unit, `${sourceCommand}:issued`, {
        ticket_id: ticket.id,
        queue_id: ticket.queue_id,
        event_type: 'issued',
        from_status: '',
        to_status: 'waiting',
        actor_user_id: access.user.id,
        actor_name: access.user.full_name || '',
        occurred_at: ticket.issued_at,
      });
    if (appointment.queue_ticket_id !== ticket.id)
      appointment = await db.CareAppointment.update(appointment.id, {
        queue_ticket_id: ticket.id,
        updated_at: nowIso(),
      });
    if (visit.queue_ticket_id !== ticket.id)
      visit = await db.ClinicalVisit.update(visit.id, { queue_ticket_id: ticket.id });
  }
  return { appointment, visit, ticket };
}
