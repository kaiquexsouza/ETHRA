import { matchesEntityFilter as matches } from './entity-filter-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
function storage(initial = {}) {
  const state = copy(initial);
  const writes = [];
  const reads = [];
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0) {
            reads.push({ name, query: copy(query), limit, skip });
            let rows = state[name].filter((row) => matches(row, query));
            if (sort) {
              const desc = String(sort).startsWith('-');
              const field = desc ? String(sort).slice(1) : String(sort);
              rows = [...rows].sort((a, b) => {
                const result = String(a[field] || '').localeCompare(String(b[field] || ''));
                return desc ? -result : result;
              });
            }
            return copy(rows.slice(skip, skip + limit));
          },
          async create(data) {
            const row = {
              ...copy(data),
              id: 'fixture-' + String(name) + '-' + (state[name].length + 1),
            };
            state[name].push(row);
            writes.push({ name, type: 'create', id: row.id });
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(String(name) + ' row absent: ' + id);
            Object.assign(row, copy(data));
            writes.push({ name, type: 'update', id });
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state, writes, reads };
}

const bundle = await build({
  entryPoints: ['base44/functions/transparencyGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'clinical-gateway-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'clinical-gateway-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'clinical-gateway-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__clinicalGatewayTestClient;',
        }));
      },
    },
  ],
});

let handler;
const previousDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    handler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = previousDeno;

const request = (body) =>
  new Request('https://unit-test.invalid/clinical', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// --- Transparency queue: decided by permission, not by who created the row ---

const { assertDirectOperation } = await import('../server/local/policy.mjs');

const org = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const member = (id, profile = 'profile-transp') => ({
  id,
  role: 'user',
  status: 'active',
  organization_id: org,
  access_profile_id: profile,
  full_name: `TEST ONLY ${id}`,
  email: `${id}@test.invalid`,
});
const analystA = member('user-a');
const analystB = member('user-b');
const viewer = member('user-viewer', 'profile-viewer');
const queued = {
  id: 'pub-1',
  organization_id: org,
  unit_id: 'unit-a',
  source_entity_type: 'Contract',
  source_entity_id: 'ctr-1',
  title: 'TEST ONLY contrato',
  status: 'pending_review',
  tce_status: 'not_applicable',
  sgh_status: 'not_applicable',
  approved_by_id: '',
  published_by_id: '',
};
const seed = () => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    {
      id: 'profile-transp',
      status: 'active',
      permissions: ['screen.transparency', 'transparency.manage'],
    },
    { id: 'profile-viewer', status: 'active', permissions: ['screen.transparency'] },
  ],
  Unit: [{ id: 'unit-a', organization_id: org, status: 'active', code: 'A' }],
  UserUnit: [analystA, analystB].map((u, i) => ({
    id: `link-${i}`,
    user_id: u.id,
    organization_id: org,
    unit_id: 'unit-a',
    status: 'active',
  })),
  PublicationQueue: [structuredClone(queued)],
  CommandExecution: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
});
const as = (store, who) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => who },
    asServiceRole: { entities: store.db },
  };
};
let command = 0;
const call = async (action, payload) => {
  const response = await handler(request({ action, commandId: 'cmd-' + ++command, payload }));
  return { status: response.status, body: await response.json() };
};

test('any member with transparency.manage approves and another publishes, both signed', async () => {
  const store = storage(seed());
  as(store, analystA);
  const approved = await call('update_status', { id: 'pub-1', status: 'approved' });
  assert.equal(approved.status, 200);
  assert.equal(store.state.PublicationQueue[0].approved_by_id, analystA.id);

  as(store, analystB);
  const published = await call('update_status', {
    id: 'pub-1',
    status: 'published',
    portal_reference: 'TEST-PORTAL-1',
  });
  assert.equal(published.status, 200);
  const row = store.state.PublicationQueue[0];
  assert.equal(row.status, 'published');
  assert.equal(row.published_by_id, analystB.id);
  assert.equal(row.portal_reference, 'TEST-PORTAL-1');
  assert.ok(row.portal_published_at);
  assert.equal(
    store.state.ActionSignature.filter((s) => s.action_type === 'publication_status_updated')
      .length,
    2,
  );
  assert.equal(
    store.state.AuditLedgerEvent.filter((e) => e.event_type === 'publication_status_updated')
      .length,
    2,
  );
});

test('stage order: publication only after approval; published does not go back; bad values refused', async () => {
  const store = storage(seed());
  as(store, analystA);
  assert.notEqual((await call('update_status', { id: 'pub-1', status: 'published' })).status, 200);
  assert.notEqual((await call('update_status', { id: 'pub-1', status: 'done' })).status, 200);
  assert.notEqual(
    (await call('update_status', { id: 'pub-1', status: 'approved', tce_status: 'sent' })).status,
    200,
  );
  assert.equal(store.state.PublicationQueue[0].status, 'pending_review');
  await call('update_status', { id: 'pub-1', status: 'approved' });
  await call('update_status', { id: 'pub-1', status: 'published' });
  assert.notEqual(
    (await call('update_status', { id: 'pub-1', status: 'pending_review' })).status,
    200,
  );
});

test('without transparency.manage nothing changes', async () => {
  const store = storage(seed());
  as(store, viewer);
  const response = await call('update_status', { id: 'pub-1', status: 'approved' });
  assert.equal(response.status, 403);
  assert.equal(store.state.PublicationQueue[0].status, 'pending_review');
  assert.equal(
    (await call('queue', { source_entity_type: 'Contract', source_entity_id: 'x', title: 'y' }))
      .status,
    403,
  );
});

test('queue: no approver at queueing, one item per source document', async () => {
  const store = storage(seed());
  as(store, analystA);
  const created = await call('queue', {
    source_entity_type: 'Contract',
    source_entity_id: 'ctr-2',
    title: 'TEST ONLY contrato 2',
    category: 'Contratos',
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.row.approved_by_id, '');
  assert.equal(created.body.row.status, 'pending_review');
  const again = await call('queue', {
    source_entity_type: 'Contract',
    source_entity_id: 'ctr-2',
    title: 'TEST ONLY repetido',
  });
  assert.equal(again.body.existing, true);
  assert.equal(store.state.PublicationQueue.length, 2);
  assert.notEqual((await call('queue', { source_entity_type: 'Contract' })).status, 200);
});

test('local data layer refuses direct writes to the queue; reads stay allowed', () => {
  assert.throws(
    () =>
      assertDirectOperation('PublicationQueue', 'update', analystA, { status: 'approved' }, false),
    /comando do domínio/,
  );
  assert.throws(() => assertDirectOperation('PublicationQueue', 'create', analystA, {}, false));
  assert.doesNotThrow(() => assertDirectOperation('PublicationQueue', 'read', analystA, {}, false));
});
