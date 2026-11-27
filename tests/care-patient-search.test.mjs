import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, patient, user } from './hospital-operations-fixture.mjs';
const person = {
  ...patient,
  full_name: 'TEST ONLY Ágata Lima',
  social_name: 'TEST ONLY Célia',
  medical_record_number: 'MR-019',
  private_notes: 'PRIVATE-NARRATIVE',
  phone: 'PRIVATE-PHONE',
};
function fixture(rows = [person]) {
  const s = storage(seed({ Patient: rows })),
    db = s.db;
  s.reads = [];
  s.db = new Proxy(db, {
    get(target, entity) {
      const port = target[entity];
      return {
        ...port,
        async filter(...args) {
          const rows = await port.filter(...args);
          s.reads.push({ entity, args: structuredClone(args), rows: structuredClone(rows) });
          return rows;
        },
      };
    },
  });
  return s;
}
const search = (s, query, extra = {}) =>
  invoke(s, 'care', { action: 'search_patients', area: 'scheduling', query, ...extra });
for (const query of ['agata lima', 'ÁGATA LIMA', 'celia', 'CÉLIA', 'mr-019'])
  test(`operational search matches ${query} using bounded literal server filter`, async () => {
    const fillers = Array.from({ length: 800 }, (_, i) => ({
      ...person,
      id: `F-${i}`,
      full_name: `TEST ONLY Other ${i}`,
      social_name: '',
      medical_record_number: `F-${i}`,
    }));
    const s = fixture([...fillers, person]),
      r = await search(s, query);
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.deepEqual(
      r.data.patients.map((p) => p.id),
      [person.id],
    );
    const reads = s.reads.filter((r) => r.entity === 'Patient');
    assert.equal(reads.length, 1);
    assert.equal(reads[0].args[2], 31);
    assert.equal(reads[0].args[3], 0);
    assert.equal(reads[0].rows.length, 1);
    assert.ok(reads[0].args[0].$or);
  });
for (const query of ['.*', '[abc]', '(foo)+', 'a|b', 'a\\b', 'a$b', 'a?b'])
  test(`operational patient query escapes literal ${query}`, async () => {
    const s = fixture([person, { ...person, id: 'LITERAL', full_name: `TEST ONLY ${query}` }]),
      r = await search(s, query);
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.data.patients.map((p) => p.id),
      ['LITERAL'],
    );
  });
test('5000 matches return 30 and explicit incomplete result after one read of 31', async () => {
  const s = fixture(Array.from({ length: 5000 }, (_, i) => ({ ...person, id: `P-${i}` }))),
    r = await search(s, 'TEST');
  assert.equal(r.status, 200);
  assert.equal(r.data.patients.length, 30);
  assert.equal(r.data.more, true);
  assert.equal(r.data.complete, false);
  assert.match(r.data.message, /refin/i);
  const reads = s.reads.filter((r) => r.entity === 'Patient');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].rows.length, 31);
});
for (const count of [0, 1, 30, 31])
  test(`search completeness boundary ${count}`, async () => {
    const s = fixture(Array.from({ length: count }, (_, i) => ({ ...person, id: `P-${i}` }))),
      r = await search(s, 'TEST');
    assert.equal(r.status, 200);
    assert.equal(r.data.patients.length, Math.min(count, 30));
    assert.equal(r.data.more, count > 30);
    assert.equal(r.data.complete, count <= 30);
  });
for (const query of ['', 'a', '  '])
  test('short query does not read patients or write events: ' + JSON.stringify(query), async () => {
    const s = fixture(),
      r = await search(s, query);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.patients, []);
    assert.ok(!s.reads.some((r) => r.entity === 'Patient'));
    assert.equal(s.writes.length, 0);
  });
for (const query of ['x'.repeat(129), { $regex: '.*' }, ['TEST'], true, 42])
  test('invalid query is rejected before patient reads: ' + typeof query, async () => {
    const s = fixture(),
      r = await search(s, query);
    assert.equal(r.status, 400, JSON.stringify(r));
    assert.ok(!s.reads.some((r) => r.entity === 'Patient'));
    assert.equal(s.writes.length, 0);
  });
