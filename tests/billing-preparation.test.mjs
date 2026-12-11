import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { build } from 'esbuild';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
async function load(file, plugins = []) {
  const result = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
    plugins,
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}
const root = 'base44/functions/billingGateway/modules/';
const policy = await load(root + 'policy.ts');
const access = await load(root + 'access.ts');
const production = await load(root + 'production.ts');
const contractFlow = await load(root + 'contractFlow.ts');
const batches = await load(root + 'batches.ts');
const preparation = await load(root + 'preflight.ts');
const clone = (value) => JSON.parse(JSON.stringify(value));
function mockDatabase(initial = {}) {
  const state = clone(initial);
  const control = { writes: 0, failEventUpdate: '' };
  const matches = (row, query) =>
    Object.entries(query).every(([key, value]) => {
      if (value && typeof value === 'object' && '$in' in value) return value.$in.includes(row[key]);
      return row[key] === value;
    });
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, _sort, limit = 500, skip = 0) {
            return clone(
              state[name].filter((row) => matches(row, query)).slice(skip, skip + limit),
            );
          },
          async create(data) {
            control.writes++;
            const row = { ...clone(data), id: `test-${name}-${state[name].length + 1}` };
            state[name].push(row);
            return clone(row);
          },
          async update(id, patch) {
            if (name === 'BillingEvent' && control.failEventUpdate === id) {
              control.failEventUpdate = '';
              throw new Error('Injected storage failure');
            }
            control.writes++;
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error('Missing row');
            Object.assign(row, clone(patch));
            return clone(row);
          },
        };
      },
    },
  );
  return { db, state, control };
}
const unit = {
  id: 'unit-1',
  organization_id: 'org-1',
  status: 'active',
  cnes: '1234567',
  code: 'TEST',
};
const actor = { user: { id: 'admin-1', role: 'admin', status: 'active' }, admin: true };
const baseEvent = {
  id: 'event-1',
  organization_id: 'org-1',
  unit_id: 'unit-1',
  patient_id: 'test-person',
  visit_id: 'visit-1',
  coding_system: 'SIGTAP',
  procedure_code: '0301010072',
  procedure_name: 'Test only',
  procedure_catalog_id: 'catalog-1',
  quantity: 1,
  unit_value: 10,
  total_value: 10,
  performed_at: '2026-09-10T12:00:00Z',
  competence: '2026-09',
  reference_competence: '2026-09',
  payer_type: 'SUS',
  cnes: '1234567',
  cbo: '225125',
  professional_cns: '111111111111111',
  billing_type: 'BPA_I',
  status: 'ready',
  batch_id: '',
};
const contract = {
  id: 'test-contract',
  organization_id: 'org-1',
  unit_id: 'unit-1',
  supplier_id: 'test-provider',
  supplier_name: 'TEST ONLY Provider',
  contract_number: 'TEST/2026',
  financial_model: 'production_no_ceiling',
  status: 'active',
  start_date: '2026-01-01',
  end_date: '2026-12-31',
};
const contractRate = {
  id: 'test-contract-rate',
  organization_id: 'org-1',
  unit_id: 'unit-1',
  contract_id: contract.id,
  service_code: '0301010072',
  service_name: 'Test only contractual service',
  procedure_codes: ['0301010072'],
  billing_unit: 'consulta',
  rate_kind: 'consultation',
  requires_patient: true,
  unit_price: 75,
  effective_from: '2026-01-01',
  effective_to: '2026-12-31',
  source_instrument: 'Contrato-base',
  status: 'active',
};
const catalogue = {
  id: 'catalog-1',
  organization_id: 'org-1',
  code: '0301010072',
  coding_system: 'SIGTAP',
  version: '2026-09',
  status: 'active',
  name: 'Test only',
  value: 10,
  compatibility_rules: {
    value_sa: 10,
    value_sh: 80,
    value_sp: 20,
    registration_names: ['BPA (Individualizado)', 'AIH'],
  },
};
const initialState = (extra) => ({
  Organization: [{ id: 'org-1', status: 'active' }],
  Unit: [unit],
  ProcedureCatalog: [catalogue],
  Contract: [contract],
  ContractServiceRate: [contractRate],
  ContractBillingEntry: [],
  BillingEvent: [
    {
      ...baseEvent,
      provider_contract_id: contract.id,
      contract_service_rate_id: contractRate.id,
      contract_service_code: contractRate.service_code,
      contract_service_name: contractRate.service_name,
      contract_billing_unit: contractRate.billing_unit,
      contract_unit_value: contractRate.unit_price,
      contract_total_value: contractRate.unit_price,
      contract_pricing_status: 'resolved',
    },
  ],
  ...extra,
});
const selection = {
  organization_id: 'org-1',
  unit_id: 'unit-1',
  competence: '2026-09',
  payer_type: 'SUS',
  billing_type: 'BPA_I',
};
const batchBody = {
  organizationId: 'org-1',
  unitId: 'unit-1',
  competence: '2026-09',
  payer_type: 'SUS',
  billing_type: 'BPA_I',
  request_key: 'request-test-12345678',
};
const noWriteAccess = {
  user: { id: 'reader', organization_id: 'org-1' },
  admin: false,
  grants: [],
  links: [],
};

