import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => row[key] === value);

function storage(initial = {}) {
  const state = copy(initial);
  const writes = [];
  const failNext = [];
  const fail = (name, operation, data, after) => {
    const index = failNext.findIndex(
      (f) =>
        f.entity === name &&
        f.operation === operation &&
        Boolean(f.after) === after &&
        (!f.when || f.when(data)),
    );
    if (index < 0) return;
    failNext.splice(index, 1);
    throw new Error('TEST ONLY interrupted ' + name + ' ' + operation);
  };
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
            fail(name, 'create', data, false);
            const row = {
              ...copy(data),
              id: `fixture-${String(name)}-${state[name].length + 1}`,
            };
            state[name].push(row);
            writes.push({ name, type: 'create', id: row.id });
            fail(name, 'create', data, true);
            return copy(row);
          },
          async update(id, data) {
            fail(name, 'update', data, false);
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(`${String(name)} row absent: ${id}`);
            Object.assign(row, copy(data));
            writes.push({ name, type: 'update', id });
            fail(name, 'update', data, true);
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state, writes, failNext };
}

const bundle = await build({
  entryPoints: ['base44/functions/secureProcessAction/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'process-attestation-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'process-attestation-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'process-attestation-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__processAttestationTestClient;',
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
  new Request('https://unit-test.invalid/secure-process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const org = 'fixture-org';
const unitId = 'fixture-unit';
const admin = {
  id: 'fixture-admin',
  role: 'admin',
  status: 'active',
  organization_id: org,
  full_name: 'TEST ONLY Admin',
  email: 'admin@test.invalid',
};
const process = {
  id: 'fixture-purchase-process',
  organization_id: org,
  unit_id: unitId,
  process_type: 'purchase',
  protocol_number: 'TEST-2026-ATTEST',
  current_stage: 'awaiting_attestation',
  status: 'in_progress',
  current_department_id: 'fixture-department',
  requester_department_id: 'fixture-requester-department',
  requester_user_id: 'fixture-requester',
};
const body = {
  processId: process.id,
  commandId: 'fixture-attest-command',
  movementType: 'stage_changed',
  actionLabel: 'TEST ONLY Purchase attestation',
  note: 'TEST ONLY attestation after physical and fiscal conference',
  patch: {
    current_stage: 'finance_payment',
    status: 'in_progress',
    current_department_id: 'fixture-finance',
  },
  snapshot: {},
};

const seed = (receipt) => ({
  Organization: [{ id: org, status: 'active' }],
  Unit: [{ id: unitId, organization_id: org, status: 'active' }],
  Department: ['fixture-department', 'fixture-finance', 'fixture-requester-department'].map(
    (id) => ({ id, organization_id: org, status: 'active' }),
  ),
  Process: [process],
  InventoryPurchaseReceipt: receipt ? [receipt] : [],
  QuotationMap: [
    {
      id: 'fixture-map',
      organization_id: org,
      unit_id: unitId,
      process_id: process.id,
      map_number: 'MC-TEST',
      process_type: 'purchase',
      selected_quotation_id: 'fixture-quotation',
      selected_supplier_id: 'fixture-supplier',
      selected_supplier_name: 'TEST ONLY Supplier',
      status: 'approved',
      generated_at: '2026-09-21T10:00:00.000Z',
    },
  ],
  Quotation: [
    {
      id: 'fixture-quotation',
      organization_id: org,
      unit_id: unitId,
      process_id: process.id,
      supplier_id: 'fixture-supplier',
      supplier_name: 'TEST ONLY Supplier',
      supplier_cnpj: '18176322000232',
      total_value: 100,
      status: 'selected',
    },
  ],
  PurchasePayment: [],
  FinancialTitle: [],
  FundingSource: [],
  ParliamentaryAmendment: [],
  CommandExecution: [],
  ProcessMovement: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
});

test('inactive user is denied before privileged process access', async () => {
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => ({ ...admin, status: 'inactive' }) },
    get asServiceRole() {
      throw new Error('Must not read privileged data');
    },
  };
  const response = await handler(request(body));
  assert.equal(response.status, 403);
});

test('pending purchase fiscal divergence blocks attestation in backend', async () => {
  const store = storage(
    seed({
      id: 'fixture-receipt-blocked',
      organization_id: org,
      unit_id: unitId,
      purchase_process_id: process.id,
      status: 'posted',
      match_status: 'divergent',
      review_status: 'pending',
      invoice_number: 'NF-BLOCKED',
    }),
  );
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request(body));
  assert.equal(response.status, 409);
  const data = await response.json();
  assert.match(data.error, /divergência fiscal pendente/i);
  assert.deepEqual(data.blocking_receipt_ids, ['fixture-receipt-blocked']);
  assert.equal(store.state.Process[0].current_stage, 'awaiting_attestation');
  assert.equal(store.state.CommandExecution.length, 0);
  assert.equal(store.state.ProcessMovement.length, 0);
});

test('accepted fiscal divergence permits audited attestation', async () => {
  const store = storage(
    seed({
      id: 'fixture-receipt-accepted',
      organization_id: org,
      unit_id: unitId,
      purchase_process_id: process.id,
      status: 'posted',
      match_status: 'divergent',
      review_status: 'accepted',
      review_notes: 'TEST ONLY reviewed',
      invoice_number: 'NF-ACCEPTED',
      invoice_date: '2026-09-21',
      invoice_total_value: 100,
      received_total_value: 100,
    }),
  );
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request(body));
  assert.equal(response.status, 200);
  assert.equal(store.state.Process[0].current_stage, 'finance_payment');
  assert.equal(store.state.ProcessMovement.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.CommandExecution.length, 1);
  assert.equal(store.state.CommandExecution[0].status, 'completed');
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.FinancialTitle.length, 1);
  assert.equal(store.state.PurchasePayment[0].financial_title_id, store.state.FinancialTitle[0].id);
  assert.equal(store.state.PurchasePayment[0].purchase_receipt_id, 'fixture-receipt-accepted');
  assert.equal(store.state.PurchasePayment[0].payable_value, 100);
  assert.equal(store.state.FinancialTitle[0].origin_type, 'purchase');
  assert.equal(store.state.FinancialTitle[0].open_value, 100);
});

