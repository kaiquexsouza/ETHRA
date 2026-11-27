import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['src/modules/administration/services/unitContextService.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'unit-directory-test-boundary',
      setup(builder) {
        builder.onResolve({ filter: /^@\/platform\/(runtime|data)$/ }, ({ path }) => ({
          path,
          namespace: 'unit-compat',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'unit-compat' }, ({ path }) => ({
          contents: path.endsWith('/runtime')
            ? 'export const ethraRuntime = {auth:{me:()=>globalThis.__unitCompat.auth()},functions:{invoke:(...args)=>globalThis.__unitCompat.invoke(...args)}};'
            : 'export const ethraData=new Proxy({}, {get:(_target,name)=>({filter:(...args)=>globalThis.__unitCompat.filter(name,...args)})});',
        }));
      },
    },
  ],
});
const { loadAuthorizedUnits } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
const admin = {
  id: 'TEST-ADMIN',
  role: 'admin',
  organization_id: 'Superadmin ETHRA',
  status: 'active',
};
const employee = {
  id: 'TEST-EMPLOYEE',
  role: 'user',
  organization_id: 'ORG',
  status: 'active',
  access_profile_id: 'PROFILE',
};
const unsupported = (status = 400, message = 'Ação da caixa de entrada não reconhecida.') =>
  Object.assign(new Error(message), { response: { status, data: { error: message } } });
const unit = (id, extra = {}) => ({
  id,
  organization_id: 'ORG',
  code: id,
  name: `TEST ONLY ${id}`,
  status: 'active',
  ...extra,
});
function context(options = {}) {
  const initial = {
    Organization: [
      { id: 'ORG', status: 'active' },
      { id: 'RETIRED', status: 'inactive' },
      { id: 'FOREIGN', status: 'active' },
    ],
    Unit: [
      unit('CEMAB'),
      unit('HMIAB'),
      unit('DISABLED', { status: 'inactive' }),
      unit('BAD-ORG', { organization_id: 'RETIRED' }),
    ],
    AccessProfile: [
      {
        id: 'PROFILE',
        organization_id: 'ORG',
        status: 'active',
        permissions: ['screen.dashboard'],
      },
    ],
    UserUnit: [
      {
        id: 'LINK',
        user_id: employee.id,
        organization_id: 'ORG',
        unit_id: 'CEMAB',
        status: 'active',
      },
    ],
    ...options.initial,
  };
  const calls = [],
    reads = [];
  let actor = options.user || admin,
    authCalls = 0;
  globalThis.__unitCompat = {
    auth: async () => {
      authCalls++;
      return options.auth ? options.auth(authCalls) : actor;
    },
    invoke: async (...args) => {
      calls.push(args);
      if (options.response) return options.response;
      throw options.error || unsupported();
    },
    filter: async (entity, query, sort, limit, skip, fields) => {
      reads.push({ entity, query, sort, limit, skip, fields });
      if (options.onRead) options.onRead(entity);
      if (options.readError) throw options.readError;
      if (options.badShape) return { data: [] };
      const rows = initial[entity]
        .filter(
          (row) =>
            options.ignoreFilter ||
            Object.entries(query).every(([key, value]) => row[key] === value),
        )
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(skip, skip + limit);
      return rows.map((row) =>
        Object.fromEntries(
          fields.filter((field) => field in row).map((field) => [field, row[field]]),
        ),
      );
    },
  };
  return {
    initial,
    calls,
    reads,
    setUser: (user) => {
      actor = user;
    },
  };
}

test('current backend uses authoritative list_units and never reads the compatibility directory', async () => {
  const state = context({ response: { data: { units: [unit('CEMAB')], complete: true } } });
  const rows = await loadAuthorizedUnits();
  assert.equal(rows.length, 1);
  assert.equal(state.reads.length, 0);
  assert.deepEqual(state.calls, [['processInboxGateway', { action: 'list_units' }]]);
});
test('legacy inbox rejection loads real RLS-protected directory instead of stranding the selector', async () => {
  const state = context();
  const rows = await loadAuthorizedUnits({ expectedUserId: admin.id });
  assert.deepEqual(
    rows.map((row) => row.id),
    ['CEMAB', 'HMIAB'],
  );
  assert.equal(state.calls.length, 1);
  assert.deepEqual(
    state.reads.map((row) => row.entity),
    ['Organization', 'Unit'],
  );
  assert.ok(state.reads.every((row) => row.limit === 250));
  assert.equal('status' in rows[0], false);
});
test('legacy response envelope with error text is handled without retry loops', async () => {
  const state = context({
    response: { status: 200, data: { error: 'Ação da caixa de entrada não reconhecida.' } },
  });
  assert.equal((await loadAuthorizedUnits()).length, 2);
  assert.equal(state.calls.length, 1);
});
test('ordinary employee gets only active own-unit memberships, even with broader catalog visibility', async () => {
  const state = context({
    user: employee,
    initial: {
      Unit: [unit('CEMAB'), unit('HMIAB'), unit('FOREIGN-UNIT', { organization_id: 'FOREIGN' })],
      UserUnit: [
        {
          id: 'OK',
          user_id: employee.id,
          organization_id: 'ORG',
          unit_id: 'CEMAB',
          status: 'active',
        },
        {
          id: 'NO',
          user_id: employee.id,
          organization_id: 'ORG',
          unit_id: 'HMIAB',
          status: 'inactive',
        },
        {
          id: 'FORGED',
          user_id: employee.id,
          organization_id: 'FOREIGN',
          unit_id: 'FOREIGN-UNIT',
          status: 'active',
        },
      ],
    },
  });
  assert.deepEqual(
    (await loadAuthorizedUnits()).map((row) => row.id),
    ['CEMAB'],
  );
  assert.equal(state.reads.find((row) => row.entity === 'Unit').query.organization_id, 'ORG');
});
test('no active membership is a legitimately empty directory, not all organization units', async () => {
  context({ user: employee, initial: { UserUnit: [] } });
  assert.deepEqual(await loadAuthorizedUnits(), []);
});
for (const status of [401, 403, 429, 500, 503])
  test(`HTTP ${status} is not routed around authorization or provider failure`, async () => {
    const state = context({ error: unsupported(status) });
    await assert.rejects(() => loadAuthorizedUnits());
    assert.equal(state.reads.length, 0);
  });
