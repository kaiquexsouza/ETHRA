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
// --- Integrity verification and retroactive records (paperless readiness gates) ---

const asClinician = (store) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
};
const sign = (extra = {}) =>
  handler(
    request({
      action: 'sign_record',
      patientId: patient.id,
      visitId: visit.id,
      record_type: 'medical_note',
      content: { text: 'TEST ONLY evolution text for integrity checks' },
      ...extra,
    }),
  );
const verify = (extra = {}) =>
  handler(
    request({
      action: 'verify_record_integrity',
      patientId: patient.id,
      visitId: visit.id,
      purpose: 'TEST ONLY integrity',
      ...extra,
    }),
  );

test('signed record verifies intact: content, signature and ledger link', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  assert.equal((await sign()).status, 200);
  assert.equal((await sign({ content: { text: 'TEST ONLY second record text' } })).status, 200);
  const response = await verify();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.equal(body.intact, 2);
  for (const row of body.results) {
    assert.equal(row.status, 'intact');
    assert.deepEqual(
      row.checks.map((check) => [check.id, check.ok]),
      [
        ['content', true],
        ['signature', true],
        ['ledger', true],
      ],
    );
    assert.equal(row.qualified_signature, false);
  }
  // The second ledger event is chained to the first one.
  assert.equal(
    store.state.AuditLedgerEvent[1].previous_hash,
    store.state.AuditLedgerEvent[0].event_hash,
  );
  assert.ok(
    store.state.ClinicalAccessLog.some((row) => row.purpose === 'Verificação de integridade'),
  );
});

test('content changed after signature is reported as divergent', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  store.state.ClinicalRecord.find((row) => row.id === signed.id).content.text = 'TAMPERED';
  const body = await (await verify({ recordIds: [signed.id] })).json();
  assert.equal(body.divergent, 1);
  const checks = Object.fromEntries(body.results[0].checks.map((c) => [c.id, c.ok]));
  assert.deepEqual(checks, { content: false, signature: true, ledger: true });
});

test('altered or unlinked audit ledger event breaks the verification', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  await sign();
  const second = (await (await sign({ content: { text: 'TEST ONLY other text' } })).json()).record;
  store.state.AuditLedgerEvent[0].event_hash = 'f'.repeat(64); // predecessor rewritten
  let row = (await (await verify({ recordIds: [second.id] })).json()).results[0];
  assert.equal(row.checks.find((c) => c.id === 'ledger').ok, false);
  assert.match(row.checks.find((c) => c.id === 'ledger').detail, /rompido/);

  const store2 = storage(emptySeed());
  asClinician(store2);
  const only = (await (await sign()).json()).record;
  store2.state.AuditLedgerEvent[0].summary = 'TAMPERED';
  row = (await (await verify({ recordIds: [only.id] })).json()).results[0];
  assert.equal(row.status, 'divergent');
  assert.match(row.checks.find((c) => c.id === 'ledger').detail, /alterado/);
});

