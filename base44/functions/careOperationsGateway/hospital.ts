import {
  CareError,
  text,
  nowIso,
  scope,
  readAll,
  record,
  patientFor,
  visitFor,
  timeRange,
  overlaps,
  choose,
  requireReason,
  engagementFor,
  createOnce,
  event,
} from './common.ts';
import { availableResource, availableAsset, validateReference } from './scheduling.ts';

export const SURGERY_TRANSITIONS: any = {
  planned: ['confirmed', 'cancelled'],
  confirmed: ['in_room', 'cancelled'],
  in_room: ['recovery'],
  recovery: ['completed'],
  completed: [],
  cancelled: [],
};

async function reserveBed(db: any, access: any, unit: any, body: any, command: string) {
  const bed = await record(db, 'BedResource', text(body.bedId), unit);
  if (bed.status !== 'active' || bed.availability_status !== 'available')
    throw new CareError('Leito indisponível para reserva.', 409);
  const visit = await record(db, 'ClinicalVisit', text(body.visitId), unit);
  await visitFor(db, visit.id, visit.patient_id, unit, true);
  const until = text(body.reservedUntil);
  if (
    !/(Z|[+-]\d{2}:\d{2})$/.test(until) ||
    !Number.isFinite(Date.parse(until)) ||
    Date.parse(until) <= Date.now()
  )
    throw new CareError('Informe o término futuro da reserva com horário válido.');
  const reason = requireReason(body.reason);
  const updated = await db.BedResource.update(bed.id, {
    availability_status: 'reserved',
    reserved_visit_id: visit.id,
    reserved_until: new Date(until).toISOString(),
    state_reason: reason,
  });
  await event(
    db,
    access,
    unit,
    'BedResource',
    updated,
    'bed_reserved',
    command,
    bed.availability_status,
    reason,
  );
  return { bed: updated };
}
async function occupy(
  db: any,
  access: any,
  unit: any,
  body: any,
  command: string,
  previousId = '',
) {
  const bed = await record(db, 'BedResource', text(body.bedId), unit);
  const visit = await record(db, 'ClinicalVisit', text(body.visitId), unit);
  await patientFor(db, visit.patient_id, unit);
  await visitFor(db, visit.id, visit.patient_id, unit, true);
  if (body.patientId && body.patientId !== visit.patient_id)
    throw new CareError('Paciente diferente do episódio selecionado.', 409);
  const existing = (await db.BedOccupancy.filter({ ...scope(unit), command_id: command }))[0];
  if (existing && (existing.bed_id !== bed.id || existing.visit_id !== visit.id))
    throw new CareError('Comando de ocupação incompatível.', 409);
  if (
    bed.status !== 'active' ||
    (!existing && !['available', 'reserved'].includes(bed.availability_status))
  )
    throw new CareError(
      'Leito indisponível; limpeza e liberação devem ser registradas antes da ocupação.',
      409,
    );
  if (
    bed.availability_status === 'reserved' &&
    (bed.reserved_visit_id !== visit.id || Date.parse(bed.reserved_until) < Date.now())
  )
    throw new CareError(
      'Reserva de outro atendimento ou vencida. Revise a reserva antes de ocupar.',
      409,
    );
  const active = await readAll(db.BedOccupancy, { ...scope(unit), status: 'active' });
  if (
    active.some(
      (row) =>
        row.id !== existing?.id &&
        row.id !== previousId &&
        (row.visit_id === visit.id || row.bed_id === bed.id),
    )
  )
    throw new CareError('Leito ou episódio já possui ocupação ativa. Use transferência.', 409);
  const surgery = await validateReference(
    db,
    'SurgicalCase',
    text(body.surgicalCaseId),
    visit.patient_id,
    unit,
  );
  if (surgery && surgery.visit_id !== visit.id)
    throw new CareError('Cirurgia pertence a outro episódio.', 409);
  const occupancy =
    existing ||
    (await createOnce(db, 'BedOccupancy', unit, command, {
      bed_id: bed.id,
      patient_id: visit.patient_id,
      visit_id: visit.id,
      surgical_case_id: surgery?.id || '',
      previous_occupancy_id: previousId,
      started_at: nowIso(),
      status: 'active',
      reason: requireReason(body.reason),
      created_by_id: access.user.id,
      created_by_name: access.user.full_name || '',
      created_at: nowIso(),
    }));
  await db.BedResource.update(bed.id, {
    availability_status: 'occupied',
    reserved_visit_id: '',
    state_reason: occupancy.reason,
  });
  await db.ClinicalVisit.update(visit.id, { bed_occupancy_id: occupancy.id });
  if (surgery) await db.SurgicalCase.update(surgery.id, { bed_occupancy_id: occupancy.id });
  await event(
    db,
    access,
    unit,
    'BedOccupancy',
    occupancy,
    'bed_occupied',
    command,
    '',
    occupancy.reason,
  );
  return { occupancy };
}
async function release(
  db: any,
  access: any,
  unit: any,
  row: any,
  command: string,
  reason: string,
  next = 'completed',
) {
  if (row.status !== 'active' && !(row.release_command_id === command && row.status === next))
    throw new CareError('Ocupação não está ativa para esta saída.', 409);
  const bed = await record(db, 'BedResource', row.bed_id, unit);
  const visit = await visitFor(db, row.visit_id, row.patient_id, unit);
  const updated = await db.BedOccupancy.update(row.id, {
    status: next,
    ended_at: row.ended_at || nowIso(),
    release_command_id: command,
    reason,
  });
  await db.BedResource.update(bed.id, {
    availability_status: 'cleaning',
    cleaning_started_at: nowIso(),
    state_reason: reason,
  });
  if (visit.bed_occupancy_id === row.id)
    await db.ClinicalVisit.update(visit.id, { bed_occupancy_id: '' });
  await event(
    db,
    access,
    unit,
    'BedOccupancy',
    updated,
    'bed_vacated_requires_cleaning',
    command,
    row.status,
    reason,
  );
  return { occupancy: updated };
}
export async function handleBeds(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_bed') {
    const code = requireReason(body.code).toUpperCase(),
      name = requireReason(body.name);
    const duplicates = await readAll(db.BedResource, { ...scope(unit), code });
    if (duplicates.some((row) => row.command_id !== command))
      throw new CareError('Código de leito já cadastrado.', 409);
    if (body.departmentId) {
      const department = (
        await db.Department.filter({
          id: body.departmentId,
          organization_id: unit.organization_id,
          status: 'active',
        })
      )[0];
      if (!department) throw new CareError('Setor indisponível nesta organização.', 409);
    }
    const bed = await createOnce(db, 'BedResource', unit, command, {
      code,
      name,
      bed_type: text(body.bedType),
      department_id: text(body.departmentId),
      availability_status: 'available',
      status: 'active',
      created_by_id: access.user.id,
      created_at: nowIso(),
    });
    await event(db, access, unit, 'BedResource', bed, 'bed_created', command);
    return { bed };
  }
  if (body.action === 'reserve_bed') return reserveBed(db, access, unit, body, command);
  if (body.action === 'occupy_bed') return occupy(db, access, unit, body, command);
  if (body.action === 'release_bed')
    return release(
      db,
      access,
      unit,
      await record(db, 'BedOccupancy', text(body.occupancyId), unit),
      command,
      requireReason(body.reason),
    );
  if (body.action === 'transfer_bed') {
    const previous = await record(db, 'BedOccupancy', text(body.occupancyId), unit);
    if (previous.bed_id === body.bedId)
      throw new CareError('Selecione outro leito para transferência.');
    if (previous.status !== 'active' && previous.release_command_id !== command)
      throw new CareError('Ocupação de origem não está ativa.', 409);
    const reason = requireReason(body.reason);
    const result = await occupy(
      db,
      access,
      unit,
      {
        ...body,
        visitId: previous.visit_id,
        patientId: previous.patient_id,
        surgicalCaseId: previous.surgical_case_id,
        reason,
      },
      `${command}:destination`,
      previous.id,
    );
    await release(db, access, unit, previous, command, reason, 'transferred');
    return result;
  }
  if (body.action === 'set_bed_availability') {
    const bed = await record(db, 'BedResource', text(body.bedId), unit);
    const next = choose(body.status, ['available', 'blocked', 'maintenance'], 'Disponibilidade');
    const reason = requireReason(body.reason);
    if (
      bed.availability_status === 'occupied' ||
      (await readAll(db.BedOccupancy, { ...scope(unit), bed_id: bed.id, status: 'active' })).length
    )
      throw new CareError('Leito ocupado: registre saída/transferência primeiro.', 409);
    if (
      bed.availability_status === 'cleaning' &&
      next === 'available' &&
      body.cleaningConfirmed !== true
    )
      throw new CareError('Confirme a conclusão da higienização antes da liberação.', 409);
    const patch: any = { availability_status: next, state_reason: reason, reserved_visit_id: '' };
    if (bed.availability_status === 'cleaning' && next === 'available')
      patch.last_cleaned_at = nowIso();
    const updated = await db.BedResource.update(bed.id, patch);
    await event(
      db,
      access,
      unit,
      'BedResource',
      updated,
      next === 'available' && bed.availability_status === 'cleaning'
        ? 'bed_cleaning_confirmed'
        : 'bed_availability_changed',
      command,
      bed.availability_status,
      reason,
    );
    return { bed: updated };
  }
  throw new CareError('Operação de leito não implementada.');
}