test('matched receipt permits attestation without fiscal review exception', async () => {
  const store = storage(
    seed({
      id: 'fixture-receipt-matched',
      organization_id: org,
      unit_id: unitId,
      purchase_process_id: process.id,
      status: 'posted',
      match_status: 'matched',
      review_status: 'not_required',
      invoice_number: 'NF-MATCHED',
      invoice_date: '2026-09-21',
      invoice_total_value: 100,
      received_total_value: 100,
    }),
  );
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(
    request({
      ...body,
      commandId: 'fixture-attest-command-matched',
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(store.state.Process[0].current_stage, 'finance_payment');
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.FinancialTitle.length, 1);

  const retry = await handler(
    request({
      ...body,
      commandId: 'fixture-attest-command-matched',
    }),
  );
  assert.equal(retry.status, 200);
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.FinancialTitle.length, 1);
});

for (const missing of ['map', 'quotation', 'receipt']) {
  test('backend attestation preserves prerequisite gate: ' + missing, async () => {
    const initial = seed({
      id: 'receipt',
      organization_id: org,
      unit_id: unitId,
      purchase_process_id: process.id,
      status: 'posted',
      match_status: 'matched',
      review_status: 'not_required',
      invoice_total_value: 100,
    });
    if (missing === 'map') initial.QuotationMap = [];
    if (missing === 'quotation') initial.Quotation[0].status = 'pending';
    if (missing === 'receipt') initial.InventoryPurchaseReceipt = [];
    const store = storage(initial);
    globalThis.__processAttestationTestClient = {
      auth: { me: async () => admin },
      asServiceRole: { entities: store.db },
    };
    const response = await handler(request({ ...body, commandId: 'missing-' + missing }));
    assert.equal(response.status, 409);
    const data = await response.json();
    assert.match(
      data.error,
      missing === 'map'
        ? /Mapa de Cotação/
        : missing === 'quotation'
          ? /cotação vencedora/
          : /recebimento postado/,
    );
    assert.equal(store.state.FinancialTitle.length, 0);
    assert.equal(store.state.PurchasePayment.length, 0);
    assert.equal(store.state.ProcessMovement.length, 0);
    assert.equal(store.state.Process[0].current_stage, 'awaiting_attestation');
  });
}

const receiptFixture = () => ({
  id: 'fixture-receipt-integrity',
  organization_id: org,
  unit_id: unitId,
  purchase_process_id: process.id,
  supplier_id: 'fixture-supplier',
  status: 'posted',
  match_status: 'matched',
  review_status: 'not_required',
  invoice_total_value: 100,
});
const paymentFixture = () => ({
  id: 'fixture-existing-payment',
  organization_id: org,
  unit_id: unitId,
  process_id: process.id,
  purchase_receipt_id: 'fixture-receipt-integrity',
  quotation_id: 'fixture-quotation',
  quotation_map_id: 'fixture-map',
  supplier_id: 'fixture-supplier',
  payable_value: 100,
  paid_value: 0,
  status: 'pending',
});
const titleFixture = () => ({
  id: 'fixture-existing-title',
  organization_id: org,
  unit_id: unitId,
  process_id: process.id,
  origin_type: 'purchase',
  title_type: 'payable',
  origin_entity_id: 'fixture-existing-payment',
  status: 'ready',
});
const integrityCases = [
  [
    'quotation organization',
    (s) => {
      s.Quotation[0].organization_id = 'foreign-org';
    },
  ],
  [
    'quotation unit',
    (s) => {
      s.Quotation[0].unit_id = 'foreign-unit';
    },
  ],
  [
    'quotation process',
    (s) => {
      s.Quotation[0].process_id = 'foreign-process';
    },
  ],
  [
    'map unit',
    (s) => {
      s.QuotationMap[0].unit_id = 'foreign-unit';
    },
  ],
  [
    'map organization',
    (s) => {
      s.QuotationMap[0].organization_id = 'foreign-org';
    },
  ],
  [
    'map supplier',
    (s) => {
      s.QuotationMap[0].selected_supplier_id = 'foreign-supplier';
    },
  ],
  [
    'receipt unit',
    (s) => {
      s.InventoryPurchaseReceipt[0].unit_id = 'foreign-unit';
    },
  ],
  [
    'receipt organization',
    (s) => {
      s.InventoryPurchaseReceipt[0].organization_id = 'foreign-org';
    },
  ],
  [
    'receipt supplier',
    (s) => {
      s.InventoryPurchaseReceipt[0].supplier_id = 'foreign-supplier';
    },
  ],
  [
    'ambiguous maps',
    (s) => {
      s.QuotationMap.push({ ...s.QuotationMap[0], id: 'map-tied' });
    },
  ],
  [
    'invalid latest map date',
    (s) => {
      s.QuotationMap.push({ ...s.QuotationMap[0], id: 'map-invalid', generated_at: 'invalid' });
    },
  ],
  [
    'missing funding',
    (s) => {
      s.Process[0].funding_source_id = 'foreign-funding';
    },
  ],
  [
    'funding organization',
    (s) => {
      s.Process[0].funding_source_id = 'funding';
      s.FundingSource = [{ id: 'funding', organization_id: 'foreign-org' }];
    },
  ],
  [
    'funding unit',
    (s) => {
      s.Process[0].funding_source_id = 'funding';
      s.FundingSource = [{ id: 'funding', organization_id: org, unit_id: 'foreign-unit' }];
    },
  ],
  [
    'amendment unit',
    (s) => {
      s.Process[0].parliamentary_amendment_id = 'amendment';
      s.ParliamentaryAmendment = [
        { id: 'amendment', organization_id: org, unit_id: 'foreign-unit' },
      ];
    },
  ],
  [
    'duplicate payment',
    (s) => {
      s.PurchasePayment = [paymentFixture(), { ...paymentFixture(), id: 'payment-duplicate' }];
    },
  ],
  [
    'payment unit',
    (s) => {
      s.PurchasePayment = [{ ...paymentFixture(), unit_id: 'foreign-unit' }];
    },
  ],
  [
    'payment quotation',
    (s) => {
      s.PurchasePayment = [{ ...paymentFixture(), quotation_id: 'foreign-quotation' }];
    },
  ],
  [
    'payment value',
    (s) => {
      s.PurchasePayment = [{ ...paymentFixture(), payable_value: 500 }];
    },
  ],
  [
    'title unit',
    (s) => {
      s.PurchasePayment = [paymentFixture()];
      s.FinancialTitle = [{ ...titleFixture(), unit_id: 'foreign-unit' }];
    },
  ],
  [
    'title process',
    (s) => {
      s.PurchasePayment = [paymentFixture()];
      s.FinancialTitle = [{ ...titleFixture(), process_id: 'foreign-process' }];
    },
  ],
  [
    'duplicate title',
    (s) => {
      s.PurchasePayment = [paymentFixture()];
      s.FinancialTitle = [titleFixture(), { ...titleFixture(), id: 'title-duplicate' }];
    },
  ],
  [
    'dangling title link',
    (s) => {
      s.PurchasePayment = [{ ...paymentFixture(), financial_title_id: 'foreign-title' }];
    },
  ],
  [
    'late invalid receipt value',
    (s) => {
      s.InventoryPurchaseReceipt.push({
        ...receiptFixture(),
        id: 'zz-invalid',
        invoice_total_value: -1,
      });
    },
  ],
  [
    'infinite receipt value',
    (s) => {
      s.InventoryPurchaseReceipt[0].invoice_total_value = Infinity;
    },
  ],
];
for (const [label, corrupt] of integrityCases) {
  test('attestation preflight rejects ' + label + ' before business writes', async () => {
    const initial = copy(seed(receiptFixture()));
    corrupt(initial);
    const store = storage(initial);
    globalThis.__processAttestationTestClient = {
      auth: { me: async () => admin },
      asServiceRole: { entities: store.db },
    };
    const response = await handler(request({ ...body, commandId: 'integrity-' + label }));
    assert.equal(response.status, 409);
    const result = await response.json();
    assert.equal(
      JSON.stringify(result).includes('foreign-'),
      false,
      'Do not expose rejected identifiers',
    );
    assert.deepEqual(store.writes, []);
    assert.equal(store.state.Process[0].current_stage, 'awaiting_attestation');
  });
}

test('shared organizational funding is accepted without granting another unit', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.Process[0].funding_source_id = 'funding-shared';
  initial.FundingSource = [
    {
      id: 'funding-shared',
      organization_id: org,
      name: 'TEST ONLY Funding',
      parliamentary_amendment_id: 'amendment-shared',
    },
  ];
  initial.ParliamentaryAmendment = [
    {
      id: 'amendment-shared',
      organization_id: org,
      funding_source_id: 'funding-shared',
      code: 'TEST-ONLY',
    },
  ];
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'shared-funding' }));
  assert.equal(response.status, 200);
  assert.equal(store.state.FinancialTitle[0].unit_id, unitId);
  assert.equal(store.state.FinancialTitle[0].funding_source_id, 'funding-shared');
  assert.equal(store.state.FinancialTitle[0].amendment_id, 'amendment-shared');
});

