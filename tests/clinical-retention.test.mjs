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
  entryPoints: ['base44/functions/privacyGateway/entry.ts'],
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

// --- Clinical retention and legal hold (privacy officer, metadata only) ---

const org = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const officer = {
  id: 'user-dpo',
  role: 'user',
  status: 'active',
  organization_id: org,
  access_profile_id: 'profile-dpo',
  full_name: 'TEST ONLY Encarregado',
  email: 'dpo@test.invalid',
};
const reader = { ...officer, id: 'user-reader', access_profile_id: 'profile-reader' };
const record = (id, patientId, extra = {}) => ({
  id,
  organization_id: org,
  unit_id: 'unit-a',
  patient_id: patientId,
  visit_id: 'visit-' + patientId,
  status: 'signed',
  content: { text: 'TEST ONLY CLINICAL SECRET' },
  retention_until: '2046-11-14',
  legal_hold: false,
  ...extra,
});
const seed = () => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    { id: 'profile-dpo', status: 'active', permissions: ['screen.lgpd', 'privacy.manage'] },
    { id: 'profile-reader', status: 'active', permissions: ['screen.lgpd'] },
  ],
  Patient: [
    {
      id: 'pat-1',
      organization_id: org,
      unit_id: 'unit-a',
      medical_record_number: 'PR-001',
      full_name: 'TEST ONLY Um',
    },
    {
      id: 'pat-2',
      organization_id: org,
      unit_id: 'unit-a',
      medical_record_number: 'PR-002',
      full_name: 'TEST ONLY Dois',
    },
  ],
  ClinicalRecord: [
    record('rec-1', 'pat-1'),
    record('rec-2', 'pat-1', { status: 'entered_in_error' }),
    record('rec-3', 'pat-2', { retention_until: '2001-01-01' }),
    record('rec-4', 'pat-2', { status: 'draft', retention_until: '' }),
  ],
  DataRetentionPolicy: [
    {
      id: 'pol-1',
      organization_id: org,
      data_domain: 'clinical',
      status: 'active',
      retention_years: 20,
    },
  ],
  CommandExecution: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
});
const as = (store, who) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => who },
    asServiceRole: { entities: store.db },
  };
};
let command = 0;
const hold = (payload) =>
  handler(request({ action: 'set_clinical_legal_hold', commandId: 'cmd-' + ++command, payload }));
const overviewOf = async () =>
  (await handler(request({ action: 'clinical_retention_overview' }))).json();