test('presentation and attendance month remain independent', () => {
  assert.equal(
    policy.referenceCompetence({
      ...baseEvent,
      reference_competence: '',
      performed_at: '2026-08-10T12:00:00Z',
    }),
    '2026-08',
  );
});
test('Brazil month boundary does not use UTC calendar month', () =>
  assert.equal(policy.productionCompetence('2026-09-01T01:00:00Z'), '2026-08'));
test('invalid date produces a structural issue instead of success', () =>
  assert.ok(
    policy
      .assessEvent({ ...baseEvent, performed_at: 'invalid' }, catalogue, unit)
      .some((i) => i.code === 'PERFORMED_AT_INVALID'),
  ));
test('catalogue never accepts a different competence', () =>
  assert.equal(policy.catalogueMatches(baseEvent, { ...catalogue, version: '2008-01' }), false));
test('catalogue never accepts a different organization', () =>
  assert.equal(
    policy.catalogueMatches(baseEvent, { ...catalogue, organization_id: 'other' }),
    false,
  ));
test('zero ambulatory value does not fall back to hospital components', () =>
  assert.equal(
    policy.estimateUnitValue(
      { ...catalogue, compatibility_rules: { value_sa: 0, value_sh: 80, value_sp: 20 } },
      'BPA_I',
    ),
    0,
  ));
test('hospital estimate uses SH plus SP and is not an account total', () =>
  assert.equal(policy.estimateUnitValue(catalogue, 'AIH'), 100));
test('missing professional CNS is reported for BPA-I', () =>
  assert.ok(
    policy
      .assessEvent({ ...baseEvent, professional_cns: '' }, catalogue)
      .some((i) => i.code === 'PROFESSIONAL_CNS'),
  ));
test('CNES mismatch is reported', () =>
  assert.ok(
    policy
      .assessEvent(baseEvent, catalogue, { ...unit, cnes: '7654321' })
      .some((i) => i.code === 'CNES_UNIT_MISMATCH'),
  ));
for (const quantity of [0, -1, 1.2, NaN, Infinity])
  test(`invalid SUS quantity ${quantity}`, () =>
    assert.ok(
      policy
        .assessEvent({ ...baseEvent, quantity }, catalogue)
        .some((i) => ['QUANTITY_INVALID', 'SUS_QUANTITY_INTEGER'].includes(i.code)),
    ));
test('single instrument filter excludes other units, payers, AIHs and linked events', () => {
  const rows = [
    baseEvent,
    { ...baseEvent, id: 'aih', billing_type: 'AIH' },
    { ...baseEvent, id: 'other-unit', unit_id: 'unit-2' },
    { ...baseEvent, id: 'payer', payer_type: 'self_pay' },
    { ...baseEvent, id: 'linked', batch_id: 'batch' },
  ];
  assert.deepEqual(
    policy.selectBatchCandidates(rows, selection).map((e) => e.id),
    ['event-1'],
  );
});
test('mixed batch rejected', () =>
  assert.throws(() =>
    policy.selectBatchCandidates([baseEvent], { ...selection, billing_type: 'mixed' }),
  ));