test('existing valid financial projection is reused and signed once', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.PurchasePayment = [{ ...paymentFixture(), financial_title_id: 'fixture-existing-title' }];
  initial.FinancialTitle = [titleFixture()];
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'reuse-validated-origin' }));
  assert.equal(response.status, 200);
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.FinancialTitle.length, 1);
  assert.equal(
    store.writes.some((w) => ['PurchasePayment', 'FinancialTitle'].includes(w.name)),
    false,
  );
  assert.equal(store.state.ActionSignature.length, 1);
});

for (const entity of ['QuotationMap', 'InventoryPurchaseReceipt']) {
  test('attestation rejects an incomplete oversized ' + entity + ' set before writes', async () => {
    const initial = copy(seed(receiptFixture()));
    const template = initial[entity][0];
    initial[entity] = Array.from({ length: 201 }, (_, i) => ({ ...template, id: 'record-' + i }));
    const store = storage(initial);
    globalThis.__processAttestationTestClient = {
      auth: { me: async () => admin },
      asServiceRole: { entities: store.db },
    };
    const response = await handler(request({ ...body, commandId: 'oversized-' + entity }));
    assert.equal(response.status, 413);
    assert.equal(store.writes.length, 0);
  });
}

test('invalid later invoice title prevents creation for an earlier valid invoice', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.InventoryPurchaseReceipt.push({ ...receiptFixture(), id: 'zz-later-receipt' });
  initial.PurchasePayment = [{ ...paymentFixture(), purchase_receipt_id: 'zz-later-receipt' }];
  initial.FinancialTitle = [{ ...titleFixture(), unit_id: 'foreign-unit' }];
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'late-title-conflict' }));
  assert.equal(response.status, 409);
  assert.equal(store.writes.length, 0);
});