async function validateSurgicalResources(db: any, unit: any, plan: any, ignoreId = '') {
  const range = timeRange(plan.scheduled_at, plan.scheduled_end);
  const room = await availableResource(db, unit, plan.room_resource_id);
  if (room.resource_type !== 'operating_room')
    throw new CareError('Selecione uma sala cirúrgica cadastrada.', 409);
  const slots = await readAll(db.CareScheduleSlot, { ...scope(unit), resource_id: room.id });
  if (
    slots.some(
      (slot) =>
        slot.status === 'blocked' && overlaps(range.start, range.end, slot.starts_at, slot.ends_at),
    )
  )
    throw new CareError('Sala bloqueada no período.', 409);
  const equipment = [...new Set(plan.equipment_asset_ids || [])] as string[];
  const teams = [...new Set(plan.team_engagement_ids || [])] as string[];
  const providers = [];
  for (const id of equipment) await availableAsset(db, unit, id);
  for (const id of teams) providers.push(await engagementFor(db, unit, id, range.start));
  const cases = await readAll(db.SurgicalCase, scope(unit));
  const professionals = providers.map((provider) => provider.professional.id);
  const relatedEngagementIds = [
    ...new Set(cases.flatMap((item) => item.team_engagement_ids || [])),
  ];
  const relatedEngagements = relatedEngagementIds.length
    ? await readAll(db.ProfessionalEngagement, {
        ...scope(unit),
        id: { $in: relatedEngagementIds },
      })
    : [];
  const professionalByEngagement = new Map(
    relatedEngagements.map((item) => [item.id, item.professional_id]),
  );
  for (const other of cases.filter(
    (row) => row.id !== ignoreId && !['cancelled', 'completed'].includes(row.status),
  )) {
    if (!other.scheduled_end) {
      if (other.room_resource_id === room.id)
        throw new CareError(
          'Caso legado sem término nesta sala exige revisão antes de nova programação.',
          409,
        );
      continue;
    }
    if (!overlaps(range.start, range.end, other.scheduled_at, other.scheduled_end)) continue;
    if (
      other.room_resource_id === room.id ||
      (other.equipment_asset_ids || []).some((id: string) => equipment.includes(id)) ||
      (other.team_engagement_ids || []).some(
        (id: string) =>
          teams.includes(id) || professionals.includes(professionalByEngagement.get(id)),
      ) ||
      (other.surgeon_professional_id && professionals.includes(other.surgeon_professional_id))
    )
      throw new CareError('Conflito de sala, equipamento ou equipe no período cirúrgico.', 409);
  }
  return { range, room, providers, equipment, teams };
}
export async function handleSurgery(db: any, access: any, unit: any, body: any) {
  const command = `${access.user.id}:${body.commandId}`;
  if (body.action === 'create_surgical_case') {
    const existing = (await db.SurgicalCase.filter({ ...scope(unit), command_id: command }))[0];
    if (existing) {
      await event(db, access, unit, 'SurgicalCase', existing, 'surgery_planned', command);
      return { surgical_case: existing };
    }
    const patient = await patientFor(db, text(body.patientId), unit);
    const visit = await visitFor(db, text(body.visitId), patient.id, unit, true);
    const authorization = await validateReference(
      db,
      'CareAuthorization',
      text(body.authorizationId),
      patient.id,
      unit,
    );
    if (authorization?.visit_id && authorization.visit_id !== visit.id)
      throw new CareError('Guia de outro episódio.', 409);
    const plan = {
      scheduled_at: body.scheduledAt,
      scheduled_end: body.scheduledEnd,
      room_resource_id: text(body.roomResourceId),
      equipment_asset_ids: Array.isArray(body.equipmentAssetIds)
        ? body.equipmentAssetIds.map(text).filter(Boolean)
        : [],
      team_engagement_ids: [
        ...new Set([
          ...(Array.isArray(body.teamEngagementIds)
            ? body.teamEngagementIds.map(text).filter(Boolean)
            : []),
          ...(text(body.surgeonEngagementId) ? [text(body.surgeonEngagementId)] : []),
        ]),
      ],
    };
    const resource = await validateSurgicalResources(db, unit, plan);
    const row = await createOnce(db, 'SurgicalCase', unit, command, {
      patient_id: patient.id,
      visit_id: visit.id,
      authorization_id: authorization?.id || '',
      case_number: `CC-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      procedure_code: text(body.procedureCode),
      procedure_name: requireReason(body.procedureName),
      specialty: text(body.specialty),
      ...plan,
      scheduled_at: resource.range.start,
      scheduled_end: resource.range.end,
      room_name: resource.room.name,
      surgeon_professional_id:
        resource.providers.find(
          (provider) => provider.engagement.id === text(body.surgeonEngagementId),
        )?.professional.id || '',
      surgeon_engagement_id: text(body.surgeonEngagementId),
      status: 'planned',
      created_by_id: access.user.id,
      created_by_name: access.user.full_name || '',
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    await event(db, access, unit, 'SurgicalCase', row, 'surgery_planned', command);
    return { surgical_case: row };
  }
  if (body.action === 'set_surgical_status') {
    const row = await record(db, 'SurgicalCase', text(body.caseId), unit);
    const next = text(body.status);
    if (!(SURGERY_TRANSITIONS[row.status] || []).includes(next))
      throw new CareError(
        'Transição cirúrgica inválida; recuperação e conclusão são etapas distintas.',
        409,
      );
    const reason = requireReason(body.reason);
    const patch: any = { status: next, updated_at: nowIso() };
    if (['confirmed', 'in_room'].includes(next)) {
      await visitFor(db, row.visit_id, row.patient_id, unit, true);
      const resources = await validateSurgicalResources(db, unit, row, row.id);
      if (!resources.teams.length)
        throw new CareError('Defina a equipe vinculada antes da confirmação cirúrgica.', 409);
      patch.readiness_note = reason;
      if (row.authorization_id) {
        const guide = await validateReference(
          db,
          'CareAuthorization',
          row.authorization_id,
          row.patient_id,
          unit,
        );
        if (
          guide.status !== 'authorized' ||
          !guide.authorization_number ||
          !guide.evidence_reference ||
          !(Number(guide.authorized_quantity) > 0) ||
          (guide.visit_id && guide.visit_id !== row.visit_id) ||
          guide.procedure_code !== row.procedure_code ||
          !guide.valid_from ||
          !guide.valid_to ||
          guide.valid_from > row.scheduled_at.slice(0, 10) ||
          guide.valid_to < row.scheduled_at.slice(0, 10)
        )
          throw new CareError(
            'Guia informada não cobre o contexto e a data programados. Confirme a documentação.',
            409,
          );
      }
    }
    if (next === 'cancelled') patch.cancellation_reason = reason;
    if (next === 'in_room') patch.actual_started_at = nowIso();
    if (next === 'recovery') patch.recovery_started_at = nowIso();
    if (next === 'completed') patch.actual_ended_at = nowIso();
    const updated = await db.SurgicalCase.update(row.id, patch);
    await event(
      db,
      access,
      unit,
      'SurgicalCase',
      updated,
      'surgery_status_changed',
      command,
      row.status,
      reason,
    );
    return { surgical_case: updated };
  }
  throw new CareError('Operação cirúrgica não implementada.');
}
