import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { build } from 'esbuild';
import { createUserDirectoryReader } from '../src/modules/administration/services/userDirectoryReader.js';
import {
  getDepartmentAncestorIds,
  getAssignablePositions,
} from '../src/modules/administration/services/organizationalHierarchy.js';

function fixture(tables = {}) {
  const calls = [];
  const data = new Proxy(
    {},
    {
      get: (_, entity) => ({
        async filter(query, sort, limit, skip = 0, fields) {
          calls.push({ entity, query, sort, limit, skip, fields });
          const rows = (tables[entity] || []).filter((row) =>
            Object.entries(query).every(([key, value]) => row[key] === value),
          );
          return rows.sort((a, b) => a.id.localeCompare(b.id)).slice(skip, skip + limit);
        },
      }),
    },
  );
  return { reader: createUserDirectoryReader(data), data, calls };
}
const user = (id, extra = {}) => ({
  id,
  email: id.toLowerCase() + '@synthetic.invalid',
  status: 'active',
  organization_id: 'ORG-A',
  ...extra,
});

test('directory pagination has stable order, lookahead and no lost row between pages', async () => {
  const { reader, calls } = fixture({
    User: Array.from({ length: 101 }, (_, index) => user(String(index).padStart(4, '0'))),
  });
  const first = await reader.listUsers();
  const second = await reader.listUsers({ page: 1 });
  const last = await reader.listUsers({ page: 2 });
  assert.equal(first.rows.length, 50);
  assert.equal(second.rows.length, 50);
  assert.equal(last.rows.length, 1);
  assert.equal(first.hasNext, true);
  assert.equal(last.hasNext, false);
  assert.equal(
    new Set([...first.rows, ...second.rows, ...last.rows].map((row) => row.id)).size,
    101,
  );
  assert.ok(calls.every((call) => call.limit === 51 && call.sort === 'id'));
  assert.ok(!calls[0].fields.includes('phone'));
});
test('organization, status and exact normalized email reach the repository without post-filtering a partial page', async () => {
  const { reader, calls } = fixture({
    User: [user('A'), user('B', { organization_id: 'ORG-B' }), user('C', { status: 'inactive' })],
  });
  const result = await reader.listUsers({
    organizationId: 'ORG-A',
    status: 'inactive',
    email: ' C@SYNTHETIC.INVALID ',
  });
  assert.deepEqual(
    result.rows.map((row) => row.id),
    ['C'],
  );
  assert.deepEqual(calls[0].query, {
    organization_id: 'ORG-A',
    status: 'inactive',
    email: 'c@synthetic.invalid',
  });
});
test('empty results do not invent totals or a next page', async () => {
  const result = await fixture().reader.listUsers();
  assert.deepEqual(result.rows, []);
  assert.equal(result.hasNext, false);
  assert.equal('total' in result, false);
});
test('invalid page and status are rejected before repository calls', async () => {
  const { reader, calls } = fixture();
  await assert.rejects(reader.listUsers({ page: -1 }), /Página inválida/);
  assert.throws(() => reader.listUsers({ status: 'superadmin' }), /Situação inválida/);
  assert.equal(calls.length, 0);
});
test('pending invitations are paged separately and accepted/revoked invitations are omitted', async () => {
  const { reader, calls } = fixture({
    UserInvitation: [
      { id: '1', status: 'pending' },
      { id: '2', status: 'accepted' },
      { id: '3', status: 'revoked' },
    ],
  });
  assert.deepEqual(
    (await reader.listInvitations()).rows.map((row) => row.id),
    ['1'],
  );
  assert.deepEqual(calls[0].query, { status: 'pending' });
});
test('review locates an existing account without applying an old invitation or activating the account', async () => {
  const account = user('existing', {
    status: 'inactive',
    access_profile_id: 'CURRENT',
    organization_id: 'ORG-A',
  });
  const before = JSON.stringify(account);
  const { reader, calls } = fixture({ User: [account] });
  const result = await reader.findInvitationAccount({
    email: account.email,
    status: 'pending',
    access_profile_id: 'OLD',
    organization_id: 'ORG-B',
  });
  assert.equal(result.access_profile_id, 'CURRENT');
  assert.equal(result.status, 'inactive');
  assert.equal(JSON.stringify(account), before);
  assert.equal(calls.length, 1);
});
test('invitation review refuses master accounts, missing accounts and ambiguous email matches', async () => {
  for (const accounts of [
    [],
    [user('1', { email: 'same@synthetic.invalid', role: 'admin' })],
    [
      user('1', { email: 'same@synthetic.invalid' }),
      user('2', { email: 'same@synthetic.invalid' }),
    ],
  ]) {
    await assert.rejects(
      fixture({ User: accounts }).reader.findInvitationAccount({
        email: 'same@synthetic.invalid',
        status: 'pending',
      }),
    );
  }
  await assert.rejects(fixture().reader.findInvitationAccount({ email: '', status: 'pending' }));
  await assert.rejects(
    fixture().reader.findInvitationAccount({ email: 'a@synthetic.invalid', status: 'revoked' }),
  );
});
test('invitation duplicate checks find an account beyond the visible page, including inactive accounts', async () => {
  const rows = Array.from({ length: 200 }, (_, index) => user(String(index).padStart(4, '0')));
  rows[199].status = 'inactive';
  const { reader, calls } = fixture({ User: rows });
  await assert.rejects(
    reader.assertInvitationAvailable({ email: rows[199].email, position_id: '' }),
    /Já existe uma conta/,
  );
  assert.ok(calls.every((call) => call.limit === 1));
});
test('pending email and position reservations are checked on the server, not the visible invitation page', async () => {
  await assert.rejects(
    fixture({
      UserInvitation: [{ id: 'old', email: 'old@synthetic.invalid', status: 'pending' }],
    }).reader.assertInvitationAvailable({ email: 'old@synthetic.invalid' }),
    /convite pendente/,
  );
  await assert.rejects(
    fixture({
      UserInvitation: [{ id: 'old', position_id: 'P', status: 'pending' }],
    }).reader.assertInvitationAvailable({ email: 'new@synthetic.invalid', position_id: 'P' }),
    /cargo já está reservado/,
  );
  await fixture({
    UserInvitation: [{ id: 'old', position_id: 'P', status: 'revoked' }],
  }).reader.assertInvitationAvailable({ email: 'new@synthetic.invalid', position_id: 'P' });
});
const departments = [
  { id: 'CHILD', organization_id: 'ORG-A', parent_department_id: 'ROOT' },
  { id: 'ROOT', organization_id: 'ORG-A' },
];
test('hierarchy returns documented ancestors without adding foreign positions', () => {
  assert.deepEqual(getDepartmentAncestorIds('CHILD', departments), ['CHILD', 'ROOT']);
  assert.deepEqual(
    getAssignablePositions('CHILD', departments, [
      { id: 'P', organization_id: 'ORG-A', department_id: 'ROOT' },
      { id: 'FOREIGN', organization_id: 'ORG-B', department_id: 'ROOT' },
    ]).map((row) => row.id),
    ['P'],
  );
});
test('cycles, missing ancestors and cross-organization ancestry fail closed', () => {
  for (const records of [
    [{ id: 'A', organization_id: 'ORG-A', parent_department_id: 'A' }],
    [
      { id: 'A', organization_id: 'ORG-A', parent_department_id: 'B' },
      { id: 'B', organization_id: 'ORG-A', parent_department_id: 'A' },
    ],
    [{ id: 'A', organization_id: 'ORG-A', parent_department_id: 'MISSING' }],
    [
      { id: 'A', organization_id: 'ORG-A', parent_department_id: 'B' },
      { id: 'B', organization_id: 'ORG-B' },
    ],
  ])
    assert.deepEqual(getDepartmentAncestorIds('A', records), []);
  assert.deepEqual(getAssignablePositions('', departments, [{ id: 'ANY' }]), []);
});
test('50,000 synthetic accounts remain bounded to 51 fetched rows and 50 rendered rows', async (context) => {
  const rows = Array.from({ length: 50000 }, (_, index) => user(String(index).padStart(6, '0')));
  const { reader, calls } = fixture({ User: rows });
  const started = performance.now();
  const page = await reader.listUsers({ page: 999 });
  const elapsed = performance.now() - started;
  assert.equal(page.rows.length, 50);
  assert.equal(page.hasNext, false);
  assert.equal(page.rows[49].id, '049999');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].limit, 51);
  context.diagnostic(
    'In-memory fixture only: 50000 accounts, one page query, ' +
      elapsed.toFixed(2) +
      'ms; not provider latency or production capacity.',
  );
});

