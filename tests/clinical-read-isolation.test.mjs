import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';
const actions = ['patient_summary', 'list_records', 'export_record'];
const grant = seed().ClinicalAccessGrant[0];
const note = (id, visitId = visit.id, extra = {}) => ({
  id,
  organization_id: patient.organization_id,
  unit_id: patient.unit_id,
  patient_id: patient.id,
  visit_id: visitId,
  record_type: 'medical_note',
  status: 'signed',
  content: { text: id },
  author_user_id: user.id,
  signed_at: '2026-01-01T12:00:00Z',
  ...extra,
});
const base = (extra = {}) =>
  seed({
    ClinicalAccessGrant: [{ ...grant, access_scope: 'care_team' }],
    ClinicalVisit: [
      { ...visit, status: 'in_progress' },
      {
        ...visit,
        id: 'UNRELATED-VISIT',
        responsible_user_id: 'OTHER',
        care_team_user_ids: [],
        reason: 'UNRELATED-VISIT-NARRATIVE',
      },
    ],
    ClinicalRecord: [note('AUTHORIZED-NARRATIVE'), note('UNRELATED-NARRATIVE', 'UNRELATED-VISIT')],
    ...extra,
  });
function tracked(initial) {
  const store = storage(initial);
  const reads = [];
  const db = new Proxy(store.db, {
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
            fields,
            rows: structuredClone(rows),
          });
          return rows;
        },
      };
    },
  });
  return { ...store, db, reads };
}
const run = (store, action, body = {}, actor = user) =>
  invoke(store, 'clinical', { action, patientId: patient.id, ...body }, actor);