test('BPA-C and BPA-I conflict is detected for the same establishment and period', () => {
  assert.equal(
    policy.bpaConflictIds([baseEvent, { ...baseEvent, id: 'consolidated', billing_type: 'BPA_C' }])
      .size,
    2,
  );
  assert.equal(
    policy.bpaConflictIds([
      baseEvent,
      { ...baseEvent, id: 'consolidated', billing_type: 'BPA_C', competence: '2026-08' },
    ]).size,
    0,
  );
});
test('future and expired grants are not valid', () => {
  const now = Date.parse('2026-09-15T12:00:00Z');
  assert.equal(access.grantIsCurrent({ status: 'active', starts_at: '2027-01-01' }, now), false);
  assert.equal(access.grantIsCurrent({ status: 'active', ends_at: '2025-01-01' }, now), false);
});
test('unit scope denies access without a current grant', async () => {
  const { db, control } = mockDatabase(initialState());
  await assert.rejects(access.unitFor(db, noWriteAccess, unit.id), /concessão/);
  assert.equal(control.writes, 0);
});
test('inactive organizations are unavailable even for admin', async () => {
  const { db } = mockDatabase(
    initialState({ Organization: [{ id: 'org-1', status: 'inactive' }] }),
  );
  await assert.rejects(access.unitFor(db, actor, unit.id), /Organização inativa/);
});
test('pagination reads all pages before reporting complete data', async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => ({ id: String(i) }));
  const { db } = mockDatabase({ Example: rows });
  assert.equal((await access.readAll(db.Example, {})).length, 1201);
  await assert.rejects(access.readAll(db.Example, {}, 'id', 500), /amplo/);
});
test('exact catalogue lookup has no fallback to an older version', async () => {
  const { db } = mockDatabase(
    initialState({ ProcedureCatalog: [{ ...catalogue, version: '2008-01' }] }),
  );
  assert.equal(await production.exactCatalogue(db, baseEvent), null);
});
test('preflight is read-only and returns no person/visit identifiers', async () => {
  const { db, control } = mockDatabase(initialState());
  const result = await preparation.preflight(db, actor, {
    unitId: unit.id,
    competence: '2026-09',
    workflow: 'SIA',
  });
  assert.equal(result.events, 1);
  assert.equal(result.official_submission_allowed, false);
  assert.equal(control.writes, 0);
  assert.equal(result.received_value, null);
  for (const value of ['test-person', 'visit-1', baseEvent.professional_cns])
    assert.equal(JSON.stringify(result).includes(value), false);
});
test('empty preflight does not invent production or approval', async () => {
  const { db } = mockDatabase(initialState({ BillingEvent: [] }));
  const result = await preparation.preflight(db, actor, {
    unitId: unit.id,
    competence: '2026-09',
    workflow: 'SIH',
  });
  assert.equal(result.events, 0);
  assert.equal(result.eligible, 0);
  assert.equal(result.official_submission_allowed, false);
});
test('batch contains only the chosen instrument and operation can be replayed', async () => {
  const { db, state } = mockDatabase(
    initialState({
      BillingEvent: [
        baseEvent,
        { ...baseEvent, id: 'aih', billing_type: 'AIH', authorization_number: 'TEST' },
      ],
    }),
  );
  const result = await batches.createBatch(db, actor, batchBody);
  assert.equal(result.batch.total_events, 1);
  assert.equal(result.batch.assembly_status, 'complete');
  assert.equal(state.BillingEvent.find((e) => e.id === 'aih').batch_id, '');
  const replay = await batches.createBatch(db, actor, batchBody);
  assert.equal(replay.reused, true);
  assert.equal(state.BillingBatch.length, 1);
});
test('failed assembly stays partial and resumes without duplicating a batch', async () => {
  const { db, state, control } = mockDatabase(
    initialState({ BillingEvent: [baseEvent, { ...baseEvent, id: 'event-2' }] }),
  );
  control.failEventUpdate = 'event-2';
  await assert.rejects(batches.createBatch(db, actor, batchBody), /Montagem interrompida/);
  assert.equal(state.BillingBatch[0].assembly_status, 'partial');
  assert.equal(state.BillingBatch[0].status, 'open');
  const result = await batches.resumeBatch(db, actor, { batchId: state.BillingBatch[0].id });
  assert.equal(result.batch.assembly_status, 'complete');
  assert.equal(result.batch.total_events, 2);
  assert.equal(state.BillingBatch.length, 1);
});
test('revalidation cannot change organization or overwrite a batched event', async () => {
  const { db, control } = mockDatabase(initialState());
  await assert.rejects(
    production.revalidateEvent(db, actor, {
      eventId: baseEvent.id,
      patch: { organization_id: 'other' },
    }),
    /Campo não permitido/,
  );
  assert.equal(control.writes, 0);
  const linked = mockDatabase(
    initialState({ BillingEvent: [{ ...baseEvent, batch_id: 'batch' }] }),
  );
  await assert.rejects(
    production.revalidateEvent(linked.db, actor, { eventId: baseEvent.id }),
    /vinculado/,
  );
});
test('closed competence blocks new batches without writes', async () => {
  const { db, control } = mockDatabase(
    initialState({
      BillingCompetence: [
        { organization_id: 'org-1', unit_id: 'unit-1', competence: '2026-09', status: 'closed' },
      ],
    }),
  );
  await assert.rejects(batches.createBatch(db, actor, batchBody), /fechada/);
  assert.equal(control.writes, 0);
});

