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

// --- Security incident response (LGPD art. 48; Resolução CD/ANPD nº 15/2024) ---

const { businessDeadline, incidentDeadlines } = await import(
  '../base44/functions/privacyGateway/incidentLifecycle.ts'
);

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
const seed = () => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    { id: 'profile-dpo', status: 'active', permissions: ['screen.lgpd', 'privacy.manage'] },
    { id: 'profile-reader', status: 'active', permissions: ['screen.lgpd'] },
  ],
  Unit: [{ id: 'unit-a', organization_id: org, status: 'active', code: 'A' }],
  UserUnit: [
    {
      id: 'link-1',
      user_id: 'user-dpo',
      organization_id: org,
      unit_id: 'unit-a',
      status: 'active',
    },
  ],
  SecurityIncident: [],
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
const call = async (action, payload) => {
  const response = await handler(request({ action, commandId: 'cmd-' + ++command, payload }));
  return { status: response.status, body: await response.json() };
};
const step = (id, name, extra = {}) => call('advance_incident', { id, step: name, ...extra });
const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
const open = async (store, detectedAt = new Date().toISOString()) => {
  const created = await call('create_incident', {
    title: 'TEST ONLY acesso indevido a planilha',
    description: 'TEST ONLY',
    detected_at: detectedAt,
    risk_level: 'high',
    contains_personal_data: true,
    // A deadline typed in the browser must be ignored.
    anpd_due_at: '2099-01-01T00:00:00.000Z',
  });
  assert.equal(created.status, 200);
  return store.state.SecurityIncident.at(-1);
};
const assessment = (extra = {}) => ({
  assessment_rationale: 'TEST ONLY dados de saúde de 40 pacientes expostos por 2 horas',
  risk_level: 'high',
  affected_subjects_estimate: 40,
  contains_personal_data: true,
  contains_sensitive_data: true,
  anpd_notification_required: true,
  data_subject_notification_required: true,
  ...extra,
});

test('ANPD deadline: 3 business days, end of day in Brasília, weekends skipped', () => {
  // Friday 13/11/2026 10:00 BRT → Mon, Tue, Wed → Wed 18/11 23:59:59.999 BRT.
  assert.equal(businessDeadline('2026-11-13T13:00:00.000Z'), '2026-11-19T02:59:59.999Z');
  // Saturday and Sunday late evening (still Sunday in Brasília) land on the same Wednesday.
  assert.equal(businessDeadline('2026-11-14T15:00:00.000Z'), '2026-11-19T02:59:59.999Z');
  assert.equal(businessDeadline('2026-11-16T02:30:00.000Z'), '2026-11-19T02:59:59.999Z');
  // Monday morning → Thursday.
  assert.equal(businessDeadline('2026-11-16T12:00:00.000Z'), '2026-11-20T02:59:59.999Z');
  assert.throws(() => businessDeadline('not a date'));
});

test('deadline states: undetermined before assessment, pending with days left, overdue, late', () => {
  const now = '2026-11-17T12:00:00.000Z';
  const base = { detected_at: '2026-11-13T13:00:00.000Z', status: 'contained' };
  assert.equal(incidentDeadlines(base, now).anpd.state, 'undetermined');
  const pending = incidentDeadlines(
    { ...base, status: 'notification', assessed_at: now, anpd_notification_required: true },
    now,
  );
  assert.equal(pending.anpd.state, 'pending');
  assert.equal(pending.anpd.business_days_left, 1);
  assert.equal(pending.data_subjects.state, 'not_required');
  const overdue = incidentDeadlines(
    { ...base, status: 'notification', assessed_at: now, anpd_notification_required: true },
    '2026-11-20T12:00:00.000Z',
  );
  assert.equal(overdue.anpd.state, 'overdue');
  const late = incidentDeadlines(
    {
      ...base,
      status: 'remediation',
      assessed_at: now,
      anpd_notification_required: true,
      anpd_due_at: '2026-11-19T02:59:59.999Z',
      anpd_notified_at: '2026-11-19T15:00:00.000Z',
    },
    now,
  );
  assert.equal(late.anpd.state, 'done');
  assert.equal(late.anpd.late, true);
});

