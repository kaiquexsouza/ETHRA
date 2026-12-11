import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => row[key] === value);

function storage(initial = {}) {
  const state = copy(initial);
  const writes = [];
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0) {
            let rows = state[name].filter((row) => matches(row, query));
            if (typeof sort === 'string' && sort) {
              const desc = sort.startsWith('-');
              const field = desc ? sort.slice(1) : sort;
              rows = [...rows].sort((a, b) => {
                const left = a[field] ?? '';
                const right = b[field] ?? '';
                const result =
                  typeof left === 'number' && typeof right === 'number'
                    ? left - right
                    : String(left).localeCompare(String(right));
                return desc ? -result : result;
              });
            }
            return copy(rows.slice(skip, skip + limit));
          },
          async create(data) {
            const row = {
              ...copy(data),
              id: `fixture-${String(name)}-${state[name].length + 1}`,
            };
            state[name].push(row);
            writes.push({ name, type: 'create', id: row.id });
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(`${String(name)} row absent: ${id}`);
            Object.assign(row, copy(data));
            writes.push({ name, type: 'update', id });
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state, writes };
}

const gatewayBundle = await build({
  entryPoints: ['base44/functions/inventoryGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'inventory-fiscal-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'inventory-fiscal-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'inventory-fiscal-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__inventoryFiscalTestClient;',
        }));
      },
    },
  ],
});

let gatewayHandler;
const previousDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    gatewayHandler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(gatewayBundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = previousDeno;

const request = (body) =>
  new Request('https://unit-test.invalid/inventory-fiscal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const org = 'fixture-org';
const unit = {
  id: 'fixture-unit',
  organization_id: org,
  code: 'TEST',
  name: 'TEST ONLY Unit',
  status: 'active',
};
const receipt = {
  id: 'fixture-receipt',
  organization_id: org,
  unit_id: unit.id,
  purchase_process_id: 'fixture-process',
  receipt_number: 'REC-TEST',
  invoice_number: '123',
  match_status: 'divergent',
  divergence_types: ['price'],
  review_status: 'pending',
  status: 'posted',
};
const operator = {
  id: 'fixture-operator',
  role: 'user',
  status: 'active',
  organization_id: org,
  access_profile_id: 'fixture-profile',
  department_id: 'fixture-department',
  full_name: 'TEST ONLY Operator',
  email: 'operator@test.invalid',
};

const seed = (permissions = ['purchase.manage']) => ({
  Unit: [unit],
  AccessProfile: [
    {
      id: 'fixture-profile',
      organization_id: org,
      status: 'active',
      permissions,
    },
  ],
  UserUnit: [
    {
      id: 'fixture-user-unit',
      user_id: operator.id,
      unit_id: unit.id,
      status: 'active',
    },
  ],
  InventoryPurchaseReceipt: [receipt],
  CommandExecution: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
});

test('inactive inventory user is rejected before privileged entity access', async () => {
  globalThis.__inventoryFiscalTestClient = {
    auth: { me: async () => ({ ...operator, status: 'inactive' }) },
    get asServiceRole() {
      throw new Error('Must not read privileged data');
    },
  };

  const response = await gatewayHandler(
    request({
      action: 'purchase_receipt_review',
      commandId: 'fixture-inactive',
      unitId: unit.id,
      receiptId: receipt.id,
      notes: 'TEST ONLY sufficient explanation',
    }),
  );
  assert.equal(response.status, 403);
});

test('ordinary inventory viewer cannot release purchase fiscal divergence', async () => {
  const store = storage(seed(['inventory.view']));
  globalThis.__inventoryFiscalTestClient = {
    auth: { me: async () => operator },
    asServiceRole: { entities: store.db, transaction: (work) => work() },
  };

  const response = await gatewayHandler(
    request({
      action: 'purchase_receipt_review',
      commandId: 'fixture-denied-review',
      unitId: unit.id,
      receiptId: receipt.id,
      notes: 'TEST ONLY sufficient explanation',
    }),
  );
  assert.equal(response.status, 403);
  assert.equal(store.state.InventoryPurchaseReceipt[0].review_status, 'pending');
  assert.equal(store.state.ActionSignature.length, 0);
});

test('authorized fiscal divergence release is justified audited and idempotent', async () => {
  const store = storage(seed(['purchase.manage']));
  globalThis.__inventoryFiscalTestClient = {
    auth: { me: async () => operator },
    asServiceRole: { entities: store.db, transaction: (work) => work() },
  };

  const command = {
    action: 'purchase_receipt_review',
    commandId: 'fixture-review-command',
    unitId: unit.id,
    receiptId: receipt.id,
    decision: 'accepted',
    notes: 'TEST ONLY commercial difference accepted after documented review',
  };

  const first = await gatewayHandler(request(command));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.receipt.review_status, 'accepted');
  assert.equal(store.state.InventoryPurchaseReceipt[0].review_status, 'accepted');
  assert.equal(store.state.InventoryPurchaseReceipt[0].reviewed_by_id, operator.id);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.AuditLedgerEvent[0].command_id, command.commandId);
  assert.equal(store.state.AuditLedgerEvent[0].event_type, 'purchase_receipt_divergence_accepted');

  const second = await gatewayHandler(request(command));
  assert.equal(second.status, 200);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.CommandExecution.length, 1);
});

test('fiscal divergence release requires an objective justification', async () => {
  const store = storage(seed(['finance.manage']));
  globalThis.__inventoryFiscalTestClient = {
    auth: { me: async () => operator },
    asServiceRole: { entities: store.db, transaction: (work) => work() },
  };

  const response = await gatewayHandler(
    request({
      action: 'purchase_receipt_review',
      commandId: 'fixture-short-note',
      unitId: unit.id,
      receiptId: receipt.id,
      notes: 'curto',
    }),
  );
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /justificativa objetiva/i);
  assert.equal(store.state.InventoryPurchaseReceipt[0].review_status, 'pending');
  assert.equal(store.state.ActionSignature.length, 0);
});