const bundle = await build({
  entryPoints: ['src/modules/administration/services/userAccessService.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'administration-read-only-boundary',
      setup(builder) {
        builder.onResolve({ filter: /^@\/platform\/(runtime|data)$/ }, ({ path }) => ({
          path,
          namespace: 'administration-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'administration-test' }, ({ path }) => ({
          contents: path.endsWith('/runtime')
            ? 'export const ethraRuntime = {auth:{me:async()=>({id:"TEST-ACTOR"})}};'
            : 'export const ethraData=new Proxy({}, {get:(_target,name)=>new Proxy({}, {get:(_repo,method)=>(...args)=>globalThis.__administrationRead(name,method,args)})});',
        }));
      },
    },
  ],
});
const service = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
test('opening and refreshing administration queries use only reads, even with matching old invitations', async () => {
  const operations = [];
  globalThis.__administrationRead = async (entity, method, args) => {
    operations.push({ entity, method });
    assert.equal(method, 'filter', 'No access mutation is allowed during loading');
    const rows =
      entity === 'User'
        ? [user('old')]
        : entity === 'UserInvitation'
          ? [
              {
                id: 'INV',
                email: 'old@synthetic.invalid',
                status: 'pending',
                access_profile_id: 'OLD',
              },
            ]
          : [];
    return rows.slice(args[3] || 0, (args[3] || 0) + args[2]);
  };
  try {
    for (let count = 0; count < 2; count += 1) {
      await Promise.all([
        service.loadAdministrationUsersData(),
        service.loadAdministrationUsersPage(),
        service.loadAdministrationInvitationsPage(),
      ]);
    }
    assert.equal(operations.length, 14);
  } finally {
    delete globalThis.__administrationRead;
  }
});

test('explicit access configuration preserves inactive status instead of silently reactivating an account', async () => {
  const writes = [];
  globalThis.__administrationRead = async (entity, method, args) => {
    if (method === 'filter') return [];
    writes.push({ entity, method, args });
    return {};
  };
  try {
    await service.assignUserAccess({
      user: user('inactive', { status: 'inactive' }),
      form: { organization_id: 'ORG-A', department_id: 'D', access_profile_id: 'P', unit_ids: [] },
      positions: [],
      actor: { id: 'TEST-ACTOR' },
    });
    const change = writes.find((write) => write.entity === 'User' && write.method === 'update');
    assert.equal(change.args[1].status, 'inactive');
    assert.equal(writes.filter((write) => write.entity === 'UserAssignmentChange').length, 1);
  } finally {
    delete globalThis.__administrationRead;
  }
});
