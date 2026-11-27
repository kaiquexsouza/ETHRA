import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();
// Calendar day in the unit time zone: a UTC day would restart ticket numbers at 21:00 in Brasília.
const localDay = (value: any, timeZone = '') =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));

const TRANSITIONS = Object.freeze({
  waiting: ['calling', 'cancelled'],
  calling: ['in_service', 'no_response', 'waiting', 'cancelled'],
  in_service: ['completed', 'cancelled'],
  no_response: ['waiting', 'cancelled'],
  completed: [],
  cancelled: [],
});

async function permissionsFor(db, user) {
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

const has = (permissions, code) => permissions.includes('*') || permissions.includes(code);

async function allowedUnitIds(db, user) {
  if (user.role === 'admin') return null;
  const rows = await db.UserUnit.filter({ user_id: user.id, status: 'active' });
  return new Set(rows.map((row) => row.unit_id));
}

async function scopedUnit(db, user, unitId, write = false) {
  if (!unitId)
    throw Object.assign(new Error('Selecione a unidade do Painel de Senhas.'), {
      status: 400,
    });

  const unit = (await db.Unit.filter({ id: unitId, status: 'active' }))[0];
  if (!unit) throw Object.assign(new Error('Unidade não localizada.'), { status: 404 });

  const permissions = await permissionsFor(db, user);
  const authorized =
    user.role === 'admin' ||
    has(permissions, 'queue.manage') ||
    (!write && (has(permissions, 'queue.view') || has(permissions, 'screen.queues')));

  if (!authorized)
    throw Object.assign(new Error('Seu perfil não possui acesso ao Painel de Senhas.'), {
      status: 403,
    });

  if (user.role !== 'admin') {
    if (user.organization_id && unit.organization_id !== user.organization_id)
      throw Object.assign(new Error('Unidade fora da sua organização.'), {
        status: 403,
      });

    const allowed = await allowedUnitIds(db, user);
    if (allowed && !allowed.has(unit.id))
      throw Object.assign(new Error('Seu usuário não possui acesso a esta unidade.'), {
        status: 403,
      });
  }

  return { unit, permissions };
}

function waitingMinutes(ticket) {
  const startedAt = ticket.entered_queue_at || ticket.issued_at;
  if (!startedAt) return 0;
  const terminal = ['completed', 'cancelled'].includes(ticket.status);
  const endedAt = terminal && ticket.completed_at ? Date.parse(ticket.completed_at) : Date.now();
  return Math.max(0, Math.floor((endedAt - Date.parse(startedAt)) / 60000));
}

async function createEvent(
  db,
  ticket,
  user,
  commandId,
  eventType,
  fromStatus,
  toStatus,
  body = {},
) {
  return db.QueueEvent.create({
    organization_id: ticket.organization_id,
    unit_id: ticket.unit_id,
    ticket_id: ticket.id,
    command_id: commandId || '',
    queue_id: ticket.queue_id,
    event_type: eventType,
    from_status: fromStatus || '',
    to_status: toStatus || '',
    from_queue_id: String(body.fromQueueId || ''),
    to_queue_id: String(body.toQueueId || ticket.queue_id || ''),
    service_point: String(body.servicePoint || ticket.service_point || ''),
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    occurred_at: nowIso(),
    notes: String(body.notes || '').trim(),
  });
}

async function workspace(db, user, body) {
  const { unit, permissions } = await scopedUnit(db, user, String(body.unitId || ''), false);

  const [queues, priorities, tickets, events] = await Promise.all([
    db.QueueDefinition.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.QueuePriority.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.QueueTicket.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.QueueEvent.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
  ]);

  const queueMap = new Map(queues.map((row) => [row.id, row]));
  const priorityMap = new Map(priorities.map((row) => [row.id, row]));
  const eventsByTicket = new Map();

  for (const event of events) {
    const rows = eventsByTicket.get(event.ticket_id) || [];
    rows.push(event);
    eventsByTicket.set(event.ticket_id, rows);
  }

  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  let rows = tickets
    .filter((row) => !row.issued_at || Date.parse(row.issued_at) >= cutoff)
    .map((row) => ({
      ...row,
      queue: queueMap.get(row.queue_id) || null,
      priority: priorityMap.get(row.priority_id) || null,
      wait_minutes: waitingMinutes(row),
      available_transitions: TRANSITIONS[row.status] || [],
      events: (eventsByTicket.get(row.id) || []).sort((a, b) =>
        String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')),
      ),
    }));

  if (body.queueId) rows = rows.filter((row) => row.queue_id === body.queueId);
  if (body.priorityId) rows = rows.filter((row) => row.priority_id === body.priorityId);
  if (body.status) rows = rows.filter((row) => row.status === body.status);
  if (body.query) {
    const query = String(body.query).toLocaleLowerCase('pt-BR');
    rows = rows.filter((row) =>
      [
        row.ticket_code,
        row.attendance_reference,
        row.service_point,
        row.queue?.name,
        row.priority?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(query),
    );
  }

  rows.sort((a, b) => {
    const weightA = Number(a.priority?.weight || 100);
    const weightB = Number(b.priority?.weight || 100);
    if (weightA !== weightB) return weightA - weightB;
    return String(a.entered_queue_at || a.issued_at || '').localeCompare(
      String(b.entered_queue_at || b.issued_at || ''),
    );
  });

  const activeStatuses = new Set(['waiting', 'calling', 'in_service']);
  return {
    unit: { id: unit.id, code: unit.code, name: unit.name },
    queues: queues.filter((row) => row.status === 'active'),
    priorities: priorities
      .filter((row) => row.status === 'active')
      .sort((a, b) => Number(a.weight || 100) - Number(b.weight || 100)),
    tickets: rows,
    summary: {
      total_48h: rows.length,
      active: rows.filter((row) => activeStatuses.has(row.status)).length,
      waiting: rows.filter((row) => row.status === 'waiting').length,
      calling: rows.filter((row) => row.status === 'calling').length,
      in_service: rows.filter((row) => row.status === 'in_service').length,
      over_target: rows.filter(
        (row) =>
          activeStatuses.has(row.status) &&
          Number(row.priority?.target_wait_minutes || 0) > 0 &&
          row.wait_minutes > Number(row.priority.target_wait_minutes),
      ).length,
    },
    can_manage: user.role === 'admin' || has(permissions, 'queue.manage'),
    public_panel: {
      enabled: false,
      status: 'not_implemented',
    },
  };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user?.id) return Response.json({ error: 'Sessão necessária.' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Utilize POST.' }, { status: 405 });

    const body = await req.json();
    const action = String(body?.action || '');
    const db = base44.asServiceRole.entities;

    if (action === 'workspace') return Response.json(await workspace(db, user, body));

    if (action === 'create_queue') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''), true);

      const code = String(body.code || '')
        .trim()
        .toUpperCase();
      const name = String(body.name || '').trim();
      if (!code || !name)
        return Response.json({ error: 'Informe código e nome da fila.' }, { status: 400 });

      const duplicate = await db.QueueDefinition.filter({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        code,
      });
      if (duplicate.length)
        return Response.json({ error: 'Já existe uma fila com este código.' }, { status: 409 });

      const row = await db.QueueDefinition.create({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        department_id: String(body.departmentId || ''),
        code,
        name,
        description: String(body.description || '').trim(),
        service_point_label: String(body.servicePointLabel || '').trim(),
        status: 'active',
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: nowIso(),
      });

      return Response.json({ ok: true, queue: row });
    }

    if (action === 'create_priority') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''), true);

      const code = String(body.code || '')
        .trim()
        .toUpperCase();
      const name = String(body.name || '').trim();
      if (!code || !name)
        return Response.json({ error: 'Informe código e nome da prioridade.' }, { status: 400 });

      const duplicate = await db.QueuePriority.filter({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        code,
      });
      if (duplicate.length)
        return Response.json(
          { error: 'Já existe uma prioridade com este código.' },
          { status: 409 },
        );

      const row = await db.QueuePriority.create({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        code,
        name,
        weight: Math.max(1, Number(body.weight || 100)),
        target_wait_minutes: Math.max(0, Number(body.targetWaitMinutes || 0)),
        public_label: String(body.publicLabel || name).trim(),
        status: 'active',
      });

      return Response.json({ ok: true, priority: row });
    }

    if (action === 'issue_ticket') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''), true);
      const commandId = String(body.commandId || '').trim();
      if (!commandId)
        return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });

      const existing = (
        await db.QueueTicket.filter({
          organization_id: unit.organization_id,
          command_id: commandId,
        })
      )[0];
      if (existing) return Response.json({ ok: true, ticket: existing, idempotent: true });

      const queue = (
        await db.QueueDefinition.filter({
          id: body.queueId,
          status: 'active',
        })
      )[0];
      if (!queue || queue.unit_id !== unit.id)
        return Response.json({ error: 'Fila inválida para esta unidade.' }, { status: 400 });

      const priority = body.priorityId
        ? (
            await db.QueuePriority.filter({
              id: body.priorityId,
              status: 'active',
            })
          )[0]
        : null;
      if (priority && priority.unit_id !== unit.id)
        return Response.json({ error: 'Prioridade inválida para esta unidade.' }, { status: 400 });

      let appointment: any = null;
      let patientId = String(body.patientId || '').trim();
      let visitId = String(body.visitId || '').trim();
      const appointmentId = String(body.appointmentId || '').trim();

      if (appointmentId) {
        appointment = (
          await db.CareAppointment.filter({
            id: appointmentId,
            organization_id: unit.organization_id,
            unit_id: unit.id,
          })
        )[0];
        if (!appointment)
          return Response.json(
            { error: 'Agendamento não localizado nesta unidade.' },
            { status: 404 },
          );
        if (patientId && appointment.patient_id !== patientId)
          return Response.json(
            { error: 'Paciente informado não corresponde ao agendamento.' },
            { status: 409 },
          );
        patientId = appointment.patient_id || patientId;
        if (visitId && appointment.visit_id && appointment.visit_id !== visitId)
          return Response.json(
            { error: 'Episódio informado não corresponde ao agendamento.' },
            { status: 409 },
          );
        visitId = appointment.visit_id || visitId;

        if (appointment.queue_ticket_id) {
          const linked = (await db.QueueTicket.filter({ id: appointment.queue_ticket_id }))[0];
          if (
            linked &&
            linked.organization_id === unit.organization_id &&
            linked.unit_id === unit.id &&
            linked.patient_id === patientId
          )
            return Response.json({ ok: true, ticket: linked, idempotent: true, linked: true });
          return Response.json(
            {
              error:
                'Agendamento já possui vínculo de fila inconsistente. Concilie antes de emitir nova senha.',
            },
            { status: 409 },
          );
        }
      }

      if (visitId) {
        const visit = (
          await db.ClinicalVisit.filter({
            id: visitId,
            organization_id: unit.organization_id,
            unit_id: unit.id,
          })
        )[0];
        if (!visit)
          return Response.json(
            { error: 'Episódio não localizado nesta unidade.' },
            { status: 404 },
          );
        if (patientId && visit.patient_id !== patientId)
          return Response.json(
            { error: 'Paciente informado não corresponde ao episódio.' },
            { status: 409 },
          );
        patientId = visit.patient_id || patientId;
        if (appointmentId && visit.appointment_id && visit.appointment_id !== appointmentId)
          return Response.json(
            { error: 'Episódio informado pertence a outro agendamento.' },
            { status: 409 },
          );
      }

      const rows = await db.QueueTicket.filter({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        queue_id: queue.id,
      });
      const day = localDay(Date.now(), unit.time_zone);
      const sequence =
        rows
          .filter((row) => row.issued_at && localDay(row.issued_at, unit.time_zone) === day)
          .reduce((max, row) => Math.max(max, Number(row.daily_sequence || 0)), 0) + 1;

      const issuedAt = nowIso();
      const ticket = await db.QueueTicket.create({
        organization_id: unit.organization_id,
        unit_id: unit.id,
        queue_id: queue.id,
        command_id: commandId,
        priority_id: priority?.id || '',
        ticket_code: `${queue.code}-${String(sequence).padStart(3, '0')}`,
        daily_sequence: sequence,
        attendance_reference: String(body.attendanceReference || '').trim(),
        patient_id: patientId,
        appointment_id: appointmentId,
        visit_id: visitId,
        status: 'waiting',
        service_point: '',
        issued_at: issuedAt,
        entered_queue_at: issuedAt,
        reactivated_count: 0,
        issued_by_id: user.id,
        issued_by_name: user.full_name || user.email,
        last_action_by_id: user.id,
        last_action_by_name: user.full_name || user.email,
        notes: String(body.notes || '').trim(),
      });

      await createEvent(db, ticket, user, commandId, 'issued', '', 'waiting', body);

      if (appointment) {
        await db.CareAppointment.update(appointment.id, {
          queue_ticket_id: ticket.id,
          updated_at: nowIso(),
        });
      }
      if (visitId) {
        const visit = (await db.ClinicalVisit.filter({ id: visitId }))[0];
        if (visit && visit.unit_id === unit.id && visit.patient_id === patientId)
          await db.ClinicalVisit.update(visit.id, { queue_ticket_id: ticket.id });
      }

      return Response.json({ ok: true, ticket, linked: Boolean(appointmentId || visitId) });
    }

    if (action === 'transition') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''), true);
      const commandId = String(body.commandId || '').trim();
      if (!commandId)
        return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });

      const previousEvent = (
        await db.QueueEvent.filter({
          organization_id: unit.organization_id,
          command_id: commandId,
        })
      )[0];
      if (previousEvent) {
        const existing = (await db.QueueTicket.filter({ id: previousEvent.ticket_id }))[0];
        return Response.json({ ok: true, ticket: existing, idempotent: true });
      }

      const ticket = (await db.QueueTicket.filter({ id: body.ticketId }))[0];
      if (!ticket || ticket.unit_id !== unit.id)
        return Response.json({ error: 'Senha não localizada nesta unidade.' }, { status: 404 });

      const toStatus = String(body.toStatus || '');
      if (!(TRANSITIONS[ticket.status] || []).includes(toStatus))
        return Response.json(
          {
            error: `Transição ${ticket.status} → ${toStatus} não permitida.`,
          },
          { status: 409 },
        );

      const timestamp = nowIso();
      const patch = {
        status: toStatus,
        last_action_by_id: user.id,
        last_action_by_name: user.full_name || user.email,
      };

      let eventType = toStatus;
      if (toStatus === 'calling') {
        patch.called_at = timestamp;
        patch.service_point = String(body.servicePoint || ticket.service_point || '').trim();
        eventType = 'called';
      } else if (toStatus === 'in_service') {
        patch.service_started_at = timestamp;
        eventType = 'service_started';
      } else if (toStatus === 'completed') {
        patch.completed_at = timestamp;
        eventType = 'completed';
      } else if (toStatus === 'no_response') {
        eventType = 'no_response';
      } else if (toStatus === 'cancelled') {
        patch.completed_at = timestamp;
        eventType = 'cancelled';
      } else if (toStatus === 'waiting' && ticket.status === 'no_response') {
        patch.entered_queue_at = timestamp;
        patch.called_at = '';
        patch.service_started_at = '';
        patch.completed_at = '';
        patch.reactivated_count = Number(ticket.reactivated_count || 0) + 1;
        patch.service_point = '';
        eventType = 'reactivated';
      } else if (toStatus === 'waiting') {
        patch.entered_queue_at = timestamp;
        eventType = 'reactivated';
      }

      await db.QueueTicket.update(ticket.id, patch);
      const updated = { ...ticket, ...patch };

      // Queue state is operational, not a clinical decision. We only project the
      // explicit start of a linked service into the already-created episode.
      // Queue completion never discharges a patient or closes the clinical visit.
      if (toStatus === 'in_service' && ticket.appointment_id) {
        const appointment = (await db.CareAppointment.filter({ id: ticket.appointment_id }))[0];
        if (
          appointment &&
          appointment.organization_id === unit.organization_id &&
          appointment.unit_id === unit.id &&
          !['completed', 'cancelled', 'no_show'].includes(appointment.status)
        )
          await db.CareAppointment.update(appointment.id, {
            status: 'in_service',
            queue_ticket_id: ticket.id,
            visit_id: ticket.visit_id || appointment.visit_id || '',
            updated_at: timestamp,
          });
      }
      if (toStatus === 'in_service' && ticket.visit_id) {
        const visit = (await db.ClinicalVisit.filter({ id: ticket.visit_id }))[0];
        if (
          visit &&
          visit.organization_id === unit.organization_id &&
          visit.unit_id === unit.id &&
          visit.patient_id === ticket.patient_id &&
          visit.status === 'open'
        )
          await db.ClinicalVisit.update(visit.id, {
            status: 'in_progress',
            queue_ticket_id: ticket.id,
          });
      }

      await createEvent(db, updated, user, commandId, eventType, ticket.status, toStatus, body);

      return Response.json({ ok: true, ticket: updated });
    }

    return Response.json({ error: 'Ação não suportada.' }, { status: 400 });
  } catch (error) {
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('queueGateway', error);
    return Response.json({ error: error?.message || 'Falha no Painel de Senhas.' }, { status });
  }
});