const plugin = {
  name: 'offline-sdk',
  setup(builder) {
    builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({ path: 'sdk', namespace: 'mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
      contents: 'export const createClientFromRequest = () => globalThis.__billingTestClient;',
    }));
  },
};
let handler;
const priorDeno = globalThis.Deno;
globalThis.Deno = {
  serve: (fn) => {
    handler = fn;
  },
};
await load('base44/functions/billingGateway/entry.ts', [plugin]);
globalThis.Deno = priorDeno;
for (const [label, user, expected] of [
  ['anonymous', null, 401],
  ['inactive administrator', { id: 'u', role: 'admin', status: 'inactive' }, 403],
]) {
  test(`gateway rejects ${label} before privileged data access`, async () => {
    globalThis.__billingTestClient = {
      auth: { me: async () => user },
      get asServiceRole() {
        throw new Error('Must not access database');
      },
    };
    const response = await handler(
      new Request('https://test.invalid', {
        method: 'POST',
        body: JSON.stringify({ action: 'list_units' }),
      }),
    );
    assert.equal(response.status, expected);
  });
}
test('gateway returns structural response for the real read-only action using mocked storage', async () => {
  const { db, control } = mockDatabase(initialState());
  globalThis.__billingTestClient = {
    auth: { me: async () => actor.user },
    asServiceRole: { entities: db },
  };
  const response = await handler(
    new Request('https://test.invalid', {
      method: 'POST',
      body: JSON.stringify({
        action: 'preflight',
        unitId: unit.id,
        competence: '2026-09',
        workflow: 'SIA',
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).events, 1);
  assert.equal(control.writes, 0);
});

test('BPA-I accepts an individually presented procedure eligible for BPA-C', () => {
  assert.equal(
    policy.instrumentCompatibility(
      { compatibility_rules: { registration_names: ['BPA (Consolidado)'] } },
      'BPA_I',
    ),
    true,
  );
});
test('BPA-C does not accept a procedure restricted to individualized recording', () => {
  assert.equal(
    policy.instrumentCompatibility(
      { compatibility_rules: { registration_names: ['BPA (Individualizado)'] } },
      'BPA_C',
    ),
    false,
  );
});
test('BPA-C CBO exemption requires the explicit complementary attribute', () => {
  const consolidated = { ...baseEvent, billing_type: 'BPA_C', cbo: '' };
  const table = {
    ...catalogue,
    compatibility_rules: { registration_names: ['BPA (Consolidado)'], detail_codes: ['021'] },
  };
  assert.equal(
    policy.assessEvent(consolidated, table).some((i) => i.code === 'CBO_REQUIRED'),
    false,
  );
  assert.equal(
    policy
      .assessEvent(consolidated, {
        ...table,
        compatibility_rules: { ...table.compatibility_rules, detail_codes: [] },
      })
      .some((i) => i.code === 'CBO_REQUIRED'),
    true,
  );
});
test('capture separates SUS reference from contract remuneration and never trusts client price', async () => {
  const { db, state } = mockDatabase(
    initialState({
      BillingEvent: [],
      HealthProfessional: [
        {
          id: 'registered-professional',
          organization_id: 'org-1',
          full_name: 'TEST ONLY Professional',
          cns: '123456789012345',
          council: 'CRM',
          council_number: 'TEST',
          council_uf: 'GO',
          status: 'active',
        },
      ],
      Supplier: [
        {
          id: 'test-provider',
          organization_id: 'org-1',
          legal_name: 'TEST ONLY Provider',
          status: 'active',
        },
      ],
      BillingSpecialty: [
        {
          id: 'test-specialty',
          organization_id: 'org-1',
          name: 'TEST ONLY Specialty',
          status: 'active',
        },
      ],
      ProfessionalEngagement: [
        {
          id: 'test-engagement',
          organization_id: 'org-1',
          unit_id: 'unit-1',
          professional_id: 'registered-professional',
          supplier_id: 'test-provider',
          specialty_id: 'test-specialty',
          contract_id: contract.id,
          cbo: '225125',
          starts_on: '2026-01-01',
          ends_on: '',
          roles: ['executor'],
          status: 'active',
        },
      ],
      Patient: [{ id: 'test-person', organization_id: 'org-1' }],
      ClinicalVisit: [
        { id: 'visit-1', patient_id: 'test-person', unit_id: 'unit-1', organization_id: 'org-1' },
      ],
    }),
  );
  const result = await production.captureEvent(db, actor, {
    ...baseEvent,
    patientId: 'test-person',
    visitId: 'visit-1',
    unitId: 'unit-1',
    organizationId: 'org-1',
    unit_value: 999999,
    professional_engagement_id: 'test-engagement',
    contract_service_rate_id: contractRate.id,
    professional_cns: '999999999999999',
    supplier_id: 'forged-provider',
  });
  assert.equal(result.event.unit_value, 10);
  assert.equal(result.event.total_value, 10);
  assert.equal(result.event.reference_total_value, 10);
  assert.equal(result.event.contract_unit_value, 75);
  assert.equal(result.event.contract_total_value, 75);
  assert.equal(result.event.provider_contract_id, contract.id);
  assert.equal(state.AuditLedgerEvent.length, 1);
  assert.equal(result.official_submission, false);
  assert.equal(result.event.professional_cns, '123456789012345');
  assert.equal(result.event.supplier_id, 'test-provider');
});
test('closing contractual competence sends contract value to Finance while preserving SUS reference', async () => {
  const pricedEvent = {
    ...baseEvent,
    provider_contract_id: contract.id,
    supplier_id: contract.supplier_id,
    supplier_name: contract.supplier_name,
    contract_service_rate_id: contractRate.id,
    contract_service_code: contractRate.service_code,
    contract_service_name: contractRate.service_name,
    contract_billing_unit: contractRate.billing_unit,
    contract_unit_value: 75,
    contract_total_value: 75,
    reference_unit_value: 10,
    reference_total_value: 10,
    contract_pricing_status: 'resolved',
    validation_errors: [],
    status: 'ready',
  };
  const aggregate = {
    id: 'aggregate-1',
    organization_id: 'org-1',
    unit_id: 'unit-1',
    contract_id: contract.id,
    supplier_id: contract.supplier_id,
    supplier_name: contract.supplier_name,
    competence: '2026-09',
    service_rate_id: 'shift-rate',
    service_code: 'SHIFT',
    service_name: 'Plantão contratual',
    billing_unit: 'plantão',
    quantity: 2,
    unit_value: 2000,
    total_value: 4000,
    status: 'ready',
  };
  const { db, state } = mockDatabase(
    initialState({
      BillingEvent: [pricedEvent],
      ContractBillingEntry: [aggregate],
      ContractProductionReconciliation: [],
      ContractPayment: [],
      ContractMonthlyLimit: [],
    }),
  );
  const result = await contractFlow.forwardContractCompetence(db, actor, {
    organizationId: 'org-1',
    unitId: 'unit-1',
    competence: '2026-09',
  });
  assert.equal(result.obligations.length, 1);
  assert.equal(result.total_contract_value, 4075);
  assert.equal(result.total_reference_value, 10);
  assert.equal(state.ContractPayment[0].invoice_value, 4075);
  assert.equal(state.ContractPayment[0].status, 'pending');
  assert.equal(state.ContractProductionReconciliation[0].production_value, 4075);
  assert.equal(state.ContractProductionReconciliation[0].reference_value, 10);
  assert.equal(state.BillingEvent[0].contract_finance_status, 'sent_to_finance');
  assert.equal(state.ContractBillingEntry[0].status, 'sent_to_finance');
});

test('contract competence refuses partial forwarding when another contractual event is still invalid', async () => {
  const ready = {
    ...baseEvent,
    id: 'ready-contract-event',
    provider_contract_id: contract.id,
    supplier_id: contract.supplier_id,
    supplier_name: contract.supplier_name,
    contract_service_rate_id: contractRate.id,
    contract_service_code: contractRate.service_code,
    contract_service_name: contractRate.service_name,
    contract_billing_unit: contractRate.billing_unit,
    contract_unit_value: 75,
    contract_total_value: 75,
    reference_total_value: 10,
    contract_pricing_status: 'resolved',
    validation_errors: [],
    status: 'ready',
  };
  const invalid = {
    ...ready,
    id: 'invalid-contract-event',
    status: 'validation',
    validation_errors: ['Pendência de teste'],
  };
  const { db, state, control } = mockDatabase(
    initialState({
      BillingEvent: [ready, invalid],
      ContractBillingEntry: [],
      ContractProductionReconciliation: [],
      ContractPayment: [],
      ContractMonthlyLimit: [],
    }),
  );
  await assert.rejects(
    contractFlow.forwardContractCompetence(db, actor, {
      organizationId: 'org-1',
      unitId: 'unit-1',
      competence: '2026-09',
    }),
    /integralmente/,
  );
  assert.equal(state.ContractPayment.length, 0);
  assert.equal(state.ContractProductionReconciliation.length, 0);
  assert.equal(control.writes, 0);
});

test('billing event already sent to Finance cannot be revalidated in place', async () => {
  const sent = {
    ...baseEvent,
    provider_contract_id: contract.id,
    contract_service_rate_id: contractRate.id,
    contract_finance_status: 'sent_to_finance',
    status: 'ready',
  };
  const { db, control } = mockDatabase(initialState({ BillingEvent: [sent] }));
  await assert.rejects(
    production.revalidateEvent(db, actor, {
      eventId: sent.id,
      patch: { contract_service_rate_id: contractRate.id },
    }),
    /obrigação financeira/,
  );
  assert.equal(control.writes, 0);
});

test('allowed event correction is persisted and audited', async () => {
  const { db, state } = mockDatabase(
    initialState({
      BillingEvent: [
        {
          ...baseEvent,
          cbo: '',
          status: 'validation',
          provider_contract_id: contract.id,
          contract_service_rate_id: contractRate.id,
        },
      ],
    }),
  );
  const result = await production.revalidateEvent(db, actor, {
    eventId: baseEvent.id,
    patch: { cbo: '225125' },
  });
  assert.equal(result.event.cbo, '225125');
  assert.equal(result.event.status, 'ready');
  assert.equal(state.AuditLedgerEvent.length, 1);
});
const zipStub = {
  name: 'unused-reference-provider',
  setup(builder) {
    builder.onResolve({ filter: /^npm:jszip$/ }, () => ({
      path: 'zip',
      namespace: 'reference-stub',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'reference-stub' }, () => ({
      contents: 'export default class JSZip {}',
    }));
  },
};
let technicalHandler;
const savedDeno = globalThis.Deno;
globalThis.Deno = {
  serve: (fn) => {
    technicalHandler = fn;
  },
};
await load('base44/functions/susBillingGateway/entry.ts', [plugin, zipStub]);
globalThis.Deno = savedDeno;
test('official transmission transitions remain blocked before reading records', async () => {
  globalThis.__billingTestClient = {
    auth: { me: async () => actor.user },
    get asServiceRole() {
      throw new Error('No privileged data access allowed');
    },
  };
  for (const status of [
    'validated',
    'generated',
    'submitted',
    'accepted',
    'rejected',
    'partial',
    'closed',
  ]) {
    const response = await technicalHandler(
      new Request('https://test.invalid', {
        method: 'POST',
        body: JSON.stringify({ action: 'update_transmission', status }),
      }),
    );
    assert.equal(response.status, 409, status);
  }
});