test('retention overview: counts, due-for-review and policy, without clinical content', async () => {
  const store = storage(seed());
  as(store, reader);
  const response = await handler(request({ action: 'clinical_retention_overview' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total_records, 3, 'drafts are not official records');
  assert.deepEqual(body.by_status, { signed: 2, amended: 0, entered_in_error: 1 });
  assert.equal(body.due_for_disposal_review, 1);
  assert.equal(body.earliest_retention_until, '2001-01-01');
  assert.equal(body.on_legal_hold, 0);
  assert.equal(body.policy.minimum_retention_years, 20);
  assert.equal(body.policy.warning, '');
  assert.match(body.disposal, /não automatizado/);
  assert.doesNotMatch(JSON.stringify(body), /CLINICAL SECRET/);
});

test('legal hold: placed and released with justification, signed, outside disposal review', async () => {
  const store = storage(seed());
  as(store, officer);
  const short = await hold({ medical_record_number: 'PR-002', hold: true, reason: 'curta' });
  assert.notEqual(short.status, 200);
  const placed = await hold({
    medical_record_number: 'PR-002',
    hold: true,
    reason: 'TEST ONLY ação judicial em curso',
  });
  assert.equal(placed.status, 200);
  assert.equal((await placed.json()).changed, 1, 'only official records change');
  const rec3 = store.state.ClinicalRecord.find((r) => r.id === 'rec-3');
  assert.equal(rec3.legal_hold, true);
  assert.equal(rec3.legal_hold_reason, 'TEST ONLY ação judicial em curso');
  assert.equal(store.state.ClinicalRecord.find((r) => r.id === 'rec-4').legal_hold, false);
  const signature = store.state.ActionSignature.find(
    (r) => r.action_type === 'clinical_legal_hold_placed',
  );
  assert.deepEqual(signature.snapshot.data.record_ids, ['rec-3']);
  assert.ok(
    store.state.AuditLedgerEvent.some((e) => e.event_type === 'clinical_legal_hold_placed'),
  );

  let overview = await overviewOf();
  assert.equal(overview.on_legal_hold, 1);
  assert.equal(overview.due_for_disposal_review, 0, 'a held record never enters disposal review');
  assert.equal(overview.patients_on_hold[0].medical_record_number, 'PR-002');

  const released = await hold({
    patient_id: 'pat-2',
    hold: false,
    reason: 'TEST ONLY processo encerrado',
  });
  assert.equal(released.status, 200);
  assert.equal(store.state.ClinicalRecord.find((r) => r.id === 'rec-3').legal_hold, false);
  overview = await overviewOf();
  assert.equal(overview.due_for_disposal_review, 1);
  assert.ok(
    store.state.ActionSignature.some((r) => r.action_type === 'clinical_legal_hold_released'),
  );
});

test('legal hold requires privacy management and a uniquely identified patient', async () => {
  const store = storage(seed());
  as(store, reader);
  const denied = await hold({
    medical_record_number: 'PR-001',
    hold: true,
    reason: 'TEST ONLY sem permissão',
  });
  assert.equal(denied.status, 403);
  as(store, officer);
  const unknown = await hold({
    medical_record_number: 'PR-999',
    hold: true,
    reason: 'TEST ONLY inexistente',
  });
  assert.notEqual(unknown.status, 200);
  assert.ok(store.state.ClinicalRecord.every((r) => r.legal_hold === false));
});

test('missing clinical retention policy is flagged in the overview', async () => {
  const store = storage({ ...seed(), DataRetentionPolicy: [] });
  as(store, reader);
  const body = await overviewOf();
  assert.match(body.policy.warning, /Nenhuma política ativa/);
});

test('clinical records, signatures and ledger cannot be deleted or edited by users (RLS)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const entity of [
    'ClinicalRecord',
    'ActionSignature',
    'AuditLedgerEvent',
    'ClinicalAccessLog',
  ]) {
    const rls = JSON.parse(readFileSync('base44/entities/' + entity + '.jsonc', 'utf8')).rls;
    for (const operation of ['delete', 'update']) {
      // Deny pattern: the row id would have to equal the user id.
      assert.match(
        JSON.stringify(rls[operation]),
        /"id":"\{\{user\.id\}\}"/,
        entity + '.' + operation,
      );
    }
  }
});

test('retirement cleanup never deletes rows under legal hold', async () => {
  const { mayDelete } = await import(
    '../base44/functions/presentationCleanupGateway/retirementPolicy.ts'
  );
  assert.equal(mayDelete('ClinicalRecord', { id: 'x', legal_hold: true }), false);
  assert.equal(mayDelete('DataProtectionCase', { id: 'y', legal_hold: true }), false);
});

// --- Clinical access audit and break-glass review ---

const now = Date.now();
const iso = (hoursAgo) => new Date(now - hoursAgo * 3600000).toISOString();
const accessSeed = () => ({
  ...seed(),
  ClinicalAccessLog: [
    {
      id: 'log-1',
      organization_id: org,
      patient_id: 'pat-1',
      user_id: 'doc-1',
      user_name: 'TEST ONLY Médica',
      access_type: 'view_record',
      purpose: 'care_coordination',
      occurred_at: iso(5),
    },
    {
      id: 'log-2',
      organization_id: org,
      patient_id: 'pat-1',
      user_id: 'doc-1',
      user_name: 'TEST ONLY Médica',
      access_type: 'create_record',
      purpose: 'Registro assistencial',
      occurred_at: iso(4),
    },
    {
      id: 'log-3',
      organization_id: org,
      patient_id: 'pat-1',
      user_id: 'doc-2',
      user_name: 'TEST ONLY Plantonista',
      access_type: 'view_record',
      purpose: 'Emergência',
      occurred_at: iso(2),
      break_glass_id: 'bg-1',
    },
    {
      id: 'log-old',
      organization_id: org,
      patient_id: 'pat-1',
      user_id: 'doc-1',
      user_name: 'TEST ONLY Médica',
      access_type: 'view_record',
      occurred_at: iso(24 * 400),
    },
    {
      id: 'log-other',
      organization_id: org,
      patient_id: 'pat-2',
      user_id: 'doc-1',
      user_name: 'TEST ONLY Médica',
      access_type: 'view_record',
      occurred_at: iso(1),
    },
  ],
  BreakGlassAccess: [
    {
      id: 'bg-1',
      organization_id: org,
      unit_id: 'unit-a',
      patient_id: 'pat-1',
      user_id: 'doc-2',
      user_name: 'TEST ONLY Plantonista',
      justification: 'TEST ONLY parada cardiorrespiratória no corredor',
      requested_at: iso(2),
      expires_at: iso(0),
      review_status: 'pending',
      status: 'expired',
    },
  ],
});
const review = (payload, who = officer) => {
  globalThis.__clinicalGatewayTestClient.auth.me = async () => who;
  return handler(request({ action: 'review_break_glass', commandId: 'cmd-' + ++command, payload }));
};

