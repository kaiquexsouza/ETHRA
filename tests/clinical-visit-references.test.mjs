import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';
const grant = seed().ClinicalAccessGrant[0];
const department = {
  id: user.department_id,
  organization_id: patient.organization_id,
  status: 'active',
};
const target = { ...user, id: 'TARGET', full_name: 'TEST ONLY Assigned clinician' };
const targetGrant = { ...grant, id: 'TARGET-GRANT', user_id: target.id, access_scope: 'care_team' };
const targetLink = { ...seed().UserUnit[0], id: 'TARGET-LINK', user_id: target.id };
const regulation = {
  id: 'TEST-REGULATION',
  organization_id: patient.organization_id,
  unit_id: patient.unit_id,
  patient_id: patient.id,
  status: 'authorized',
  clinical_summary: 'PRIVATE-REGULATION-NARRATIVE',
};
const base = (extra = {}) =>
  structuredClone(
    seed({
      Department: [department],
      User: [user, target],
      UserUnit: [...seed().UserUnit, targetLink],
      ClinicalAccessGrant: [grant, targetGrant],
      RegulationRequest: [regulation],
      ...extra,
    }),
  );
function tracked(initial = base()) {
  const store = storage(initial),
    reads = [];
  return {
    ...store,
    reads,
    db: new Proxy(store.db, {
      get(db, name) {
        const entity = db[name];
        return {
          ...entity,
          async filter(query, sort, limit, skip, fields) {
            const rows = await entity.filter(query, sort, limit, skip, fields);
            reads.push({ name, query, limit, fields, rows });
            return rows;
          },
        };
      },
    }),
  };
}
const run = (store, extra = {}, actor = user) =>
  invoke(store, 'clinical', { action: 'create_visit', patientId: patient.id, ...extra }, actor);
async function rejected(store, extra = {}) {
  const result = await run(store, extra);
  assert.ok([400, 403, 409].includes(result.status), JSON.stringify(result));
  assert.equal(store.writes.length, 0);
  assert.equal(result.data.visit, undefined);
  return result;
}
for (const field of ['responsible_user_id', 'care_team_user_ids']) {
  const value = (id) => (field === 'responsible_user_id' ? id : [id]);
  for (const [label, change] of [
    ['unknown user', (s) => (s.User = s.User.filter((u) => u.id !== target.id))],
    ['inactive user', (s) => (s.User[1].status = 'inactive')],
    ['foreign organization', (s) => (s.User[1].organization_id = 'FOREIGN-ORG')],
    [
      'missing unit membership',
      (s) => (s.UserUnit = s.UserUnit.filter((l) => l.user_id !== target.id)),
    ],
    [
      'missing grant',
      (s) => (s.ClinicalAccessGrant = s.ClinicalAccessGrant.filter((g) => g.user_id !== target.id)),
    ],
    ['expired grant', (s) => (s.ClinicalAccessGrant[1].ends_at = '2000-01-01T00:00:00Z')],
    [
      'billing-only grant',
      (s) =>
        Object.assign(s.ClinicalAccessGrant[1], {
          clinical_role: 'billing',
          access_scope: 'billing',
        }),
    ],
    [
      'audit-only grant',
      (s) =>
        Object.assign(s.ClinicalAccessGrant[1], {
          clinical_role: 'auditor',
          access_scope: 'audit',
        }),
    ],
    [
      'inactive profile',
      (s) => {
        s.User[1].access_profile_id = 'INACTIVE';
        s.AccessProfile.push({ ...s.AccessProfile[0], id: 'INACTIVE', status: 'inactive' });
      },
    ],
  ])
    test(`visit ${field} rejects ${label} before any mutation`, async () => {
      const initial = base();
      change(initial);
      await rejected(tracked(initial), { [field]: value(target.id) });
    });
  test(`visit ${field} accepts active clinician in the same unit`, async () => {
    const store = tracked();
    const result = await run(store, { [field]: value(target.id) });
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.ok(result.data.visit.care_team_user_ids.includes(target.id));
  });
}
for (const [label, row] of [
  ['foreign', { ...department, organization_id: 'FOREIGN-ORG' }],
  ['inactive', { ...department, status: 'inactive' }],
  ['missing', null],
])
  test(`visit rejects ${label} department`, async () => {
    await rejected(tracked(base({ Department: row ? [row] : [] })), {
      department_id: department.id,
    });
  });
