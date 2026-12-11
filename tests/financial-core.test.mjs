import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (Array.isArray(value.$in)) return value.$in.includes(row[key]);
      if (Array.isArray(value.$nin)) return !value.$nin.includes(row[key]);
      if ('$ne' in value) return row[key] !== value.$ne;
    }
    return row[key] === value;
  });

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
  entryPoints: ['base44/functions/financialCoreGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'financial-core-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'financial-core-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'financial-core-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__financialCoreTestClient;',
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
  new Request('https://unit-test.invalid/financial-core', {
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
const admin = {
  id: 'fixture-admin',
  role: 'admin',
  status: 'active',
  organization_id: org,
  full_name: 'TEST ONLY Admin',
  email: 'admin@test.invalid',
};

const emptyFinanceSeed = (extra = {}) => ({
  Unit: [unit],
  ContractPayment: [],
  PurchasePayment: [],
  InventoryPurchaseReceipt: [],
  BillingBatch: [],
  Contract: [],
  Process: [],
  Supplier: [],
  QuotationMap: [],
  Quotation: [],
  FinancialTitle: [],
  FinancialSettlement: [],
  FinancialAccount: [],
  ParliamentaryAmendment: [],
  FundingSource: [],
  ContractFundingAllocation: [],
  CommandExecution: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
  ...extra,
});

test('financial gateway rejects inactive user before privileged storage access', async () => {
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => ({ ...admin, status: 'inactive' }) },
    get asServiceRole() {
      throw new Error('Must not read privileged data');
    },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 403);
});

test('dashboard read-only mode does not synchronize or create titles on page load', async () => {
  const store = storage(
    emptyFinanceSeed({
      Contract: [
        {
          id: 'fixture-contract-readonly',
          organization_id: org,
          unit_id: unit.id,
          contract_number: 'TEST-READONLY',
          supplier_id: 'fixture-supplier-readonly',
          supplier_name: 'TEST ONLY Supplier',
          supplier_cnpj: '00000000000100',
          status: 'active',
        },
      ],
      ContractPayment: [
        {
          id: 'fixture-payment-readonly',
          organization_id: org,
          unit_id: unit.id,
          contract_id: 'fixture-contract-readonly',
          competence: '2026-09',
          invoice_value: 100,
          paid_value: 0,
          status: 'pending',
          funding_source_id: '',
          parliamentary_amendment_id: '',
          created_by_id: admin.id,
          created_by_name: admin.full_name,
          created_at: '2026-09-21T10:00:00.000Z',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const dashboard = await gatewayHandler(
    request({ action: 'dashboard', unitId: unit.id, sync: false }),
  );
  assert.equal(dashboard.status, 200);
  assert.equal(store.state.FinancialTitle.length, 0);
  assert.equal((await dashboard.json()).titles.length, 0);

  const sync = await gatewayHandler(request({ action: 'sync_titles', unitId: unit.id }));
  assert.equal(sync.status, 200);
  assert.equal(store.state.FinancialTitle.length, 1);
});

test('billing receivable keeps posted settlements after dashboard synchronization', async () => {
  const title = {
    id: 'fixture-title-receivable',
    organization_id: org,
    unit_id: unit.id,
    title_type: 'receivable',
    origin_type: 'billing',
    origin_entity_id: 'fixture-batch',
    title_number: 'FAT-TEST-001',
    gross_value: 100,
    net_value: 100,
    settled_value: 40,
    open_value: 60,
    status: 'partial',
    created_by_id: admin.id,
    created_by_name: admin.full_name,
    created_at: '2026-09-19T12:00:00.000Z',
  };
  const store = storage(
    emptyFinanceSeed({
      BillingBatch: [
        {
          id: 'fixture-batch',
          organization_id: org,
          unit_id: unit.id,
          batch_number: 'TEST-001',
          billing_type: 'BPA',
          payer_type: 'SUS',
          competence: '2026-09',
          gross_value: 100,
          accepted_value: 100,
          denied_value: 0,
          status: 'processed',
          created_by_id: admin.id,
          submitted_at: '2026-09-19T10:00:00.000Z',
        },
      ],
      FinancialTitle: [title],
      FinancialSettlement: [
        {
          id: 'fixture-settlement',
          organization_id: org,
          unit_id: unit.id,
          title_id: title.id,
          title_type: 'receivable',
          settlement_date: '2026-09-20',
          amount: 40,
          status: 'posted',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  const synced = body.titles.find((row) => row.id === title.id);
  assert.equal(synced.settled_value, 40);
  assert.equal(synced.open_value, 60);
  assert.equal(synced.status, 'partial');

  const stored = store.state.FinancialTitle.find((row) => row.id === title.id);
  assert.equal(stored.settled_value, 40);
  assert.equal(stored.open_value, 60);
  assert.equal(stored.status, 'partial');
});

test('financial settlement command is idempotent and cannot create a duplicate payment on retry', async () => {
  const title = {
    id: 'fixture-title-payable',
    organization_id: org,
    unit_id: unit.id,
    title_type: 'payable',
    origin_type: 'other',
    origin_entity_id: 'fixture-origin',
    title_number: 'PAG-TEST-001',
    gross_value: 100,
    net_value: 100,
    settled_value: 0,
    open_value: 100,
    status: 'ready',
    funding_source_id: '',
    amendment_id: '',
    funding_destination_confirmed: false,
    created_by_id: admin.id,
    created_by_name: admin.full_name,
    created_at: '2026-09-19T12:00:00.000Z',
  };
  const store = storage(emptyFinanceSeed({ FinancialTitle: [title] }));
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const command = {
    action: 'settle',
    unitId: unit.id,
    commandId: 'fixture-command-001',
    titleId: title.id,
    amount: 25,
    settlementDate: '2026-09-20',
    paymentMethod: 'pix',
    bankReference: 'TEST-PIX',
  };

  const first = await gatewayHandler(request(command));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.title.settled_value, 25);
  assert.equal(firstBody.title.open_value, 75);

  const second = await gatewayHandler(request(command));
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.idempotent, true);

  assert.equal(store.state.FinancialSettlement.length, 1);
  assert.equal(store.state.CommandExecution.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.FinancialTitle[0].settled_value, 25);
  assert.equal(store.state.FinancialTitle[0].open_value, 75);
  assert.equal(store.state.FinancialTitle[0].status, 'partial');
  assert.equal(store.state.AuditLedgerEvent[0].command_id, command.commandId);
});

test('purchase financial source selected in Finance survives synchronization over process defaults', async () => {
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: 'fixture-purchase-process',
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          protocol_number: 'TEST-2026-001',
          funding_source_id: 'fixture-funding-process',
          parliamentary_amendment_id: '',
          funding_destination_confirmed: false,
        },
      ],
      PurchasePayment: [
        {
          id: 'fixture-purchase-payment',
          organization_id: org,
          unit_id: unit.id,
          process_id: 'fixture-purchase-process',
          protocol_number: 'TEST-2026-001',
          supplier_id: '',
          supplier_name: 'TEST ONLY Supplier',
          supplier_cnpj: '',
          quotation_map_id: '',
          quotation_id: '',
          competence: '2026-09',
          invoice_number: '',
          payable_value: 100,
          paid_value: 0,
          status: 'pending',
          funding_source_id: 'fixture-funding-finance',
          parliamentary_amendment_id: '',
          funding_destination_confirmed: false,
          created_by_id: admin.id,
          created_by_name: admin.full_name,
          created_at: '2026-09-19T12:00:00.000Z',
        },
      ],
      FundingSource: [
        {
          id: 'fixture-funding-process',
          organization_id: org,
          unit_id: unit.id,
          code: 'PROC',
          name: 'TEST ONLY Process Default',
          status: 'active',
        },
        {
          id: 'fixture-funding-finance',
          organization_id: org,
          unit_id: unit.id,
          code: 'FIN',
          name: 'TEST ONLY Finance Choice',
          status: 'active',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  const title = body.titles.find((row) => row.origin_entity_id === 'fixture-purchase-payment');
  assert.equal(title.funding_source_id, 'fixture-funding-finance');
  assert.equal(title.funding_source_name, 'TEST ONLY Finance Choice');
});

test('financial dashboard hides other units accounts funding and amendments from scoped operator', async () => {
  const otherUnit = {
    id: 'fixture-unit-other',
    organization_id: org,
    code: 'OTHER',
    name: 'TEST ONLY Other Unit',
    status: 'active',
  };
  const operator = {
    id: 'fixture-finance-operator',
    role: 'user',
    status: 'active',
    organization_id: org,
    access_profile_id: 'fixture-finance-profile',
    full_name: 'TEST ONLY Finance Operator',
  };
  const store = storage(
    emptyFinanceSeed({
      Unit: [unit, otherUnit],
      AccessProfile: [
        {
          id: 'fixture-finance-profile',
          organization_id: org,
          status: 'active',
          permissions: ['finance.manage'],
        },
      ],
      UserUnit: [
        {
          id: 'fixture-user-unit',
          organization_id: org,
          user_id: operator.id,
          unit_id: unit.id,
          status: 'active',
        },
      ],
      FinancialAccount: [
        {
          id: 'fixture-account-allowed',
          organization_id: org,
          unit_id: unit.id,
          code: 'A1',
          name: 'TEST ONLY Allowed Account',
          status: 'active',
        },
        {
          id: 'fixture-account-other',
          organization_id: org,
          unit_id: otherUnit.id,
          code: 'A2',
          name: 'TEST ONLY Other Account',
          status: 'active',
        },
      ],
      FundingSource: [
        {
          id: 'fixture-funding-allowed',
          organization_id: org,
          unit_id: unit.id,
          code: 'F1',
          name: 'TEST ONLY Allowed Funding',
          status: 'active',
        },
        {
          id: 'fixture-funding-other',
          organization_id: org,
          unit_id: otherUnit.id,
          code: 'F2',
          name: 'TEST ONLY Other Funding',
          status: 'active',
        },
      ],
      ParliamentaryAmendment: [
        {
          id: 'fixture-amendment-allowed',
          organization_id: org,
          unit_id: unit.id,
          code: 'E1',
          purpose: 'TEST ONLY Allowed Amendment',
          approved_value: 100,
          status: 'executing',
        },
        {
          id: 'fixture-amendment-other',
          organization_id: org,
          unit_id: otherUnit.id,
          code: 'E2',
          purpose: 'TEST ONLY Other Amendment',
          approved_value: 100,
          status: 'executing',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => operator },
    asServiceRole: { entities: store.db },
  };

  const dashboard = await gatewayHandler(request({ action: 'dashboard', sync: false }));
  assert.equal(dashboard.status, 200);
  const dashboardBody = await dashboard.json();
  assert.deepEqual(
    dashboardBody.units.map((row) => row.id),
    [unit.id],
  );

  const referenceResponse = await gatewayHandler(
    request({ action: 'reference_data', sync: false }),
  );
  assert.equal(referenceResponse.status, 200);
  const body = await referenceResponse.json();
  assert.deepEqual(
    body.accounts.map((row) => row.id),
    ['fixture-account-allowed'],
  );
  assert.deepEqual(
    body.funding.map((row) => row.id),
    ['fixture-funding-allowed'],
  );
  assert.deepEqual(
    body.amendments.map((row) => row.id),
    ['fixture-amendment-allowed'],
  );
});

test('matched purchase receipt creates payable from invoice value instead of quotation total', async () => {
  const processId = 'fixture-process-invoice';
  const receiptId = 'fixture-receipt-invoice';
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: processId,
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          protocol_number: 'TEST-2026-NF',
          funding_source_id: '',
          parliamentary_amendment_id: '',
          funding_destination_confirmed: false,
        },
      ],
      QuotationMap: [
        {
          id: 'fixture-map-invoice',
          process_type: 'purchase',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          selected_quotation_id: 'fixture-quote-invoice',
          selected_supplier_id: 'fixture-supplier-invoice',
          selected_supplier_name: 'TEST ONLY Supplier',
          generated_at: '2026-09-19T10:00:00.000Z',
          status: 'approved',
        },
      ],
      Quotation: [
        {
          id: 'fixture-quote-invoice',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          supplier_id: 'fixture-supplier-invoice',
          supplier_name: 'TEST ONLY Supplier',
          supplier_cnpj: '00000000000100',
          total_value: 1000,
          status: 'selected',
        },
      ],
      InventoryPurchaseReceipt: [
        {
          id: receiptId,
          organization_id: org,
          unit_id: unit.id,
          purchase_process_id: processId,
          supplier_id: 'fixture-supplier-invoice',
          receipt_number: 'REC-TEST-NF',
          invoice_number: '123',
          invoice_date: '2026-09-20',
          invoice_total_value: 875.5,
          received_total_value: 875.5,
          match_status: 'matched',
          review_status: 'not_required',
          invoice_file_uri: 'private://danfe.pdf',
          invoice_file_name: 'danfe.pdf',
          status: 'posted',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(store.state.PurchasePayment.length, 1);
  const payment = store.state.PurchasePayment[0];
  assert.equal(payment.purchase_receipt_id, receiptId);
  assert.equal(payment.invoice_number, '123');
  assert.equal(payment.payable_value, 875.5);

  const title = body.titles.find(
    (row) => row.origin_type === 'purchase' && row.origin_entity_id === payment.id,
  );
  assert.ok(title);
  assert.equal(title.gross_value, 875.5);
  assert.equal(title.document_number, '123');
  assert.equal(title.issue_date, '2026-09-20');
  assert.equal(title.source_snapshot.purchase_receipt_id, receiptId);
});

test('pending fiscal divergence never becomes a purchase payable', async () => {
  const processId = 'fixture-process-divergent';
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: processId,
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          protocol_number: 'TEST-2026-DIV',
        },
      ],
      QuotationMap: [
        {
          id: 'fixture-map-divergent',
          process_type: 'purchase',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          selected_quotation_id: 'fixture-quote-divergent',
          selected_supplier_id: 'fixture-supplier-divergent',
          selected_supplier_name: 'TEST ONLY Supplier',
          generated_at: '2026-09-19T10:00:00.000Z',
          status: 'approved',
        },
      ],
      Quotation: [
        {
          id: 'fixture-quote-divergent',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          supplier_id: 'fixture-supplier-divergent',
          supplier_name: 'TEST ONLY Supplier',
          total_value: 1000,
          status: 'selected',
        },
      ],
      InventoryPurchaseReceipt: [
        {
          id: 'fixture-receipt-divergent',
          organization_id: org,
          unit_id: unit.id,
          purchase_process_id: processId,
          receipt_number: 'REC-DIV',
          invoice_number: '999',
          invoice_date: '2026-09-20',
          invoice_total_value: 1100,
          match_status: 'divergent',
          divergence_types: ['price'],
          review_status: 'pending',
          status: 'posted',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(store.state.PurchasePayment.length, 0);
  assert.equal(body.titles.filter((row) => row.origin_type === 'purchase').length, 0);
});

test('accepted fiscal divergence creates its invoice payable', async () => {
  const processId = 'fixture-process-divergence-accepted';
  const receiptId = 'fixture-receipt-divergence-accepted';
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: processId,
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          protocol_number: 'TEST-2026-DIVA',
        },
      ],
      QuotationMap: [
        {
          id: 'fixture-map-divergence-accepted',
          process_type: 'purchase',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          selected_quotation_id: 'fixture-quote-divergence-accepted',
          selected_supplier_id: 'fixture-supplier-divergence-accepted',
          selected_supplier_name: 'TEST ONLY Supplier',
          generated_at: '2026-09-19T10:00:00.000Z',
          status: 'approved',
        },
      ],
      Quotation: [
        {
          id: 'fixture-quote-divergence-accepted',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          supplier_id: 'fixture-supplier-divergence-accepted',
          supplier_name: 'TEST ONLY Supplier',
          total_value: 1000,
          status: 'selected',
        },
      ],
      InventoryPurchaseReceipt: [
        {
          id: receiptId,
          organization_id: org,
          unit_id: unit.id,
          purchase_process_id: processId,
          receipt_number: 'REC-DIVA',
          invoice_number: '1000',
          invoice_date: '2026-09-20',
          invoice_total_value: 1050,
          match_status: 'divergent',
          divergence_types: ['price'],
          review_status: 'accepted',
          review_notes: 'TEST ONLY authorized commercial difference',
          status: 'posted',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  assert.equal(store.state.PurchasePayment.length, 1);
  assert.equal(store.state.PurchasePayment[0].purchase_receipt_id, receiptId);
  assert.equal(store.state.PurchasePayment[0].payable_value, 1050);
});

test('multi-invoice purchase closes only after every invoice obligation is paid', async () => {
  const processId = 'fixture-process-multi-nf';
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: processId,
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          status: 'in_progress',
          protocol_number: 'TEST-2026-MULTI',
          current_department_id: '',
        },
      ],
      QuotationMap: [
        {
          id: 'fixture-map-multi',
          process_type: 'purchase',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          selected_quotation_id: 'fixture-quote-multi',
          selected_supplier_id: 'fixture-supplier-multi',
          selected_supplier_name: 'TEST ONLY Supplier',
          generated_at: '2026-09-19T10:00:00.000Z',
          status: 'approved',
        },
      ],
      Quotation: [
        {
          id: 'fixture-quote-multi',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          supplier_id: 'fixture-supplier-multi',
          supplier_name: 'TEST ONLY Supplier',
          total_value: 1000,
          status: 'selected',
        },
      ],
      InventoryPurchaseReceipt: [
        {
          id: 'fixture-receipt-multi-1',
          organization_id: org,
          unit_id: unit.id,
          purchase_process_id: processId,
          receipt_number: 'REC-MULTI-1',
          invoice_number: 'NF-1',
          invoice_date: '2026-09-20',
          invoice_total_value: 400,
          match_status: 'matched',
          review_status: 'not_required',
          status: 'posted',
        },
        {
          id: 'fixture-receipt-multi-2',
          organization_id: org,
          unit_id: unit.id,
          purchase_process_id: processId,
          receipt_number: 'REC-MULTI-2',
          invoice_number: 'NF-2',
          invoice_date: '2026-09-20',
          invoice_total_value: 600,
          match_status: 'matched',
          review_status: 'not_required',
          status: 'posted',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const dashboard = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(dashboard.status, 200);
  const dashboardBody = await dashboard.json();
  const purchaseTitles = dashboardBody.titles
    .filter((row) => row.origin_type === 'purchase')
    .sort((a, b) => a.document_number.localeCompare(b.document_number));
  assert.equal(purchaseTitles.length, 2);
  assert.deepEqual(
    purchaseTitles.map((row) => row.gross_value),
    [400, 600],
  );

  const first = purchaseTitles[0];
  const firstSettlement = await gatewayHandler(
    request({
      action: 'settle',
      unitId: unit.id,
      commandId: 'fixture-multi-pay-1',
      titleId: first.id,
      amount: first.open_value,
      settlementDate: '2026-09-20',
      paymentMethod: 'pix',
    }),
  );
  assert.equal(firstSettlement.status, 200);
  assert.equal(store.state.Process[0].current_stage, 'finance_payment');
  assert.equal(store.state.Process[0].status, 'in_progress');

  const second = purchaseTitles[1];
  const secondSettlement = await gatewayHandler(
    request({
      action: 'settle',
      unitId: unit.id,
      commandId: 'fixture-multi-pay-2',
      titleId: second.id,
      amount: second.open_value,
      settlementDate: '2026-09-20',
      paymentMethod: 'pix',
    }),
  );
  assert.equal(secondSettlement.status, 200);
  assert.equal(store.state.Process[0].current_stage, 'paid');
  assert.equal(store.state.Process[0].status, 'completed');
  assert.equal(store.state.ProcessMovement.length, 1);
});

test('specific-account amendment blocks settlement without its linked financial account', async () => {
  const title = {
    id: 'fixture-title-amendment',
    organization_id: org,
    unit_id: unit.id,
    title_type: 'payable',
    origin_type: 'other',
    origin_entity_id: 'fixture-origin-amendment',
    title_number: 'PAG-TEST-EMENDA',
    gross_value: 80,
    net_value: 80,
    settled_value: 0,
    open_value: 80,
    status: 'ready',
    funding_source_id: '',
    amendment_id: 'fixture-amendment',
    funding_destination_confirmed: true,
    created_by_id: admin.id,
    created_at: '2026-09-19T12:00:00.000Z',
  };
  const store = storage(
    emptyFinanceSeed({
      FinancialTitle: [title],
      ParliamentaryAmendment: [
        {
          id: 'fixture-amendment',
          organization_id: org,
          unit_id: unit.id,
          status: 'executing',
          specific_bank_account: true,
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(
    request({
      action: 'settle',
      unitId: unit.id,
      commandId: 'fixture-command-amendment',
      titleId: title.id,
      amount: 20,
      settlementDate: '2026-09-20',
    }),
  );

  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /conta bancária específica/i);
  assert.equal(store.state.FinancialSettlement.length, 0);
  assert.equal(store.state.CommandExecution.length, 0);
});

test('contract funding change preserves paid June and applies amendment from July onward', async () => {
  const contract = {
    id: 'fixture-contract-funding',
    organization_id: org,
    unit_id: unit.id,
    process_id: '',
    contract_number: 'TEST-FUND-001',
    supplier_id: 'fixture-supplier-funding',
    supplier_name: 'TEST ONLY Supplier Funding',
    supplier_cnpj: '00000000000100',
    category: 'TEST',
    status: 'active',
    funding_source_id: 'fund-own',
    parliamentary_amendment_id: '',
  };
  const junePayment = {
    id: 'payment-june',
    organization_id: org,
    unit_id: unit.id,
    contract_id: contract.id,
    competence: '2026-06',
    invoice_value: 100,
    paid_value: 100,
    status: 'paid',
    funding_source_id: 'fund-own',
    parliamentary_amendment_id: '',
    funding_destination_confirmed: false,
    created_by_id: admin.id,
    created_by_name: admin.full_name,
    created_at: '2026-06-01T10:00:00.000Z',
  };
  const julyPayment = {
    id: 'payment-july',
    organization_id: org,
    unit_id: unit.id,
    contract_id: contract.id,
    competence: '2026-07',
    invoice_value: 100,
    paid_value: 0,
    status: 'pending',
    funding_source_id: 'fund-own',
    parliamentary_amendment_id: '',
    funding_destination_confirmed: false,
    created_by_id: admin.id,
    created_by_name: admin.full_name,
    created_at: '2026-07-01T10:00:00.000Z',
  };
  const store = storage(
    emptyFinanceSeed({
      Contract: [contract],
      ContractPayment: [junePayment, julyPayment],
      Supplier: [
        {
          id: contract.supplier_id,
          organization_id: org,
          cnpj: contract.supplier_cnpj,
          legal_name: contract.supplier_name,
          status: 'active',
        },
      ],
      FundingSource: [
        {
          id: 'fund-own',
          organization_id: org,
          unit_id: unit.id,
          code: 'OWN',
          name: 'TEST ONLY Own Resource',
          status: 'active',
        },
        {
          id: 'fund-amendment',
          organization_id: org,
          unit_id: unit.id,
          code: 'AMD',
          name: 'TEST ONLY Amendment Resource',
          parliamentary_amendment_id: 'amendment-1',
          status: 'active',
        },
      ],
      ParliamentaryAmendment: [
        {
          id: 'amendment-1',
          organization_id: org,
          unit_id: unit.id,
          funding_source_id: 'fund-amendment',
          code: 'EMENDA-TEST',
          purpose: 'TEST ONLY Contract financing',
          status: 'executing',
          specific_bank_account: true,
          approved_value: 1000,
        },
      ],
      FinancialAccount: [
        {
          id: 'account-amendment',
          organization_id: org,
          unit_id: unit.id,
          code: 'ACC-AMD',
          name: 'TEST ONLY Amendment Account',
          funding_source_id: 'fund-amendment',
          amendment_id: 'amendment-1',
          status: 'active',
        },
      ],
      ContractFundingAllocation: [
        {
          id: 'alloc-own',
          organization_id: org,
          unit_id: unit.id,
          contract_id: contract.id,
          command_id: 'initial-own',
          funding_source_id: 'fund-own',
          parliamentary_amendment_id: '',
          financial_account_id: '',
          effective_from: '2026-01-01',
          effective_to: '',
          reason: 'TEST ONLY initial own source',
          created_by_id: admin.id,
          created_at: '2026-01-01T10:00:00.000Z',
          status: 'active',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const change = {
    action: 'set_contract_funding',
    unitId: unit.id,
    contractId: contract.id,
    commandId: 'funding-change-july',
    fundingSourceId: 'fund-amendment',
    amendmentId: 'amendment-1',
    financialAccountId: 'account-amendment',
    effectiveFrom: '2026-07-01',
    reason: 'TEST ONLY amendment becomes valid from July competence.',
    confirmed: true,
    note: 'TEST ONLY purpose confirmed.',
  };

  const response = await gatewayHandler(request(change));
  assert.equal(response.status, 200);
  const changed = await response.json();
  assert.equal(changed.allocation.effective_from, '2026-07-01');
  assert.equal(store.state.ContractFundingAllocation.length, 2);
  assert.equal(
    store.state.ContractFundingAllocation.find((row) => row.id === 'alloc-own').effective_to,
    '2026-06-30',
  );

  const sync = await gatewayHandler(request({ action: 'sync_titles', unitId: unit.id }));
  assert.equal(sync.status, 200);

  const openDashboard = await gatewayHandler(
    request({ action: 'dashboard', unitId: unit.id, sync: false }),
  );
  assert.equal(openDashboard.status, 200);
  const openBody = await openDashboard.json();
  const julyTitle = openBody.titles.find((row) => row.origin_entity_id === julyPayment.id);

  const paidDashboard = await gatewayHandler(
    request({ action: 'dashboard', unitId: unit.id, status: 'paid', sync: false }),
  );
  assert.equal(paidDashboard.status, 200);
  const paidBody = await paidDashboard.json();
  const juneTitle = paidBody.titles.find((row) => row.origin_entity_id === junePayment.id);

  assert.equal(juneTitle.funding_source_id, 'fund-own');
  assert.equal(juneTitle.amendment_id, '');
  assert.equal(julyTitle.funding_source_id, 'fund-amendment');
  assert.equal(julyTitle.amendment_id, 'amendment-1');
  assert.equal(julyTitle.source_snapshot.funding_allocation_id, changed.allocation.id);
  assert.equal(
    store.state.ContractPayment.find((row) => row.id === junePayment.id).funding_source_id,
    'fund-own',
  );
  assert.equal(
    store.state.ContractPayment.find((row) => row.id === julyPayment.id).funding_source_id,
    'fund-amendment',
  );

  const retry = await gatewayHandler(request(change));
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).idempotent, true);
  assert.equal(store.state.ContractFundingAllocation.length, 2);
});

test('contract funding change refuses retroactive rewrite of already paid period', async () => {
  const contract = {
    id: 'fixture-contract-retro',
    organization_id: org,
    unit_id: unit.id,
    contract_number: 'TEST-RETRO-001',
    supplier_name: 'TEST ONLY Supplier',
    status: 'active',
  };
  const store = storage(
    emptyFinanceSeed({
      Contract: [contract],
      ContractPayment: [
        {
          id: 'paid-june',
          organization_id: org,
          unit_id: unit.id,
          contract_id: contract.id,
          competence: '2026-06',
          invoice_value: 100,
          paid_value: 100,
          status: 'paid',
          funding_source_id: 'fund-own',
          created_at: '2026-06-01T10:00:00.000Z',
        },
      ],
      FundingSource: [
        {
          id: 'fund-own',
          organization_id: org,
          unit_id: unit.id,
          name: 'TEST ONLY Own',
          status: 'active',
        },
        {
          id: 'fund-new',
          organization_id: org,
          unit_id: unit.id,
          name: 'TEST ONLY New',
          status: 'active',
        },
      ],
      ContractFundingAllocation: [
        {
          id: 'alloc-own',
          organization_id: org,
          unit_id: unit.id,
          contract_id: contract.id,
          funding_source_id: 'fund-own',
          effective_from: '2026-01-01',
          status: 'active',
        },
      ],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await gatewayHandler(
    request({
      action: 'set_contract_funding',
      unitId: unit.id,
      contractId: contract.id,
      commandId: 'retro-change',
      fundingSourceId: 'fund-new',
      effectiveFrom: '2026-06-01',
      reason: 'TEST ONLY attempt to rewrite paid June.',
    }),
  );

  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /pagamentos já postados|não reclassifica/i);
  assert.equal(store.state.ContractFundingAllocation.length, 1);
  assert.equal(store.state.ContractFundingAllocation[0].effective_to, undefined);
});

test('purchase payable sync ignores contracting quotation maps', async () => {
  const processId = 'fixture-process-map-type';
  const quote = {
    organization_id: org,
    unit_id: unit.id,
    process_id: processId,
    supplier_name: 'TEST ONLY Supplier',
    total_value: 1000,
    status: 'selected',
  };
  const store = storage(
    emptyFinanceSeed({
      Process: [
        {
          id: processId,
          organization_id: org,
          unit_id: unit.id,
          process_type: 'purchase',
          current_stage: 'finance_payment',
          protocol_number: 'TEST-2026-MAP',
        },
      ],
      QuotationMap: [
        {
          id: 'fixture-map-contracting',
          organization_id: org,
          unit_id: unit.id,
          process_id: processId,
          process_type: 'contracting',
          selected_quotation_id: 'fixture-quote-contracting',
          generated_at: '2026-09-25T10:00:00.000Z',
          status: 'approved',
        },
      ],
      Quotation: [{ ...quote, id: 'fixture-quote-contracting' }],
    }),
  );
  globalThis.__financialCoreTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await gatewayHandler(request({ action: 'dashboard', unitId: unit.id }));
  assert.equal(response.status, 200);
  assert.equal(store.state.PurchasePayment.length, 0);
});
