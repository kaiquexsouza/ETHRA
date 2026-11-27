import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';
const actions = [
  'create_patient',
  'update_patient',
  'create_visit',
  'professional_context',
  'break_glass',
];
const grant = seed().ClinicalAccessGrant[0];
const newPatient = { full_name: 'TEST ONLY New Person', birth_date: '2000-01-01' };
function tracked(initial = seed()) {
  const store = storage(initial),
    reads = [];
  return {
    ...store,
    reads,
    db: new Proxy(store.db, {
      get(target, name) {
        const entity = target[name];
        return {
          ...entity,
          async filter(query, sort, limit, skip, fields) {
            const rows = await entity.filter(query, sort, limit, skip, fields);
            reads.push({ name, query: structuredClone(query), limit, fields, rows });
            return rows;
          },
        };
      },
    }),
  };
}
const run = (store, action, extra = {}, actor = user) =>
  invoke(
    store,
    'clinical',
    {
      action,
      unitId: patient.unit_id,
      patientId: patient.id,
      patient: newPatient,
      justification: 'TEST ONLY explicit exceptional access request',
      ...extra,
    },
    actor,
  );
for (const action of actions) {
  for (const [label, change] of [
    ['missing grant', (s) => (s.ClinicalAccessGrant = [])],
    ['revoked grant', (s) => (s.ClinicalAccessGrant[0].status = 'revoked')],
    ['foreign grant', (s) => (s.ClinicalAccessGrant[0].organization_id = 'FOREIGN-ORG')],
    ['expired grant', (s) => (s.ClinicalAccessGrant[0].ends_at = '2000-01-01T00:00:00Z')],
    ['not started grant', (s) => (s.ClinicalAccessGrant[0].starts_at = '2999-01-01T00:00:00Z')],
  ])
    test(`${action}: admin does not bypass ${label}`, async () => {
      const initial = seed();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action, {}, { ...user, role: 'admin' });
      assert.equal(result.status, 403, JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    });
  for (const [label, change] of [
    ['inactive profile', (s) => (s.AccessProfile[0].status = 'inactive')],
    ['removed permission', (s) => (s.AccessProfile[0].permissions = [])],
    ['removed unit membership', (s) => (s.UserUnit = [])],
    ['inactive organization', (s) => (s.Organization[0].status = 'inactive')],
  ])
    test(`${action}: current session denies ${label}`, async () => {
      const initial = seed();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action);
      assert.ok([403, 404].includes(result.status), JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    });
  for (const preview of [{ preview: true }, { previewPermissions: ['screen.clinical'] }])
    test(`${action}: preview ${Object.keys(preview)[0]} has no effects`, async () => {
      const store = tracked();
      const result = await run(store, action, preview, { ...user, role: 'admin' });
      assert.equal(result.status, 403, JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    });
  test(`${action}: global admin with real grant preserves legitimate access`, async () => {
    const store = tracked();
    const result = await run(
      store,
      action,
      {},
      { ...user, role: 'admin', organization_id: 'GLOBAL ADMIN LABEL' },
    );
    assert.equal(result.status, 200, JSON.stringify(result));
    if (result.data.patient)
      assert.equal(result.data.patient.organization_id, patient.organization_id);
  });
  test(`${action}: multiple grants select compatible real grant`, async () => {
    const store = tracked(
      seed({
        ClinicalAccessGrant: [
          { ...grant, id: '0-BILLING', clinical_role: 'billing', access_scope: 'billing' },
          grant,
        ],
      }),
    );
    assert.equal((await run(store, action)).status, 200);
  });
}
for (const action of ['create_patient', 'update_patient', 'create_visit']) {
  for (const role of ['billing', 'regulation', 'auditor'])
    test(`${action}: ${role} cannot write through a unit/audit grant`, async () => {
      const store = tracked(
        seed({
          ClinicalAccessGrant: [
            { ...grant, clinical_role: role, access_scope: role === 'auditor' ? 'audit' : 'unit' },
          ],
        }),
      );
      const result = await run(store, action);
      assert.equal(result.status, 403, JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    });
  test(`${action}: registration grant with attendance permission remains usable`, async () => {
    const initial = seed();
    initial.ClinicalAccessGrant = [
      { ...grant, clinical_role: 'registration', access_scope: 'registration' },
    ];
    initial.AccessProfile[0].permissions = ['screen.attendance'];
    assert.equal((await run(tracked(initial), action)).status, 200);
  });
  test(`${action}: spoofed organization cannot cause writes`, async () => {
    const store = tracked();
    const result = await run(
      store,
      action,
      { patient: { ...newPatient, organization_id: 'FOREIGN-ORG' }, organizationId: 'FOREIGN-ORG' },
      { ...user, role: 'admin' },
    );
    assert.equal(result.status, 403, JSON.stringify(result));
    assert.equal(store.writes.length, 0);
  });
}
for (const action of ['update_patient', 'create_visit', 'break_glass']) {
  test(`${action}: mismatched explicit unit is rejected`, async () => {
    const store = tracked();
    const result = await run(store, action, { unitId: 'OTHER-UNIT' }, { ...user, role: 'admin' });
    assert.equal(result.status, 403, JSON.stringify(result));
    assert.equal(store.writes.length, 0);
  });
  test(`${action}: foreign patient does not leak or write`, async () => {
    const store = tracked(
      seed({ Patient: [{ ...patient, organization_id: 'FOREIGN-ORG', unit_id: 'FOREIGN-UNIT' }] }),
    );
    const result = await run(store, action);
    assert.ok([403, 404].includes(result.status));
    assert.equal(store.writes.length, 0);
    assert.equal(result.data.patient, undefined);
  });
}
test('care-team cannot create its own access to an unrelated patient, including existing break-glass', async () => {
  const store = tracked(
    seed({
      ClinicalAccessGrant: [{ ...grant, access_scope: 'care_team' }],
      ClinicalVisit: [{ ...visit, responsible_user_id: 'OTHER', care_team_user_ids: [] }],
      BreakGlassAccess: [
        {
          id: 'BG',
          user_id: user.id,
          patient_id: patient.id,
          status: 'active',
          expires_at: '2999-01-01T00:00:00Z',
        },
      ],
    }),
  );
  const result = await run(store, 'create_visit');
  assert.equal(result.status, 403, JSON.stringify(result));
  assert.equal(store.writes.length, 0);
});
test('care-team can open a new episode for a patient already in its authorized care', async () => {
  const store = tracked(seed({ ClinicalAccessGrant: [{ ...grant, access_scope: 'care_team' }] }));
  assert.equal((await run(store, 'create_visit')).status, 200);
  assert.ok(
    store.reads.some(
      (r) =>
        r.name === 'ClinicalVisit' &&
        r.query.patient_id === patient.id &&
        r.query.unit_id === patient.unit_id &&
        r.limit === 1,
    ),
  );
});
for (const action of ['create_patient', 'update_patient'])
  for (const field of ['cpf', 'cns'])
    test(`${action}: duplicate ${field} in another unit reports conflict without disclosing patient`, async () => {
      const duplicate = {
        ...patient,
        id: 'DUPLICATE',
        unit_id: 'OTHER-UNIT',
        [field]: '12345678900',
        full_name: 'DO NOT EXPOSE OTHER UNIT',
      };
      const store = tracked(seed({ Patient: [patient, duplicate] }));
      const result = await run(store, action, {
        patient: { ...newPatient, [field]: '12345678900' },
      });
      assert.equal(result.status, 409);
      assert.equal(result.data.patient, undefined);
      assert.equal(store.writes.length, 0);
      const query = store.reads.find((r) => r.name === 'Patient' && r.query[field]);
      assert.equal(query.limit, 2);
      assert.deepEqual(query.fields, ['id']);
      assert.ok(!JSON.stringify(result.data).includes('DO NOT EXPOSE'));
    });
test('patient create validates an explicit duplicate MR without returning its owner', async () => {
  const store = tracked();
  const result = await run(store, 'create_patient', {
    patient: { ...newPatient, medical_record_number: patient.medical_record_number },
  });
  assert.equal(result.status, 409);
  assert.equal(result.data.patient, undefined);
  assert.equal(store.writes.length, 0);
});
for (const action of ['create_patient', 'create_visit'])
  test(`${action}: generated numbers do not scan the patient/episode table or collide with identical counts`, async () => {
    const first = tracked(),
      second = tracked();
    const a = await run(first, action),
      b = await run(second, action);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const number = (result) =>
      action === 'create_patient'
        ? result.data.patient.medical_record_number
        : result.data.visit.visit_number;
    assert.notEqual(number(a), number(b));
    assert.ok(
      !first.reads.some(
        (r) =>
          ['Patient', 'ClinicalVisit'].includes(r.name) &&
          !r.query.id &&
          !r.query.patient_id &&
          !r.query.cpf &&
          !r.query.cns &&
          !r.query.medical_record_number,
      ),
    );
  });
test('break-glass justification is kept only in the governed exception, not duplicated to generic logs', async () => {
  const store = tracked();
  const result = await run(store, 'break_glass', {
    justification: 'PRIVATE-JUSTIFICATION-TEST-ONLY',
  });
  assert.equal(result.status, 200);
  assert.equal(store.state.BreakGlassAccess[0].justification, 'PRIVATE-JUSTIFICATION-TEST-ONLY');
  for (const name of ['ClinicalAccessLog', 'ActionSignature', 'AuditLedgerEvent'])
    assert.ok(!JSON.stringify(store.state[name]).includes('PRIVATE-JUSTIFICATION'));
});
