import { matchesEntityFilter as matches } from './entity-filter-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { invoke } from './hospital-operations-fixture.mjs';

const bundle = await build({
  entryPoints: ['base44/functions/billingGateway/modules/clinicalCandidates.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const moduleUrl =
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64');
const { listClinicalCandidates, captureClinicalCandidate } = await import(moduleUrl);

const copy = (value) => structuredClone(value);

function storage(seed) {
  const state = copy(seed);
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0, fields) {
            let rows = state[name].filter((row) => matches(row, query));
            const desc = typeof sort === 'string' && sort.startsWith('-');
            const field = desc ? sort.slice(1) : sort;
            if (field)
              rows = [...rows].sort((a, b) => {
                const result = String(a[field] || '').localeCompare(String(b[field] || ''));
                return desc ? -result : result;
              });
            const page = rows.slice(skip, skip + limit);
            return copy(
              fields
                ? page.map((row) =>
                    Object.fromEntries(
                      fields.filter((key) => key in row).map((key) => [key, row[key]]),
                    ),
                  )
                : page,
            );
          },
          async create(data) {
            const row = {
              ...copy(data),
              id: 'fixture-' + String(name) + '-' + (state[name].length + 1),
            };
            state[name].push(row);
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            Object.assign(row, copy(data));
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state };
}

const unit = {
  id: 'unit-a',
  organization_id: 'org',
  code: 'A',
  name: 'TEST ONLY Unit',
  cnes: '0000000',
  status: 'active',
};
const access = {
  admin: true,
  user: {
    id: 'billing-user',
    role: 'admin',
    organization_id: 'org',
    full_name: 'TEST ONLY Billing User',
  },
  permissions: ['*'],
  grants: [],
  links: [],
};
const procedureRecord = {
  id: 'record-procedure',
  organization_id: 'org',
  unit_id: unit.id,
  patient_id: 'patient-1',
  visit_id: 'visit-1',
  record_type: 'procedure',
  content: {
    procedure_code: '0301010072',
    procedure_name: 'TEST ONLY Procedure',
    coding_system: 'SIGTAP',
    quantity: 1,
    text: 'TEST ONLY sensitive clinical narrative that must not leave Clinical',
  },
  author_user_id: 'professional-user',
  author_name: 'TEST ONLY Professional',
  professional_id: 'professional-1',
  professional_engagement_id: 'engagement-1',
  supplier_id: 'supplier-1',
  provider_contract_id: 'contract-1',
  specialty_id: 'specialty-1',
  cbo: '225125',
  professional_snapshot: {
    professional_name: 'TEST ONLY Professional',
    supplier_name: 'TEST ONLY Medical PJ',
    contract_number: 'TEST-001',
    specialty_name: 'TEST ONLY Specialty',
    cbo: '225125',
  },
  signed_at: '2026-09-21T12:00:00.000Z',
  status: 'signed',
};
const seed = (billingEvents = [], records = [procedureRecord]) => ({
  Unit: [unit],
  Organization: [{ id: 'org', status: 'active' }],
  ClinicalRecord: records,
  BillingEvent: billingEvents,
  ClinicalVisit: [
    {
      id: 'visit-1',
      organization_id: 'org',
      unit_id: unit.id,
      patient_id: 'patient-1',
      visit_number: 'ATD-TEST',
      status: 'in_progress',
    },
  ],
  Patient: [
    {
      id: 'patient-1',
      organization_id: 'org',
      unit_id: unit.id,
      medical_record_number: 'MR-TEST',
      full_name: 'TEST ONLY Patient',
      birth_date: '1990-01-01',
    },
  ],
  ProfessionalEngagement: [
    {
      id: 'engagement-1',
      organization_id: 'org',
      unit_id: unit.id,
      professional_id: 'professional-1',
      supplier_id: 'supplier-1',
      contract_id: 'contract-1',
      specialty_id: 'specialty-1',
      cbo: '225125',
      starts_on: '2026-01-01',
      ends_on: '2026-12-31',
      roles: ['executor'],
      status: 'active',
    },
  ],
  HealthProfessional: [
    {
      id: 'professional-1',
      organization_id: 'org',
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
      id: 'supplier-1',
      organization_id: 'org',
      legal_name: 'TEST ONLY Medical PJ',
      cnpj: '00000000000100',
      status: 'active',
    },
  ],
  BillingSpecialty: [
    {
      id: 'specialty-1',
      organization_id: 'org',
      name: 'TEST ONLY Specialty',
      status: 'active',
    },
  ],
  Contract: [
    {
      id: 'contract-1',
      organization_id: 'org',
      unit_id: unit.id,
      supplier_id: 'supplier-1',
      contract_number: 'TEST-001',
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      status: 'active',
    },
  ],
  ContractServiceRate: [
    {
      id: 'rate-1',
      organization_id: 'org',
      unit_id: unit.id,
      contract_id: 'contract-1',
      service_code: '0301010072',
      service_name: 'TEST ONLY Contract Service',
      procedure_codes: ['0301010072'],
      billing_unit: 'unidade',
      unit_price: 25,
      source_instrument: 'TEST ONLY Contract',
      status: 'active',
    },
  ],
  ContractBillingEntry: [],
  BillingCompetence: [],
  ProcedureCatalog: [
    {
      id: 'catalogue-1',
      organization_id: 'org',
      coding_system: 'SIGTAP',
      version: '2026-09',
      code: '0301010072',
      name: 'TEST ONLY Procedure',
      requires_authorization: false,
      compatibility_rules: {
        value_sa: 10,
        allowed_cbos: ['225125'],
        registration_names: ['BPA individual'],
        detail_codes: [],
      },
      status: 'active',
    },
  ],
  AuditLedgerEvent: [],
});

test('billing clinical candidate exposes minimum administrative context but no clinical narrative', async () => {
  const store = storage(seed());
  const result = await listClinicalCandidates(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
  });
  assert.equal(result.candidates.length, 1);
  const candidate = result.candidates[0];
  assert.equal(candidate.procedure_code, '0301010072');
  assert.equal(candidate.patient.medical_record_number, 'MR-TEST');
  assert.equal(candidate.professional_engagement_id, 'engagement-1');
  assert.equal(candidate.candidate_status, 'ready_for_billing_validation');
  assert.equal('content' in candidate, false);
  assert.equal(JSON.stringify(candidate).includes('sensitive clinical narrative'), false);
  assert.equal(result.privacy.clinical_note_content_exposed, false);
});

test('procedure already represented by BillingEvent disappears from candidate queue', async () => {
  const existing = {
    id: 'billing-1',
    organization_id: 'org',
    unit_id: unit.id,
    clinical_record_id: procedureRecord.id,
    status: 'ready',
  };
  const store = storage(seed([existing]));
  const result = await listClinicalCandidates(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
  });
  assert.equal(result.candidates.length, 0);
});

