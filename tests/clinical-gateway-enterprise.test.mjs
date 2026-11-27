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
  entryPoints: ['base44/functions/clinicalGateway/entry.ts'],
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

const org = 'org-a';
const unitId = 'unit-a';
const user = {
  id: 'user-clinical',
  access_profile_id: 'home-profile',
  role: 'user',
  status: 'active',
  organization_id: org,
  department_id: 'dep-a',
  full_name: 'TEST ONLY Clinician',
  email: 'clinician@test.invalid',
};
const patient = {
  id: 'patient-a',
  organization_id: org,
  unit_id: unitId,
  medical_record_number: 'MR-TEST',
  full_name: 'TEST ONLY Patient',
  birth_date: '1990-01-01',
  status: 'active',
};
const visit = {
  id: 'visit-a',
  organization_id: org,
  unit_id: unitId,
  patient_id: patient.id,
  visit_number: 'ATD-TEST',
  status: 'in_progress',
  responsible_user_id: user.id,
  care_team_user_ids: [user.id],
  regulation_request_id: '',
};
const physicianGrant = {
  id: 'grant-a',
  organization_id: org,
  unit_id: unitId,
  user_id: user.id,
  clinical_role: 'physician',
  access_scope: 'unit',
  status: 'active',
};
const emptySeed = (extra = {}) => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    {
      id: user.access_profile_id,
      organization_id: org,
      status: 'active',
      permissions: ['screen.clinical'],
    },
  ],
  UserUnit: [
    {
      id: 'test-clinical-membership',
      organization_id: org,
      unit_id: unitId,
      user_id: user.id,
      status: 'active',
    },
  ],
  Patient: [patient],
  ClinicalVisit: [visit],
  ClinicalRecord: [],
  ClinicalAccessGrant: [physicianGrant],
  ClinicalAccessLog: [],
  BreakGlassAccess: [],
  HealthProfessional: [],
  ProfessionalEngagement: [],
  Supplier: [],
  Contract: [],
  BillingSpecialty: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
  RegulationRequest: [],
  Unit: [{ id: unitId, organization_id: org, status: 'active' }],
  ...extra,
});

test('inactive clinical user is rejected before privileged storage access', async () => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => ({ ...user, status: 'inactive' }) },
    get asServiceRole() {
      throw new Error('Must not read privileged clinical data');
    },
  };
  const response = await handler(request({ action: 'get_patient', patientId: patient.id }));
  assert.equal(response.status, 403);
});