test('other invalid actions are not treated as rollout mismatch', async () => {
  const state = context({ error: unsupported(400, 'Unidade inválida.') });
  await assert.rejects(() => loadAuthorizedUnits());
  assert.equal(state.reads.length, 0);
});
test('malformed modern success is not silently replaced with compatibility data', async () => {
  const state = context({ response: { data: { units: [], complete: false } } });
  await assert.rejects(() => loadAuthorizedUnits(), /incompleta/);
  assert.equal(state.reads.length, 0);
});
test('expired session is rejected before directory access', async () => {
  const state = context({ auth: () => null });
  await assert.rejects(() => loadAuthorizedUnits(), /Sessão expirada/);
  assert.equal(state.reads.length, 0);
});
test('inactive administrator is not allowed to use the directory fallback', async () => {
  const state = context({ user: { ...admin, status: 'inactive' } });
  await assert.rejects(() => loadAuthorizedUnits(), /inativo/);
  assert.equal(state.reads.length, 0);
});
test('request bound to another authenticated user is discarded', async () => {
  const state = context();
  await assert.rejects(() => loadAuthorizedUnits({ expectedUserId: employee.id }), /sessão mudou/);
  assert.equal(state.reads.length, 0);
});
test('session change during directory enumeration does not return previous users units', async () => {
  context({ auth: (call) => (call === 1 ? admin : employee) });
  await assert.rejects(() => loadAuthorizedUnits(), /sessão mudou/);
});
test('foreign profile is denied before reading units', async () => {
  const state = context({
    user: employee,
    initial: {
      AccessProfile: [
        { id: 'PROFILE', organization_id: 'FOREIGN', status: 'active', permissions: ['*'] },
      ],
    },
  });
  await assert.rejects(() => loadAuthorizedUnits(), /Perfil ativo/);
  assert.equal(
    state.reads.some((row) => row.entity === 'Unit'),
    false,
  );
});
test('directory errors remain errors and never become empty arrays', async () => {
  context({ readError: new Error('TEST ONLY RLS read denied') });
  await assert.rejects(() => loadAuthorizedUnits(), /RLS read denied/);
});
test('invalid entity response is reported explicitly', async () => {
  context({ badShape: true });
  await assert.rejects(() => loadAuthorizedUnits(), /Resposta inválida/);
});
test('unit directory pagination does not truncate at 250 entries', async () => {
  const state = context({
    initial: {
      Unit: Array.from({ length: 260 }, (_, index) => unit(`U${String(index).padStart(3, '0')}`)),
    },
  });
  assert.equal((await loadAuthorizedUnits()).length, 260);
  assert.ok(state.reads.some((row) => row.entity === 'Unit' && row.skip === 250));
});
test('local coherence check discards foreign links even if a data adapter ignores query filters', async () => {
  context({
    user: employee,
    ignoreFilter: true,
    initial: {
      Unit: [unit('CEMAB'), unit('HMIAB'), unit('FOREIGN-UNIT', { organization_id: 'FOREIGN' })],
      UserUnit: [
        {
          id: 'FORGED',
          user_id: 'SOMEONE-ELSE',
          organization_id: 'ORG',
          unit_id: 'HMIAB',
          status: 'active',
        },
        {
          id: 'LINK',
          user_id: employee.id,
          organization_id: 'ORG',
          unit_id: 'CEMAB',
          status: 'active',
        },
      ],
    },
  });
  assert.deepEqual(
    (await loadAuthorizedUnits()).map((row) => row.id),
    ['CEMAB'],
  );
});
