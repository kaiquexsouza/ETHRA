import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user } from './hospital-operations-fixture.mjs';
const areas = ['scheduling', 'attendance', 'guides', 'beds', 'surgery'];
const sensitive = new Set([
  'Patient',
  'ClinicalVisit',
  'CareAppointment',
  'CareAuthorization',
  'BedOccupancy',
  'SurgicalCase',
  'CommandExecution',
]);
function fixture() {
  const s = storage(seed());
  const db = s.db;
  s.reads = [];
  s.db = new Proxy(db, {
    get(target, entity) {
      const port = target[entity];
      return {
        ...port,
        async filter(...args) {
          s.reads.push({ entity, args: structuredClone(args) });
          return port.filter(...args);
        },
      };
    },
  });
  return s;
}
const grant = (s) => s.state.ClinicalAccessGrant[0];
async function denied(s, body, actor = user) {
  const r = await invoke(s, 'care', body, actor);
  assert.equal(r.status, 403, JSON.stringify(r));
  assert.equal(s.writes.length, 0);
  assert.ok(!s.reads.some((r) => sensitive.has(r.entity)), 'denied before protected data/cache');
}
for (const area of areas) {
  for (const [label, modify, patch] of [
    [
      'admin without grant',
      (s) => {
        s.state.ClinicalAccessGrant = [];
        return { ...user, role: 'admin' };
      },
    ],
    [
      'billing role using unit scope',
      (s) => {
        grant(s).clinical_role = 'billing';
      },
    ],
    [
      'registration role using unit scope',
      (s) => {
        grant(s).clinical_role = 'registration';
      },
    ],
    [
      'unknown role',
      (s) => {
        grant(s).clinical_role = 'president';
      },
    ],
    ['simulated admin', () => ({ ...user, role: 'admin' }), { previewPermissions: ['*'] }],
    ['preview marker', () => user, { preview: true }],
    ['conflicting organization', () => user, { organizationId: 'FOREIGN-ORG' }],
  ])
    test(`${area} refuses ${label} before identifiable data`, async () => {
      const s = fixture();
      await denied(s, { area, action: 'workspace', ...patch }, modify(s) || user);
    });
  test(`${area} permits real unit clinical grant and logs workspace read`, async () => {
    const s = fixture(),
      r = await invoke(s, 'care', { area, action: 'workspace' });
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(s.writes.length, 1);
    assert.equal(s.writes[0].row.action, 'care_workspace_read');
    assert.ok(!JSON.stringify(r.data).includes('PRIVATE NARRATIVE'));
  });
}
for (const [label, modify] of [
  [
    'expired grant',
    (s) => {
      grant(s).ends_at = '2000-01-01';
    },
  ],
  [
    'future grant',
    (s) => {
      grant(s).starts_at = '2100-01-01';
    },
  ],
  [
    'malformed validity',
    (s) => {
      grant(s).ends_at = 'invalid';
    },
  ],
  [
    'revoked grant',
    (s) => {
      grant(s).status = 'revoked';
    },
  ],
  [
    'foreign organization',
    (s) => {
      grant(s).organization_id = 'FOREIGN-ORG';
    },
  ],
  [
    'foreign unit',
    (s) => {
      grant(s).unit_id = 'OTHER-UNIT';
    },
  ],
  [
    'other user',
    (s) => {
      grant(s).user_id = 'OTHER-USER';
    },
  ],
  [
    'revoked membership',
    (s) => {
      s.state.UserUnit = [];
    },
  ],
  [
    'missing screen',
    (s) => {
      s.state.AccessProfile[0].permissions = ['screen.clinical'];
    },
  ],
  [
    'care-team scope',
    (s) => {
      grant(s).access_scope = 'care_team';
    },
  ],
  [
    'audit scope',
    (s) => {
      grant(s).access_scope = 'audit';
    },
  ],
  [
    'excessive grants',
    (s) => {
      s.state.ClinicalAccessGrant = Array.from({ length: 101 }, (_, i) => ({
        ...grant(s),
        id: `G-${i}`,
      }));
    },
  ],
])
  test(`operational access rejects ${label}`, async () => {
    const s = fixture();
    modify(s);
    await denied(s, { area: 'scheduling', action: 'workspace' });
  });