test('cross-organization clinical grant is ignored even when unit and user IDs match', async () => {
  const foreignPatient = {
    ...patient,
    id: 'patient-b',
    organization_id: 'org-b',
    unit_id: 'unit-b',
  };
  const foreignGrant = {
    ...physicianGrant,
    id: 'grant-b',
    organization_id: 'org-b',
    unit_id: 'unit-b',
  };
  const store = storage(
    emptySeed({
      Patient: [foreignPatient],
      ClinicalVisit: [],
      ClinicalAccessGrant: [foreignGrant],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request({ action: 'get_patient', patientId: foreignPatient.id }));
  assert.equal(response.status, 403);
  assert.equal(store.state.ClinicalAccessLog.length, 0);
});

test('billing-only clinical grant cannot retrieve longitudinal clinical summary', async () => {
  const store = storage(
    emptySeed({
      ClinicalAccessGrant: [
        {
          ...physicianGrant,
          clinical_role: 'billing',
          access_scope: 'billing',
        },
      ],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(
    request({ action: 'patient_summary', patientId: patient.id, visitId: visit.id }),
  );
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.match(body.error, /não possui acesso ao conteúdo longitudinal/i);
  assert.equal(store.state.ClinicalAccessLog.length, 0);
});

test('procedure cannot be signed without a current professional PJ execution link', async () => {
  const store = storage(emptySeed());
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'procedure',
      content: {
        procedure_code: '0301010072',
        procedure_name: 'TEST ONLY Procedure',
        coding_system: 'SIGTAP',
        quantity: 1,
      },
    }),
  );
  assert.equal(response.status, 409);
  assert.equal(store.state.ClinicalRecord.length, 0);
  assert.equal(store.state.ActionSignature.length, 0);
});

test('signed procedure preserves valid professional PJ contract context and billing candidate metadata', async () => {
  const store = storage(
    emptySeed({
      HealthProfessional: [
        {
          id: 'professional-a',
          organization_id: org,
          user_id: user.id,
          full_name: 'TEST ONLY Clinician',
          cns: '123456789012345',
          council: 'CRM',
          council_number: 'TEST',
          council_uf: 'GO',
          status: 'active',
        },
      ],
      ProfessionalEngagement: [
        {
          id: 'engagement-a',
          organization_id: org,
          unit_id: unitId,
          professional_id: 'professional-a',
          supplier_id: 'supplier-a',
          contract_id: 'contract-a',
          specialty_id: 'specialty-a',
          cbo: '225125',
          starts_on: '2026-01-01',
          ends_on: '2026-12-31',
          roles: ['executor'],
          status: 'active',
        },
      ],
      Supplier: [
        {
          id: 'supplier-a',
          organization_id: org,
          legal_name: 'TEST ONLY Medical PJ',
          status: 'active',
        },
      ],
      Contract: [
        {
          id: 'contract-a',
          organization_id: org,
          unit_id: unitId,
          supplier_id: 'supplier-a',
          contract_number: 'TEST-001',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          status: 'active',
        },
      ],
      BillingSpecialty: [
        {
          id: 'specialty-a',
          organization_id: org,
          name: 'TEST ONLY Specialty',
          status: 'active',
        },
      ],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'procedure',
      professional_engagement_id: 'engagement-a',
      content: {
        procedure_code: '0301010072',
        procedure_name: 'TEST ONLY Procedure',
        coding_system: 'SIGTAP',
        quantity: 1,
      },
    }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.record.professional_id, 'professional-a');
  assert.equal(body.record.professional_engagement_id, 'engagement-a');
  assert.equal(body.record.supplier_id, 'supplier-a');
  assert.equal(body.record.provider_contract_id, 'contract-a');
  assert.equal(body.record.cbo, '225125');
  assert.equal(body.record.professional_snapshot.supplier_name, 'TEST ONLY Medical PJ');
  assert.equal(body.billing_candidate.eligible, true);
  assert.equal(body.billing_candidate.status, 'pending_billing_validation');
  assert.equal(store.state.ClinicalRecord.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.ClinicalAccessLog.length, 1);
});

const homeSeed = (extra = {}) =>
  emptySeed({
    Organization: [{ id: org, status: 'active' }],
    AccessProfile: [
      {
        id: 'home-profile',
        organization_id: org,
        status: 'active',
        permissions: ['screen.clinical'],
      },
    ],
    UserUnit: [{ organization_id: org, unit_id: unitId, user_id: user.id, status: 'active' }],
    HealthProfessional: [
      {
        id: 'home-professional',
        organization_id: org,
        user_id: user.id,
        full_name: user.full_name,
        status: 'active',
      },
    ],
    ProfessionalEngagement: [
      {
        id: 'home-engagement',
        organization_id: org,
        unit_id: unitId,
        professional_id: 'home-professional',
        supplier_id: 'home-supplier',
        specialty_id: 'home-specialty',
        starts_on: '2020-01-01',
        status: 'active',
        roles: ['executor'],
      },
    ],
    Supplier: [{ id: 'home-supplier', organization_id: org, status: 'active' }],
    BillingSpecialty: [
      { id: 'home-specialty', organization_id: org, name: 'TEST ONLY Specialty', status: 'active' },
    ],
    ...extra,
  });

test('clinical home for care-team scope only exposes assigned patient worklists', async () => {
  const otherPatient = {
    ...patient,
    id: 'patient-other',
    medical_record_number: 'MR-OTHER',
    full_name: 'TEST ONLY Other Patient',
  };
  const otherVisit = {
    ...visit,
    id: 'visit-other',
    patient_id: otherPatient.id,
    visit_number: 'ATD-OTHER',
    responsible_user_id: 'another-user',
    care_team_user_ids: ['another-user'],
  };
  const store = storage(
    homeSeed({
      Patient: [patient, otherPatient],
      ClinicalVisit: [visit, otherVisit],
      ClinicalAccessGrant: [
        {
          ...physicianGrant,
          access_scope: 'care_team',
        },
      ],
      ClinicalRecord: [
        {
          id: 'result-a',
          organization_id: org,
          unit_id: unitId,
          patient_id: patient.id,
          visit_id: visit.id,
          record_type: 'result',
          content: { text: 'TEST ONLY result' },
          author_user_id: user.id,
          author_name: user.full_name,
          authored_at: '2026-09-21T08:00:00.000Z',
          signed_at: '2026-09-21T08:00:00.000Z',
          status: 'signed',
        },
        {
          id: 'result-other',
          organization_id: org,
          unit_id: unitId,
          patient_id: otherPatient.id,
          visit_id: otherVisit.id,
          record_type: 'result',
          content: { text: 'TEST ONLY hidden result' },
          author_user_id: 'another-user',
          author_name: 'TEST ONLY Other',
          authored_at: '2026-09-21T09:00:00.000Z',
          signed_at: '2026-09-21T09:00:00.000Z',
          status: 'signed',
        },
      ],
      RegulationRequest: [],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request({ action: 'clinical_home', unitId }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.role, 'physician');
  assert.equal(body.summary.open_visits, null);
  assert.equal(body.summary.my_open_visits, 1);
  assert.equal(body.worklists.my_open_visits[0].patient.id, patient.id);
  assert.equal(body.worklists.recent_results.length, 1);
  assert.equal(body.worklists.recent_results[0].patient.id, patient.id);
  assert.equal(JSON.stringify(body).includes('patient-other'), false);
});

test('clinical home returns 200 with empty worklists for valid admin unit without records', async () => {
  const admin = {
    id: 'admin-clinical',
    role: 'admin',
    status: 'active',
    organization_id: org,
    full_name: 'TEST ONLY Admin',
    email: 'admin@test.invalid',
  };
  const store = storage(
    homeSeed({
      Patient: [],
      ClinicalVisit: [],
      ClinicalRecord: [],
      ClinicalAccessGrant: [],
      RegulationRequest: [],
      HealthProfessional: [],
      ProfessionalEngagement: [],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request({ action: 'clinical_home', unitId }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.summary.open_visits, 0);
  assert.equal(body.summary.my_open_visits, 0);
  assert.deepEqual(body.worklists.my_open_visits, []);
  assert.deepEqual(body.worklists.recent_results, []);
});

test('clinical home denies ordinary user without active clinical grant', async () => {
  const store = storage(homeSeed({ ClinicalAccessGrant: [] }));
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'clinical_home', unitId }));
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /concessão clínica vigente/i);
});

test('patient create and edit remain persisted and inactive patients stay out of MPI search', async () => {
  const inactive = {
    ...patient,
    id: 'patient-inactive',
    medical_record_number: 'MR-INACTIVE',
    full_name: 'TEST ONLY Inactive Patient',
    status: 'inactive',
  };
  const store = storage(
    emptySeed({
      Patient: [patient, inactive],
      ClinicalVisit: [visit],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const createResponse = await handler(
    request({
      action: 'create_patient',
      unitId,
      patient: {
        organization_id: org,
        full_name: 'TEST ONLY Persistent Patient',
        birth_date: '1988-02-03',
        cpf: '11122233344',
        cns: '123456789012346',
      },
    }),
  );
  assert.equal(createResponse.status, 200);
  const created = (await createResponse.json()).patient;
  assert.ok(created.id);

  const searchCreated = await handler(
    request({
      action: 'search_patients',
      unitId,
      organizationId: org,
      query: 'Persistent Patient',
    }),
  );
  assert.equal(searchCreated.status, 200);
  const createdSearchBody = await searchCreated.json();
  assert.equal(createdSearchBody.patients.length, 1);
  assert.equal(createdSearchBody.patients[0].id, created.id);

  const updateResponse = await handler(
    request({
      action: 'update_patient',
      patientId: created.id,
      patient: {
        full_name: 'TEST ONLY Persistent Patient Edited',
        birth_date: '1988-02-03',
        phone: '64999999999',
      },
    }),
  );
  assert.equal(updateResponse.status, 200);

  const searchEdited = await handler(
    request({
      action: 'search_patients',
      unitId,
      organizationId: org,
      query: 'Persistent Patient Edited',
    }),
  );
  assert.equal(searchEdited.status, 200);
  const editedBody = await searchEdited.json();
  assert.equal(editedBody.patients.length, 1);
  assert.equal(editedBody.patients[0].phone, undefined);
  const editedDetail = await handler(request({ action: 'get_patient', patientId: created.id }));
  assert.equal(editedDetail.status, 200);
  assert.equal((await editedDetail.json()).patient.phone, '64999999999');

  const allSearch = await handler(
    request({ action: 'search_patients', unitId, organizationId: org, query: '' }),
  );
  assert.equal(allSearch.status, 200);
  const allBody = await allSearch.json();
  assert.equal(
    allBody.patients.some((row) => row.id === inactive.id),
    false,
  );
});

test('triage is a human-recorded signed clinical fact for physician or nursing roles', async () => {
  const store = storage(emptySeed());
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'triage',
      content: {
        chief_complaint: 'TEST ONLY triage complaint',
        priority_label: 'TEST ONLY priority entered by clinician',
        pain_score: 3,
        systolic: 120,
        diastolic: 80,
        heart_rate: 78,
        source: 'client-value-must-be-normalized',
      },
    }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.record.record_type, 'triage');
  assert.equal(body.record.content.source, 'human_recorded');
  assert.equal(body.record.content.priority_label, 'TEST ONLY priority entered by clinician');
  assert.equal(body.record.status, 'signed');
  assert.ok(body.record.signature_id);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
});

test('triage rejects algorithmic priority and non physician/nursing clinical roles', async () => {
  const alliedStore = storage(
    emptySeed({
      ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'allied_health' }],
    }),
  );
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: alliedStore.db },
  };
  const allied = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'triage',
      content: { chief_complaint: 'TEST ONLY complaint', priority_label: 'TEST ONLY priority' },
    }),
  );
  assert.equal(allied.status, 403);
  assert.equal(alliedStore.state.ClinicalRecord.length, 0);

  const physicianStore = storage(emptySeed());
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: physicianStore.db },
  };
  const computed = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'triage',
      content: {
        chief_complaint: 'TEST ONLY complaint',
        computed_priority: 'high',
      },
    }),
  );
  assert.equal(computed.status, 400);
  assert.equal(physicianStore.state.ClinicalRecord.length, 0);
});