test('attestation cannot project finance with a movement-only command', async () => {
  const store = storage(seed(receiptFixture()));
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({ ...body, commandId: 'movement-only', updateProcess: false }),
  );
  assert.equal(response.status, 400);
  assert.equal(store.writes.length, 0);
});

test('purchase projection does not bypass a normal users unit membership', async () => {
  const initial = copy(seed(receiptFixture()));
  const user = {
    id: 'fixture-user',
    role: 'user',
    status: 'active',
    organization_id: org,
    access_profile_id: 'profile',
  };
  initial.AccessProfile = [
    { id: 'profile', organization_id: org, status: 'active', permissions: ['process.update'] },
  ];
  initial.UserUnit = [];
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'no-unit-membership' }));
  assert.equal(response.status, 403);
  assert.equal(store.writes.length, 0);
});

test('ambiguous quotation reference is rejected before projection', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.Quotation.push({ ...initial.Quotation[0] });
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'duplicate-quotation' }));
  assert.equal(response.status, 409);
  assert.equal(store.writes.length, 0);
});

test('latest unambiguous approved map remains usable', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.QuotationMap.push({
    ...initial.QuotationMap[0],
    id: 'fixture-map-latest',
    generated_at: '2026-09-23T10:00:00.000Z',
  });
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'latest-approved-map' }));
  assert.equal(response.status, 200);
  assert.equal(store.state.PurchasePayment[0].quotation_map_id, 'fixture-map-latest');
});

