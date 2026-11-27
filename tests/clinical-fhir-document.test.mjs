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

// --- FHIR R4 document of one encounter (SES-GO Core 1.1.0 where the data meets it) ---

const { createHash } = await import('node:crypto');
const { buildFhirDocument, validateFhirDocument, SES_GO } = await import(
  '../base44/functions/clinicalGateway/fhirDocument.ts'
);

let seq = 0;
const fixedUuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const fhirPatient = {
  id: 'pat-1',
  full_name: 'TEST ONLY Paciente',
  birth_date: '1980-05-15',
  sex: 'female',
  cns: '700 0000 0000 0001',
  cpf: '000.000.000-00',
  medical_record_number: 'PR-1',
};
const fhirUnit = { id: 'unit-1', code: 'U1', name: 'TEST ONLY Hospital', cnes: '0000000' };
const fhirVisit = {
  id: 'visit-1',
  visit_number: 'ATD-1',
  visit_type: 'outpatient',
  status: 'in_progress',
  started_at: '2026-11-14T10:00:00.000Z',
};
const snapshot = {
  professional_name: 'TEST ONLY Enfermeira',
  council: 'COREN',
  council_number: '123',
  council_uf: 'SP',
  cns: '700000000000002',
};
const fhirRecords = [
  {
    id: 'rec-1',
    visit_id: 'visit-1',
    record_type: 'nursing_assessment',
    status: 'amended',
    signed_at: '2026-11-14T10:10:00.000Z',
    author_user_id: 'u-1',
    professional_id: 'prof-1',
    professional_snapshot: snapshot,
    payload_hash: 'a'.repeat(64),
    content: { assessment: 'TEST ONLY <script>alert(1)</script> & sinais', source: 'x' },
  },
  {
    id: 'rec-2',
    visit_id: 'visit-1',
    record_type: 'addendum',
    status: 'signed',
    amends_record_id: 'rec-1',
    signed_at: '2026-11-14T11:00:00.000Z',
    author_user_id: 'u-1',
    professional_id: 'prof-1',
    professional_snapshot: snapshot,
    content: { text: 'TEST ONLY complemento' },
  },
  {
    id: 'rec-3',
    visit_id: 'visit-1',
    record_type: 'medical_note',
    status: 'entered_in_error',
    signed_at: '2026-11-14T12:00:00.000Z',
    author_user_id: 'u-2',
    content: { text: 'TEST ONLY lançado em erro' },
  },
  { id: 'draft', visit_id: 'visit-1', record_type: 'medical_note', status: 'draft', content: {} },
  { id: 'other', visit_id: 'visit-2', record_type: 'medical_note', status: 'signed', content: {} },
];
const buildDoc = (extra = {}) =>
  buildFhirDocument({
    patient: fhirPatient,
    unit: fhirUnit,
    visit: fhirVisit,
    records: fhirRecords,
    signatures: [],
    generatedAt: '2026-11-14T13:00:00.000Z',
    uuid: fixedUuid,
    ...extra,
  });
const resources = (bundle, type) =>
  bundle.entry.map((e) => e.resource).filter((r) => r.resourceType === type);

test('FHIR document: valid R4 document Bundle with SES-GO identifiers and profiles', async () => {
  const { bundle, profiles, warnings } = await buildDoc();
  const result = validateFhirDocument(bundle);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(bundle.type, 'document');
  assert.equal(bundle.entry[0].resource.resourceType, 'Composition');
  assert.deepEqual(warnings, []);
  assert.ok(profiles.includes(SES_GO.patient) && profiles.includes(SES_GO.organization));

  const [patientResource] = resources(bundle, 'Patient');
  assert.deepEqual(patientResource.identifier, [
    { system: 'https://fhir.saude.go.gov.br/sid/cpf', value: '00000000000' },
    { system: 'https://fhir.saude.go.gov.br/sid/cns', value: '700000000000001' },
  ]);
  assert.deepEqual(patientResource.meta.profile, [SES_GO.patient]);
  assert.equal(resources(bundle, 'Organization')[0].identifier[0].system, SES_GO.cnes);
  assert.equal(resources(bundle, 'Encounter')[0].class.code, 'AMB');
  assert.equal(resources(bundle, 'Practitioner').length, 2, 'one per author');
});