test('capture retry returns existing BillingEvent instead of creating a duplicate', async () => {
  const existing = {
    id: 'billing-1',
    organization_id: 'org',
    unit_id: unit.id,
    clinical_record_id: procedureRecord.id,
    status: 'ready',
  };
  const store = storage(seed([existing]));
  const result = await captureClinicalCandidate(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
    clinicalRecordId: procedureRecord.id,
    competence: '2026-09',
    billingType: 'BPA_I',
    payerType: 'SUS',
  });
  assert.equal(result.idempotent, true);
  assert.equal(result.event.id, existing.id);
  assert.equal(store.state.BillingEvent.length, 1);
});

test('structured procedure without provider contract is routed to billing mapping instead of being guessed', async () => {
  const withoutContract = {
    ...procedureRecord,
    id: 'record-without-contract',
    provider_contract_id: '',
    professional_snapshot: {
      ...procedureRecord.professional_snapshot,
      contract_number: '',
    },
  };
  const store = storage(seed([], [withoutContract]));
  const result = await listClinicalCandidates(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
  });
  assert.equal(result.candidates[0].candidate_status, 'needs_billing_mapping');
});

test('clinical candidate with one explicit contract rate is captured through normal billing validation and retry is idempotent', async () => {
  const store = storage(seed());
  const first = await captureClinicalCandidate(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
    clinicalRecordId: procedureRecord.id,
    competence: '2026-09',
    referenceCompetence: '2026-09',
    billingType: 'BPA_I',
    payerType: 'SUS',
  });
  assert.equal(first.source, 'clinical_candidate');
  assert.equal(first.event.clinical_record_id, procedureRecord.id);
  assert.equal(first.event.contract_service_rate_id, 'rate-1');
  assert.equal(first.event.professional_engagement_id, 'engagement-1');
  assert.equal(first.event.status, 'ready');
  assert.equal(store.state.BillingEvent.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);

  const retry = await captureClinicalCandidate(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
    clinicalRecordId: procedureRecord.id,
    competence: '2026-09',
    billingType: 'BPA_I',
    payerType: 'SUS',
  });
  assert.equal(retry.idempotent, true);
  assert.equal(store.state.BillingEvent.length, 1);
});

