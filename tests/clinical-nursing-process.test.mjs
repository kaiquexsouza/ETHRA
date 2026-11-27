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

// --- Processo de Enfermagem (COFEN 736/2024): nurse-only stages and linked stages ---

const { isNurse, isNursingTeam, nursingProcessSummary } = await import(
  '../base44/functions/clinicalGateway/nursingProcess.ts'
);

const org = 'org-a';
const unitId = 'unit-a';
const user = {
  id: 'user-nurse',
  access_profile_id: 'home-profile',
  role: 'user',
  status: 'active',
  organization_id: org,
  department_id: 'dep-a',
  full_name: 'TEST ONLY Enfermeira',
  email: 'nurse@test.invalid',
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
const seed = ({ cbo = '223505', council = 'COREN', engagement = true } = {}) => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    {
      id: 'home-profile',
      organization_id: org,
      status: 'active',
      permissions: ['screen.clinical'],
    },
  ],
  UserUnit: [
    { id: 'm-1', organization_id: org, unit_id: unitId, user_id: user.id, status: 'active' },
  ],
  Unit: [{ id: unitId, organization_id: org, status: 'active' }],
  Patient: [patient],
  ClinicalVisit: [visit],
  ClinicalRecord: [],
  ClinicalAccessGrant: [
    {
      id: 'grant-nurse',
      organization_id: org,
      unit_id: unitId,
      user_id: user.id,
      clinical_role: 'nurse',
      access_scope: 'unit',
      status: 'active',
    },
  ],
  ClinicalAccessLog: [],
  BreakGlassAccess: [],
  HealthProfessional: [
    {
      id: 'prof-1',
      organization_id: org,
      user_id: user.id,
      full_name: user.full_name,
      council,
      council_number: 'TEST-1',
      council_uf: 'SP',
      status: 'active',
    },
  ],
  ProfessionalEngagement: engagement
    ? [
        {
          id: 'eng-1',
          organization_id: org,
          unit_id: unitId,
          professional_id: 'prof-1',
          supplier_id: 'sup-1',
          specialty_id: 'spec-1',
          cbo,
          starts_on: '2020-01-01',
          status: 'active',
          roles: ['executor'],
        },
      ]
    : [],
  Supplier: [{ id: 'sup-1', organization_id: org, status: 'active', legal_name: 'TEST ONLY' }],
  Contract: [],
  BillingSpecialty: [
    { id: 'spec-1', organization_id: org, name: 'TEST ONLY Enfermagem', status: 'active' },
  ],
  ActionSignature: [],
  AuditLedgerEvent: [],
  RegulationRequest: [],
});
const attach = (store) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
};
const CONTENT = {
  nursing_assessment: { assessment: 'TEST ONLY sinais vitais e exame físico' },
  nursing_diagnosis: { diagnosis: 'TEST ONLY risco de queda', terminology_system: 'CIPE' },
  nursing_plan: { goals: 'TEST ONLY sem quedas', interventions: 'TEST ONLY grades elevadas' },
  nursing_implementation: { implementation: 'TEST ONLY grades elevadas às 10h' },
  nursing_evolution: { outcomes: 'TEST ONLY sem quedas no plantão' },
  nursing_annotation: { text: 'TEST ONLY paciente dormindo' },
};
const sign = async (recordType, content = {}) => {
  const response = await handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: recordType,
      content: { ...CONTENT[recordType], ...content },
    }),
  );
  return { status: response.status, body: await response.json() };
};
// Technician engagement switched in place, as a second professional signing in the same visit.
const asTechnician = (store) => {
  store.state.ProfessionalEngagement[0].cbo = '322205';
};
const asNurse = (store) => {
  store.state.ProfessionalEngagement[0].cbo = '223505';
};

test('professional category: nurse is COREN + CBO 2235; team adds technicians and auxiliaries', () => {
  assert.equal(isNurse({ council: 'COREN', cbo: '223505' }), true);
  assert.equal(isNurse({ council: 'coren', cbo: '223505' }), true);
  assert.equal(isNurse({ council: 'COREN', cbo: '322205' }), false);
  assert.equal(isNurse({ council: 'CRM', cbo: '223505' }), false);
  assert.equal(isNurse(null), false);
  assert.equal(isNursingTeam({ council: 'COREN', cbo: '322205' }), true);
  assert.equal(isNursingTeam({ council: 'CRM', cbo: '225125' }), false);
});