for (const action of ['search_patients', 'history', 'cortex_projection', 'create_resource'])
  test(`${action} has no alternate administrative bypass`, async () => {
    const s = fixture();
    s.state.ClinicalAccessGrant = [];
    await denied(
      s,
      {
        area: 'scheduling',
        action,
        query: 'TEST',
        entityType: 'CareAppointment',
        entityId: 'ANY',
        code: 'ROOM',
        name: 'TEST',
        resourceType: 'consultation_room',
      },
      { ...user, role: 'admin' },
    );
  });
for (const [area, role, scope, extraScreen] of [
  ['scheduling', 'registration', 'registration', 'screen.attendance'],
  ['attendance', 'registration', 'registration', 'screen.attendance'],
  ['beds', 'registration', 'registration', 'screen.attendance'],
  ['guides', 'registration', 'registration', 'screen.attendance'],
  ['scheduling', 'regulation', 'regulation', 'screen.regulation'],
  ['guides', 'regulation', 'regulation', 'screen.regulation'],
  ['guides', 'billing', 'billing', 'screen.billing'],
])
  test(`compatible ${role}/${scope} reads ${area} without narrative grant`, async () => {
    const s = fixture();
    Object.assign(grant(s), { clinical_role: role, access_scope: scope });
    s.state.AccessProfile[0].permissions = [`screen.${area}`, extraScreen];
    const r = await invoke(s, 'care', { area, action: 'workspace' });
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.ok(!JSON.stringify(r.data).includes('PRIVATE NARRATIVE'));
  });
test('read-only auditor cannot create resource or access command replay', async () => {
  const s = fixture();
  grant(s).clinical_role = 'auditor';
  await denied(s, {
    area: 'scheduling',
    action: 'create_resource',
    code: 'ROOM',
    name: 'TEST',
    resourceType: 'consultation_room',
  });
});
test('unit auditor may read authorized operational workspace', async () => {
  const s = fixture();
  grant(s).clinical_role = 'auditor';
  assert.equal((await invoke(s, 'care', { area: 'scheduling', action: 'workspace' })).status, 200);
});
test('revocation prevents returning cached command result', async () => {
  const s = fixture(),
    body = {
      area: 'scheduling',
      action: 'create_resource',
      commandId: 'SAME',
      code: 'ROOM',
      name: 'TEST',
      resourceType: 'consultation_room',
    },
    actor = { ...user, role: 'admin' };
  assert.equal((await invoke(s, 'care', body, actor)).status, 200);
  s.state.ClinicalAccessGrant = [];
  s.writes.length = 0;
  s.reads.length = 0;
  await denied(s, body, actor);
});
test('operation write permission is still required with a valid grant', async () => {
  const s = fixture();
  s.state.AccessProfile[0].permissions = ['screen.clinical', 'screen.scheduling'];
  await denied(s, { area: 'scheduling', action: 'create_resource' });
});
test('list units only includes compatible real grants even for admin', async () => {
  const s = fixture();
  const r = await invoke(
    s,
    'care',
    { area: 'scheduling', action: 'list_units' },
    { ...user, role: 'admin', organization_id: 'GLOBAL ADMIN LABEL' },
  );
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.data.units.map((u) => u.id),
    ['TEST-UNIT'],
  );
  assert.equal(s.writes.length, 0);
});
test('list units is empty without grant and reads no patient data', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant = [];
  const r = await invoke(
    s,
    'care',
    { area: 'scheduling', action: 'list_units' },
    { ...user, role: 'admin' },
  );
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.units, []);
  assert.ok(!s.reads.some((r) => sensitive.has(r.entity)));
});
test('compatible second grant remains available', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant.unshift({ ...grant(s), id: 'INVALID', clinical_role: 'billing' });
  assert.equal((await invoke(s, 'care', { area: 'scheduling', action: 'workspace' })).status, 200);
});
test('grant lookup for selected unit is bounded and contains no notes', async () => {
  const s = fixture();
  assert.equal((await invoke(s, 'care', { area: 'scheduling', action: 'workspace' })).status, 200);
  const r = s.reads.find((r) => r.entity === 'ClinicalAccessGrant');
  assert.equal(r.args[0].unit_id, 'TEST-UNIT');
  assert.equal(r.args[0].organization_id, 'TEST-ORG');
  assert.equal(r.args[0].user_id, user.id);
  assert.equal(r.args[2], 101);
  assert.ok(Array.isArray(r.args[4]));
  assert.ok(!r.args[4].includes('notes'));
});
test('administrator aggregate census remains authorized without identifiable-data grant', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant = [];
  const r = await invoke(
    s,
    'care',
    { action: 'cortex_census', area: 'attendance', purpose: 'operational_presence' },
    { ...user, role: 'admin' },
  );
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.ok(!JSON.stringify(r.data).includes('TEST-PATIENT'));
  assert.ok(!s.reads.some((r) => ['Patient', 'ClinicalRecord'].includes(r.entity)));
  assert.equal(s.writes.length, 1);
  assert.deepEqual(s.writes[0].row.references.patient_ids, []);
});
test('global admin retains operational access only for the unit with a real grant', async () => {
  const s = fixture(),
    actor = { ...user, role: 'admin', organization_id: 'GLOBAL ADMIN LABEL' };
  assert.equal(
    (await invoke(s, 'care', { area: 'scheduling', action: 'workspace' }, actor)).status,
    200,
  );
  s.reads.length = 0;
  s.writes.length = 0;
  await denied(s, { area: 'scheduling', action: 'workspace', unitId: 'OTHER-UNIT' }, actor);
});