test('ambiguous contract mapping blocks automatic capture instead of choosing a rate', async () => {
  const store = storage(seed());
  store.state.ContractServiceRate.push({
    ...store.state.ContractServiceRate[0],
    id: 'rate-2',
    service_code: 'ALT-TEST',
    procedure_codes: ['0301010072'],
  });
  await assert.rejects(
    captureClinicalCandidate(store.db, access, {
      organizationId: 'org',
      unitId: unit.id,
      clinicalRecordId: procedureRecord.id,
      competence: '2026-09',
      billingType: 'BPA_I',
      payerType: 'SUS',
    }),
    /mais de um item contratual/i,
  );
  assert.equal(store.state.BillingEvent.length, 0);
});

test('unstructured legacy procedure is visible as correction-needed rather than guessed', async () => {
  const legacy = {
    ...procedureRecord,
    id: 'record-legacy',
    professional_engagement_id: '',
    content: {
      text: 'TEST ONLY free text only',
    },
  };
  const store = storage(seed([], [legacy]));
  const result = await listClinicalCandidates(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
  });
  assert.equal(result.candidates[0].candidate_status, 'needs_clinical_correction');
  assert.equal(result.candidates[0].procedure_code, '');
});

test('billing does not silently reattribute a signed procedure after provider relationship changes', async () => {
  const store = storage(seed());
  store.state.ProfessionalEngagement[0].specialty_id = 'changed-specialty';
  store.state.BillingSpecialty.push({
    id: 'changed-specialty',
    organization_id: 'org',
    status: 'active',
  });
  await assert.rejects(
    () =>
      captureClinicalCandidate(store.db, access, {
        organizationId: 'org',
        unitId: unit.id,
        clinicalRecordId: procedureRecord.id,
        competence: '2026-09',
        billingType: 'BPA_I',
        payerType: 'SUS',
      }),
    /snapshot assinado/,
  );
  assert.equal(store.state.BillingEvent.length, 0);
});