for (const [entity, operation, when] of [
  ['PurchasePayment', 'create'],
  ['FinancialTitle', 'create'],
  ['ProcessMovement', 'create'],
  ['ActionSignature', 'create'],
  ['AuditLedgerEvent', 'create'],
  ['ProcessMovement', 'update', (d) => Boolean(d.signature_id)],
  ['Process', 'update', (d) => d.current_stage === 'finance_payment'],
  ['CommandExecution', 'update', (d) => d.status === 'completed'],
])
  for (const after of [false, true]) {
    test(
      'atesto recovery preserves one origin/audit after ' +
        entity +
        ' ' +
        operation +
        ' ' +
        (after ? 'lost acknowledgement' : 'failure before write'),
      async () => {
        const store = storage(seed(receiptFixture()));
        store.failNext.push({ entity, operation, when, after });
        globalThis.__processAttestationTestClient = {
          auth: { me: async () => admin },
          asServiceRole: { entities: store.db },
        };
        const command = { ...body, commandId: 'retry-' + entity + '-' + operation + '-' + after };
        const first = await handler(request(command));
        assert.equal(first.status, 500);
        const retry = await handler(request(command));
        assert.equal(retry.status, 200, JSON.stringify(await retry.clone().json()));
        for (const name of [
          'PurchasePayment',
          'FinancialTitle',
          'ProcessMovement',
          'ActionSignature',
          'AuditLedgerEvent',
          'CommandExecution',
        ])
          assert.equal(store.state[name].length, 1, name + ' must not duplicate');
        assert.equal(store.state.Process[0].current_stage, 'finance_payment');
        const movement = store.state.ProcessMovement[0],
          signature = store.state.ActionSignature[0],
          ledger = store.state.AuditLedgerEvent[0];
        assert.equal(movement.signature_id, signature.id);
        assert.equal(signature.movement_id, movement.id);
        assert.equal(ledger.snapshot.movement_id, movement.id);
        assert.equal(signature.payload_hash, ledger.payload_hash);
        assert.equal(signature.signed_at, ledger.occurred_at);
        const before = store.writes.length;
        const again = await handler(request(command));
        assert.equal(again.status, 200);
        assert.equal((await again.json()).idempotent, true);
        assert.equal(store.writes.length, before);
      },
    );
  }

async function interruptedAttestation(entity = 'ActionSignature', after = false) {
  const store = storage(seed(receiptFixture()));
  store.failNext.push({ entity, operation: 'create', after });
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = { ...body, commandId: 'interrupted-fixture' };
  assert.equal((await handler(request(command))).status, 500);
  return { store, command };
}
test('recovery rejects changed request without new writes', async () => {
  const { store, command } = await interruptedAttestation();
  const before = store.writes.length;
  assert.equal((await handler(request({ ...command, note: 'CHANGED' }))).status, 409);
  assert.equal(store.writes.length, before);
});
test('recovery does not overwrite an intervening movement', async () => {
  const { store, command } = await interruptedAttestation();
  store.state.Process[0].current_stage = 'paid';
  store.state.Process[0].last_movement_at = '2026-09-25T10:00:00.000Z';
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 409);
  assert.equal(store.writes.length, before);
  assert.equal(store.state.Process[0].current_stage, 'paid');
});
test('recovery does not attest changed source data under the original command', async () => {
  const { store, command } = await interruptedAttestation('PurchasePayment');
  store.state.InventoryPurchaseReceipt[0].invoice_total_value = 200;
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 409);
  assert.equal(store.writes.length, before);
  assert.equal(store.state.PurchasePayment.length, 0);
});
test('recovery rejects legacy failed command without a durable journal', async () => {
  const { store, command } = await interruptedAttestation();
  delete store.state.CommandExecution[0].result.attestation_recovery;
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 409);
  assert.equal(store.writes.length, before);
});
test('recovery rejects duplicate movements and preserves both for reconciliation', async () => {
  const { store, command } = await interruptedAttestation();
  store.state.ProcessMovement.push({ ...store.state.ProcessMovement[0], id: 'duplicate-movement' });
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 409);
  assert.equal(store.writes.length, before);
  assert.equal(store.state.ProcessMovement.length, 2);
});
test('recovery rejects a foreign-unit movement link', async () => {
  const { store, command } = await interruptedAttestation();
  store.state.ProcessMovement[0].unit_id = 'foreign-unit';
  const before = store.writes.length;
  const result = await handler(request(command));
  assert.equal(result.status, 409);
  assert.equal(JSON.stringify(await result.json()).includes('foreign-unit'), false);
  assert.equal(store.writes.length, before);
});
for (const [entity, field] of [
  ['ActionSignature', 'payload_hash'],
  ['ActionSignature', 'snapshot'],
  ['AuditLedgerEvent', 'payload_hash'],
  ['AuditLedgerEvent', 'snapshot'],
])
  test(
    'recovery rejects divergent ' + entity + ' ' + field + ' without replacing history',
    async () => {
      const { store, command } = await interruptedAttestation(entity, true);
      store.state[entity][0][field] = field === 'snapshot' ? { tampered: true } : 'tampered';
      const rows = copy(store.state[entity]);
      const result = await handler(request(command));
      assert.equal(result.status, 409);
      assert.deepEqual(store.state[entity], rows);
      assert.equal(store.state.ProcessMovement.length, 1);
      assert.equal(store.state.Process[0].current_stage, 'awaiting_attestation');
    },
  );