test('access report: who accessed one patient, by period, recorded as an access itself', async () => {
  const store = storage(accessSeed());
  as(store, officer);
  const response = await handler(
    request({
      action: 'clinical_access_report',
      payload: { medical_record_number: 'PR-001', days: 90 },
    }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.patient.medical_record_number, 'PR-001');
  assert.equal(body.total, 3, 'other patient and accesses older than the period are excluded');
  const doctor = body.by_user.find((u) => u.user_id === 'doc-1');
  assert.equal(doctor.accesses, 2);
  assert.equal(body.by_user.find((u) => u.user_id === 'doc-2').exceptional, 1);
  assert.equal(body.accesses.find((a) => a.id === 'log-3').exceptional, true);
  assert.equal(body.accesses.find((a) => a.id === 'log-2').access_label, 'Registro ou alteração');
  assert.equal(
    body.accesses.find((a) => a.id === 'log-1').purpose,
    'Coordenação do cuidado (ETHRA Córtex)',
    'legacy purpose codes are shown in words',
  );
  assert.doesNotMatch(JSON.stringify(body), /CLINICAL SECRET/);
  const audit = store.state.ClinicalAccessLog.find((row) => row.entity_type === 'access_audit');
  assert.equal(audit.user_id, officer.id);
  assert.equal(audit.patient_id, 'pat-1');
});

test('access audit is restricted to privacy management', async () => {
  const store = storage(accessSeed());
  as(store, reader);
  for (const action of ['clinical_access_report', 'break_glass_queue']) {
    const response = await handler(
      request({ action, payload: { medical_record_number: 'PR-001' } }),
    );
    assert.equal(response.status, 403, action);
  }
});

test('break-glass review: queue, decision with notes, signed, never by the person who used it', async () => {
  const store = storage(accessSeed());
  as(store, officer);
  const queue = await (await handler(request({ action: 'break_glass_queue' }))).json();
  assert.equal(queue.pending.length, 1);
  assert.equal(queue.pending[0].accesses_in_window, 1);
  assert.equal(queue.pending[0].medical_record_number, 'PR-001');

  assert.notEqual(
    (await review({ id: 'bg-1', decision: 'validated', notes: 'curta' })).status,
    200,
  );
  assert.notEqual(
    (await review({ id: 'bg-1', decision: 'maybe', notes: 'TEST ONLY decisão inválida' })).status,
    200,
  );
  const self = await review(
    { id: 'bg-1', decision: 'validated', notes: 'TEST ONLY revisando a mim mesmo' },
    { ...officer, id: 'doc-2' },
  );
  assert.notEqual(self.status, 200);
  assert.equal(store.state.BreakGlassAccess[0].review_status, 'pending');

  const ok = await review({
    id: 'bg-1',
    decision: 'validated',
    notes: 'TEST ONLY emergência confirmada no registro de atendimento',
  });
  assert.equal(ok.status, 200);
  const access = store.state.BreakGlassAccess[0];
  assert.equal(access.review_status, 'validated');
  assert.equal(access.reviewed_by_id, officer.id);
  assert.ok(access.reviewed_at);
  const signature = store.state.ActionSignature.find(
    (r) => r.action_type === 'break_glass_reviewed',
  );
  assert.equal(signature.snapshot.data.decision, 'validated');
  assert.equal(signature.snapshot.data.accesses_in_window, 1);
  assert.ok(store.state.AuditLedgerEvent.some((e) => e.event_type === 'break_glass_reviewed'));
  const again = await review({
    id: 'bg-1',
    decision: 'questioned',
    notes: 'TEST ONLY tentativa de nova revisão',
  });
  assert.notEqual(again.status, 200, 'a decision is not overwritten');
  const after = await (await handler(request({ action: 'break_glass_queue' }))).json();
  assert.equal(after.pending.length, 0);
  assert.equal(after.reviewed[0].review_status, 'validated');
});