test('operational search requests only minimal identity, never CPF/CNS or narrative', async () => {
  const s = fixture(),
    r = await search(s, 'TEST');
  assert.equal(r.status, 200);
  const read = s.reads.find((r) => r.entity === 'Patient');
  assert.deepEqual(
    read.args[4].slice().sort(),
    [
      'id',
      'organization_id',
      'unit_id',
      'status',
      'full_name',
      'social_name',
      'birth_date',
      'medical_record_number',
    ].sort(),
  );
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE|DO-NOT-EXPOSE/);
  assert.deepEqual(
    Object.keys(r.data.patients[0]).sort(),
    ['id', 'full_name', 'social_name', 'birth_date', 'medical_record_number'].sort(),
  );
});
test('other unit, organization and inactive patients never enter the result', async () => {
  const s = fixture([
      person,
      { ...person, id: 'OTHER', unit_id: 'OTHER-UNIT' },
      { ...person, id: 'FOREIGN', organization_id: 'FOREIGN-ORG' },
      { ...person, id: 'INACTIVE', status: 'inactive' },
    ]),
    r = await search(s, 'TEST');
  assert.deepEqual(
    r.data.patients.map((p) => p.id),
    [person.id],
  );
  const q = s.reads.find((r) => r.entity === 'Patient').args[0];
  assert.equal(q.unit_id, 'TEST-UNIT');
  assert.equal(q.organization_id, 'TEST-ORG');
  assert.equal(q.status, 'active');
});
for (const [name, rows] of [
  ['foreign unit', [{ ...person, unit_id: 'OTHER-UNIT' }]],
  ['foreign organization', [{ ...person, organization_id: 'FOREIGN-ORG' }]],
  ['inactive row', [{ ...person, status: 'inactive' }]],
  ['missing ID', [{ ...person, id: '' }]],
  ['duplicate ID', [person, person]],
  [
    'unexpected nonmatching row',
    [{ ...person, full_name: 'Other', social_name: '', medical_record_number: 'OTHER' }],
  ],
  ['over limit', Array.from({ length: 32 }, (_, i) => ({ ...person, id: `P-${i}` }))],
  ['non-array', {}],
])
  test(`unreliable adapter response fails closed: ${name}`, async () => {
    const s = fixture(),
      db = s.db;
    s.db = new Proxy(db, {
      get(target, entity) {
        if (entity !== 'Patient') return target[entity];
        return { ...target[entity], filter: async () => rows };
      },
    });
    const r = await search(s, 'TEST');
    assert.equal(r.status, 409, JSON.stringify(r));
    assert.equal(r.data.patients, undefined);
    assert.equal(s.writes.length, 0);
  });
test('extra fields returned by adapter are stripped and audit contains only IDs', async () => {
  const s = fixture(),
    db = s.db;
  s.db = new Proxy(db, {
    get(target, entity) {
      if (entity !== 'Patient') return target[entity];
      return { ...target[entity], filter: async () => [person] };
    },
  });
  const r = await search(s, 'TEST');
  assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.data), /PRIVATE|DO-NOT-EXPOSE/);
  assert.equal(s.writes.length, 1);
  assert.equal(s.writes[0].row.action, 'operational_patient_search');
  assert.deepEqual(s.writes[0].row.references.patient_ids, [person.id]);
  assert.doesNotMatch(JSON.stringify(s.writes), /Ágata|Célia|MR-019|PRIVATE|DO-NOT-EXPOSE/);
});
test('audit failure withholds all search data', async () => {
  const s = fixture();
  s.failNext.push({ entity: 'CareOperationEvent', operation: 'create' });
  const r = await search(s, 'TEST');
  assert.equal(r.status, 500);
  assert.equal(r.data.patients, undefined);
});
test('empty result is audited without recording query text', async () => {
  const s = fixture(),
    r = await search(s, 'NoSuchName');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.patients, []);
  assert.deepEqual(s.writes[0].row.references.patient_ids, []);
  assert.doesNotMatch(JSON.stringify(s.writes), /NoSuchName/);
});
test('grant denial precedes even a short query and never runs patient search', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant = [];
  const r = await invoke(
    s,
    'care',
    { action: 'search_patients', area: 'scheduling', query: '' },
    { ...user, role: 'admin' },
  );
  assert.equal(r.status, 403);
  assert.ok(!s.reads.some((r) => r.entity === 'Patient'));
  assert.equal(s.writes.length, 0);
});
