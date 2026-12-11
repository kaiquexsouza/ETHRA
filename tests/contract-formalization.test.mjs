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
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(`${String(name)} row absent: ${id}`);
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
  entryPoints: ['base44/functions/contractFormalizationGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'contract-formalization-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'contract-formalization-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'contract-formalization-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__contractFormalizationTestClient;',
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
  new Request('https://unit-test.invalid/contract-formalization', {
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

const baseDocumentCodes = [
  'cnd_municipal',
  'cnd_estadual',
  'cnd_trabalhista',
  'cnd_federal',
  'cartao_cnpj',
  'fgts',
  'contrato_social',
  'documento_responsavel',
  'falencia_concordata',
  'capacidade_tecnica',
];

const documents = (codes = baseDocumentCodes) =>
  codes.map((code, index) => ({
    id: 'doc-' + code,
    organization_id: org,
    unit_id: unitId,
    process_id: 'process-contracting',
    category: 'contract_requirement',
    document_type: code,
    document_name: 'TEST ONLY ' + code,
    file_uri: 'private://test-' + index + '.pdf',
    file_name: code + '.pdf',
    status: 'valid',
    uploaded_by_id: admin.id,
    uploaded_by_name: admin.full_name,
    uploaded_at: '2026-09-20T10:00:00.000Z',
  }));

const seed = (extra = {}) => ({
  AccessProfile: [],
  CommandExecution: [],
  Process: [
    {
      id: 'process-contracting',
      organization_id: org,
      unit_id: unitId,
      process_type: 'contracting',
      protocol_number: 'TEST-2026-CON-001',
      subject: 'TEST ONLY Medical Services',
      current_stage: 'signatures',
      current_department_id: 'dep-contracts',
      target_department_id: 'dep-contracts',
      status: 'in_progress',
      funding_source_id: '',
      parliamentary_amendment_id: '',
      funding_destination_confirmed: false,
    },
  ],
  QuotationMap: [
    {
      id: 'map-1',
      process_type: 'contracting',
      organization_id: org,
      unit_id: unitId,
      process_id: 'process-contracting',
      selected_quotation_id: 'quote-1',
      selected_supplier_id: 'supplier-1',
      selected_supplier_name: 'TEST ONLY Winner',
      status: 'approved',
      generated_at: '2026-09-20T12:00:00.000Z',
    },
  ],
  ContractQuotation: [
    {
      id: 'quote-1',
      organization_id: org,
      unit_id: unitId,
      process_id: 'process-contracting',
      supplier_id: 'supplier-1',
      supplier_name: 'TEST ONLY Winner',
      supplier_cnpj: '00000000000100',
      total_value: 120000,
      monthly_value: 10000,
      status: 'selected',
    },
  ],
  Supplier: [
    {
      id: 'supplier-1',
      organization_id: org,
      cnpj: '00000000000100',
      legal_name: 'TEST ONLY Winner',
      status: 'active',
    },
  ],
  ProcessDocument: documents(),
  Contract: [],
  ContractDocument: [],
  SupplierDocument: [],
  SupplierLink: [],
  ContractFundingAllocation: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
  ProcessMovement: [],
  ...extra,
});

const command = (extra = {}) => ({
  action: 'formalize_from_process',
  commandId: 'formalize-command-1',
  processId: 'process-contracting',
  contractNumber: 'TEST-001/2026',
  signatureDate: '2026-09-21',
  startDate: '2026-10-01',
  endDate: '2027-09-30',
  monthlyValue: 10000,
  currentValue: 120000,
  paymentFrequency: 'monthly',
  category: 'TEST ONLY',
  contractType: 'Prestação de serviços',
  serviceKind: 'general',
  financialModel: 'production_no_ceiling',
  signedContractFileUri: 'private://signed-contract.pdf',
  signedContractFileName: 'signed-contract.pdf',
  ...extra,
});

test('contract formalization rejects a process that is not contracting', async () => {
  const store = storage(
    seed({
      Process: [{ ...seed().Process[0], process_type: 'purchase' }],
    }),
  );
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request(command()));
  assert.equal(response.status, 409);
  assert.equal(store.state.Contract.length, 0);
});

test('contract formalization rejects process before signatures stage', async () => {
  const store = storage(
    seed({
      Process: [{ ...seed().Process[0], current_stage: 'draft' }],
    }),
  );
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request(command()));
  assert.equal(response.status, 409);
  assert.equal(store.state.Contract.length, 0);
});

test('medical specialist cannot formalize without RQE and professional documents', async () => {
  const store = storage(seed());
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request(command({ serviceKind: 'medical_specialist' })));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.match(body.error, /carteira_conselho|rqe|quitacao_conselho/i);
  assert.equal(store.state.Contract.length, 0);
});

test('formalization creates exactly one contract from protocol and retry is idempotent', async () => {
  const store = storage(seed());
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const first = await handler(request(command()));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.contract.process_id, 'process-contracting');
  assert.equal(firstBody.contract.origin_protocol_number, 'TEST-2026-CON-001');
  assert.equal(firstBody.contract.origin_mode, 'process');
  assert.equal(firstBody.contract.supplier_id, 'supplier-1');
  assert.equal(store.state.Contract.length, 1);
  assert.equal(store.state.Supplier.length, 1);
  assert.equal(store.state.Process[0].current_stage, 'contract_monitoring');
  assert.equal(store.state.ProcessMovement.length, 1);
  assert.ok(store.state.SupplierDocument.length >= baseDocumentCodes.length);
  assert.equal(
    store.state.ContractDocument.filter((row) => row.document_type === 'signed_contract').length,
    1,
  );

  const second = await handler(request(command()));
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.idempotent, true);
  assert.equal(store.state.Contract.length, 1);
  assert.equal(store.state.Supplier.length, 1);
  assert.equal(store.state.ProcessMovement.length, 1);
});

test('formalization reuses supplier by CNPJ or creates it once when map has no supplier id', async () => {
  const base = seed({
    Supplier: [],
    QuotationMap: [
      {
        ...seed().QuotationMap[0],
        selected_supplier_id: '',
      },
    ],
    ContractQuotation: [
      {
        ...seed().ContractQuotation[0],
        supplier_id: '',
      },
    ],
  });
  const store = storage(base);
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request(command({ commandId: 'formalize-create-supplier' })));
  assert.equal(response.status, 200);
  assert.equal(store.state.Supplier.length, 1);
  assert.equal(store.state.Supplier[0].cnpj, '00000000000100');
  assert.equal(store.state.Contract[0].supplier_id, store.state.Supplier[0].id);
});

test('formalization does not accept a purchase quotation map', async () => {
  const store = storage(
    seed({ QuotationMap: [{ ...seed().QuotationMap[0], process_type: 'purchase' }] }),
  );
  globalThis.__contractFormalizationTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request(command()));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /pesquisa de mercado precisa estar aprovada/);
  assert.equal(store.state.Contract.length, 0);
});