test('incident response: contain → assess → notify ANPD and subjects → close, every step signed', async () => {
  const store = storage(seed());
  as(store, officer);
  const incident = await open(store);
  assert.equal(incident.status, 'open');
  assert.equal(incident.anpd_due_at, businessDeadline(incident.detected_at), 'server computes it');
  assert.match(incident.notification_deadline_basis, /3 dias úteis/);

  assert.notEqual((await step(incident.id, 'assess', assessment())).status, 200, 'contain first');
  assert.notEqual(
    (await step(incident.id, 'contain', { containment_actions: 'curta' })).status,
    200,
  );
  assert.equal(
    (
      await step(incident.id, 'contain', {
        containment_actions: 'TEST ONLY senha revogada e link removido',
      })
    ).status,
    200,
  );
  assert.equal(store.state.SecurityIncident[0].status, 'contained');
  assert.ok(store.state.SecurityIncident[0].contained_at);

  assert.notEqual(
    (await step(incident.id, 'assess', assessment({ assessment_rationale: 'curta' }))).status,
    200,
  );
  assert.notEqual(
    (await step(incident.id, 'assess', assessment({ contains_personal_data: false }))).status,
    200,
    'notification requires personal data',
  );
  const assessed = await step(incident.id, 'assess', assessment());
  assert.equal(assessed.status, 200);
  assert.equal(assessed.body.status, 'notification');
  assert.equal(assessed.body.deadlines.anpd.state, 'pending');

  assert.notEqual(
    (
      await step(incident.id, 'close', {
        root_cause: 'x'.repeat(12),
        corrective_actions: 'y'.repeat(12),
      })
    ).status,
    200,
  );
  assert.notEqual(
    (await step(incident.id, 'notify', { channel: 'anpd', reference: '' })).status,
    200,
  );
  assert.notEqual(
    (
      await step(incident.id, 'notify', {
        channel: 'anpd',
        reference: 'TEST-ANPD-1',
        notified_at: new Date(Date.now() + 86400000).toISOString(),
      })
    ).status,
    200,
    'no future dates',
  );
  const anpd = await step(incident.id, 'notify', { channel: 'anpd', reference: 'TEST-ANPD-1' });
  assert.equal(anpd.status, 200);
  assert.equal(anpd.body.status, 'notification', 'subjects still pending');
  assert.notEqual(
    (await step(incident.id, 'notify', { channel: 'anpd', reference: 'TEST-ANPD-2' })).status,
    200,
    'registered once',
  );
  const subjects = await step(incident.id, 'notify', {
    channel: 'data_subjects',
    reference: 'TEST ONLY carta e e-mail aos 40 titulares',
  });
  assert.equal(subjects.body.status, 'remediation');

  assert.notEqual(
    (await step(incident.id, 'close', { root_cause: 'curta', corrective_actions: 'y'.repeat(12) }))
      .status,
    200,
  );
  const closed = await step(incident.id, 'close', {
    root_cause: 'TEST ONLY planilha compartilhada por link público',
    corrective_actions: 'TEST ONLY bloqueio de links públicos e treinamento',
  });
  assert.equal(closed.status, 200);
  const row = store.state.SecurityIncident[0];
  assert.equal(row.status, 'closed');
  assert.equal(row.anpd_protocol, 'TEST-ANPD-1');
  assert.ok(row.closed_at);
  assert.notEqual(
    (await step(incident.id, 'contain', { containment_actions: 'TEST ONLY reabrir' })).status,
    200,
  );

  const events = store.state.AuditLedgerEvent.map((e) => e.event_type);
  for (const event of [
    'security_incident_opened',
    'security_incident_contained',
    'security_incident_assessed',
    'security_incident_anpd_notified',
    'security_incident_subjects_notified',
    'security_incident_closed',
  ])
    assert.ok(events.includes(event), event);
  const signatures = store.state.ActionSignature.filter((s) =>
    s.action_type.startsWith('security_incident_'),
  );
  assert.equal(signatures.length, 6);
  assert.ok(
    signatures.every((s) => s.unit_id === 'unit-a' && s.snapshot.unit_scope === 'organization'),
    'organization-wide record signed with a unit the actor is linked to',
  );
});

test('late notification needs a justification; overdue shows in the list', async () => {
  const store = storage(seed());
  as(store, officer);
  const incident = await open(store, daysAgo(10));
  await step(incident.id, 'contain', { containment_actions: 'TEST ONLY acesso revogado' });
  await step(incident.id, 'assess', assessment({ data_subject_notification_required: false }));
  const listed = await (await handler(request({ action: 'list' }))).json();
  assert.equal(listed.incidents[0].deadlines.anpd.state, 'overdue');

  assert.notEqual(
    (await step(incident.id, 'notify', { channel: 'anpd', reference: 'TEST-ANPD-9' })).status,
    200,
  );
  assert.notEqual(
    (await step(incident.id, 'notify', { channel: 'data_subjects', reference: 'TEST ONLY carta' }))
      .status,
    200,
    'not required by the assessment',
  );
  const ok = await step(incident.id, 'notify', {
    channel: 'anpd',
    reference: 'TEST-ANPD-9',
    late_justification: 'TEST ONLY extensão do incidente confirmada só no 5º dia',
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, 'remediation');
  assert.equal(ok.body.deadlines.anpd.late, true);
  const signature = store.state.ActionSignature.find(
    (s) => s.action_type === 'security_incident_anpd_notified',
  );
  assert.equal(signature.snapshot.data.late, true);
});

test('assessment without notification goes straight to remediation; readers cannot act', async () => {
  const store = storage(seed());
  as(store, officer);
  const incident = await open(store);
  await step(incident.id, 'contain', { containment_actions: 'TEST ONLY notebook recuperado' });
  const assessed = await step(
    incident.id,
    'assess',
    assessment({ anpd_notification_required: false, data_subject_notification_required: false }),
  );
  assert.equal(assessed.body.status, 'remediation');
  assert.equal(assessed.body.deadlines.anpd.state, 'not_required');
  as(store, reader);
  assert.equal(
    (
      await step(incident.id, 'close', {
        root_cause: 'x'.repeat(12),
        corrective_actions: 'y'.repeat(12),
      })
    ).status,
    403,
  );
});

test('organization-wide privacy records need a unit the actor is linked to', async () => {
  const store = storage({ ...seed(), UserUnit: [] });
  as(store, officer);
  const created = await call('create_incident', {
    title: 'TEST ONLY sem unidade',
    detected_at: new Date().toISOString(),
    risk_level: 'low',
  });
  assert.notEqual(created.status, 200);
  assert.match(created.body.error, /unidade ativa vinculada/);
});

test('detection time cannot be in the future (it would extend the ANPD deadline)', async () => {
  const store = storage(seed());
  as(store, officer);
  const future = await call('create_incident', {
    title: 'TEST ONLY futuro',
    detected_at: new Date(Date.now() + 3 * 3600000).toISOString(),
    risk_level: 'low',
  });
  assert.notEqual(future.status, 200);
  assert.match(future.body.error, /futuro/);
  assert.equal(store.state.SecurityIncident.length, 0);
});