for (const [area, action] of [
  ['scheduling', 'create_resource'],
  ['surgery', 'create_resource'],
  ['scheduling', 'set_resource_status'],
  ['surgery', 'set_resource_status'],
  ['scheduling', 'create_slot'],
  ['scheduling', 'set_slot_status'],
  ['scheduling', 'create_appointment'],
  ['scheduling', 'set_appointment_status'],
  ['attendance', 'set_appointment_status'],
  ['guides', 'create_authorization'],
  ['guides', 'set_authorization_status'],
  ['beds', 'create_bed'],
  ['beds', 'reserve_bed'],
  ['beds', 'occupy_bed'],
  ['beds', 'release_bed'],
  ['beds', 'transfer_bed'],
  ['beds', 'set_bed_availability'],
  ['surgery', 'create_surgical_case'],
  ['surgery', 'set_surgical_status'],
])
  test(`${area}/${action} requires actual entitlement before any command`, async () => {
    const s = fixture();
    s.state.ClinicalAccessGrant = [];
    await denied(s, { area, action }, { ...user, role: 'admin' });
  });
for (const [role, scope, area, permissions] of [
  ['physician', 'unit', 'scheduling', ['screen.scheduling']],
  ['billing', 'billing', 'guides', ['screen.guides']],
  ['regulation', 'regulation', 'guides', ['screen.guides']],
  ['registration', 'registration', 'scheduling', ['screen.scheduling']],
])
  test(`${role} requires the corresponding source screen as well as ${area}`, async () => {
    const s = fixture();
    Object.assign(grant(s), { clinical_role: role, access_scope: scope });
    s.state.AccessProfile[0].permissions = permissions;
    await denied(s, { area, action: 'workspace' });
  });
test('overbroad adapter grant results cannot authorize another tenant, user or revoked grant', async () => {
  for (const patch of [
    { organization_id: 'FOREIGN-ORG' },
    { unit_id: 'OTHER-UNIT' },
    { user_id: 'OTHER' },
    { status: 'revoked' },
  ]) {
    const s = fixture(),
      original = s.db,
      foreign = { ...grant(s), ...patch };
    s.db = new Proxy(original, {
      get(target, entity) {
        if (entity !== 'ClinicalAccessGrant') return target[entity];
        return { ...target[entity], filter: async () => [foreign] };
      },
    });
    await denied(s, { area: 'scheduling', action: 'workspace' });
  }
});
test('list grants fails closed above its aggregate authorization bound', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant = Array.from({ length: 1001 }, (_, i) => ({
    ...grant(s),
    id: `G-${i}`,
  }));
  const r = await invoke(s, 'care', { area: 'scheduling', action: 'list_units' });
  assert.equal(r.status, 403);
  assert.equal(r.data.units, undefined);
  assert.equal(s.reads.find((r) => r.entity === 'ClinicalAccessGrant').args[2], 1001);
});
test('list units uses the same grant validity and role policy, never adding a membership', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant.push({ ...grant(s), id: 'OTHER', unit_id: 'OTHER-UNIT' });
  const r = await invoke(s, 'care', { area: 'scheduling', action: 'list_units' });
  assert.deepEqual(
    r.data.units.map((u) => u.id),
    ['TEST-UNIT'],
  );
  assert.equal(s.writes.length, 0);
});
test('workspace still withholds its response when the read audit fails', async () => {
  const s = fixture();
  s.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
  const r = await invoke(s, 'care', { area: 'attendance', action: 'workspace' });
  assert.equal(r.status, 500);
  assert.equal(r.data.visits, undefined);
  assert.equal(r.data.patients, undefined);
});