test('visit accepts a department shared by the organization without inventing unit membership', async () => {
  const store = tracked();
  const result = await run(store, { department_id: department.id });
  assert.equal(result.status, 200);
  assert.equal(result.data.visit.department_id, department.id);
  const read = store.reads.find((r) => r.name === 'Department');
  assert.equal(read.query.organization_id, patient.organization_id);
  assert.equal(read.query.unit_id, undefined);
  assert.equal(read.limit, 2);
});
for (const [label, patch] of [
  ['other patient', { patient_id: 'OTHER' }],
  ['other unit', { unit_id: 'OTHER-UNIT' }],
  ['other organization', { organization_id: 'FOREIGN-ORG' }],
  ['cancelled', { status: 'cancelled' }],
  ['not authorized', { status: 'requested' }],
  ['returned', { status: 'returned' }],
  ['attended', { status: 'attended' }],
  ['scheduled', { status: 'scheduled' }],
  ['already linked visit', { visit_id: 'EXISTING' }],
  ['already linked appointment', { appointment_id: 'APPOINTMENT' }],
])
  test(`visit rejects regulation ${label}`, async () => {
    const result = await rejected(
      tracked(base({ RegulationRequest: [{ ...regulation, ...patch }] })),
      { regulation_request_id: regulation.id },
    );
    assert.ok(!JSON.stringify(result).includes('PRIVATE-REGULATION'));
  });
test('visit rejects missing regulation without mutations', async () => {
  await rejected(tracked(base({ RegulationRequest: [] })), {
    regulation_request_id: regulation.id,
  });
});
test('visit rejects an origin already used by another episode even if reverse link is missing', async () => {
  await rejected(
    tracked(base({ ClinicalVisit: [{ ...visit, regulation_request_id: regulation.id }] })),
    { regulation_request_id: regulation.id },
  );
});
test('visit can reference an authorized unlinked origin using metadata only', async () => {
  const store = tracked();
  const result = await run(store, { regulation_request_id: regulation.id });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.visit.regulation_request_id, regulation.id);
  const read = store.reads.find((r) => r.name === 'RegulationRequest');
  assert.equal(read.limit, 2);
  assert.ok(!read.fields.includes('clinical_summary'));
  assert.ok(!JSON.stringify(read.rows).includes('PRIVATE-REGULATION'));
  assert.equal(store.writes.filter((w) => w.entity === 'RegulationRequest').length, 0);
});
for (const patch of [{ status: 'inactive' }, { status: 'merged' }, { deceased: true }])
  test(`visit rejects patient ${JSON.stringify(patch)}`, async () => {
    await rejected(tracked(base({ Patient: [{ ...patient, ...patch }] })));
  });
test('registration opens an unassigned episode without declaring its operator to be a clinician', async () => {
  const initial = base();
  initial.ClinicalAccessGrant = [
    { ...grant, clinical_role: 'registration', access_scope: 'registration' },
  ];
  initial.AccessProfile[0].permissions = ['screen.attendance'];
  const store = tracked(initial);
  const result = await run(store);
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.visit.responsible_user_id, '');
  assert.deepEqual(result.data.visit.care_team_user_ids, []);
  assert.equal(result.data.visit.status, 'open');
});
test('registration cannot explicitly assign itself as a clinical member', async () => {
  const initial = base();
  initial.ClinicalAccessGrant = [
    { ...grant, clinical_role: 'registration', access_scope: 'registration' },
  ];
  await rejected(tracked(initial), { responsible_user_id: user.id });
});
test('registration can assign a separately authorized clinician without joining its team', async () => {
  const initial = base();
  initial.ClinicalAccessGrant[0] = {
    ...grant,
    clinical_role: 'registration',
    access_scope: 'registration',
  };
  const result = await run(tracked(initial), { responsible_user_id: target.id });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.visit.responsible_user_id, target.id);
  assert.deepEqual(result.data.visit.care_team_user_ids, [target.id]);
  assert.equal(result.data.visit.status, 'open');
});
test('care-team scoped author cannot use a new episode to add another person to the patient scope', async () => {
  const initial = base();
  initial.ClinicalAccessGrant[0].access_scope = 'care_team';
  await rejected(tracked(initial), { care_team_user_ids: [target.id] });
});
test('care-team scoped author can open its own episode for the existing patient', async () => {
  const initial = base();
  initial.ClinicalAccessGrant[0].access_scope = 'care_team';
  const result = await run(tracked(initial));
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.visit.care_team_user_ids, [user.id]);
});
for (const value of ['TARGET', [{}], Array.from({ length: 26 }, (_, i) => `TARGET-${i}`)])
  test(`visit rejects malformed or excessive team ${typeof value === 'string' ? 'string' : value.length}`, async () => {
    await rejected(tracked(), { care_team_user_ids: value });
  });
test('visit deduplicates members and includes its authorized responsible in the team', async () => {
  const result = await run(tracked(), {
    responsible_user_id: target.id,
    care_team_user_ids: [target.id, user.id, target.id],
  });
  assert.equal(result.status, 200);
  assert.deepEqual(new Set(result.data.visit.care_team_user_ids), new Set([user.id, target.id]));
  assert.equal(result.data.visit.care_team_user_ids.length, 2);
});
test('global admin actor still needs a clinical grant and can open its own authorized episode', async () => {
  const result = await run(
    tracked(),
    {},
    { ...user, role: 'admin', organization_id: 'GLOBAL ADMIN LABEL' },
  );
  assert.equal(result.status, 200);
  assert.equal(result.data.visit.responsible_user_id, user.id);
});
