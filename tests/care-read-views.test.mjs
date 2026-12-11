import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke } from './hospital-operations-fixture.mjs';
const scope = { organization_id: 'TEST-ORG', unit_id: 'TEST-UNIT' };
const base = {
  id: 'RECORD',
  ...scope,
  status: 'scheduled',
  appointment_number: 'A-001',
  scheduled_start: '2030-01-01T10:00:00Z',
  case_number: 'C-001',
  room_name: 'TEST Room',
  scheduled_at: '2030-01-01T10:00:00Z',
  code: 'B-01',
  name: 'TEST Bed',
  availability_status: 'available',
  authorization_number: 'G-001',
  procedure_code: 'TEST-CODE',
  requested_quantity: 1,
  authorized_quantity: 1,
  procedure_name: 'PRIVATE-NARRATIVE',
  patient_id: 'PRIVATE-ID',
  reason: 'PRIVATE-NARRATIVE',
  equipment_asset_ids: ['PRIVATE-UNNEEDED'],
};
const event = (id = 'EVENT', entity = 'CareAppointment', entityId = 'RECORD') => ({
  id,
  ...scope,
  entity_type: entity.replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase(),
  entity_id: entityId,
  action: 'appointment_created',
  from_status: '',
  to_status: 'scheduled',
  actor_user_id: 'TEST-ACTOR',
  actor_name: 'TEST Operator',
  occurred_at: '2030-01-01T10:00:00Z',
  summary: 'PRIVATE-NARRATIVE',
  references: { patient_id: 'PRIVATE-ID', credential: 'PRIVATE-CREDENTIAL' },
  command_id: 'PRIVATE-COMMAND',
});
function fixture(extra = {}, tamper) {
  const s = storage(seed({ CareAppointment: [base], CareOperationEvent: [event()], ...extra })),
    db = s.db;
  s.reads = [];
  s.db = new Proxy(db, {
    get(target, entity) {
      const port = target[entity];
      return {
        ...port,
        async filter(...args) {
          const rows = await port.filter(...args);
          s.reads.push({ entity, args: structuredClone(args) });
          return tamper ? tamper(entity, args, rows) : rows;
        },
      };
    },
  });
  return s;
}
const project = (s, area = 'scheduling') =>
  invoke(s, 'care', { action: 'cortex_projection', area });
const history = (s, extra = {}) =>
  invoke(s, 'care', {
    action: 'history',
    area: 'scheduling',
    entityType: 'CareAppointment',
    entityId: 'RECORD',
    ...extra,
  });
const projectionEntities = {
  scheduling: 'CareAppointment',
  attendance: 'CareAppointment',
  beds: 'BedResource',
  surgery: 'SurgicalCase',
  guides: 'CareAuthorization',
};
function assertAuditOnly(s, action) {
  assert.equal(s.writes.length, 1);
  const w = s.writes[0];
  assert.equal(w.entity, 'CareOperationEvent');
  assert.equal(w.operation, 'create');
  assert.equal(w.row.action, action);
  assert.equal(w.row.references.area !== undefined, true);
  assert.doesNotMatch(JSON.stringify(w.row), /PRIVATE/);
}
for (const [area, entity] of Object.entries(projectionEntities)) {
  test(`${area} Cortex projection is minimized and audited`, async () => {
    const s = fixture({ [entity]: [base] }),
      r = await project(s, area);
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(r.data.complete, true);
    assert.equal(r.data.rows.length, 1);
    assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
    assertAuditOnly(s, 'care_cortex_projection_read');
    const read = s.reads.find((r) => r.entity === entity);
    assert.ok(read.args[4]);
    assert.ok(!read.args[4].includes('procedure_name'));
    assert.ok(!read.args[4].includes('patient_id'));
  });
  test(`${area} projection cannot return data when audit fails`, async () => {
    const s = fixture({ [entity]: [base] });
    s.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
    const r = await project(s, area);
    assert.equal(r.status, 500);
    assert.equal(r.data.rows, undefined);
    assert.equal(s.writes.length, 0);
  });
}
for (const [label, mutate] of [
  ['foreign organization', (rows) => [{ ...rows[0], organization_id: 'FOREIGN' }]],
  ['foreign unit', (rows) => [{ ...rows[0], unit_id: 'OTHER' }]],
  ['missing id', (rows) => [{ ...rows[0], id: '' }]],
  ['duplicate id', (rows) => [rows[0], rows[0]]],
  ['non-array', () => ({ private: 'PRIVATE' })],
  [
    'oversized page',
    (rows) => Array.from({ length: 251 }, (_, i) => ({ ...rows[0], id: 'I' + i })),
  ],
  ['nested value', (rows) => [{ ...rows[0], status: { narrative: 'PRIVATE' } }]],
])
  test(`projection rejects adapter ${label}`, async () => {
    const s = fixture({}, (entity, args, rows) =>
        entity === 'CareAppointment' ? mutate(rows) : rows,
      ),
      r = await project(s);
    assert.equal(r.status, 409, JSON.stringify(r));
    assert.equal(r.data.rows, undefined);
    assert.equal(s.writes.length, 0);
  });
