import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import {
  operationalQuery,
  operationalEntities,
  isRetiredRecord,
  clearRetiredUnitSelection,
} from '../src/api/operationalScope.js';
import { RETIRED_ORGANIZATION_IDS, RETIRED_UNIT_IDS } from '../src/config/retiredDataScopes.js';

const bundle = await build({
  entryPoints: ['base44/functions/presentationCleanupGateway/retirementPolicy.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const policy = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
const retired = RETIRED_ORGANIZATION_IDS[0];
const realDemo = {
  id: '6aa042349fd49eb97f218d77',
  organization_id: '6a9ff9ce32235f3b1cc25fde',
  status: 'completed',
  subject: '[DEMO] Compra',
};

test('operational queries preserve caller predicates and never mutate them', () => {
  const query = { status: 'completed', unit_id: 'real-unit' };
  const before = JSON.stringify(query);
  const scoped = operationalQuery('Process', query);
  assert.equal(scoped.status, 'completed');
  assert.equal(scoped.unit_id, 'real-unit');
  assert.deepEqual(scoped.organization_id.$nin, [...RETIRED_ORGANIZATION_IDS]);
  assert.equal('$and' in scoped, false);
  assert.equal(JSON.stringify(query), before);
});

test('detail query by id remains flat for Base44 SDK compatibility', () => {
  const scoped = operationalQuery('Contract', { id: 'real-contract' });
  assert.equal(scoped.id, 'real-contract');
  assert.deepEqual(scoped.organization_id.$nin, [...RETIRED_ORGANIZATION_IDS]);
  assert.deepEqual(scoped.unit_id.$nin, [...RETIRED_UNIT_IDS]);
  assert.equal('$and' in scoped, false);
});
test('real demo remains visible even when completed', () =>
  assert.equal(isRetiredRecord('Process', realDemo), false));
test('retired contracts are excluded independently of status', () =>
  assert.equal(isRetiredRecord('Contract', { organization_id: retired, status: 'active' }), true));
test('real institutional organizations are not filtered by their name', () =>
  assert.equal(
    isRetiredRecord('Organization', { id: 'real', name: 'Laboratório institucional' }),
    false,
  ));
for (const entity of [
  'User',
  'ProcedureCatalog',
  'SusReferenceVersion',
  'CnesEstablishmentReference',
])
  test(`${entity} is never deleted by retirement`, () =>
    assert.equal(policy.mayDelete(entity, { id: 'synthetic', organization_id: retired }), false));
test('initial demonstration cannot be deleted even with a corrupt tenant field', () =>
  assert.equal(policy.mayDelete('Process', { ...realDemo, organization_id: retired }), false));
test('unknown tenant and absent ownership always fail closed', () => {
  assert.equal(policy.mayDelete('Process', { id: 'unknown', organization_id: 'real' }), false);
  assert.equal(policy.mayDelete('Patient', { id: 'unknown' }), false);
});
test('known retired data qualifies, but an active retired organization does not', () => {
  assert.equal(policy.mayDelete('Process', { id: 'test-only', organization_id: retired }), true);
  assert.equal(
    policy.mayDelete('Organization', { id: retired, status: 'active', name: 'ETHRA LAB test' }),
    false,
  );
});
test('list adapter narrows on server before applying pagination', async () => {
  let received;
  const raw = {
    filter: async (...args) => {
      received = args;
      return [realDemo];
    },
    list: () => {
      throw new Error('unscoped list used');
    },
  };
  const api = operationalEntities({ Process: raw });
  assert.deepEqual(await api.Process.list('-created_date', 10, 20, ['id']), [realDemo]);
  assert.deepEqual(received.slice(1), ['-created_date', 10, 20, ['id']]);
  assert.deepEqual(received[0], operationalQuery('Process'));
});
test('reference catalog uses the original SDK entity unchanged', () => {
  const catalog = { list() {} };
  assert.equal(operationalEntities({ ProcedureCatalog: catalog }).ProcedureCatalog, catalog);
});
test('read adapter does not alter any write method', () => {
  const create = () => {};
  assert.equal(operationalEntities({ Process: { create } }).Process.create, create);
});
test('stale retired unit selection is cleared, real selection is retained', () => {
  let value = RETIRED_UNIT_IDS[0];
  const storage = {
    getItem: () => value,
    removeItem: () => {
      value = null;
    },
  };
  clearRetiredUnitSelection(storage);
  assert.equal(value, null);
  value = 'real-unit';
  clearRetiredUnitSelection(storage);
  assert.equal(value, 'real-unit');
});
test('protected policy and frontend tenant inventory match', () =>
  assert.deepEqual(policy.retiredQuery('Contract').organization_id.$in, [
    ...RETIRED_ORGANIZATION_IDS,
  ]));

const gateway = await build({
  entryPoints: ['base44/functions/presentationCleanupGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'offline-sdk',
      setup(build) {
        build.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'offline-test',
        }));
        build.onLoad({ filter: /.*/, namespace: 'offline-test' }, () => ({
          contents: 'export const createClientFromRequest = () => globalThis.__cleanupTestClient;',
        }));
      },
    },
  ],
});
let handler;
const oldDeno = globalThis.Deno;
globalThis.Deno = {
  serve: (fn) => {
    handler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(gateway.outputFiles[0].text).toString('base64')
);
globalThis.Deno = oldDeno;
for (const [name, user, status] of [
  ['anonymous', null, 401],
  ['ordinary user', { id: 'u', role: 'user' }, 403],
  ['inactive admin', { id: 'u', role: 'admin', status: 'inactive' }, 403],
]) {
  test(`gateway denies ${name} before service-role access`, async () => {
    globalThis.__cleanupTestClient = {
      auth: { me: async () => user },
      get asServiceRole() {
        throw new Error('Privileged access must not happen');
      },
    };
    const response = await handler(
      new Request('https://example.test/cleanup', {
        method: 'POST',
        body: JSON.stringify({ action: 'next', confirmation: 'REMOVER SOMENTE DADOS DO LAB' }),
      }),
    );
    assert.equal(response.status, status);
    delete globalThis.__cleanupTestClient;
  });
}
