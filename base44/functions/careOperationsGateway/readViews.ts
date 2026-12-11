import { CareError, text, scope, nowIso, entityTypeOf } from './common.ts';

const scopeFields = ['id', 'organization_id', 'unit_id'];
const maximum = 2000;
const quantities = new Set(['requested_quantity', 'authorized_quantity']);
const projections: Record<string, [string, string[]]> = {
  scheduling: ['CareAppointment', ['appointment_number', 'scheduled_start', 'status']],
  attendance: ['CareAppointment', ['appointment_number', 'scheduled_start', 'status']],
  beds: ['BedResource', ['code', 'name', 'availability_status', 'status']],
  surgery: ['SurgicalCase', ['case_number', 'status', 'room_name', 'scheduled_at']],
  guides: [
    'CareAuthorization',
    [
      'authorization_number',
      'procedure_code',
      'status',
      'requested_quantity',
      'authorized_quantity',
    ],
  ],
};
const historyEntities: Record<string, string[]> = {
  scheduling: ['CareAppointment', 'CareScheduleSlot', 'CareResource'],
  attendance: ['CareAppointment', 'ClinicalVisit'],
  guides: ['CareAuthorization'],
  beds: ['BedResource', 'BedOccupancy'],
  surgery: ['SurgicalCase', 'CareResource'],
};
const eventFields = [
  'entity_type',
  'entity_id',
  'action',
  'from_status',
  'to_status',
  'actor_user_id',
  'actor_name',
  'occurred_at',
];
const invalid = () =>
  new CareError(
    'Os registros retornados não correspondem ao recorte autorizado. Solicite revisão antes de prosseguir.',
    409,
  );
const excess = () =>
  new CareError(
    'Consulta excede o limite de 2.000 registros. Nenhum resultado parcial foi apresentado; solicite um recorte específico.',
    413,
  );
const identifier = (value: any) =>
  typeof value === 'string' && value.length > 0 && value.length <= 160 && value === value.trim();

// No broad fallback: bounded reads, explicit columns, and adapter output revalidation.
async function rowsFor(
  db: any,
  entity: string,
  unit: any,
  query: any,
  fields: string[],
  validate: (row: any) => boolean,
  budget = maximum,
  sort = 'id',
) {
  const columns = [...scopeFields, ...fields];
  const result: any[] = [];
  const seen = new Set();
  while (true) {
    const limit = Math.min(250, budget - result.length + 1);
    const page = await db[entity].filter(
      { ...scope(unit), ...query },
      sort,
      limit,
      result.length,
      columns,
    );
    if (!Array.isArray(page) || page.length > limit) throw invalid();
    for (const row of page) {
      if (
        !row ||
        !identifier(row.id) ||
        seen.has(row.id) ||
        row.organization_id !== unit.organization_id ||
        row.unit_id !== unit.id ||
        !validate(row)
      )
        throw invalid();
      // Nested/unexpected payloads cannot ride along on an operational scalar column.
      if (
        columns.some(
          (field) =>
            row[field] !== undefined &&
            !(quantities.has(field)
              ? typeof row[field] === 'number' && Number.isFinite(row[field]) && row[field] >= 0
              : typeof row[field] === 'string'),
        )
      )
        throw invalid();
      seen.add(row.id);
      result.push(Object.fromEntries(columns.map((field) => [field, row[field]])));
    }
    if (result.length > budget) throw excess();
    if (page.length < limit) return result;
  }
}

async function audit(db: any, access: any, unit: any, action: string, references: any) {
  // This helper receives only constructed metadata below, never request bodies or returned records.
  await db.CareOperationEvent.create({
    ...scope(unit),
    entity_type: 'care_workspace',
    entity_id: unit.id,
    action,
    actor_user_id: access.user.id,
    actor_name: access.user.full_name || access.user.email || '',
    occurred_at: nowIso(),
    references: { area: access.area, ...references },
  });
}

export async function cortexProjection(db: any, access: any, unit: any) {
  const [entity, fields] = projections[access.area];
  const rows = await rowsFor(db, entity, unit, {}, fields, () => true);
  await audit(db, access, unit, 'care_cortex_projection_read', {
    source_entity: entity,
    row_count: rows.length,
  });
  return { rows, complete: true, minimized: true };
}

export async function operationalHistory(db: any, access: any, unit: any, body: any) {
  const entity = text(body.entityType),
    id = text(body.entityId);
  if (!(historyEntities[access.area] || []).includes(entity))
    throw new CareError('Histórico fora da área autorizada.', 403);
  if (!identifier(body.entityId))
    throw new CareError('Informe uma referência válida para consultar o histórico.');
  const parent = await rowsFor(db, entity, unit, { id }, [], (row) => row.id === id, 1);
  if (!parent.length)
    throw new CareError('Registro não localizado no contexto autorizado da unidade.', 404);
  const eventIs = (type: string, ids: Set<string>) => (row: any) =>
    row.entity_type === type &&
    ids.has(row.entity_id) &&
    Number.isFinite(Date.parse(row.occurred_at));
  let events = await rowsFor(
    db,
    'CareOperationEvent',
    unit,
    { entity_type: entityTypeOf(entity), entity_id: id },
    eventFields,
    eventIs(entityTypeOf(entity), new Set([id])),
    maximum,
    '-occurred_at',
  );
  let linkedOccupancies = 0;
  if (entity === 'BedResource') {
    const occupancies = await rowsFor(
      db,
      'BedOccupancy',
      unit,
      { bed_id: id },
      ['bed_id'],
      (row) => row.bed_id === id,
    );
    linkedOccupancies = occupancies.length;
    if (occupancies.length) {
      const ids = new Set<string>(occupancies.map((row) => row.id));
      const linked = await rowsFor(
        db,
        'CareOperationEvent',
        unit,
        { entity_type: 'bed_occupancy', entity_id: { $in: [...ids] } },
        eventFields,
        eventIs('bed_occupancy', ids),
        maximum - events.length,
        '-occurred_at',
      );
      events = [...events, ...linked];
      if (new Set(events.map((row) => row.id)).size !== events.length) throw invalid();
    }
  }
  events.sort(
    (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at) || a.id.localeCompare(b.id),
  );
  await audit(db, access, unit, 'care_history_read', {
    entity_type: entityTypeOf(entity),
    entity_id: id,
    event_count: events.length,
    linked_occupancy_count: linkedOccupancies,
  });
  return { events, complete: true, minimized: true };
}