test('projection strips unexpected adapter extras even if projection was ignored', async () => {
  const s = fixture({}, (entity, args, rows) =>
      entity === 'CareAppointment'
        ? rows.map((r) => ({ ...r, private_notes: 'PRIVATE', procedure_name: 'PRIVATE' }))
        : rows,
    ),
    r = await project(s);
  assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
});
for (const count of [0, 250, 2000, 2001])
  test(`projection completeness boundary ${count}`, async () => {
    const s = fixture({
        CareAppointment: Array.from({ length: count }, (_, i) => ({
          ...base,
          id: 'R' + String(i).padStart(5, '0'),
        })),
      }),
      r = await project(s);
    assert.equal(r.status, count > 2000 ? 413 : 200);
    if (count <= 2000) {
      assert.equal(r.data.rows.length, count);
      assertAuditOnly(s, 'care_cortex_projection_read');
    } else {
      assert.equal(r.data.rows, undefined);
      assert.equal(s.writes.length, 0);
    }
    assert.ok(
      s.reads
        .filter((r) => r.entity === 'CareAppointment')
        .every((r) => r.args[2] <= 250 && Array.isArray(r.args[4])),
    );
  });
test('history is metadata only and audited with target reference', async () => {
  const s = fixture(),
    r = await history(s);
  assert.equal(r.status, 200);
  assert.equal(r.data.complete, true);
  assert.equal(r.data.events[0].action, 'appointment_created');
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
  assertAuditOnly(s, 'care_history_read');
  assert.equal(s.writes[0].row.references.entity_id, 'RECORD');
  const source = s.reads.find((r) => r.entity === 'CareAppointment');
  assert.deepEqual(source.args[4], ['id', 'organization_id', 'unit_id']);
  assert.equal(source.args[2], 2);
  const read = s.reads.find((r) => r.entity === 'CareOperationEvent');
  assert.ok(read.args[4]);
  for (const f of ['summary', 'references', 'command_id']) assert.ok(!read.args[4].includes(f));
});
test('history audit failure withholds all events', async () => {
  const s = fixture();
  s.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
  const r = await history(s);
  assert.equal(r.status, 500);
  assert.equal(r.data.events, undefined);
  assert.equal(s.writes.length, 0);
});
for (const [label, field, value] of [
  ['other unit', 'unit_id', 'OTHER'],
  ['other org', 'organization_id', 'OTHER'],
  ['other target', 'entity_id', 'OTHER'],
  ['other type', 'entity_type', 'ClinicalRecord'],
])
  test(`history rejects ${label} from adapter`, async () => {
    const s = fixture({}, (entity, args, rows) =>
        entity === 'CareOperationEvent' ? rows.map((r) => ({ ...r, [field]: value })) : rows,
      ),
      r = await history(s);
    assert.equal(r.status, 409);
    assert.equal(s.writes.length, 0);
  });