test('retroactive record keeps the real event time, requires justification and stays verifiable', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const past = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const future = new Date(Date.now() + 3600 * 1000).toISOString();

  const noReason = await sign({ event_occurred_at: past });
  assert.equal(noReason.status, 400);
  assert.match((await noReason.json()).error, /justificativa/);
  const shortReason = await sign({ event_occurred_at: past, retroactive_reason: 'curta' });
  assert.equal(shortReason.status, 400);
  const inFuture = await sign({
    event_occurred_at: future,
    retroactive_reason: 'TEST ONLY lançamento posterior ao atendimento',
  });
  assert.equal(inFuture.status, 400);
  assert.match((await inFuture.json()).error, /futuro/);
  assert.equal(
    (await sign({ event_occurred_at: 'not-a-date', retroactive_reason: 'x'.repeat(12) })).status,
    400,
  );
  assert.equal(store.state.ClinicalRecord.length, 0, 'rejected attempts persist nothing');

  const ok = await sign({
    event_occurred_at: past,
    retroactive_reason: 'TEST ONLY registro feito após o plantão',
  });
  assert.equal(ok.status, 200);
  const record = (await ok.json()).record;
  assert.equal(record.is_retroactive, true);
  assert.equal(record.event_occurred_at, past);
  assert.notEqual(record.recorded_at, past, 'real registration time is preserved separately');
  assert.ok(Date.parse(record.recorded_at) > Date.parse(past));
  assert.equal(record.retroactive_reason, 'TEST ONLY registro feito após o plantão');
  const signature = store.state.ActionSignature.find((row) => row.id === record.signature_id);
  assert.equal(signature.snapshot.data.is_retroactive, true);
  assert.equal(signature.snapshot.data.event_occurred_at, past);
  const body = await (await verify({ recordIds: [record.id] })).json();
  assert.equal(body.results[0].status, 'intact');
  // Changing the declared event time afterwards is detected.
  store.state.ClinicalRecord[0].event_occurred_at = new Date(Date.now() - 86400000).toISOString();
  const after = await (await verify({ recordIds: [record.id] })).json();
  assert.equal(after.results[0].checks.find((c) => c.id === 'content').ok, false);
});

test('integrity verification follows clinical read authorization', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  await sign();
  store.state.ClinicalAccessGrant = [];
  const response = await verify();
  assert.notEqual(response.status, 200);
});

test('a discarded concurrent attempt beside the real event does not affect verification', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  await sign();
  const second = (await (await sign({ content: { text: 'TEST ONLY concurrent text' } })).json())
    .record;
  const first = store.state.AuditLedgerEvent.find((row) => row.sequence === 1);
  // A void sibling at position 1 (lost race) with another hash, and a void copy of the record.
  store.state.AuditLedgerEvent.push(
    { ...first, id: 'void-sibling', event_hash: 'e'.repeat(64), chain_status: 'void' },
    {
      ...store.state.AuditLedgerEvent.find((row) => row.entity_id === second.id),
      id: 'void-copy',
      event_hash: 'd'.repeat(64),
      chain_status: 'void',
    },
  );
  const row = (await (await verify({ recordIds: [second.id] })).json()).results[0];
  assert.equal(row.status, 'intact');
  assert.ok(store.state.AuditLedgerEvent.every((ev) => ev.chain_status));
});

const markError = (recordId, reason = 'TEST ONLY lançado no paciente errado') =>
  handler(
    request({
      action: 'mark_record_error',
      patientId: patient.id,
      visitId: visit.id,
      recordId,
      reason,
    }),
  );
const checkOf = (row, id) => row.checks.find((check) => check.id === id);

test('signed inactivation is verified: status, reason and time come from a signed act', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  assert.equal((await markError(signed.id)).status, 200);
  const row = (await (await verify({ recordIds: [signed.id] })).json()).results[0];
  assert.equal(row.status, 'intact');
  assert.equal(checkOf(row, 'inactivation').ok, true);
  assert.match(checkOf(row, 'inactivation').detail, /Inativado por/);
  assert.equal(checkOf(row, 'content').ok, true, 'original content stays verifiable');
});

test('hiding a record by flipping its status without a signed inactivation is detected', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  Object.assign(
    store.state.ClinicalRecord.find((r) => r.id === signed.id),
    {
      status: 'entered_in_error',
      entered_in_error_reason: 'forged',
      entered_in_error_at: new Date().toISOString(),
    },
  );
  const row = (await (await verify({ recordIds: [signed.id] })).json()).results[0];
  assert.equal(row.status, 'divergent');
  assert.match(checkOf(row, 'inactivation').detail, /sem assinatura de inativação/);
});

test('silently reverting a signed inactivation is detected', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  await markError(signed.id);
  Object.assign(
    store.state.ClinicalRecord.find((r) => r.id === signed.id),
    { status: 'signed', entered_in_error_reason: '', entered_in_error_at: '' },
  );
  const row = (await (await verify({ recordIds: [signed.id] })).json()).results[0];
  assert.equal(row.status, 'divergent');
  assert.match(checkOf(row, 'inactivation').detail, /revertida/);
});

