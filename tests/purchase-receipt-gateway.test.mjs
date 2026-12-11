import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { storage, serviceRoleOf } from './hospital-operations-fixture.mjs';

// TEST ONLY: the purchase receipt is ONE server command (stock + header + lines +
// signature + stage). A failure in the middle is resumed by the same commandId
// without a second stock entry or a second header.
const bundle = await build({
  entryPoints: ['base44/functions/inventoryGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'mock-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'm',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'm' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__receiptClient;',
        }));
      },
    },
  ],
});
let handler;
const previous = globalThis.Deno;
globalThis.Deno = { serve: (fn) => (handler = fn) };
await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = previous;

const ORG = 'TEST-ORG';
const UNIT = 'TEST-UNIT';
const warehouse = {
  id: 'wh',
  role: 'user',
  status: 'active',
  organization_id: ORG,
  access_profile_id: 'P-WH',
  department_id: 'D-WH',
  full_name: 'TEST ONLY warehouse',
  email: 'wh@test.invalid',
};
const buyer = { ...warehouse, id: 'buyer', access_profile_id: 'P-BUY', department_id: 'D-BUY' };

// The stage change is delegated to secureProcessAction; here it is simulated and
// recorded (its own rules are covered by process-transition-policy tests).
function client(store, actor, stageCalls, failStage = { count: 0 }) {
  return {
    auth: { me: async () => actor },
    asServiceRole: serviceRoleOf(store),
    functions: {
      async invoke(name, payload) {
        stageCalls.push({ name, payload });
        if (failStage.count > 0) {
          failStage.count -= 1;
          return { data: { error: 'TEST ONLY stage service unavailable' } };
        }
        const process = store.state.Process.find((row) => row.id === payload.processId);
        Object.assign(process, payload.patch);
        return { data: { ok: true } };
      },
    },
  };
}
async function post(store, body, { actor = warehouse, stageCalls = [], failStage } = {}) {
  globalThis.__receiptClient = client(store, actor, stageCalls, failStage);
  const response = await handler(
    new Request('https://unit-test.invalid/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: UNIT, action: 'purchase_receipt_post', ...body }),
    }),
  );
  return { status: response.status, data: await response.json() };
}

function seed(stage = 'awaiting_delivery') {
  return {
    Unit: [{ id: UNIT, organization_id: ORG, status: 'active' }],
    UserUnit: [warehouse, buyer].map((u) => ({
      id: `L-${u.id}`,
      user_id: u.id,
      unit_id: UNIT,
      organization_id: ORG,
      status: 'active',
    })),
    AccessProfile: [
      { id: 'P-WH', organization_id: ORG, status: 'active', permissions: ['inventory.manage'] },
      { id: 'P-BUY', organization_id: ORG, status: 'active', permissions: ['purchase.manage'] },
    ],
    Process: [
      {
        id: 'PROC',
        organization_id: ORG,
        unit_id: UNIT,
        process_type: 'purchase',
        protocol_number: 'TEST-2026-0001',
        current_stage: stage,
        status: 'in_progress',
        requester_department_id: 'D-REQ',
      },
    ],
    PurchaseItem: [{ id: 'ITEM', process_id: 'PROC', quantity: 200, description: 'TEST gloves' }],
    QuotationMap: [
      {
        id: 'MAP',
        process_id: 'PROC',
        process_type: 'purchase',
        selected_quotation_id: 'Q1',
        selected_supplier_id: 'SUP',
      },
    ],
    QuotationItem: [{ id: 'QI', quotation_id: 'Q1', purchase_item_id: 'ITEM', unit_price: 38.5 }],
    InventoryLocation: [{ id: 'LOC', organization_id: ORG, status: 'active' }],
    InventoryProduct: [{ id: 'PROD', organization_id: ORG, status: 'active' }],
  };
}
const receiptBody = (nf, commandId, overrides = {}) => ({
  commandId,
  processId: 'PROC',
  locationId: 'LOC',
  invoice: { number: nf, date: '2026-11-12', total: 3850, ...(overrides.invoice || {}) },
  lines: overrides.lines || [
    {
      purchase_item_id: 'ITEM',
      product_id: 'PROD',
      quantity: 100,
      invoice_quantity: 100,
      invoice_unit_cost: 38.5,
    },
  ],
});
const count = (store, entity) => (store.state[entity] || []).length;

test('only inventory profiles post receipts, and only in the delivery stages', async () => {
  assert.equal(
    (await post(storage(seed()), receiptBody('1001', 'C1'), { actor: buyer })).status,
    403,
  );
  assert.equal(
    (await post(storage(seed('finance_processing')), receiptBody('1001', 'C2'))).status,
    409,
  );
});