for (const [label, mutate] of [
  ['foreign parent', (rows) => [{ ...rows[0], unit_id: 'OTHER' }]],
  ['ambiguous parent', (rows) => [rows[0], rows[0]]],
  ['wrong parent id', (rows) => [{ ...rows[0], id: 'OTHER' }]],
])
  test(`history rejects ${label} before reading events`, async () => {
    const s = fixture({}, (entity, args, rows) =>
        entity === 'CareAppointment' ? mutate(rows) : rows,
      ),
      r = await history(s);
    assert.equal(r.status, 409);
    assert.ok(!s.reads.some((r) => r.entity === 'CareOperationEvent'));
    assert.equal(s.writes.length, 0);
  });
for (const count of [0, 2000, 2001])
  test(`history completeness boundary ${count}`, async () => {
    const s = fixture({
        CareOperationEvent: Array.from({ length: count }, (_, i) => event('E' + i)),
      }),
      r = await history(s);
    assert.equal(r.status, count > 2000 ? 413 : 200);
    if (count <= 2000) {
      assert.equal(r.data.events.length, count);
      assertAuditOnly(s, 'care_history_read');
    } else assert.equal(s.writes.length, 0);
  });
const bedFixture = {
  BedResource: [{ ...base, id: 'BED' }],
  BedOccupancy: [{ id: 'OCC', ...scope, bed_id: 'BED', patient_id: 'PRIVATE', reason: 'PRIVATE' }],
  CareOperationEvent: [
    event('BED-EVENT', 'BedResource', 'BED'),
    event('OCC-EVENT', 'BedOccupancy', 'OCC'),
  ],
};
const bedHistory = (s) => history(s, { area: 'beds', entityType: 'BedResource', entityId: 'BED' });
test('bed history preserves linked occupancy events without patient or reason fields', async () => {
  const s = fixture(bedFixture),
    r = await bedHistory(s);
  assert.equal(r.status, 200);
  assert.equal(r.data.events.length, 2);
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
  assertAuditOnly(s, 'care_history_read');
  const q = s.reads.find((r) => r.entity === 'BedOccupancy');
  assert.deepEqual(q.args[4], ['id', 'organization_id', 'unit_id', 'bed_id']);
});
for (const [field, value] of [
  ['unit_id', 'OTHER'],
  ['bed_id', 'OTHER'],
])
  test(`bed occupancy ${field} mismatch stops history`, async () => {
    const s = fixture(bedFixture, (entity, args, rows) =>
        entity === 'BedOccupancy' ? rows.map((r) => ({ ...r, [field]: value })) : rows,
      ),
      r = await bedHistory(s);
    assert.equal(r.status, 409);
    assert.equal(s.writes.length, 0);
  });
test('bed history applies one combined budget to direct and occupancy events', async () => {
  const s = fixture({
      ...bedFixture,
      CareOperationEvent: [
        ...Array.from({ length: 1000 }, (_, i) => event('B' + i, 'BedResource', 'BED')),
        ...Array.from({ length: 1001 }, (_, i) => event('O' + i, 'BedOccupancy', 'OCC')),
      ],
    }),
    r = await bedHistory(s);
  assert.equal(r.status, 413);
  assert.equal(r.data.events, undefined);
  assert.equal(s.writes.length, 0);
});
for (const action of ['history', 'cortex_projection'])
  test(`${action} requires existing real grant before domain reads`, async () => {
    const s = fixture({ ClinicalAccessGrant: [] }),
      r = await invoke(s, 'care', {
        action,
        area: 'scheduling',
        entityType: 'CareAppointment',
        entityId: 'RECORD',
      });
    assert.equal(r.status, 403);
    assert.ok(!s.reads.some((r) => ['CareAppointment', 'CareOperationEvent'].includes(r.entity)));
    assert.equal(s.writes.length, 0);
  });