test('FHIR document: official records only, SHA-1 attachment hash, addendum and inactivation', async () => {
  const { bundle } = await buildDoc();
  const docs = resources(bundle, 'DocumentReference');
  assert.equal(docs.length, 3, 'drafts and other encounters are left out');
  for (const doc of docs) {
    const { data, hash } = doc.content[0].attachment;
    const bytes = Buffer.from(data, 'base64');
    assert.equal(hash, createHash('sha1').update(bytes).digest('base64'));
  }
  const text = Buffer.from(docs[0].content[0].attachment.data, 'base64').toString('utf8');
  assert.match(text, /Avaliação: TEST ONLY <script>/);
  assert.doesNotMatch(text, /source/, 'internal bookkeeping is not clinical content');
  assert.equal(docs[0].docStatus, 'amended');
  assert.equal(docs[0].identifier[1].value, 'a'.repeat(64), 'ETHRA SHA-256 travels along');
  assert.equal(docs[1].relatesTo[0].code, 'appends');
  assert.equal(
    docs[1].relatesTo[0].target.reference,
    bundle.entry.find((e) => e.resource.id === docs[0].id).fullUrl,
  );
  assert.equal(docs[2].status, 'entered-in-error');
  assert.equal(resources(bundle, 'Provenance').length, 3);
  const composition = bundle.entry[0].resource;
  assert.equal(composition.section.length, 3);
  assert.match(composition.section[0].text.div, /&lt;script&gt;/, 'narrative is escaped');
  assert.doesNotMatch(composition.section[0].text.div, /<script>/);
});

test('FHIR document: without CPF the SES-GO patient profile is not claimed, still valid R4', async () => {
  const { bundle, profiles, warnings } = await buildDoc({
    patient: { ...fhirPatient, cpf: '' },
    unit: { ...fhirUnit, cnes: '' },
  });
  assert.equal(validateFhirDocument(bundle).valid, true);
  assert.ok(!profiles.includes(SES_GO.patient));
  assert.ok(!profiles.includes(SES_GO.organization));
  assert.equal(warnings.length, 2);
  assert.equal(resources(bundle, 'Patient')[0].meta, undefined);
});

test('FHIR validator rejects what a receiver would reject', async () => {
  const broken = async (mutate) => {
    const { bundle } = await buildDoc();
    mutate(bundle);
    return validateFhirDocument(bundle);
  };
  const cases = [
    [(b) => (b.ethra = {}), /elemento desconhecido "ethra"/],
    [(b) => (b.entry[1].fullUrl = 'urn:uuid:Patient-1'), /UUID válido/],
    [(b) => (resources(b, 'Encounter')[0].status = 'open'), /fora do conjunto/],
    [(b) => (resources(b, 'Encounter')[0].subject.reference = 'Patient/x'), /não resolvida/],
    [(b) => delete resources(b, 'Encounter')[0].class, /Encounter.class/],
    [(b) => b.entry.reverse(), /deve ser Composition/],
    [(b) => resources(b, 'Patient')[0].identifier.pop(), /exatamente CPF e CNS/],
    [(b) => (resources(b, 'DocumentReference')[0].content[0].attachment.hash = 'abc'), /SHA-1/],
    [(b) => (b.timestamp = '14/11/2026'), /Bundle.timestamp/],
    [(b) => (resources(b, 'Provenance')[0].recorded = ''), /recorded/],
  ];
  for (const [mutate, expected] of cases) {
    const result = await broken(mutate);
    assert.equal(result.valid, false, String(expected));
    assert.match(result.errors.join('\n'), expected);
  }
});

test('export_fhir: authorized read, validated document, export logged and audited', async () => {
  const signed = {
    id: 'rec-signed',
    organization_id: org,
    unit_id: unitId,
    patient_id: patient.id,
    visit_id: visit.id,
    record_type: 'medical_note',
    status: 'signed',
    signed_at: '2026-11-14T10:00:00.000Z',
    author_user_id: user.id,
    content: { text: 'TEST ONLY evolução' },
  };
  const store = storage(emptySeed({ ClinicalRecord: [signed] }));
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    request({ action: 'export_fhir', patientId: patient.id, visitId: visit.id }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(validateFhirDocument(body.bundle).valid, true);
  assert.equal(body.manifest.transmitted, false);
  assert.equal(resources(body.bundle, 'DocumentReference').length, 1);
  assert.ok(store.state.ClinicalAccessLog.some((row) => row.access_type === 'export'));
  assert.ok(
    store.state.AuditLedgerEvent.some((e) => e.event_type === 'clinical_fhir_document_exported'),
  );

  const denied = storage(emptySeed({ ClinicalRecord: [signed], ClinicalAccessGrant: [] }));
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: denied.db },
  };
  const refused = await handler(
    request({ action: 'export_fhir', patientId: patient.id, visitId: visit.id }),
  );
  assert.notEqual(refused.status, 200, 'no clinical grant, no document');
});