test('simultaneous same-command requests in one worker produce one signed movement', async () => {
  const store = storage(seed(receiptFixture()));
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = { ...body, commandId: 'same-worker-replay' };
  const results = await Promise.all([handler(request(command)), handler(request(command))]);
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  const data = await Promise.all(results.map((r) => r.json()));
  assert.equal(data.filter((r) => r.idempotent).length, 1);
  for (const name of [
    'PurchasePayment',
    'FinancialTitle',
    'ProcessMovement',
    'ActionSignature',
    'AuditLedgerEvent',
    'CommandExecution',
  ])
    assert.equal(store.state[name].length, 1, name);
});
test('client snapshot cannot forge server recovery markers', async () => {
  const store = storage(seed(receiptFixture()));
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = {
    ...body,
    commandId: 'server-marker',
    snapshot: {
      command_id: 'forged',
      request_hash: 'forged',
      status_before: 'paid',
      status_after: 'cancelled',
      from_stage: 'paid',
    },
  };
  assert.equal((await handler(request(command))).status, 200);
  assert.equal(store.state.ProcessMovement[0].snapshot.command_id, command.commandId);
  assert.notEqual(store.state.ProcessMovement[0].snapshot.request_hash, 'forged');
  assert.equal(store.state.ProcessMovement[0].snapshot.status_before, 'in_progress');
  assert.equal(store.state.ActionSignature[0].snapshot.data.command_id, command.commandId);
  assert.equal(store.state.ActionSignature[0].snapshot.data.from_stage, 'awaiting_attestation');
  assert.equal(store.state.ActionSignature[0].snapshot.data.status_after, 'in_progress');
});
test('recovery keeps live permissions and refuses an inactive actor', async () => {
  const { store, command } = await interruptedAttestation();
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => ({ ...admin, status: 'inactive' }) },
    asServiceRole: { entities: store.db },
  };
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 403);
  assert.equal(store.writes.length, before);
});