test('one command posts stock, header, line, signature and moves the stage', async () => {
  const store = storage(seed());
  const stageCalls = [];
  const first = await post(store, receiptBody('1001', 'C-A'), { stageCalls });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.stage, 'receiving');
  assert.equal(count(store, 'InventoryMovement'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceipt'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceiptLine'), 1);
  assert.ok(
    store.state.ActionSignature.some((s) => s.entity_type === 'inventory_purchase_receipt'),
  );
  assert.equal(stageCalls[0].payload.patch.current_stage, 'receiving');

  // Second delivery at a different price: divergence computed with the quoted price
  // read on the server, never self-approved.
  const second = await post(
    store,
    receiptBody('1002', 'C-B', {
      invoice: { total: 3900 },
      lines: [
        {
          purchase_item_id: 'ITEM',
          product_id: 'PROD',
          quantity: 100,
          invoice_unit_cost: 39,
          quoted_unit_cost: 1,
        },
      ],
    }),
    { stageCalls },
  );
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.equal(second.data.stage, 'awaiting_attestation');
  const receipt = store.state.InventoryPurchaseReceipt.find((r) => r.invoice_number === '1002');
  assert.equal(receipt.match_status, 'divergent');
  assert.equal(receipt.review_status, 'pending');
  const line = store.state.InventoryPurchaseReceiptLine.find((l) => l.receipt_id === receipt.id);
  assert.equal(line.quoted_unit_cost, 38.5);
  assert.equal(line.line_match_status, 'price_divergence');
  assert.equal(store.state.Process[0].current_stage, 'awaiting_attestation');
  assert.equal(store.state.Process[0].current_department_id, 'D-REQ');
});

test('repeated invoice is refused and over-receipt is blocked', async () => {
  const store = storage(seed());
  assert.equal((await post(store, receiptBody('1001', 'C-1'))).status, 200);
  const duplicate = await post(store, receiptBody('1001', 'C-2'));
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.data.error, /já foi registrada/);
  const over = await post(
    store,
    receiptBody('1003', 'C-3', {
      lines: [{ purchase_item_id: 'ITEM', product_id: 'PROD', quantity: 150 }],
    }),
  );
  assert.equal(over.status, 409);
  assert.match(over.data.error, /saldo pendente/);
  assert.equal(count(store, 'InventoryMovement'), 1);
});

test('failure after the stock entry resumes with the same commandId without duplicating', async () => {
  const store = storage(seed());
  store.failNext.push({ entity: 'InventoryPurchaseReceiptLine', operation: 'create' });
  const broken = await post(store, receiptBody('1001', 'C-RES'));
  assert.equal(broken.status, 500);
  assert.equal(count(store, 'InventoryMovement'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceiptLine'), 0);

  // The browser resends an edited payload: the journaled original plan prevails.
  const resumed = await post(
    store,
    receiptBody('1001', 'C-RES', {
      lines: [{ purchase_item_id: 'ITEM', product_id: 'PROD', quantity: 200 }],
    }),
  );
  assert.equal(resumed.status, 200, JSON.stringify(resumed.data));
  assert.equal(resumed.data.resumed, true);
  assert.equal(count(store, 'InventoryMovement'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceipt'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceiptLine'), 1);
  assert.equal(store.state.InventoryPurchaseReceiptLine[0].quantity_received, 100);
  const balance = store.state.InventoryBalance.find((b) => b.product_id === 'PROD');
  assert.equal(Number(balance.quantity ?? balance.quantity_on_hand), 100);
});

test('a new attempt for an interrupted invoice is pointed to the original command', async () => {
  const store = storage(seed());
  store.failNext.push({ entity: 'InventoryPurchaseReceiptLine', operation: 'create' });
  assert.equal((await post(store, receiptBody('1001', 'C-OLD'))).status, 500);
  const fresh = await post(store, receiptBody('1001', 'C-NEW'));
  assert.equal(fresh.status, 409);
  assert.equal(fresh.data.resume_command_id, 'C-OLD');
  const resumed = await post(store, receiptBody('1001', fresh.data.resume_command_id));
  assert.equal(resumed.status, 200);
  assert.equal(count(store, 'InventoryMovement'), 1);
});

test('stage service failure is retried by the same command; nothing is posted twice', async () => {
  const store = storage(seed());
  const stageCalls = [];
  const failed = await post(store, receiptBody('1001', 'C-STG'), {
    stageCalls,
    failStage: { count: 1 },
  });
  assert.equal(failed.status, 409);
  assert.equal(store.state.Process[0].current_stage, 'awaiting_delivery');
  const retried = await post(store, receiptBody('1001', 'C-STG'), { stageCalls });
  assert.equal(retried.status, 200);
  assert.equal(store.state.Process[0].current_stage, 'receiving');
  assert.equal(count(store, 'InventoryMovement'), 1);
  assert.equal(count(store, 'InventoryPurchaseReceiptLine'), 1);
  assert.equal(stageCalls.length, 2);
  assert.equal(stageCalls[1].payload.commandId, 'PROC-C-STG');
});

test('a completed command answers idempotently', async () => {
  const store = storage(seed());
  const first = await post(store, receiptBody('1001', 'C-IDEM'));
  const again = await post(store, receiptBody('1001', 'C-IDEM'));
  assert.equal(again.status, 200);
  assert.equal(again.data.receipt.id, first.data.receipt.id);
  assert.equal(count(store, 'InventoryMovement'), 1);
});

test('TEST ONLY: receipt does not take its winner from a contracting map', async () => {
  const data = seed();
  data.QuotationMap[0].process_type = 'contracting';
  const store = storage(data);
  const result = await post(store, receiptBody('NF-MAP', 'cmd-contracting-map'));
  assert.notEqual(result.status, 200);
  assert.match(result.data.error, /único mapa com vencedor/);
  assert.equal(count(store, 'InventoryPurchaseReceipt'), 0);
});