test('changing the inactivation reason afterwards is detected', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  await markError(signed.id);
  store.state.ClinicalRecord.find((r) => r.id === signed.id).entered_in_error_reason =
    'TEST ONLY motivo reescrito depois';
  const row = (await (await verify({ recordIds: [signed.id] })).json()).results[0];
  assert.equal(checkOf(row, 'inactivation').ok, false);
  assert.match(checkOf(row, 'inactivation').detail, /Motivo, data ou vínculo/);
});

test('an addendum is verified against the original recorded in its signature', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const original = (await (await sign()).json()).record;
  const other = (await (await sign({ content: { text: 'TEST ONLY unrelated note' } })).json())
    .record;
  const addendumResponse = await sign({
    amends_record_id: original.id,
    content: { text: 'TEST ONLY addendum correcting the evolution' },
  });
  assert.equal(addendumResponse.status, 200);
  const addendum = (await addendumResponse.json()).record;
  let row = (await (await verify({ recordIds: [addendum.id] })).json()).results[0];
  assert.equal(row.status, 'intact');
  assert.equal(checkOf(row, 'amendment').ok, true);

  // Re-pointing the addendum to another record after signing is detected.
  store.state.ClinicalRecord.find((r) => r.id === addendum.id).amends_record_id = other.id;
  row = (await (await verify({ recordIds: [addendum.id] })).json()).results[0];
  assert.equal(checkOf(row, 'amendment').ok, false);
  assert.match(checkOf(row, 'amendment').detail, /difere do que foi assinado/);

  // An original that disappeared from the patient's record is detected.
  store.state.ClinicalRecord.find((r) => r.id === addendum.id).amends_record_id = original.id;
  store.state.ClinicalRecord = store.state.ClinicalRecord.filter((r) => r.id !== original.id);
  row = (await (await verify({ recordIds: [addendum.id] })).json()).results[0];
  assert.equal(checkOf(row, 'amendment').ok, false);
  assert.match(checkOf(row, 'amendment').detail, /não está no prontuário/);
});

// --- Signature with a certificate (provider-agnostic; simulated provider in demo mode) ---

const certify = (recordId, provider = 'simulated') =>
  handler(
    request({
      action: 'qualified_sign_record',
      patientId: patient.id,
      visitId: visit.id,
      recordId,
      provider,
    }),
  );
const withDemoMode = async (fn) => {
  const previous = process.env.ETHRA_DEMO_MODE;
  process.env.ETHRA_DEMO_MODE = '1';
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.ETHRA_DEMO_MODE;
    else process.env.ETHRA_DEMO_MODE = previous;
  }
};

test('signature providers: simulated only in demo mode, ICP-Brasil cloud not configured', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const list = async () =>
    (await (await handler(request({ action: 'signature_providers' }))).json()).providers;
  const off = await list();
  assert.equal(off.find((p) => p.id === 'simulated').available, false);
  const on = await withDemoMode(list);
  assert.equal(on.find((p) => p.id === 'simulated').available, true);
  assert.equal(on.find((p) => p.id === 'simulated').assurance, 'simulated');
  assert.equal(on.find((p) => p.id === 'icp_cloud').available, false);
  assert.match(on.find((p) => p.id === 'icp_cloud').unavailable_reason, /contratado/);
});