test('recovery resumes the original attestation if rollback itself failed', async () => {
  const store = storage(seed(receiptFixture()));
  store.failNext.push({ entity: 'ProcessMovement', operation: 'create' });
  store.failNext.push({
    entity: 'Process',
    operation: 'update',
    when: (d) => d.current_stage === 'awaiting_attestation',
  });
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = { ...body, commandId: 'rollback-interrupted' };
  assert.equal((await handler(request(command))).status, 500);
  assert.equal(store.state.Process[0].current_stage, 'finance_payment');
  assert.equal((await handler(request(command))).status, 200);
  assert.equal(store.state.ProcessMovement.length, 1);
  assert.equal(store.state.ProcessMovement[0].from_stage, 'awaiting_attestation');
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
});
test('movement recovery survives loss of its journal update acknowledgement', async () => {
  const store = storage(seed(receiptFixture()));
  store.failNext.push({
    entity: 'CommandExecution',
    operation: 'update',
    after: true,
    when: (d) => Boolean(d.result?.movement_id) && !d.status,
  });
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = { ...body, commandId: 'journal-interrupted' };
  assert.equal((await handler(request(command))).status, 500);
  assert.equal((await handler(request(command))).status, 200);
  assert.equal(store.state.ProcessMovement.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
});
test('lost command creation acknowledgement remains processing and is not reclaimed automatically', async () => {
  const store = storage(seed(receiptFixture()));
  store.failNext.push({ entity: 'CommandExecution', operation: 'create', after: true });
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const command = { ...body, commandId: 'creation-ack-interrupted' };
  assert.equal((await handler(request(command))).status, 500);
  const before = store.writes.length;
  assert.equal((await handler(request(command))).status, 409);
  assert.equal(store.writes.length, before);
  assert.equal(store.state.CommandExecution[0].status, 'processing');
  assert.equal(store.state.PurchasePayment.length, 0);
});

function browserReceiptStore() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}
const attestationScope = { userId: admin.id, organizationId: org, unitId, processId: process.id };
function canonicalAttestationStore() {
  const initial = seed(receiptFixture());
  initial.Department = [
    { id: 'fixture-finance', organization_id: org, name: 'Financeiro', status: 'active' },
  ];
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  return store;
}
const clientModule = await import('../src/modules/purchases/services/purchaseAttestationClient.js');
function browserClient(store, session, options = {}) {
  let counter = 0;
  const calls = [];
  const client = clientModule.createPurchaseAttestationClient({
    storage: () => session,
    newId: () => 'ATTEST-UI-' + ++counter,
    invoke: async (body) => {
      calls.push(copy(body));
      const response = await handler(request(body)),
        data = await response.json();
      if (response.status >= 400)
        throw Object.assign(new Error(data.error), { status: response.status });
      if (options.dropSuccess && body.action === 'purchase_attestation') {
        options.dropSuccess = false;
        throw new Error('TEST ONLY response lost in browser');
      }
      return { data };
    },
  });
  return { ...client, calls };
}
test('browser reload retains the same interrupted attestation and resumes one signed movement', async () => {
  const store = canonicalAttestationStore(),
    session = browserReceiptStore(),
    client = browserClient(store, session);
  store.failNext.push({ entity: 'ActionSignature', operation: 'create' });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  const original = client.calls.find((c) => c.action === 'purchase_attestation').commandId;
  const saved = [...session.values.values()].join('');
  assert.equal(saved.includes('invoice'), false);
  assert.equal(saved.includes('TEST ONLY Admin'), false);
  assert.equal(saved.includes('note'), false);
  const reloaded = browserClient(store, session);
  const before = store.writes.length;
  assert.equal((await reloaded.inspect(attestationScope)).state, 'retry_available');
  assert.equal(store.writes.length, before);
  assert.equal((await reloaded.submit(attestationScope, 'ignored-new-target')).ok, true);
  assert.equal(reloaded.calls.find((c) => c.action === 'purchase_attestation').commandId, original);
  for (const entity of [
    'PurchasePayment',
    'FinancialTitle',
    'ProcessMovement',
    'ActionSignature',
    'AuditLedgerEvent',
  ])
    assert.equal(store.state[entity].length, 1, entity);
});
test('a fresh browser session discovers the recoverable command without local business data', async () => {
  const store = canonicalAttestationStore(),
    first = browserClient(store, browserReceiptStore());
  store.failNext.push({ entity: 'ProcessMovement', operation: 'create' });
  await assert.rejects(first.submit(attestationScope, 'fixture-finance'));
  const fresh = browserClient(store, browserReceiptStore());
  assert.equal((await fresh.inspect(attestationScope)).state, 'retry_available');
  assert.equal((await fresh.submit(attestationScope, 'fixture-finance')).ok, true);
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.ProcessMovement.length, 1);
});
test('lost successful response is confirmed through read-only status without resubmission', async () => {
  const store = canonicalAttestationStore(),
    session = browserReceiptStore();
  const client = browserClient(store, session, { dropSuccess: true });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  const before = store.writes.length;
  assert.equal((await browserClient(store, session).inspect(attestationScope)).state, 'completed');
  assert.equal(store.writes.length, before);
  assert.equal(session.values.size, 0);
});
test('processing receipt never triggers a second mutation from the browser controller', async () => {
  const store = canonicalAttestationStore(),
    session = browserReceiptStore(),
    client = browserClient(store, session);
  store.failNext.push({ entity: 'CommandExecution', operation: 'create', after: true });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  assert.equal((await client.inspect(attestationScope)).state, 'processing');
  const before = store.writes.length;
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  assert.equal(store.writes.length, before);
  assert.equal(client.calls.filter((c) => c.action === 'purchase_attestation').length, 1);
});
test('new command is rejected while an earlier attestation needs recovery', async () => {
  const store = canonicalAttestationStore(),
    client = browserClient(store, browserReceiptStore());
  store.failNext.push({ entity: 'ActionSignature', operation: 'create' });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  const before = store.writes.length;
  const response = await handler(
    request({
      action: 'purchase_attestation',
      processId: process.id,
      commandId: 'ATTEST-BYPASS',
      financeDepartmentId: 'fixture-finance',
    }),
  );
  assert.equal(response.status, 409);
  assert.equal(store.writes.length, before);
});
test('status reports changed origins as reconciliation, not retry', async () => {
  const store = canonicalAttestationStore(),
    client = browserClient(store, browserReceiptStore());
  store.failNext.push({ entity: 'PurchasePayment', operation: 'create' });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  store.state.InventoryPurchaseReceipt[0].invoice_total_value = 200;
  const before = store.writes.length;
  assert.equal((await client.inspect(attestationScope)).state, 'needs_review');
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  assert.equal(store.writes.length, before);
});
test('disabled browser receipt storage stops attestation before any mutation', async () => {
  const store = canonicalAttestationStore();
  const session = {
    getItem: () => null,
    setItem: () => {
      throw new Error('Storage disabled');
    },
    removeItem: () => {},
  };
  await assert.rejects(browserClient(store, session).submit(attestationScope, 'fixture-finance'));
  assert.equal(store.writes.length, 0);
});
test('two simultaneous browser clicks share a single command', async () => {
  const store = canonicalAttestationStore(),
    client = browserClient(store, browserReceiptStore());
  await Promise.all([
    client.submit(attestationScope, 'fixture-finance'),
    client.submit(attestationScope, 'fixture-finance'),
  ]);
  assert.equal(client.calls.filter((c) => c.action === 'purchase_attestation').length, 1);
  assert.equal(store.state.ProcessMovement.length, 1);
});
test('dedicated attestation refuses a skipped stage and arbitrary target department', async () => {
  for (const mutation of ['stage', 'department']) {
    const store = canonicalAttestationStore();
    if (mutation === 'stage') store.state.Process[0].current_stage = 'receiving';
    else store.state.Department[0].name = 'Other department';
    const response = await handler(
      request({
        action: 'purchase_attestation',
        processId: process.id,
        commandId: 'ATTEST-WRONG',
        financeDepartmentId: 'fixture-finance',
      }),
    );
    assert.equal(response.status, 409);
    assert.equal(store.writes.length, 0);
  }
});
test('status is minimized and refuses another unit for an ordinary actor', async () => {
  const store = canonicalAttestationStore();
  const client = browserClient(store, browserReceiptStore());
  store.failNext.push({ entity: 'ActionSignature', operation: 'create' });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  const data = await client.inspect(attestationScope);
  assert.deepEqual(Object.keys(data).sort(), ['commandId', 'financeDepartmentId', 'state']);
  const user = {
    id: 'other-user',
    role: 'user',
    status: 'active',
    organization_id: org,
    access_profile_id: 'profile',
  };
  store.state.AccessProfile = [
    { id: 'profile', organization_id: org, status: 'active', permissions: ['process.update'] },
  ];
  store.state.UserUnit = [];
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({ action: 'purchase_attestation_status', processId: process.id }),
  );
  assert.equal(response.status, 403);
});
test('a different actor cannot adopt the interrupted command', async () => {
  const store = canonicalAttestationStore(),
    client = browserClient(store, browserReceiptStore());
  store.failNext.push({ entity: 'ActionSignature', operation: 'create' });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => ({ ...admin, id: 'another-admin' }) },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({ action: 'purchase_attestation_status', processId: process.id }),
  );
  const data = await response.json();
  assert.equal(data.state, 'needs_review');
  assert.equal('commandId' in data, false);
  assert.equal('financeDepartmentId' in data, false);
});
test('client storage key separates actor, organization, unit and process', async () => {
  const session = browserReceiptStore(),
    calls = [];
  const client = clientModule.createPurchaseAttestationClient({
    storage: () => session,
    newId: () => 'ATTEST-SCOPE',
    invoke: async (body) => {
      calls.push(body);
      if (body.action === 'purchase_attestation_status') return { state: 'idle' };
      throw new Error('TEST ONLY offline');
    },
  });
  await assert.rejects(client.submit(attestationScope, 'fixture-finance'));
  for (const field of ['userId', 'organizationId', 'unitId', 'processId']) {
    calls.length = 0;
    await client.inspect({ ...attestationScope, [field]: 'different' });
    assert.equal('commandId' in calls[0], false, field);
  }
});