test('initial assessment draft survives a records reload and is signed in place', async () => {
  const store = storage(emptySeed());
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const draftResponse = await handler(
    request({
      action: 'save_draft',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'initial_assessment',
      content: {
        chief_complaint: 'TEST ONLY initial complaint',
        history: 'TEST ONLY initial history',
        active_problems: 'TEST ONLY problem',
        plan: 'TEST ONLY plan',
      },
    }),
  );
  assert.equal(draftResponse.status, 200);
  const draft = (await draftResponse.json()).draft;
  assert.equal(draft.status, 'draft');

  const reload = await handler(
    request({
      action: 'list_records',
      patientId: patient.id,
      visitId: visit.id,
      purpose: 'TEST ONLY reload',
    }),
  );
  assert.equal(reload.status, 200);
  const reloadBody = await reload.json();
  assert.equal(reloadBody.drafts.length, 1);
  assert.equal(reloadBody.drafts[0].id, draft.id);
  assert.equal(reloadBody.drafts[0].content.chief_complaint, 'TEST ONLY initial complaint');

  const signedResponse = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      draft_id: draft.id,
      record_type: 'initial_assessment',
      content: draft.content,
    }),
  );
  assert.equal(signedResponse.status, 200);
  const signed = (await signedResponse.json()).record;
  assert.equal(signed.id, draft.id);
  assert.equal(signed.status, 'signed');

  const afterSign = await handler(
    request({
      action: 'list_records',
      patientId: patient.id,
      visitId: visit.id,
      purpose: 'TEST ONLY post-sign reload',
    }),
  );
  const afterBody = await afterSign.json();
  assert.equal(afterBody.drafts.length, 0);
  assert.equal(
    afterBody.records.some((row) => row.id === draft.id),
    true,
  );
});

