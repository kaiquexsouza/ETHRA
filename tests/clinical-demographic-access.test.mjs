import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';
const actions = ['get_patient', 'list_visits', 'search_patients'];
const grant = seed().ClinicalAccessGrant[0];
const ownPatient = {
  ...patient,
  full_name: 'TEST ONLY Ágata Lima',
  phone: 'PRIVATE-PHONE',
  address: 'PRIVATE-ADDRESS',
  extra_note: 'PRIVATE-EXTRA',
};
const otherPatient = { ...patient, id: 'UNRELATED-PATIENT', full_name: 'TEST ONLY Other Person' };
const base = (extra = {}) =>
  seed({
    Patient: [ownPatient, otherPatient],
    ClinicalVisit: [
      visit,
      {
        ...visit,
        id: 'UNRELATED-VISIT',
        patient_id: otherPatient.id,
        responsible_user_id: 'OTHER',
        care_team_user_ids: [],
        reason: 'UNRELATED-REASON',
      },
    ],
    ...extra,
  });
function tracked(initial) {
  const store = storage(initial),
    reads = [];
  const original = store.db;
  return {
    ...store,
    reads,
    db: new Proxy(original, {
      get(target, name) {
        const entity = target[name];
        return {
          ...entity,
          async filter(query, sort, limit, skip, fields) {
            const rows = await entity.filter(query, sort, limit, skip, fields);
            reads.push({
              name,
              query: structuredClone(query),
              limit,
              skip,
              fields,
              rows: structuredClone(rows),
            });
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
    { action, ...(action === 'search_patients' ? {} : { patientId: patient.id }), ...extra },
    actor,
  );
for (const action of actions) {
  for (const [label, change] of [
    [
      'no grant',
      (s) => {
        s.ClinicalAccessGrant = [];
      },
    ],
    [
      'revoked grant',
      (s) => {
        s.ClinicalAccessGrant[0].status = 'revoked';
      },
    ],
    [
      'foreign grant',
      (s) => {
        s.ClinicalAccessGrant[0].organization_id = 'FOREIGN-ORG';
      },
    ],
    [
      'expired grant',
      (s) => {
        s.ClinicalAccessGrant[0].ends_at = '2000-01-01T00:00:00Z';
      },
    ],
  ])
    test(`${action}: administrative role cannot bypass ${label}`, async () => {
      const initial = base();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action, {}, { ...user, role: 'admin' });
      assert.equal(result.status, 403, JSON.stringify(result));
      assert.equal(store.writes.length, 0);
      assert.equal(result.data.patient, undefined);
      assert.equal(result.data.patients, undefined);
      assert.equal(result.data.visits, undefined);
    });
  for (const [label, change] of [
    [
      'inactive profile',
      (s) => {
        s.AccessProfile[0].status = 'inactive';
      },
    ],
    [
      'removed permission',
      (s) => {
        s.AccessProfile[0].permissions = [];
      },
    ],
    [
      'revoked membership',
      (s) => {
        s.UserUnit = [];
      },
    ],
  ])
    test(`${action}: actual session policy rejects ${label}`, async () => {
      const initial = base();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action);
      assert.equal(result.status, 403, JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    });
  test(`${action}: explicit persona preview cannot retrieve patient details`, async () => {
    const store = tracked(base());
    const result = await run(store, action, { preview: true }, { ...user, role: 'admin' });
    assert.equal(result.status, 403);
    assert.equal(store.writes.length, 0);
  });
  test(`${action}: a care-team grant never becomes unit-wide because actor is admin`, async () => {
    const initial = base({ ClinicalAccessGrant: [{ ...grant, access_scope: 'care_team' }] });
    const store = tracked(initial);
    const result = await run(
      store,
      action,
      action === 'search_patients' ? {} : { patientId: otherPatient.id },
      { ...user, role: 'admin' },
    );
    if (action === 'search_patients') {
      assert.equal(result.status, 200, JSON.stringify(result));
      assert.deepEqual(
        result.data.patients.map((p) => p.id),
        [patient.id],
      );
    } else {
      assert.equal(result.status, 403);
      assert.equal(store.writes.length, 0);
    }
  });
  test(`${action}: global admin organization label is not mistaken for a tenant`, async () => {
    const store = tracked(base());
    const result = await run(
      store,
      action,
      {},
      { ...user, role: 'admin', organization_id: 'GLOBAL-LABEL' },
    );
    assert.equal(result.status, 200, JSON.stringify(result));
    if (action === 'search_patients') assert.equal(result.data.patients.length, 2);
  });
}
for (const [role, permission] of [
  ['billing', 'screen.billing'],
  ['regulation', 'screen.regulation'],
  ['registration', 'screen.attendance'],
]) {
  for (const action of actions)
    test(`${action}: ${role} with its own screen permission receives only operational data`, async () => {
      const initial = base({
        ClinicalAccessGrant: [{ ...grant, clinical_role: role, access_scope: role }],
      });
      initial.AccessProfile[0].permissions = [permission];
      const store = tracked(initial);
      const result = await run(store, action);
      assert.equal(result.status, 200, JSON.stringify(result));
      assert.doesNotMatch(
        JSON.stringify(result.data),
        /PRIVATE-EXTRA|PRIVATE NARRATIVE NOT FOR OPERATIONS|UNRELATED-REASON/,
      );
      if (action === 'list_visits') {
        assert.equal(result.data.restricted, true);
        assert.equal(result.data.visits[0].reason, undefined);
        assert.ok(
          store.reads
            .filter((r) => r.name === 'ClinicalVisit')
            .every((r) => r.fields && !r.fields.includes('reason')),
        );
      }
      if (action === 'search_patients') {
        assert.doesNotMatch(JSON.stringify(result.data), /PRIVATE-PHONE|PRIVATE-ADDRESS/);
        assert.ok(
          store.reads
            .filter((r) => r.name === 'Patient')
            .every((r) => r.fields && !r.fields.includes('address')),
        );
      }
    });
}
test('billing permission cannot use a physicians clinical grant to obtain operational patient access', async () => {
  const initial = base();
  initial.AccessProfile[0].permissions = ['screen.billing'];
  const store = tracked(initial);
  const result = await run(store, 'list_visits');
  assert.equal(result.status, 403);
  assert.equal(store.writes.length, 0);
});
test('foreign organization and unit episodes are excluded even if patient ID matches', async () => {
  const store = tracked(
    base({
      ClinicalVisit: [
        visit,
        { ...visit, id: 'WRONG-UNIT', unit_id: 'OTHER-UNIT' },
        { ...visit, id: 'WRONG-ORG', organization_id: 'FOREIGN-ORG' },
      ],
    }),
  );
  const result = await run(store, 'list_visits');
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.deepEqual(
    result.data.visits.map((v) => v.id),
    [visit.id],
  );
});
test('demographic get ignores injected undeclared patient properties and free-text audit purpose', async () => {
  const store = tracked(base());
  const result = await run(store, 'get_patient', { purpose: 'PRIVATE-PURPOSE' });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.doesNotMatch(JSON.stringify(result.data), /PRIVATE-EXTRA/);
  assert.doesNotMatch(
    JSON.stringify(store.writes),
    /PRIVATE-PURPOSE|PRIVATE-PHONE|PRIVATE-ADDRESS/,
  );
});
test('search requires an explicit authorized unit and rejects conflicting organization', async () => {
  for (const extra of [
    { unitId: '' },
    { organizationId: 'FOREIGN-ORG' },
    { unitId: 'OTHER-UNIT' },
  ]) {
    const store = tracked(base());
    const result = await run(store, 'search_patients', extra);
    assert.ok([400, 403].includes(result.status), JSON.stringify(result));
    assert.equal(store.writes.length, 0);
  }
});
test('patient search beyond first 500 uses bounded server filter, accents and letter case', async () => {
  const rows = Array.from({ length: 800 }, (_, i) => ({
    ...ownPatient,
    id: 'TEST-P-' + i,
    full_name: 'TEST ONLY filler ' + i,
  }));
  rows.push({ ...ownPatient, id: 'TEST-NEEDLE' });
  const store = tracked(base({ Patient: rows }));
  const result = await run(store, 'search_patients', { query: 'agata lima' });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.deepEqual(
    result.data.patients.map((p) => p.id),
    ['TEST-NEEDLE'],
  );
  const reads = store.reads.filter((r) => r.name === 'Patient');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].limit, 51);
  assert.equal(reads[0].query.unit_id, patient.unit_id);
  assert.equal(reads[0].query.organization_id, patient.organization_id);
  assert.ok(reads[0].query.$or);
  assert.equal(reads[0].rows.length, 1);
});
test('search input is literal and cannot inject a regular expression', async () => {
  const store = tracked(
    base({
      Patient: [ownPatient, { ...ownPatient, id: 'LITERAL', full_name: 'TEST ONLY .* literal' }],
    }),
  );
  const result = await run(store, 'search_patients', { query: '.*' });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.deepEqual(
    result.data.patients.map((p) => p.id),
    ['LITERAL'],
  );
});
test('search returns first 50 and explicitly indicates more, without scanning all candidates', async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({ ...ownPatient, id: 'TEST-VOLUME-' + i }));
  const store = tracked(base({ Patient: rows }));
  const result = await run(store, 'search_patients');
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.patients.length, 50);
  assert.equal(result.data.has_more, true);
  assert.equal(result.data.complete, false);
  assert.match(result.data.message, /refin|especific/i);
  assert.equal(store.reads.filter((r) => r.name === 'Patient')[0].rows.length, 51);
});
test('search audit is minimal and failure withholds patient results', async () => {
  const store = tracked(base());
  const result = await run(store, 'search_patients', { query: 'agata' });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(store.state.CareOperationEvent.length, 1);
  assert.deepEqual(store.state.CareOperationEvent[0].references.patient_ids, [patient.id]);
  assert.doesNotMatch(
    JSON.stringify(store.writes),
    /Ágata|DO-NOT-EXPOSE|PRIVATE-PHONE|PRIVATE-ADDRESS/,
  );
  const fail = tracked(base());
  fail.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
  const denied = await run(fail, 'search_patients');
  assert.equal(denied.status, 500);
  assert.equal(denied.data.patients, undefined);
});
test('patient and episode read audit failures return no content', async () => {
  for (const action of ['get_patient', 'list_visits']) {
    const store = tracked(base());
    store.failNext.push({ entity: 'ClinicalAccessLog', operation: 'create' });
    const result = await run(store, action);
    assert.equal(result.status, 500);
    assert.equal(result.data.patient, undefined);
    assert.equal(result.data.visits, undefined);
  }
});
test('501 authorized episodes are paged without silently dropping older visits', async () => {
  const store = tracked(
    base({
      ClinicalVisit: Array.from({ length: 501 }, (_, i) => ({ ...visit, id: 'TEST-VISIT-' + i })),
    }),
  );
  const result = await run(store, 'list_visits');
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.visits.length, 501);
  assert.equal(result.data.complete, true);
});
test('mixed grants do not turn broad operational visibility into clinical narrative access', async () => {
  const initial = base({
    ClinicalAccessGrant: [
      { ...grant, id: 'A-CARE', access_scope: 'care_team' },
      { ...grant, id: 'B-BILLING', clinical_role: 'billing', access_scope: 'billing' },
    ],
  });
  const store = tracked(initial);
  const result = await run(store, 'list_visits', { patientId: otherPatient.id });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.restricted, true);
  assert.doesNotMatch(JSON.stringify(result.data), /UNRELATED-REASON/);
  const narrative = await run(store, 'patient_summary', { patientId: otherPatient.id });
  assert.equal(narrative.status, 403);
  assert.equal(narrative.data.summary, undefined);
});
test('empty care-team search is audited without reading all patient demographics', async () => {
  const store = tracked(
    base({ ClinicalAccessGrant: [{ ...grant, access_scope: 'care_team' }], ClinicalVisit: [] }),
  );
  const result = await run(store, 'search_patients');
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.deepEqual(result.data.patients, []);
  assert.equal(result.data.complete, true);
  assert.equal(
    store.reads.some((r) => r.name === 'Patient'),
    false,
  );
  assert.deepEqual(store.state.CareOperationEvent[0].references.patient_ids, []);
});
test('excessively long search text fails before querying patients or writing audit', async () => {
  const store = tracked(base());
  const result = await run(store, 'search_patients', { query: 'x'.repeat(129) });
  assert.equal(result.status, 400);
  assert.equal(
    store.reads.some((r) => r.name === 'Patient'),
    false,
  );
  assert.equal(store.writes.length, 0);
});