test('status rejects malformed identifiers before reading a command', async () => {
  const store = canonicalAttestationStore();
  for (const commandId of [{ $ne: null }, '', 'invalid:id']) {
    const response = await handler(
      request({ action: 'purchase_attestation_status', processId: process.id, commandId }),
    );
    assert.equal(response.status, 400);
  }
  assert.equal(store.writes.length, 0);
});
test('an unrelated completed process action cannot confirm an attestation', async () => {
  const store = canonicalAttestationStore();
  store.state.CommandExecution = [
    {
      id: 'unrelated',
      organization_id: org,
      entity_id: process.id,
      actor_user_id: admin.id,
      command_id: 'UNRELATED',
      command_type: 'process_action',
      status: 'completed',
      result: { ok: true },
    },
  ];
  const response = await handler(
    request({
      action: 'purchase_attestation_status',
      processId: process.id,
      commandId: 'UNRELATED',
    }),
  );
  assert.equal((await response.json()).state, 'needs_review');
  assert.equal(store.writes.length, 0);
});
test('a missing receipt after a stage change is not offered for resubmission', async () => {
  const store = canonicalAttestationStore();
  store.state.Process[0].current_stage = 'finance_payment';
  const response = await handler(
    request({ action: 'purchase_attestation_status', processId: process.id, commandId: 'MISSING' }),
  );
  assert.equal((await response.json()).state, 'needs_review');
  assert.equal(store.writes.length, 0);
});

test('attestation ignores a newer contracting quotation map', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.QuotationMap.push({
    ...initial.QuotationMap[0],
    id: 'fixture-map-contracting',
    process_type: 'contracting',
    generated_at: '2026-09-23T10:00:00.000Z',
  });
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'ignores-contracting-map' }));
  assert.equal(response.status, 200);
  assert.equal(store.state.PurchasePayment[0].quotation_map_id, 'fixture-map');
});

test('attestation is blocked when the only approved map is a contracting one', async () => {
  const initial = copy(seed(receiptFixture()));
  initial.QuotationMap[0].process_type = 'contracting';
  const store = storage(initial);
  globalThis.__processAttestationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ ...body, commandId: 'only-contracting-map' }));
  assert.equal(response.status, 409);
  assert.equal(store.writes.length, 0);
});