test('signed clinical production reaches contract obligation, finance settlement and accountability with stable origin links', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-09-23T12:00:00Z') });
  const forwardBundle = await build({
    entryPoints: ['base44/functions/billingGateway/modules/contractFlow.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  const { forwardContractCompetence } = await import(
    'data:text/javascript;base64,' +
      Buffer.from(forwardBundle.outputFiles[0].text).toString('base64')
  );
  const store = storage(seed());
  store.state.ClinicalRecord = [];
  store.state.Patient = [];
  store.state.ClinicalVisit = [];
  const clinicalActor = {
    id: 'professional-user',
    access_profile_id: 'clinical-profile',
    role: 'user',
    status: 'active',
    organization_id: 'org',
    full_name: 'TEST ONLY Authorized Clinician',
  };
  store.state.AccessProfile = [
    {
      id: clinicalActor.access_profile_id,
      organization_id: 'org',
      status: 'active',
      permissions: ['screen.clinical'],
    },
  ];
  store.state.UserUnit = [
    {
      id: 'e2e-clinical-membership',
      user_id: clinicalActor.id,
      organization_id: 'org',
      unit_id: unit.id,
      status: 'active',
    },
  ];
  store.state.HealthProfessional[0].user_id = clinicalActor.id;
  store.state.ClinicalAccessGrant = [
    {
      id: 'clinical-grant-e2e',
      user_id: clinicalActor.id,
      organization_id: 'org',
      unit_id: unit.id,
      clinical_role: 'physician',
      access_scope: 'unit',
      status: 'active',
      granted_by_id: access.user.id,
      granted_at: '2026-09-01T00:00:00Z',
    },
  ];
  const registered = await invoke(
    store,
    'clinical',
    {
      action: 'create_patient',
      unitId: unit.id,
      patient: {
        organization_id: 'org',
        full_name: 'TEST ONLY E2E Patient',
        birth_date: '1990-01-01',
      },
    },
    clinicalActor,
  );
  assert.equal(registered.status, 200, JSON.stringify(registered.data));
  const patientId = registered.data.patient.id;
  const opened = await invoke(
    store,
    'clinical',
    { action: 'create_visit', unitId: unit.id, patientId, visit_type: 'outpatient' },
    clinicalActor,
  );
  assert.equal(opened.status, 200, JSON.stringify(opened.data));
  const visitId = opened.data.visit.id;
  const assessment = await invoke(
    store,
    'clinical',
    {
      action: 'sign_record',
      unitId: unit.id,
      patientId,
      visitId,
      record_type: 'initial_assessment',
      content: { text: 'TEST ONLY imported fixture assessment; no clinical decision' },
    },
    clinicalActor,
  );
  assert.equal(assessment.status, 200, JSON.stringify(assessment.data));
  const signed = await invoke(
    store,
    'clinical',
    {
      action: 'sign_record',
      unitId: unit.id,
      patientId,
      visitId,
      record_type: 'procedure',
      professional_engagement_id: 'engagement-1',
      content: procedureRecord.content,
    },
    clinicalActor,
  );
  assert.equal(signed.status, 200, JSON.stringify(signed.data));
  const recordId = signed.data.record.id;
  assert.equal(signed.data.record.author_user_id, clinicalActor.id);
  const captured = await captureClinicalCandidate(store.db, access, {
    organizationId: 'org',
    unitId: unit.id,
    clinicalRecordId: recordId,
    competence: '2026-09',
    billingType: 'BPA_I',
    payerType: 'SUS',
  });
  assert.equal(captured.event.status, 'ready', JSON.stringify(captured));
  assert.equal(captured.event.clinical_record_id, recordId);
  assert.equal(captured.event.provider_contract_id, 'contract-1');
  const forwarded = await forwardContractCompetence(store.db, access, {
    unitId: unit.id,
    competence: '2026-09',
  });
  assert.equal(forwarded.obligations.length, 1);
  await forwardContractCompetence(store.db, access, { unitId: unit.id, competence: '2026-09' });
  assert.equal(store.state.ContractPayment.length, 1);
  assert.equal(store.state.ContractProductionReconciliation.length, 1);
  const projected = await invoke(
    store,
    'finance',
    { action: 'sync_titles', unitId: unit.id },
    access.user,
  );
  assert.equal(projected.status, 200, JSON.stringify(projected.data));
  const title = store.state.FinancialTitle.find(
    (row) => row.origin_entity_id === forwarded.obligations[0].finance_payment_id,
  );
  assert.ok(title);
  assert.equal(title.net_value, 25);
  const command = {
    action: 'settle',
    unitId: unit.id,
    titleId: title.id,
    commandId: 'TEST-E2E-SETTLEMENT',
    amount: 25,
    settlementDate: '2026-09-23',
    paymentMethod: 'bank_transfer',
  };
  const settled = await invoke(store, 'finance', command, access.user);
  assert.equal(settled.status, 200, JSON.stringify(settled.data));
  assert.equal((await invoke(store, 'finance', command, access.user)).data.idempotent, true);
  assert.equal(store.state.FinancialSettlement.length, 1);
  const report = await invoke(
    store,
    'finance',
    { action: 'accountability', unitId: unit.id },
    access.user,
  );
  assert.equal(report.status, 200, JSON.stringify(report.data));
  assert.equal(report.data.production[0].billing_event_ids[0], captured.event.id);
  assert.equal(report.data.production[0].financial_title_id, title.id);
  assert.equal(report.data.titles[0].settled_value, 25);
  assert.equal(report.data.settlements[0].amount, 25);
  assert.equal(JSON.stringify(report.data).includes('sensitive clinical narrative'), false);
  assert.ok(
    store.state.AuditLedgerEvent.some((row) => row.event_type === 'billing_event_captured'),
  );
  assert.ok(store.state.AuditLedgerEvent.some((row) => row.command_id === 'TEST-E2E-SETTLEMENT'));
});

test('retry repairs missing capture audit without duplicating clinical production', async () => {
  const existing = {
    id: 'billing-1',
    organization_id: 'org',
    unit_id: unit.id,
    clinical_record_id: procedureRecord.id,
    status: 'ready',
  };
  const store = storage(seed([existing]));
  // Tentativa descartada pelo protocolo do livro não vale como auditoria da captura.
  store.state.AuditLedgerEvent.push({
    id: 'discarded-attempt',
    organization_id: 'org',
    sequence: 1,
    entity_type: 'billing_event',
    entity_id: existing.id,
    event_type: 'billing_event_captured',
    chain_status: 'void',
  });
  const body = { unitId: unit.id, clinicalRecordId: procedureRecord.id };
  await captureClinicalCandidate(store.db, access, body);
  await captureClinicalCandidate(store.db, access, body);
  assert.equal(store.state.BillingEvent.length, 1);
  assert.equal(
    store.state.AuditLedgerEvent.filter(
      (row) =>
        row.entity_id === existing.id &&
        row.event_type === 'billing_event_captured' &&
        row.chain_status === 'valid',
    ).length,
    1,
  );
});