for (const entityId of ['', [], {}, '  RECORD  ', 'x'.repeat(161)])
  test(`history rejects malformed reference ${JSON.stringify(entityId).slice(0, 25)}`, async () => {
    const s = fixture(),
      r = await history(s, { entityId });
    assert.equal(r.status, 400);
    assert.ok(!s.reads.some((r) => ['CareAppointment', 'CareOperationEvent'].includes(r.entity)));
    assert.equal(s.writes.length, 0);
  });
test('missing target does not imply an empty successful history', async () => {
  const s = fixture({ CareAppointment: [] }),
    r = await history(s);
  assert.equal(r.status, 404);
  assert.equal(s.writes.length, 0);
  assert.ok(!s.reads.some((r) => r.entity === 'CareOperationEvent'));
});
test('ClinicalVisit history validates only metadata, never episode narrative', async () => {
  const s = fixture({ CareOperationEvent: [] }),
    r = await history(s, {
      area: 'attendance',
      entityType: 'ClinicalVisit',
      entityId: 'TEST-VISIT',
    });
  assert.equal(r.status, 200);
  assertAuditOnly(s, 'care_history_read');
  const read = s.reads.find((r) => r.entity === 'ClinicalVisit');
  assert.deepEqual(read.args[4], ['id', 'organization_id', 'unit_id']);
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
});
for (const [label, mutate] of [
  ['invalid timestamp', (rows) => rows.map((r) => ({ ...r, occurred_at: 'invalid' }))],
  ['nested action', (rows) => rows.map((r) => ({ ...r, action: { note: 'PRIVATE' } }))],
  ['duplicate events', (rows) => [...rows, ...rows]],
  ['non-array', () => null],
])
  test(`history rejects ${label}`, async () => {
    const s = fixture({}, (entity, args, rows) =>
        entity === 'CareOperationEvent' ? mutate(rows) : rows,
      ),
      r = await history(s);
    assert.equal(r.status, 409);
    assert.equal(s.writes.length, 0);
  });
test('history reprojects adapter response to remove unrequested free text', async () => {
  const s = fixture({}, (entity, args, rows) =>
      entity === 'CareOperationEvent'
        ? rows.map((r) => ({ ...r, summary: 'PRIVATE', references: { token: 'PRIVATE' } }))
        : rows,
    ),
    r = await history(s);
  assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
});
test('projection cannot claim completeness if offset pages repeat records', async () => {
  const s = fixture(
      {
        CareAppointment: Array.from({ length: 251 }, (_, i) => ({
          ...base,
          id: 'R' + String(i).padStart(5, '0'),
        })),
      },
      (entity, args, rows) =>
        entity === 'CareAppointment' && args[3] === 250
          ? rows.map((r) => ({ ...r, id: 'R00000' }))
          : rows,
    ),
    r = await project(s);
  assert.equal(r.status, 409);
  assert.equal(s.writes.length, 0);
});
test('bed history cannot repeat the same event across direct and occupancy groups', async () => {
  const s = fixture({
      ...bedFixture,
      CareOperationEvent: [
        event('SAME', 'BedResource', 'BED'),
        event('SAME', 'BedOccupancy', 'OCC'),
      ],
    }),
    r = await bedHistory(s);
  assert.equal(r.status, 409);
  assert.equal(s.writes.length, 0);
});
for (const quantity of ['PRIVATE', -1])
  test(`guide quantity must be a nonnegative number: ${quantity}`, async () => {
    const s = fixture({ CareAuthorization: [{ ...base, requested_quantity: quantity }] }),
      r = await project(s, 'guides');
    assert.equal(r.status, 409);
    assert.equal(s.writes.length, 0);
    assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE/);
  });
test('audit failure returns a read-specific message without instructions to repeat a command', async () => {
  const s = fixture();
  s.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
  const r = await history(s);
  assert.equal(r.status, 500);
  assert.match(r.data.error, /consulta/);
  assert.doesNotMatch(r.data.error, /comando|etapa clínica/);
});