// Overnight review: all clinical writes below use synthetic, isolated storage.
const nursingTypesForReview = [
  'nursing_note',
  'nursing_assessment',
  'nursing_diagnosis',
  'nursing_plan',
  'nursing_implementation',
  'nursing_evolution',
  'nursing_annotation',
];
const nursingContentForReview = {
  text: 'TEST ONLY nursing',
  assessment: 'TEST ONLY assessment',
  diagnosis: 'TEST ONLY diagnosis',
  goals: 'TEST ONLY goal',
  implementation: 'TEST ONLY implementation',
  outcomes: 'TEST ONLY outcome',
};
// Signing a nurse-only stage also needs a nurse's professional context and the previous stage
// (tests/clinical-nursing-process.test.mjs); grant tests sign a team annotation instead.
const grantProbeType = (action) =>
  action === 'sign_record' ? 'nursing_annotation' : 'nursing_diagnosis';
const nursingRequest = (action, extra = {}) => ({
  action,
  patientId: patient.id,
  visitId: visit.id,
  record_type: 'nursing_diagnosis',
  content: nursingContentForReview,
  ...extra,
});
const attachClinicalStore = (store, actor = user) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => actor },
    asServiceRole: { entities: store.db },
  };
};
const assertClinicalDenied = async (response, store) => {
  assert.equal(response.status, 403);
  const result = await response.json();
  assert.ok(result.error);
  assert.equal(result.record, undefined);
  assert.equal(result.draft, undefined);
  assert.equal(store.writes.length, 0);
};
for (const action of ['save_draft', 'sign_record']) {
  for (const recordType of nursingTypesForReview) {
    test(`${action}: administrative role without a clinical grant cannot write ${recordType}`, async () => {
      const store = storage(emptySeed({ ClinicalAccessGrant: [] }));
      attachClinicalStore(store, { ...user, role: 'admin' });
      await assertClinicalDenied(
        await handler(request(nursingRequest(action, { record_type: recordType }))),
        store,
      );
    });
  }
  test(`${action}: an administrator with an explicit current nursing grant can document the authorized unit`, async () => {
    const store = storage(
      emptySeed({ ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }] }),
    );
    attachClinicalStore(store, { ...user, role: 'admin' });
    const response = await handler(
      request(nursingRequest(action, { record_type: grantProbeType(action) })),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    const row = body.record || body.draft;
    assert.equal(row.author_user_id, user.id);
    assert.equal(row.unit_id, unitId);
    assert.equal(row.organization_id, org);
    assert.equal(row.record_type, grantProbeType(action));
    assert.equal(store.state.ClinicalAccessLog.length, 1);
  });
  test(`${action}: a physician grant cannot use a legacy nursing type`, async () => {
    const store = storage(emptySeed());
    attachClinicalStore(store);
    await assertClinicalDenied(
      await handler(request(nursingRequest(action, { record_type: 'nursing_note' }))),
      store,
    );
  });
  for (const [name, patch] of [
    ['other organization', { organization_id: 'org-other' }],
    ['other unit', { unit_id: 'unit-other' }],
    ['other user', { user_id: 'user-other' }],
    ['revoked grant', { status: 'revoked' }],
    ['expired grant', { ends_at: '2000-01-01T00:00:00Z' }],
    ['future grant', { starts_at: '2099-01-01T00:00:00Z' }],
    ['malformed start', { starts_at: 'invalid' }],
    ['malformed end', { ends_at: 'invalid' }],
    ['audit scope', { access_scope: 'audit' }],
    ['billing scope', { access_scope: 'billing' }],
  ]) {
    test(`${action}: administrative role cannot bypass ${name}`, async () => {
      const store = storage(
        emptySeed({
          ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse', ...patch }],
        }),
      );
      attachClinicalStore(store, { ...user, role: 'admin' });
      await assertClinicalDenied(await handler(request(nursingRequest(action))), store);
    });
  }
  test(`${action}: care-team grant requires the actual team even for admin and active break-glass`, async () => {
    const store = storage(
      emptySeed({
        ClinicalAccessGrant: [
          { ...physicianGrant, clinical_role: 'nurse', access_scope: 'care_team' },
        ],
        ClinicalVisit: [{ ...visit, responsible_user_id: 'someone-else', care_team_user_ids: [] }],
        BreakGlassAccess: [
          {
            id: 'bg-test',
            user_id: user.id,
            patient_id: patient.id,
            status: 'active',
            expires_at: '2099-01-01T00:00:00Z',
          },
        ],
      }),
    );
    attachClinicalStore(store, { ...user, role: 'admin' });
    await assertClinicalDenied(await handler(request(nursingRequest(action))), store);
  });
  test(`${action}: explicit nursing team member remains authorized`, async () => {
    const store = storage(
      emptySeed({
        ClinicalAccessGrant: [
          { ...physicianGrant, clinical_role: 'nurse', access_scope: 'care_team' },
        ],
      }),
    );
    attachClinicalStore(store);
    assert.equal(
      (await handler(request(nursingRequest(action, { record_type: grantProbeType(action) }))))
        .status,
      200,
    );
  });
  test(`${action}: clinical documentation also requires a real grant for non-nursing record types`, async () => {
    const store = storage(emptySeed({ ClinicalAccessGrant: [] }));
    attachClinicalStore(store, { ...user, role: 'admin' });
    await assertClinicalDenied(
      await handler(request(nursingRequest(action, { record_type: 'medical_note' }))),
      store,
    );
  });
  test(`${action}: changing a nursing draft type cannot bypass its original nursing permission`, async () => {
    const store = storage(
      emptySeed({
        ClinicalRecord: [
          {
            id: 'draft-review',
            organization_id: org,
            unit_id: unitId,
            patient_id: patient.id,
            visit_id: visit.id,
            author_user_id: user.id,
            record_type: 'nursing_diagnosis',
            status: 'draft',
            content: nursingContentForReview,
          },
        ],
      }),
    );
    attachClinicalStore(store);
    await assertClinicalDenied(
      await handler(
        request(nursingRequest(action, { draft_id: 'draft-review', record_type: 'medical_note' })),
      ),
      store,
    );
  });
  test(`${action}: generic addendum cannot bypass the original nursing permission`, async () => {
    const store = storage(
      emptySeed({
        ClinicalRecord: [
          {
            id: 'signed-review',
            organization_id: org,
            unit_id: unitId,
            patient_id: patient.id,
            visit_id: visit.id,
            author_user_id: 'nurse-other',
            record_type: 'nursing_diagnosis',
            status: 'signed',
            content: nursingContentForReview,
          },
        ],
      }),
    );
    attachClinicalStore(store);
    await assertClinicalDenied(
      await handler(
        request(
          nursingRequest(action, { record_type: 'addendum', amends_record_id: 'signed-review' }),
        ),
      ),
      store,
    );
  });
}