const noPayload = (result) => {
  for (const key of ['patient', 'records', 'timeline', 'summary', 'export'])
    assert.equal(result.data[key], undefined);
};
for (const action of actions) {
  test(`${action}: care-team scope excludes other episodes before narrative read`, async () => {
    const store = tracked(base());
    const result = await run(store, action);
    assert.equal(result.status, 200, JSON.stringify(result));
    const text = JSON.stringify(result.data);
    assert.match(text, /AUTHORIZED-NARRATIVE/);
    assert.doesNotMatch(text, /UNRELATED-NARRATIVE|UNRELATED-VISIT-NARRATIVE/);
    const narrativeReads = store.reads.filter((r) => r.name === 'ClinicalRecord');
    assert.ok(narrativeReads.length > 0);
    for (const r of narrativeReads) {
      assert.equal(r.query.organization_id, patient.organization_id);
      assert.equal(r.query.unit_id, patient.unit_id);
      assert.equal(r.query.patient_id, patient.id);
      assert.ok(r.limit <= 250);
      assert.ok(r.rows.every((x) => x.visit_id === visit.id));
    }
    assert.ok(
      store.reads
        .filter((r) => r.name === 'ClinicalVisit')
        .every((r) => !r.rows.some((x) => x.reason === 'UNRELATED-VISIT-NARRATIVE')),
    );
    assert.equal(store.state.ClinicalAccessLog.length, 1);
    assert.ok(
      store.writes.every((w) =>
        ['ClinicalAccessLog', 'ActionSignature', 'AuditLedgerEvent'].includes(w.entity),
      ),
    );
    if (action === 'export_record') {
      assert.equal(result.data.manifest.scope, 'care_team_history');
      assert.equal(result.data.manifest.complete, true);
      assert.equal(result.data.export.visits.length, 1);
    }
  });
  for (const [label, change] of [
    [
      'no real grant',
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
      'expired grant',
      (s) => {
        s.ClinicalAccessGrant[0].ends_at = '2000-01-01T00:00:00Z';
      },
    ],
    [
      'foreign grant',
      (s) => {
        s.ClinicalAccessGrant[0].organization_id = 'FOREIGN-ORG';
      },
    ],
  ])
    test(`${action}: admin does not bypass ${label}`, async () => {
      const initial = base();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action, {}, { ...user, role: 'admin' });
      assert.equal(result.status, 403);
      noPayload(result);
      assert.equal(store.writes.length, 0);
      assert.equal(
        store.reads.some((r) => r.name === 'ClinicalRecord'),
        false,
      );
    });
  for (const [label, change] of [
    [
      'inactive profile',
      (s) => {
        s.AccessProfile[0].status = 'inactive';
      },
    ],
    [
      'missing permission',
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
    test(`${action}: central session policy rejects ${label}`, async () => {
      const initial = base();
      change(initial);
      const store = tracked(initial);
      const result = await run(store, action);
      assert.equal(result.status, 403);
      noPayload(result);
      assert.equal(store.writes.length, 0);
    });
  test(`${action}: explicit unrelated episode cannot fall back to another authorized episode`, async () => {
    const store = tracked(base());
    const result = await run(store, action, { visitId: 'UNRELATED-VISIT' });
    assert.equal(result.status, 403);
    noPayload(result);
    assert.equal(store.writes.length, 0);
    assert.equal(
      store.reads.some((r) => r.name === 'ClinicalRecord'),
      false,
    );
  });
  test(`${action}: explicit preview never returns clinical narrative`, async () => {
    const store = tracked(base());
    const result = await run(store, action, { preview: true }, { ...user, role: 'admin' });
    assert.equal(result.status, 403);
    noPayload(result);
    assert.equal(store.writes.length, 0);
  });
  test(`${action}: authorized unit grant excludes contaminated foreign scope and orphan records`, async () => {
    const store = tracked(
      base({
        ClinicalAccessGrant: [grant],
        ClinicalRecord: [
          note('AUTHORIZED-NARRATIVE'),
          note('FOREIGN-ORG-NARRATIVE', visit.id, { organization_id: 'FOREIGN-ORG' }),
          note('FOREIGN-UNIT-NARRATIVE', visit.id, { unit_id: 'OTHER-UNIT' }),
          note('ORPHAN-NARRATIVE', 'MISSING-VISIT'),
        ],
      }),
    );
    const result = await run(store, action);
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.doesNotMatch(
      JSON.stringify(result.data),
      /FOREIGN-ORG-NARRATIVE|FOREIGN-UNIT-NARRATIVE|ORPHAN-NARRATIVE/,
    );
  });
  test(`${action}: audit failure withholds all clinical content`, async () => {
    const store = tracked(base());
    store.failNext.push({ entity: 'ClinicalAccessLog', operation: 'create' });
    const result = await run(store, action);
    assert.equal(result.status, 500);
    noPayload(result);
    assert.doesNotMatch(JSON.stringify(result.data), /AUTHORIZED-NARRATIVE/);
  });
  test(`${action}: purpose audit uses controlled text without submitted narrative`, async () => {
    const store = tracked(base());
    const result = await run(store, action, { purpose: 'PRIVATE-PURPOSE-NARRATIVE' });
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.doesNotMatch(
      JSON.stringify(store.writes),
      /PRIVATE-PURPOSE-NARRATIVE|AUTHORIZED-NARRATIVE|UNRELATED-NARRATIVE/,
    );
  });
  test(`${action}: multiple grants choose an authorized clinical scope without relying on order`, async () => {
    const store = tracked(
      base({
        ClinicalAccessGrant: [
          { ...grant, id: 'A-BILLING', clinical_role: 'billing', access_scope: 'billing' },
          { ...grant, id: 'B-CLINICAL' },
        ],
      }),
    );
    const result = await run(store, action);
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.match(JSON.stringify(result.data), /UNRELATED-NARRATIVE/);
  });
  test(`${action}: billing role cannot read narrative even with unit scope`, async () => {
    const store = tracked(
      base({ ClinicalAccessGrant: [{ ...grant, clinical_role: 'billing', access_scope: 'unit' }] }),
    );
    const result = await run(store, action);
    assert.equal(result.status, 403);
    noPayload(result);
    assert.equal(store.writes.length, 0);
  });
}
test('record listing traverses all pages instead of silently truncating at 500', async () => {
  const store = tracked(
    base({
      ClinicalAccessGrant: [grant],
      ClinicalRecord: Array.from({ length: 501 }, (_, i) => note('TEST-RECORD-' + i)),
    }),
  );
  const result = await run(store, 'list_records', { visitId: visit.id });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.records.length, 501);
  assert.equal(result.data.history_complete, true);
});
for (const action of actions)
  test(`${action}: over-budget history fails closed instead of reporting a partial chart`, async () => {
    const store = tracked(
      base({
        ClinicalAccessGrant: [grant],
        ClinicalRecord: Array.from({ length: 5001 }, (_, i) => note('TEST-VOLUME-' + i)),
      }),
    );
    const result = await run(store, action);
    assert.equal(result.status, 413);
    noPayload(result);
    assert.equal(store.writes.length, 0);
  });
test('export fetches only signatures for authorized records and excludes snapshots', async () => {
  const store = tracked(
    base({
      ActionSignature: [
        {
          id: 'SIG-A',
          organization_id: patient.organization_id,
          unit_id: patient.unit_id,
          entity_type: 'clinical',
          entity_id: 'AUTHORIZED-NARRATIVE',
          snapshot: { secret: 'SIGNATURE-SECRET' },
        },
        {
          id: 'SIG-U',
          organization_id: patient.organization_id,
          unit_id: patient.unit_id,
          entity_type: 'clinical',
          entity_id: 'UNRELATED-NARRATIVE',
          snapshot: { secret: 'UNRELATED-SIGNATURE' },
        },
      ],
    }),
  );
  const result = await run(store, 'export_record');
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.export.signatures.length, 1);
  assert.equal(result.data.export.signatures[0].id, 'SIG-A');
  assert.doesNotMatch(JSON.stringify(result.data), /SIGNATURE-SECRET|UNRELATED-SIGNATURE/);
  for (const read of store.reads.filter((r) => r.name === 'ActionSignature')) {
    assert.equal(read.query.unit_id, patient.unit_id);
    assert.deepEqual(read.query.entity_id, { $in: ['AUTHORIZED-NARRATIVE'] });
    assert.ok(read.fields && !read.fields.includes('snapshot'));
  }
});
test('export ledger failure withholds package and does not modify clinical business records', async () => {
  const store = tracked(base());
  store.failNext.push({ entity: 'AuditLedgerEvent', operation: 'create' });
  const result = await run(store, 'export_record');
  assert.equal(result.status, 500);
  noPayload(result);
  assert.ok(store.writes.every((w) => ['ClinicalAccessLog', 'ActionSignature'].includes(w.entity)));
});
test('an existing explicit break-glass is scoped to patient, actor and unit and never created by reads', async () => {
  const bg = {
    id: 'TEST-BG',
    organization_id: patient.organization_id,
    unit_id: patient.unit_id,
    patient_id: patient.id,
    user_id: user.id,
    status: 'active',
    requested_at: '2020-01-01T00:00:00Z',
    expires_at: '2099-01-01T00:00:00Z',
    review_status: 'validated',
  };
  const store = tracked(base({ BreakGlassAccess: [bg] }));
  const result = await run(store, 'list_records', { visitId: 'UNRELATED-VISIT' });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.match(JSON.stringify(result.data), /UNRELATED-NARRATIVE/);
  assert.equal(store.state.ClinicalAccessLog[0].break_glass_id, bg.id);
  assert.deepEqual(store.state.BreakGlassAccess, [bg]);
  for (const patch of [
    { unit_id: 'OTHER-UNIT' },
    { organization_id: 'FOREIGN-ORG' },
    { status: 'revoked' },
    { review_status: 'questioned' },
    { expires_at: '2000-01-01T00:00:00Z' },
  ]) {
    const denied = tracked(base({ BreakGlassAccess: [{ ...bg, ...patch }] }));
    const res = await run(denied, 'list_records', { visitId: 'UNRELATED-VISIT' });
    assert.equal(res.status, 403);
    noPayload(res);
    assert.equal(denied.writes.length, 0);
  }
});
test('unit-scoped administrator with a real clinical grant remains authorized despite textual organization', async () => {
  const store = tracked(base({ ClinicalAccessGrant: [grant] }));
  const result = await run(
    store,
    'patient_summary',
    {},
    { ...user, role: 'admin', organization_id: 'GLOBAL-ADMIN-LABEL' },
  );
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.match(JSON.stringify(result.data), /AUTHORIZED-NARRATIVE/);
});
for (const action of actions) {
  test(`${action}: another author's draft is not fetched as clinical narrative`, async () => {
    const store = tracked(
      base({
        ClinicalAccessGrant: [grant],
        ClinicalRecord: [
          note('AUTHORIZED-NARRATIVE'),
          note('OTHER-DRAFT-SECRET', visit.id, { status: 'draft', author_user_id: 'OTHER' }),
          note('OWN-DRAFT', visit.id, { status: 'draft' }),
        ],
      }),
    );
    const result = await run(store, action);
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.doesNotMatch(JSON.stringify(result.data), /OTHER-DRAFT-SECRET/);
    assert.ok(
      store.reads
        .filter((r) => r.name === 'ClinicalRecord')
        .every((r) => !r.rows.some((x) => x.id === 'OTHER-DRAFT-SECRET')),
    );
    if (action === 'list_records') assert.equal(result.data.drafts[0].id, 'OWN-DRAFT');
    else
      assert.ok(
        store.reads
          .filter((r) => r.name === 'ClinicalRecord')
          .every((r) => !r.rows.some((x) => x.id === 'OWN-DRAFT')),
      );
  });
  test(`${action}: relationship revoked between index and full episode read withholds content`, async () => {
    const store = tracked(base());
    const original = store.db;
    store.db = new Proxy(original, {
      get(target, name) {
        const entity = target[name];
        if (name !== 'ClinicalVisit') return entity;
        return {
          ...entity,
          async filter(query, sort, limit, skip, fields) {
            if (query.id) {
              store.state.ClinicalVisit.find((v) => v.id === visit.id).care_team_user_ids = [];
              store.state.ClinicalVisit.find((v) => v.id === visit.id).responsible_user_id =
                'OTHER';
            }
            return entity.filter(query, sort, limit, skip, fields);
          },
        };
      },
    });
    const result = await run(store, action);
    assert.equal(result.status, 409);
    noPayload(result);
    assert.equal(
      store.reads.some((r) => r.name === 'ClinicalRecord'),
      false,
    );
    assert.equal(store.writes.length, 0);
  });
}
test('exactly 5000 authorized records remain complete while timeline reports its visible 200-record limit', async () => {
  const store = tracked(
    base({
      ClinicalAccessGrant: [grant],
      ClinicalRecord: Array.from({ length: 5000 }, (_, i) => note('TEST-BOUNDARY-' + i)),
    }),
  );
  const result = await run(store, 'patient_summary');
  assert.equal(result.status, 200, JSON.stringify(result.status));
  assert.equal(result.data.history_complete, true);
  assert.equal(result.data.summary.signed_records_count, 5000);
  assert.equal(result.data.timeline_complete, false);
  assert.equal(result.data.timeline.length, 200);
});
