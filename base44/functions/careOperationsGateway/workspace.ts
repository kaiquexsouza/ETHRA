import { text, scope, readAll, miniPatient, miniVisit, logRead, has } from './common.ts';
import { APPOINTMENT_TRANSITIONS } from './scheduling.ts';
import { SURGERY_TRANSITIONS } from './hospital.ts';
import { resourceChoices } from './references.ts';
const select = (row: any, keys: string[]) =>
  Object.fromEntries(['id', 'unit_id', ...keys].map((key) => [key, row[key]]));

export async function workspace(db: any, access: any, unit: any, body: any) {
  const result: any = {
    unit: { id: unit.id, name: unit.name, code: unit.code },
    area: access.area,
    appointments: [],
    authorizations: [],
    beds: [],
    occupancies: [],
    surgeries: [],
    visits: [],
    resources: [],
    slots: [],
    professionals: [],
    queues: [],
    regulations: [],
    equipment: [],
    complete: true,
    homologation: false,
    readiness: 'local_preparation',
  };
  const query = scope(unit);
  if (['scheduling', 'attendance'].includes(access.area)) {
    const appointments = await readAll(db.CareAppointment, query, 'scheduled_start');
    result.appointments = appointments
      .filter(
        (row) =>
          (!body.dateFrom || row.scheduled_start >= text(body.dateFrom)) &&
          (!body.dateTo || row.scheduled_start < text(body.dateTo)),
      )
      .map((row) => ({
        ...select(row, [
          'patient_id',
          'appointment_number',
          'appointment_type',
          'specialty',
          'procedure_code',
          'procedure_name',
          'scheduled_start',
          'scheduled_end',
          'status',
          'visit_id',
          'queue_ticket_id',
          'regulation_request_id',
          'authorization_id',
          'schedule_slot_id',
          'resource_id',
          'professional_engagement_id',
          'fit_in',
        ]),
        available_transitions: APPOINTMENT_TRANSITIONS[row.status] || [],
      }));
    if (access.area === 'attendance' && has(access.permissions, 'queue.manage'))
      result.queues = (await readAll(db.QueueDefinition, { ...query, status: 'active' })).map(
        (row) => select(row, ['code', 'name']),
      );
    if (access.area === 'scheduling') {
      result.slots = (await readAll(db.CareScheduleSlot, query, 'starts_at')).map((slot) => {
        const booked = appointments.filter(
          (row) =>
            row.schedule_slot_id === slot.id && !['cancelled', 'no_show'].includes(row.status),
        ).length;
        return { ...slot, booked, remaining: Math.max(0, Number(slot.capacity) - booked) };
      });
      result.regulations = (await readAll(db.RegulationRequest, query))
        .filter((row) => ['authorized', 'scheduled'].includes(row.status))
        .map((row) =>
          select(row, [
            'patient_id',
            'request_number',
            'request_type',
            'specialty',
            'procedure_code',
            'status',
          ]),
        );
    }
  }
  if (access.area === 'guides') {
    const usage = await readAll(db.CareAuthorizationUsage, query);
    result.authorizations = (await readAll(db.CareAuthorization, query, '-created_at')).map(
      (row) => {
        const used = usage
          .filter((item) => item.authorization_id === row.id && item.status !== 'cancelled')
          .reduce((sum, item) => sum + Number(item.quantity), 0);
        return {
          ...row,
          used_quantity: used,
          remaining_quantity: Math.max(0, Number(row.authorized_quantity || 0) - used),
          validity_expired: Boolean(
            row.valid_to && row.valid_to < new Date().toISOString().slice(0, 10),
          ),
        };
      },
    );
  }
  if (access.area === 'beds') {
    result.beds = await readAll(db.BedResource, query);
    result.occupancies = await readAll(db.BedOccupancy, query, '-started_at');
  }
  if (access.area === 'surgery') {
    result.surgeries = (await readAll(db.SurgicalCase, query, 'scheduled_at')).map((row) => ({
      ...row,
      available_transitions: SURGERY_TRANSITIONS[row.status] || [],
    }));
    result.authorization_choices = (
      await readAll(db.CareAuthorization, { ...query, status: 'authorized' })
    ).map((row) =>
      select(row, [
        'patient_id',
        'visit_id',
        'authorization_number',
        'procedure_code',
        'valid_from',
        'valid_to',
      ]),
    );
  }
  if (['attendance', 'guides', 'surgery', 'beds'].includes(access.area)) {
    result.visits = (await readAll(db.ClinicalVisit, query))
      .filter(
        (row) =>
          row.status === 'open' ||
          result.appointments.some((item: any) => item.visit_id === row.id) ||
          result.authorizations.some((item: any) => item.visit_id === row.id),
      )
      .map(miniVisit);
  }
  if (['scheduling', 'surgery'].includes(access.area))
    Object.assign(result, await resourceChoices(db, unit));
  const collections = [
    'appointments',
    'authorizations',
    'occupancies',
    'surgeries',
    'visits',
    'regulations',
  ];
  const ids = [
    ...new Set(collections.flatMap((name) => result[name].map((row: any) => row.patient_id))),
  ];
  const patients = ids.length ? await readAll(db.Patient, { ...query, id: { $in: ids } }) : [];
  const patientById = new Map(patients.map((row) => [row.id, miniPatient(row)]));
  for (const name of collections)
    result[name] = result[name].map((row: any) => ({
      ...row,
      patient: patientById.get(row.patient_id) || {
        id: row.patient_id,
        full_name: 'Identidade indisponível — revisar vínculo',
      },
    }));
  await logRead(db, access, unit, 'care_workspace_read', ids as string[]);
  return result;
}