test('author certifies a signed record: verifiable signature over the payload hash, never paperless', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  await withDemoMode(async () => {
    const response = await certify(signed.id);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.paperless_eligible, false);
    assert.equal(body.signature.assurance_level, 'simulated');
    assert.equal(body.signature.paperless_eligible, false);
    assert.match(body.signature.certificate_issuer, /SIMULADA/);
    assert.equal(body.signature.snapshot.data.payload_hash, signed.payload_hash);
    // Second request returns the same signature.
    const again = await (await certify(signed.id)).json();
    assert.equal(again.idempotent, true);
    assert.equal(again.signature.id, body.signature.id);
  });
  assert.equal(
    store.state.ActionSignature.filter((r) => r.action_type === 'clinical_record_qualified_signed')
      .length,
    1,
  );
  assert.ok(
    store.state.AuditLedgerEvent.some(
      (ev) => ev.event_type === 'clinical_record_qualified_signed' && ev.chain_status === 'valid',
    ),
  );
  const row = (await (await verify({ recordIds: [signed.id] })).json()).results[0];
  assert.equal(row.status, 'intact');
  const check = row.checks.find((c) => c.id === 'certificate');
  assert.equal(check.ok, true);
  assert.match(check.detail, /simulado, sem validade jurídica/);
  assert.equal(row.certificate.assurance, 'simulated');
  assert.equal(row.qualified_signature, false, 'a simulated certificate is never qualified');
});

test('certificate signing is refused outside demo mode, to non-authors and for unknown providers', async () => {
  const store = storage(
    emptySeed({
      ClinicalAccessGrant: [
        physicianGrant,
        { ...physicianGrant, id: 'grant-b', user_id: 'user-other' },
      ],
      UserUnit: [
        {
          id: 'test-clinical-membership',
          organization_id: org,
          unit_id: unitId,
          user_id: user.id,
          status: 'active',
        },
        {
          id: 'membership-other',
          organization_id: org,
          unit_id: unitId,
          user_id: 'user-other',
          status: 'active',
        },
      ],
    }),
  );
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  const outside = await certify(signed.id);
  assert.equal(outside.status, 409);
  assert.match((await outside.json()).error, /modo demonstração/);
  assert.equal((await withDemoMode(() => certify(signed.id, 'icp_cloud'))).status, 409);
  assert.equal((await withDemoMode(() => certify(signed.id, 'unknown'))).status, 400);
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => ({ ...user, id: 'user-other', full_name: 'TEST ONLY Other' }) },
    asServiceRole: { entities: store.db },
  };
  const other = await withDemoMode(() => certify(signed.id));
  assert.equal(other.status, 403);
  assert.equal(
    store.state.ActionSignature.filter((r) => r.action_type === 'clinical_record_qualified_signed')
      .length,
    0,
  );
});

test('altered content is never certified, and an altered certificate signature is detected', async () => {
  const store = storage(emptySeed());
  asClinician(store);
  const tampered = (await (await sign()).json()).record;
  store.state.ClinicalRecord.find((r) => r.id === tampered.id).content.text = 'TAMPERED';
  const refused = await withDemoMode(() => certify(tampered.id));
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).error, /verificação de integridade/);

  const good = (await (await sign({ content: { text: 'TEST ONLY clean text' } })).json()).record;
  await withDemoMode(() => certify(good.id));
  const certificate = store.state.ActionSignature.find(
    (r) => r.action_type === 'clinical_record_qualified_signed' && r.entity_id === good.id,
  );
  certificate.snapshot.data.signature_value = Buffer.from('forged').toString('base64');
  const row = (await (await verify({ recordIds: [good.id] })).json()).results[0];
  assert.equal(row.status, 'divergent');
  assert.equal(row.checks.find((c) => c.id === 'certificate').ok, false);
});

test('certificate signatures respect the ActionSignature schema enums', async () => {
  const { readFileSync } = await import('node:fs');
  const schema = JSON.parse(readFileSync('base44/entities/ActionSignature.jsonc', 'utf8'));
  const store = storage(emptySeed());
  asClinician(store);
  const signed = (await (await sign()).json()).record;
  await withDemoMode(() => certify(signed.id));
  for (const row of store.state.ActionSignature)
    for (const [field, definition] of Object.entries(schema.properties))
      if (definition.enum && row[field] !== undefined && row[field] !== '')
        assert.ok(definition.enum.includes(row[field]), `${field}=${row[field]}`);
});
