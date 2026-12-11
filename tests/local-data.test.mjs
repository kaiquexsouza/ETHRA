import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDataStore, parseJsonc } from '../server/local/data.mjs';

const actor = {
  id: 'review-user',
  email: 'review@example.test',
  full_name: '[DEMO] Revisor',
  role: 'user',
  status: 'active',
  organization_id: 'org-a',
};
const admin = { ...actor, id: 'review-admin', role: 'admin' };

async function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-local-data-'));
  const filename = path.join(directory, 'database.sqlite');
  const store = createDataStore({ filename });
  t.after(() => {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const db = store.entitiesFor(null, { serviceRole: true });
  await db.Organization.bulkCreate([
    { id: 'org-a', name: '[DEMO] Organização A' },
    { id: 'org-b', name: '[DEMO] Organização B' },
  ]);
  await db.Unit.bulkCreate([
    { id: 'unit-a', organization_id: 'org-a', code: 'A', name: '[DEMO] Unidade A' },
    { id: 'unit-a2', organization_id: 'org-a', code: 'A2', name: '[DEMO] Unidade A2' },
    { id: 'unit-b', organization_id: 'org-b', code: 'B', name: '[DEMO] Unidade B' },
  ]);
  await db.User.create(actor);
  await db.User.create(admin);
  await db.UserUnit.create({
    id: 'membership-a',
    user_id: actor.id,
    organization_id: 'org-a',
    unit_id: 'unit-a',
  });
  return { store, db, filename };
}

test('local data loads all 121 active schemas without retired entities and parses JSONC safely', () => {
  const store = createDataStore();
  try {
    assert.equal(store.schemaNames.length, 121);
    assert.equal(store.schemaNames.includes('LabSimulationRun'), false);
    assert.equal(store.getSchema('Patient').name, 'Patient');
    assert.equal(store.getSchema('Missing'), null);
    assert.deepEqual(parseJsonc('{"url":"https://example.test/a,}", /* comment */ "a": [1,],}'), {
      url: 'https://example.test/a,}',
      a: [1],
    });
  } finally {
    store.close();
  }
});

test('local SQLite persists CRUD and server metadata across closing/reopening', async (t) => {
  const { store, db, filename } = await setup(t);
  const created = await db.Supplier.create({
    organization_id: 'org-a',
    legal_name: '[DEMO] Persistência',
    cnpj: '00000000000000',
  });
  assert.ok(created.id);
  assert.ok(created.created_date);
  assert.equal(created.created_by, 'local-service');
  const schema = store.getSchema('Supplier');
  assert.ok(schema);
  store.close();
  const reopened = createDataStore({ filename });
  t.after(() => reopened.close());
  const internal = reopened.entitiesFor(admin, { serviceRole: true });
  assert.equal((await internal.Supplier.get(created.id)).legal_name, '[DEMO] Persistência');
  await internal.Supplier.update(created.id, { legal_name: '[DEMO] Atualizado' });
  assert.equal((await internal.Supplier.get(created.id)).legal_name, '[DEMO] Atualizado');
  await internal.Supplier.delete(created.id);
  assert.equal(await internal.Supplier.get(created.id), null);
  reopened.close();
});

test('organization and unit restrictions apply before pagination and projection', async (t) => {
  const { store, db } = await setup(t);
  await db.InventoryBalance.bulkCreate([
    {
      id: 'balance-b',
      organization_id: 'org-b',
      unit_id: 'unit-b',
      location_id: 'loc-b',
      product_id: 'product-b',
      quantity: 5,
    },
    {
      id: 'balance-a2',
      organization_id: 'org-a',
      unit_id: 'unit-a2',
      location_id: 'loc-a2',
      product_id: 'product-a',
      quantity: 6,
    },
    {
      id: 'balance-a',
      organization_id: 'org-a',
      unit_id: 'unit-a',
      location_id: 'loc-a',
      product_id: 'product-a',
      quantity: 7,
    },
  ]);
  const userDb = store.entitiesFor(actor);
  assert.deepEqual(await userDb.InventoryBalance.list('quantity', 1, 0, ['id', 'quantity']), [
    { id: 'balance-a', quantity: 7 },
  ]);
  assert.deepEqual(await userDb.InventoryBalance.filter({ organization_id: 'org-b' }), []);
  assert.equal(await userDb.InventoryBalance.get('balance-a2'), null);
  assert.deepEqual(
    (await userDb.Unit.list()).map((row) => row.id),
    ['unit-a'],
  );
  assert.deepEqual(
    (await userDb.Organization.list()).map((row) => row.id),
    ['org-a'],
  );
});

test('membership revocation and explicit active-unit changes do not reuse stale access', async (t) => {
  const { store, db } = await setup(t);
  await db.UserUnit.create({ user_id: actor.id, organization_id: 'org-a', unit_id: 'unit-a2' });
  const scoped = store.entitiesFor({ ...actor, active_unit_id: 'unit-a' });
  assert.deepEqual(
    (await scoped.Unit.list()).map((row) => row.id),
    ['unit-a'],
  );
  const switched = store.entitiesFor({ ...actor, active_unit_id: 'unit-a2' });
  assert.deepEqual(
    (await switched.Unit.list()).map((row) => row.id),
    ['unit-a2'],
  );
  await db.UserUnit.update('membership-a', { status: 'inactive' });
  assert.deepEqual(await scoped.Unit.list(), []);
  await db.Organization.update('org-a', { status: 'inactive' });
  assert.deepEqual(await switched.Unit.list(), []);
});

test('global admin policy is preserved while regular users cannot read other tenants', async (t) => {
  const { store } = await setup(t);
  assert.equal((await store.entitiesFor(admin).Organization.list()).length, 2);
  assert.equal((await store.entitiesFor(actor).Organization.list()).length, 1);
  await assert.rejects(store.entitiesFor({ ...actor, status: 'inactive' }).Organization.list(), {
    status: 403,
  });
  await assert.rejects(store.entitiesFor(null).Organization.list(), { status: 401 });
});

test('schema RLS denies non-admin writes despite matching organization', async (t) => {
  const { store } = await setup(t);
  await assert.rejects(
    store
      .entitiesFor(actor)
      .Unit.create({ organization_id: 'org-a', code: 'N', name: '[DEMO] Proibida' }),
    { status: 403 },
  );
  await assert.rejects(
    store.entitiesFor(actor).Unit.update('unit-a', { name: '[DEMO] Proibida' }),
    { status: 403 },
  );
  await assert.rejects(store.entitiesFor(actor).Unit.delete('unit-a'), { status: 403 });
});

test('RLS author checks and current/proposed row scope prevent ownership and tenant swaps', async (t) => {
  const { store, db } = await setup(t);
  const userDb = store.entitiesFor(actor);
  const draft = {
    organization_id: 'org-a',
    responsible_user_id: actor.id,
    name: '[DEMO] Atividade',
    purpose: '[DEMO] Finalidade',
    legal_basis: '[DEMO] Base',
    status: 'draft',
  };
  const own = await userDb.ProcessingActivity.create(draft);
  await assert.rejects(
    userDb.ProcessingActivity.update(own.id, { responsible_user_id: 'another-user' }),
    {
      status: 403,
    },
  );
  await assert.rejects(userDb.ProcessingActivity.update(own.id, { organization_id: 'org-b' }), {
    status: 403,
  });
  const other = await db.ProcessingActivity.create({
    ...draft,
    responsible_user_id: 'another-user',
  });
  assert.equal(await userDb.ProcessingActivity.get(other.id), null);
  await assert.rejects(
    userDb.ProcessingActivity.update(other.id, { responsible_user_id: actor.id }),
    {
      status: 403,
    },
  );
});

test('process RLS recognizes participant arrays and never equates missing actor/department fields', async (t) => {
  const { store, db } = await setup(t);
  const schema = store.getSchema('Process');
  const base = Object.fromEntries(
    schema.required.map((field) => {
      const definition = schema.properties[field];
      const value =
        definition.default ??
        definition.enum?.[0] ??
        (definition.type === 'number' || definition.type === 'integer'
          ? 1
          : definition.format === 'date-time'
            ? '2026-09-28T12:00:00Z'
            : '[DEMO]');
      return [field, value];
    }),
  );
  Object.assign(base, {
    organization_id: 'org-a',
    unit_id: 'unit-a',
    requester_user_id: 'another-user',
    requester_department_id: 'another-department',
  });
  await db.Process.bulkCreate([
    { ...base, id: 'process-unrelated' },
    { ...base, id: 'process-member', participant_user_ids: [actor.id] },
    { ...base, id: 'process-other-unit', unit_id: 'unit-a2', participant_user_ids: [actor.id] },
  ]);
  assert.deepEqual(
    (await store.entitiesFor(actor).Process.list()).map((row) => row.id),
    ['process-member'],
  );
});

test('process documents, timeline and signatures follow the parent process access (LGPD)', async (t) => {
  const { store, db } = await setup(t);
  const schema = store.getSchema('Process');
  const base = Object.fromEntries(
    schema.required.map((field) => {
      const definition = schema.properties[field];
      const value =
        definition.default ??
        definition.enum?.[0] ??
        (definition.type === 'number' || definition.type === 'integer'
          ? 1
          : definition.format === 'date-time'
            ? '2026-09-28T12:00:00Z'
            : '[DEMO]');
      return [field, value];
    }),
  );
  Object.assign(base, {
    organization_id: 'org-a',
    unit_id: 'unit-a',
    requester_user_id: 'another-user',
    requester_department_id: 'another-department',
  });
  await db.Process.bulkCreate([
    { ...base, id: 'process-unrelated' },
    { ...base, id: 'process-member', participant_user_ids: [actor.id] },
  ]);
  for (const processId of ['process-unrelated', 'process-member']) {
    await db.ProcessDocument.create({
      id: `doc-${processId}`,
      organization_id: 'org-a',
      unit_id: 'unit-a',
      process_id: processId,
      category: 'request_attachment',
      document_name: '[DEMO] Anexo',
      file_uri: `local-private://${processId}`,
      status: 'valid',
      uploaded_by_id: 'another-user',
      uploaded_by_name: '[DEMO] Outra pessoa',
      uploaded_at: '2026-11-12T10:00:00Z',
    });
    await db.ProcessMovement.create({
      id: `mov-${processId}`,
      organization_id: 'org-a',
      unit_id: 'unit-a',
      process_id: processId,
      movement_type: 'created',
      user_id: 'another-user',
      user_name: '[DEMO] Outra pessoa',
      occurred_at: '2026-11-12T10:00:00Z',
    });
  }
  const signature = {
    organization_id: 'org-a',
    unit_id: 'unit-a',
    entity_type: 'process',
    action_type: 'approved',
    action_label: '[DEMO]',
    user_id: 'another-user',
    user_name: '[DEMO] Outra pessoa',
    signed_at: '2026-11-12T10:00:00Z',
    signature_method: 'authenticated_session',
    statement: '[DEMO] Registro de teste',
  };
  await db.ActionSignature.bulkCreate([
    { ...signature, id: 'sig-unrelated', entity_id: 'x', process_id: 'process-unrelated' },
    { ...signature, id: 'sig-member', entity_id: 'y', process_id: 'process-member' },
    { ...signature, id: 'sig-organization', entity_id: 'z', process_id: '' },
  ]);
  const userDb = store.entitiesFor(actor);
  assert.deepEqual(
    (await userDb.ProcessDocument.list()).map((row) => row.id),
    ['doc-process-member'],
  );
  assert.deepEqual(
    (await userDb.ProcessMovement.list()).map((row) => row.id),
    ['mov-process-member'],
  );
  assert.deepEqual(
    (await userDb.ActionSignature.list('id')).map((row) => row.id),
    ['sig-member', 'sig-organization'],
  );
  assert.equal(await userDb.ProcessDocument.get('doc-process-unrelated'), null);
  await assert.rejects(userDb.ProcessDocument.update('doc-process-unrelated', { notes: 'x' }), {
    status: 403,
  });
  // A global administrator keeps the documented role-wide view.
  assert.equal((await store.entitiesFor(admin).ProcessDocument.list()).length, 2);
});

test('direct clinical access is denied even to global administrator; gateway service is separate', async (t) => {
  const { store, db } = await setup(t);
  const patient = await db.Patient.create({
    organization_id: 'org-a',
    unit_id: 'unit-a',
    medical_record_number: '[DEMO]-1',
    full_name: '[DEMO] Pessoa',
    birth_date: '2000-01-01',
  });
  assert.equal((await db.Patient.get(patient.id)).full_name, '[DEMO] Pessoa');
  for (const current of [actor, admin]) {
    const direct = store.entitiesFor(current);
    await assert.rejects(direct.Patient.get(patient.id), { code: 'ETHRA_GATEWAY_REQUIRED' });
    await assert.rejects(direct.ClinicalRecord.list(), { code: 'ETHRA_GATEWAY_REQUIRED' });
    await assert.rejects(direct.BreakGlassAccess.create({}), { code: 'ETHRA_GATEWAY_REQUIRED' });
    await assert.rejects(direct.UserSession.list(), { code: 'ETHRA_GATEWAY_REQUIRED' });
  }
});

test('direct balance/settlement/command/audit changes cannot bypass gateways', async (t) => {
  const { store } = await setup(t);
  for (const entity of [
    'InventoryBalance',
    'FinancialSettlement',
    'CommandExecution',
    'CortexQueryAudit',
  ])
    await assert.rejects(store.entitiesFor(admin)[entity].create({}), {
      code: 'ETHRA_GATEWAY_REQUIRED',
    });
});

test('user CRUD cannot promote accounts or tamper with authentication metadata', async (t) => {
  const { store } = await setup(t);
  const userDb = store.entitiesFor(actor);
  assert.equal((await userDb.User.list()).length, 1);
  await userDb.User.update(actor.id, { phone: '555-0100' });
  assert.equal((await userDb.User.get(actor.id)).phone, '555-0100');
  for (const patch of [
    { role: 'admin' },
    { access_profile_id: 'admin-profile' },
    { organization_id: 'org-b' },
    { email: 'other@example.test' },
    { password_hash: 'hash' },
  ])
    await assert.rejects(userDb.User.update(actor.id, patch), { status: 403 });
  await assert.rejects(store.entitiesFor(admin).User.update(actor.id, { role: 'admin' }), {
    status: 403,
  });
  await assert.rejects(userDb.User.create(actor), { status: 403 });
  await assert.rejects(userDb.User.delete(actor.id), { status: 403 });
  await assert.rejects(userDb.User.update(admin.id, { phone: '555' }), { status: 403 });
});

test('SQL filters handle logical/scalar/array/range/existence and safe literal regex', async (t) => {
  const { db } = await setup(t);
  await db.AccessProfile.bulkCreate([
    {
      id: 'p1',
      organization_id: 'org-a',
      name: '[DEMO] Ána',
      permissions: ['contracts.view', 'finance.view'],
    },
    {
      id: 'p2',
      organization_id: 'org-a',
      name: '[DEMO] Bob',
      permissions: ['contracts.view'],
      description: 'local',
    },
    { id: 'p3', organization_id: 'org-b', name: '[DEMO] Caio', permissions: [] },
  ]);
  assert.deepEqual(
    (
      await db.AccessProfile.filter({
        $and: [
          { organization_id: 'org-a' },
          { permissions: { $all: ['finance.view', 'contracts.view'] } },
        ],
      })
    ).map((row) => row.id),
    ['p1'],
  );
  assert.deepEqual(
    (await db.AccessProfile.filter({ permissions: 'finance.view' })).map((row) => row.id),
    ['p1'],
  );
  assert.deepEqual(
    (await db.AccessProfile.filter({ id: { $in: ['p1', 'p2'], $nin: ['p2'] } })).map(
      (row) => row.id,
    ),
    ['p1'],
  );
  assert.deepEqual(
    (await db.AccessProfile.filter({ description: { $exists: true } })).map((row) => row.id),
    ['p2'],
  );
  assert.deepEqual(
    (await db.AccessProfile.filter({ name: { $regex: '[aàáâãäAÀÁÂÃÄ][nN][aàáâãäAÀÁÂÃÄ]' } })).map(
      (row) => row.id,
    ),
    ['p1'],
  );
  assert.equal((await db.AccessProfile.filter({ id: { $gte: 'p1', $lt: 'p3' } })).length, 2);
  assert.deepEqual(await db.AccessProfile.filter({ id: { $in: [] } }), []);
  assert.equal((await db.AccessProfile.filter({ $or: [{ id: 'p1' }, { id: 'p2' }] })).length, 2);
});

test('unknown fields/operators and SQL/regex injection fail closed', async (t) => {
  const { db } = await setup(t);
  await assert.rejects(db.Organization.filter({ $where: 'true' }), { status: 400 });
  await assert.rejects(db.Organization.filter({ "id') OR 1=1 --": 'x' }), { status: 400 });
  await assert.rejects(db.Organization.filter({ name: { $not: 'x' } }), { status: 400 });
  await assert.rejects(db.Organization.filter({ name: { $regex: '(a+)+$' } }), { status: 400 });
  await assert.rejects(db.Organization.list('id; DELETE FROM ethra_documents'), { status: 400 });
  assert.deepEqual(await db.Organization.filter({ name: "' OR 1=1 --" }), []);
  assert.equal((await db.Organization.list()).length, 2);
  assert.equal(db.NoSuchSchema, undefined);
});

test('bounded pagination/projection reject invalid inputs and maintain deterministic order', async (t) => {
  const { db } = await setup(t);
  assert.deepEqual(await db.Organization.list('id', 1, 1, ['id']), [{ id: 'org-b' }]);
  for (const limit of [0, -1, 1.5, 5001])
    await assert.rejects(db.Organization.list('id', limit), { status: 400 });
  await assert.rejects(db.Organization.list('id', 1, -1), { status: 400 });
  await assert.rejects(db.Organization.list('id', 1, 0, ['unknown_field']), { status: 400 });
});

test('schema types/enums/required fields and server metadata are validated on writes', async (t) => {
  const { store, db } = await setup(t);
  await assert.rejects(db.Organization.create({}), { status: 400 });
  await assert.rejects(db.Organization.create({ name: 4 }), { status: 400 });
  await assert.rejects(db.Organization.create({ name: '[DEMO]', status: 'whatever' }), {
    status: 400,
  });
  await assert.rejects(db.Organization.create({ name: '[DEMO]', unknown: true }), { status: 400 });
  await assert.rejects(db.Organization.create({ name: '[DEMO]', status: null }), { status: 400 });
  await assert.rejects(db.AccessProfile.create({ name: '[DEMO]', permissions: [7] }), {
    status: 400,
  });
  await assert.rejects(
    store.entitiesFor(admin).Organization.create({ id: 'injected', name: '[DEMO]' }),
    { status: 403 },
  );
  await assert.rejects(db.Organization.update('org-a', { id: 'org-b' }), { status: 403 });
  await assert.rejects(
    db.Patient.create({
      organization_id: 'org-a',
      unit_id: 'unit-a',
      medical_record_number: '[DEMO]-invalid',
      full_name: '[DEMO]',
      birth_date: '2026-02-31',
    }),
    { status: 400 },
  );
});

test('bulk creation is atomic when one row is invalid or duplicate', async (t) => {
  const { db } = await setup(t);
  await assert.rejects(
    db.Organization.bulkCreate([
      { id: 'new', name: '[DEMO] Nova' },
      { id: 'invalid', name: 1 },
    ]),
    { status: 400 },
  );
  assert.equal(await db.Organization.get('new'), null);
  await assert.rejects(
    db.Organization.bulkCreate([
      { id: 'new', name: '[DEMO] Nova' },
      { id: 'org-a', name: '[DEMO] Duplicada' },
    ]),
    { status: 409 },
  );
  assert.equal(await db.Organization.get('new'), null);
});

test('unknown and absent RLS do not silently grant access', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-local-policy-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const [name, rls] of [
    ['NoRule', undefined],
    ['UnknownRule', { read: { unsupported: true } }],
  ])
    fs.writeFileSync(
      path.join(directory, name + '.jsonc'),
      JSON.stringify({ name, type: 'object', properties: { name: { type: 'string' } }, rls }),
    );
  const store = createDataStore({ schemasDirectory: directory });
  t.after(() => store.close());
  for (const name of ['NoRule', 'UnknownRule']) {
    await store.entitiesFor(null, { serviceRole: true })[name].create({ name: '[DEMO]' });
    assert.deepEqual(await store.entitiesFor(admin)[name].list(), []);
    await assert.rejects(store.entitiesFor(admin)[name].create({ name: '[DEMO]' }), {
      status: 403,
    });
  }
});