test('nurse-only stages: technicians and signers without a nurse engagement are refused', async () => {
  const store = storage(seed({ cbo: '322205' }));
  attach(store);
  const diagnosis = await sign('nursing_assessment');
  assert.equal(diagnosis.status, 409);
  assert.match(diagnosis.body.error, /privativa do Enfermeiro/);
  assert.equal((await sign('nursing_annotation')).status, 200, 'technician records annotations');

  const none = storage(seed({ engagement: false }));
  attach(none);
  const noContext = await sign('nursing_assessment');
  assert.equal(noContext.status, 409);
  assert.match(noContext.body.error, /COREN e CBO de Enfermeiro/);

  const physician = storage(seed({ council: 'CRM', cbo: '225125' }));
  attach(physician);
  const wrongCouncil = await sign('nursing_annotation');
  assert.equal(wrongCouncil.status, 409, 'nursing records need a nursing engagement');
});

test('linked stages: each one rests on the signed previous stage of the same visit', async () => {
  const store = storage(seed());
  attach(store);
  const early = await sign('nursing_diagnosis');
  assert.equal(early.status, 409);
  assert.match(early.body.error, /exige Avaliação de Enfermagem assinado/);
  assert.equal((await sign('nursing_plan')).status, 409);

  const assessment = await sign('nursing_assessment');
  assert.equal(assessment.status, 200);
  const diagnosis = await sign('nursing_diagnosis');
  assert.equal(diagnosis.status, 200);
  assert.equal(diagnosis.body.record.content.based_on_record_id, assessment.body.record.id);
  assert.equal(diagnosis.body.record.content.based_on_record_type, 'nursing_assessment');

  const wrongBase = await sign('nursing_plan', { based_on_record_id: assessment.body.record.id });
  assert.equal(wrongBase.status, 409, 'a plan rests on a diagnosis, not on the assessment');
  const plan = await sign('nursing_plan');
  assert.equal(plan.body.record.content.based_on_record_id, diagnosis.body.record.id);

  asTechnician(store);
  const implementation = await sign('nursing_implementation');
  assert.equal(implementation.status, 200, 'the team implements the prescription');
  assert.equal(implementation.body.record.content.based_on_record_id, plan.body.record.id);
  assert.equal((await sign('nursing_evolution')).status, 409, 'evolution is nurse-only');

  asNurse(store);
  const evolution = await sign('nursing_evolution');
  assert.equal(evolution.status, 200);
  assert.equal(evolution.body.record.content.based_on_record_id, plan.body.record.id);

  // The link is part of what was signed.
  const signature = store.state.ActionSignature.find(
    (row) => row.entity_id === evolution.body.record.id,
  );
  assert.ok(signature);
});

test('nursing process summary: stages done, next stage and evolution due every 24 h', async () => {
  const at = (h) => new Date(Date.parse('2026-11-14T12:00:00.000Z') + h * 3600000).toISOString();
  const rec = (id, type, h, extra = {}) => ({
    id,
    visit_id: 'v',
    record_type: type,
    status: 'signed',
    signed_at: at(h),
    author_name: 'TEST ONLY',
    ...extra,
  });
  const empty = nursingProcessSummary([], at(0));
  assert.equal(empty.started, false);
  assert.equal(empty.next_stage, 'nursing_assessment');

  const partial = nursingProcessSummary(
    [
      rec('a', 'nursing_assessment', 0),
      rec('d', 'nursing_diagnosis', 1),
      rec('x', 'nursing_diagnosis', 2, { status: 'entered_in_error' }),
    ],
    at(3),
  );
  assert.equal(partial.next_stage, 'nursing_plan');
  assert.equal(partial.stages.find((s) => s.type === 'nursing_diagnosis').count, 1);
  assert.equal(partial.evolution_due_at, '');

  const records = [
    rec('a', 'nursing_assessment', 0),
    rec('d', 'nursing_diagnosis', 1),
    rec('p', 'nursing_plan', 2),
  ];
  assert.equal(nursingProcessSummary(records, at(20)).evolution_due_at, at(26));
  assert.equal(nursingProcessSummary(records, at(20)).evolution_overdue, false);
  assert.equal(nursingProcessSummary(records, at(27)).evolution_overdue, true);
  const evolved = nursingProcessSummary(
    [...records, rec('i', 'nursing_implementation', 3), rec('e', 'nursing_evolution', 25)],
    at(27),
  );
  assert.equal(evolved.complete, true);
  assert.equal(evolved.evolution_due_at, at(49));
  assert.equal(evolved.evolution_overdue, false);
});

test('patient summary returns the nursing process of the current visit', async () => {
  const store = storage(seed());
  attach(store);
  await sign('nursing_assessment');
  const response = await handler(
    request({ action: 'patient_summary', patientId: patient.id, visitId: visit.id }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.nursing_process.started, true);
  assert.equal(body.nursing_process.next_stage, 'nursing_diagnosis');
  assert.equal(body.nursing_process.stages[0].done, true);
});
