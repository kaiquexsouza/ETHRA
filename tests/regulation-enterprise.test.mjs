import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => row[key] === value);

function storage(initial = {}) {
  const state = copy(initial);
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0) {
            let rows = state[name].filter((row) => matches(row, query));
            if (sort) {
              const desc = String(sort).startsWith('-');
              const field = desc ? String(sort).slice(1) : String(sort);
              rows = [...rows].sort((a, b) => {
                const value = String(a[field] || '').localeCompare(String(b[field] || ''));
                return desc ? -value : value;
              });
            }
            return copy(rows.slice(skip, skip + limit));
          },
          async create(data) {
            const row = { ...copy(data), id: `fixture-${String(name)}-${state[name].length + 1}` };
            state[name].push(row);
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(`${String(name)} missing ${id}`);
            Object.assign(row, copy(data));
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state };
}

const bundle = await build({
  entryPoints: ['base44/functions/regulationGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'regulation-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'regulation-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'regulation-test' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__regulationTestClient;',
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
  new Request('https://unit-test.invalid/regulation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const org = 'org-a';
const unit = {
  id: 'unit-a',
  organization_id: org,
  code: 'A',
  name: 'TEST ONLY Unit',
  status: 'active',
};
const user = {
  id: 'user-reg',
  role: 'user',
  status: 'active',
  organization_id: org,
  full_name: 'TEST ONLY Regulator',
  email: 'reg@test.invalid',
};
const grant = {
  id: 'grant-a',
  organization_id: org,
  unit_id: unit.id,
  user_id: user.id,
  access_scope: 'regulation',
  clinical_role: 'regulation',
  status: 'active',
};
const patient = {
  id: 'patient-a',
  organization_id: org,
  unit_id: unit.id,
  medical_record_number: 'MR-TEST',
  full_name: 'TEST ONLY Patient',
  status: 'active',
};
const row = {
  id: 'reg-a',
  organization_id: org,
  unit_id: unit.id,
  patient_id: patient.id,
  request_number: 'REG-TEST',
  request_type: 'consultation',
  specialty: 'TEST ONLY Specialty',
  priority: 'urgent',
  requested_at: '2026-09-20T10:00:00.000Z',
  status: 'requested',
  mira_status: 'pending',
};
const seed = (extra = {}) => ({
  Unit: [unit],
  ClinicalAccessGrant: [grant],
  Patient: [patient],
  RegulationRequest: [row],
  RegulationEvent: [],
  ...extra,
});

test('inactive regulator is rejected before service-role access', async () => {
  globalThis.__regulationTestClient = {
    auth: { me: async () => ({ ...user, status: 'inactive' }) },
    get asServiceRole() {
      throw new Error('must not access privileged regulation data');
    },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 403);
});

test('cross-organization grant cannot authorize regulation workspace', async () => {
  const store = storage(
    seed({
      ClinicalAccessGrant: [{ ...grant, organization_id: 'org-b' }],
    }),
  );
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 403);
});

test('regulation gateway blocks status jumps that bypass workflow', async () => {
  const store = storage(seed());
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({ action: 'transition', requestId: row.id, status: 'scheduled' }),
  );
  assert.equal(response.status, 409);
  assert.equal(store.state.RegulationRequest[0].status, 'requested');
  assert.equal(store.state.RegulationEvent.length, 0);
});

test('manual external sent or confirmed state is blocked without homologated connector', async () => {
  const store = storage(seed());
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({
      action: 'transition',
      requestId: row.id,
      status: 'requested',
      mira_status: 'sent',
    }),
  );
  assert.equal(response.status, 409);
  assert.equal(store.state.RegulationRequest[0].mira_status, 'pending');
});

test('workspace returns minimum patient context event history and next action', async () => {
  const store = storage(
    seed({
      RegulationEvent: [
        {
          id: 'event-a',
          organization_id: org,
          unit_id: unit.id,
          regulation_request_id: row.id,
          event_type: 'created',
          from_status: '',
          to_status: 'requested',
          occurred_at: '2026-09-20T10:00:00.000Z',
          user_id: user.id,
          user_name: user.full_name,
          note: 'TEST ONLY created',
        },
      ],
    }),
  );
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.requests.length, 1);
  assert.equal(body.requests[0].patient.medical_record_number, 'MR-TEST');
  assert.match(body.requests[0].next_action, /triagem|fila/i);
  assert.equal(body.requests[0].events.length, 1);
  assert.equal(body.external_integration.enabled, false);
});

test('regulation workspace returns 200 and true zero state for valid empty unit', async () => {
  const store = storage(
    seed({
      Patient: [],
      RegulationRequest: [],
      RegulationEvent: [],
    }),
  );
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.summary.total, 0);
  assert.equal(body.summary.active, 0);
  assert.deepEqual(body.requests, []);
});

test('regulation workspace denies user without active regulation grant', async () => {
  const store = storage(seed({ ClinicalAccessGrant: [] }));
  globalThis.__regulationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /escopo de Regulação/i);
});