const signedNursingOriginal = {
  id: 'original-review',
  organization_id: org,
  unit_id: unitId,
  patient_id: patient.id,
  visit_id: visit.id,
  author_user_id: 'nurse-original',
  record_type: 'nursing_diagnosis',
  status: 'signed',
  content: nursingContentForReview,
};
for (const action of ['save_draft', 'sign_record']) {
  test(`${action}: all seven nursing forms remain available to the explicit nursing grant`, async () => {
    // Without professional context only team records can be signed; drafts accept all seven.
    const types =
      action === 'sign_record' ? ['nursing_note', 'nursing_annotation'] : nursingTypesForReview;
    for (const recordType of types) {
      const store = storage(
        emptySeed({ ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }] }),
      );
      attachClinicalStore(store);
      assert.equal(
        (await handler(request(nursingRequest(action, { record_type: recordType })))).status,
        200,
        recordType,
      );
      assert.equal(store.state.ClinicalRecord[0].record_type, recordType);
    }
  });
  test(`${action}: grant resolution uses bounded queries and accepts a second matching grant`, async () => {
    const store = storage(
      emptySeed({
        ClinicalAccessGrant: [
          physicianGrant,
          { ...physicianGrant, id: 'grant-nurse', clinical_role: 'nurse' },
        ],
      }),
    );
    attachClinicalStore(store);
    assert.equal(
      (await handler(request(nursingRequest(action, { record_type: grantProbeType(action) }))))
        .status,
      200,
    );
    const queries = store.reads.filter((r) => r.name === 'ClinicalAccessGrant');
    assert.equal(queries.length, 1);
    assert.equal(queries[0].limit, 101);
    assert.deepEqual(queries[0].query, {
      user_id: user.id,
      organization_id: org,
      unit_id: unitId,
      status: 'active',
    });
  });
  test(`${action}: simulation cannot write even when the authenticated actor has a nursing grant`, async () => {
    const store = storage(
      emptySeed({ ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }] }),
    );
    attachClinicalStore(store, { ...user, role: 'admin' });
    await assertClinicalDenied(
      await handler(request(nursingRequest(action, { preview: true }))),
      store,
    );
  });
  test(`${action}: inactive unit and missing ordinary-user organization fail closed`, async () => {
    for (const mode of ['inactive-unit', 'missing-organization']) {
      const store = storage(
        emptySeed({
          ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }],
          Unit: [
            {
              id: unitId,
              organization_id: org,
              status: mode === 'inactive-unit' ? 'inactive' : 'active',
            },
          ],
        }),
      );
      attachClinicalStore(store, {
        ...user,
        role: mode === 'missing-organization' ? 'user' : 'admin',
        organization_id: mode === 'missing-organization' ? '' : org,
      });
      await assertClinicalDenied(await handler(request(nursingRequest(action))), store);
    }
  });
  test(`${action}: addendum of an addendum retains the original nursing restriction`, async () => {
    const store = storage(
      emptySeed({
        ClinicalRecord: [
          signedNursingOriginal,
          {
            ...signedNursingOriginal,
            id: 'addendum-review',
            record_type: 'addendum',
            status: 'amended',
            amends_record_id: signedNursingOriginal.id,
          },
        ],
      }),
    );
    attachClinicalStore(store);
    await assertClinicalDenied(
      await handler(
        request(
          nursingRequest(action, { record_type: 'addendum', amends_record_id: 'addendum-review' }),
        ),
      ),
      store,
    );
  });
  test(`${action}: replacing a draft addendum target cannot erase its nursing origin`, async () => {
    const store = storage(
      emptySeed({
        ClinicalRecord: [
          signedNursingOriginal,
          { ...signedNursingOriginal, id: 'medical-original', record_type: 'medical_note' },
          {
            ...signedNursingOriginal,
            id: 'draft-addon',
            status: 'draft',
            author_user_id: user.id,
            record_type: 'addendum',
            amends_record_id: signedNursingOriginal.id,
          },
        ],
      }),
    );
    attachClinicalStore(store);
    await assertClinicalDenied(
      await handler(
        request(
          nursingRequest(action, {
            draft_id: 'draft-addon',
            record_type: 'addendum',
            amends_record_id: 'medical-original',
          }),
        ),
      ),
      store,
    );
  });
  test(`${action}: wrong-scope and unsigned addendum references never create a record`, async () => {
    for (const patch of [
      { organization_id: 'other' },
      { unit_id: 'other' },
      { patient_id: 'other' },
      { visit_id: 'other' },
      { status: 'draft' },
      { status: 'entered_in_error' },
    ]) {
      const store = storage(
        emptySeed({
          ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }],
          ClinicalRecord: [{ ...signedNursingOriginal, ...patch }],
        }),
      );
      attachClinicalStore(store);
      const response = await handler(
        request(
          nursingRequest(action, {
            record_type: 'addendum',
            amends_record_id: signedNursingOriginal.id,
          }),
        ),
      );
      assert.equal(response.status, 409);
      assert.equal(store.writes.length, 0);
    }
  });
  test(`${action}: an authorized addendum preserves the original and stays in its episode`, async () => {
    const store = storage(
      emptySeed({
        ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }],
        ClinicalRecord: [signedNursingOriginal],
      }),
    );
    attachClinicalStore(store);
    const response = await handler(
      request(
        nursingRequest(action, {
          record_type: 'addendum',
          amends_record_id: signedNursingOriginal.id,
        }),
      ),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    const row = body.record || body.draft;
    assert.equal(row.amends_record_id, signedNursingOriginal.id);
    assert.deepEqual(
      store.state.ClinicalRecord.find((r) => r.id === signedNursingOriginal.id),
      signedNursingOriginal,
    );
  });
  test(`${action}: cyclic and overlong addendum chains stop at the read budget`, async () => {
    for (const mode of ['cycle', 'overlong']) {
      const originals = Array.from({ length: mode === 'cycle' ? 1 : 9 }, (_, i) => ({
        ...signedNursingOriginal,
        id: 'chain-' + i,
        record_type: 'addendum',
        amends_record_id: mode === 'cycle' ? 'chain-0' : i < 8 ? 'chain-' + (i + 1) : '',
      }));
      const store = storage(
        emptySeed({
          ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }],
          ClinicalRecord: originals,
        }),
      );
      attachClinicalStore(store);
      const response = await handler(
        request(nursingRequest(action, { record_type: 'addendum', amends_record_id: 'chain-0' })),
      );
      assert.equal(response.status, 409);
      assert.equal(store.writes.length, 0);
      const ancestryReads = store.reads.filter((r) => r.name === 'ClinicalRecord' && r.query.id);
      assert.ok(ancestryReads.length <= 8);
      assert.ok(ancestryReads.every((r) => r.limit === 2));
    }
  });
}

test('a saved nursing draft does not preserve authorization after its grant is revoked', async () => {
  const store = storage(
    emptySeed({ ClinicalAccessGrant: [{ ...physicianGrant, clinical_role: 'nurse' }] }),
  );
  attachClinicalStore(store);
  const saved = await handler(request(nursingRequest('save_draft')));
  assert.equal(saved.status, 200);
  const draft = (await saved.json()).draft;
  store.state.ClinicalAccessGrant[0].status = 'revoked';
  const priorWrites = store.writes.length;
  const response = await handler(
    request(nursingRequest('sign_record', { draft_id: draft.id, record_type: undefined })),
  );
  assert.equal(response.status, 403);
  assert.equal(store.writes.length, priorWrites);
  assert.equal(store.state.ClinicalRecord[0].status, 'draft');
  assert.equal(store.state.ActionSignature.length, 0);
});
