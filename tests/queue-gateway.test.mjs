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
                const value = String(a[field] || '').localeCompare(String(b[field] || ''));
                return desc ? -value : value;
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
            if (!row) throw new Error(`${String(name)} missing ${id}`);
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
  entryPoints: ['base44/functions/queueGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'queue-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'queue-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'queue-test' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__queueTestClient;',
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
  new Request('https://unit-test.invalid/queue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const org = 'org-test';
const unit = {
  id: 'unit-test',
  organization_id: org,
  code: 'CEMAB',
  name: 'TEST ONLY Unit',
  status: 'active',
};
const otherUnit = {
  id: 'unit-other',
  organization_id: org,
  code: 'OTHER',
  name: 'TEST ONLY Other Unit',
  status: 'active',
};
const profile = {
  id: 'profile-queue',
  organization_id: org,
  name: 'TEST ONLY Queue',
  permissions: ['screen.queues', 'queue.view', 'queue.manage'],
  status: 'active',
};
const user = {
  id: 'user-queue',
  role: 'user',
  status: 'active',
  organization_id: org,
  access_profile_id: profile.id,
  full_name: 'TEST ONLY Queue Operator',
  email: 'queue@test.invalid',
};
const queue = {
  id: 'queue-a',
  organization_id: org,
  unit_id: unit.id,
  code: 'REC',
  name: 'TEST ONLY Reception',
  status: 'active',
};
const priority = {
  id: 'priority-a',
  organization_id: org,
  unit_id: unit.id,
  code: 'PREF',
  name: 'TEST ONLY Priority',
  weight: 10,
  target_wait_minutes: 15,
  status: 'active',
};

const seed = (extra = {}) => ({
  Unit: [unit, otherUnit],
  AccessProfile: [profile],
  UserUnit: [
    {
      id: 'user-unit-a',
      user_id: user.id,
      organization_id: org,
      unit_id: unit.id,
      status: 'active',
    },
  ],
  QueueDefinition: [queue],
  QueuePriority: [priority],
  QueueTicket: [],
  QueueEvent: [],
  ...extra,
});

test('queue workspace requires explicit unit scope for non-admin users', async () => {
  const store = storage(seed({ UserUnit: [] }));
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /não possui acesso a esta unidade/i);
});

test('queue read permission does not allow issuing a ticket', async () => {
  const store = storage(
    seed({
      AccessProfile: [
        {
          ...profile,
          permissions: ['screen.queues', 'queue.view'],
        },
      ],
    }),
  );
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const workspace = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(workspace.status, 200);

  const issue = await handler(
    request({
      action: 'issue_ticket',
      unitId: unit.id,
      queueId: queue.id,
      commandId: 'issue-denied',
    }),
  );
  assert.equal(issue.status, 403);
  assert.equal(store.state.QueueTicket.length, 0);
});

test('ticket issue is idempotent and creates one audit event', async () => {
  const store = storage(seed());
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const payload = {
    action: 'issue_ticket',
    unitId: unit.id,
    queueId: queue.id,
    priorityId: priority.id,
    attendanceReference: 'TEST ONLY ATT-001',
    commandId: 'issue-ticket-1',
  };

  const first = await handler(request(payload));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.ticket.status, 'waiting');
  assert.equal(firstBody.ticket.ticket_code, 'REC-001');
  assert.equal(store.state.QueueTicket.length, 1);
  assert.equal(store.state.QueueEvent.length, 1);
  assert.equal(store.state.QueueEvent[0].event_type, 'issued');

  const retry = await handler(request(payload));
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).idempotent, true);
  assert.equal(store.state.QueueTicket.length, 1);
  assert.equal(store.state.QueueEvent.length, 1);
});

test('queue transitions preserve allowed workflow and reject status jumps', async () => {
  const store = storage(seed());
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const issued = await handler(
    request({
      action: 'issue_ticket',
      unitId: unit.id,
      queueId: queue.id,
      commandId: 'issue-ticket-flow',
    }),
  );
  const ticket = (await issued.json()).ticket;

  const invalid = await handler(
    request({
      action: 'transition',
      unitId: unit.id,
      ticketId: ticket.id,
      toStatus: 'completed',
      commandId: 'invalid-complete',
    }),
  );
  assert.equal(invalid.status, 409);

  for (const [toStatus, commandId] of [
    ['calling', 'call-1'],
    ['in_service', 'service-1'],
    ['completed', 'complete-1'],
  ]) {
    const response = await handler(
      request({
        action: 'transition',
        unitId: unit.id,
        ticketId: ticket.id,
        toStatus,
        servicePoint: 'Guichê TEST ONLY',
        commandId,
      }),
    );
    assert.equal(response.status, 200);
  }

  assert.equal(store.state.QueueTicket[0].status, 'completed');
  assert.deepEqual(
    store.state.QueueEvent.map((row) => row.event_type),
    ['issued', 'called', 'service_started', 'completed'],
  );
});

test('linked queue ticket preserves the patient journey and starts the existing episode without closing it', async () => {
  const appointment = {
    id: 'appointment-linked',
    organization_id: org,
    unit_id: unit.id,
    patient_id: 'patient-linked',
    status: 'arrived',
    visit_id: 'visit-linked',
    queue_ticket_id: '',
  };
  const visit = {
    id: 'visit-linked',
    organization_id: org,
    unit_id: unit.id,
    patient_id: 'patient-linked',
    appointment_id: appointment.id,
    status: 'open',
    queue_ticket_id: '',
  };
  const store = storage(
    seed({
      CareAppointment: [appointment],
      ClinicalVisit: [visit],
    }),
  );
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const issued = await handler(
    request({
      action: 'issue_ticket',
      unitId: unit.id,
      queueId: queue.id,
      appointmentId: appointment.id,
      commandId: 'issue-linked-ticket',
    }),
  );
  assert.equal(issued.status, 200);
  const ticket = (await issued.json()).ticket;
  assert.equal(ticket.patient_id, appointment.patient_id);
  assert.equal(ticket.appointment_id, appointment.id);
  assert.equal(ticket.visit_id, visit.id);
  assert.equal(store.state.CareAppointment[0].queue_ticket_id, ticket.id);
  assert.equal(store.state.ClinicalVisit[0].queue_ticket_id, ticket.id);

  for (const [toStatus, commandId] of [
    ['calling', 'linked-call'],
    ['in_service', 'linked-service'],
  ]) {
    const response = await handler(
      request({
        action: 'transition',
        unitId: unit.id,
        ticketId: ticket.id,
        toStatus,
        commandId,
      }),
    );
    assert.equal(response.status, 200);
  }

  assert.equal(store.state.CareAppointment[0].status, 'in_service');
  assert.equal(store.state.ClinicalVisit[0].status, 'in_progress');
  assert.equal(
    store.state.ClinicalVisit[0].queue_ticket_id,
    ticket.id,
    'queue and episode remain correlated',
  );

  const completed = await handler(
    request({
      action: 'transition',
      unitId: unit.id,
      ticketId: ticket.id,
      toStatus: 'completed',
      commandId: 'linked-complete',
    }),
  );
  assert.equal(completed.status, 200);
  assert.equal(
    store.state.ClinicalVisit[0].status,
    'in_progress',
    'queue completion must not discharge the patient',
  );
});

test('no-response ticket can be reactivated without creating a second ticket', async () => {
  const store = storage(seed());
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const issued = await handler(
    request({
      action: 'issue_ticket',
      unitId: unit.id,
      queueId: queue.id,
      commandId: 'issue-no-response',
    }),
  );
  const ticket = (await issued.json()).ticket;

  await handler(
    request({
      action: 'transition',
      unitId: unit.id,
      ticketId: ticket.id,
      toStatus: 'calling',
      commandId: 'call-no-response',
    }),
  );
  await handler(
    request({
      action: 'transition',
      unitId: unit.id,
      ticketId: ticket.id,
      toStatus: 'no_response',
      commandId: 'mark-no-response',
    }),
  );
  const reactivate = await handler(
    request({
      action: 'transition',
      unitId: unit.id,
      ticketId: ticket.id,
      toStatus: 'waiting',
      commandId: 'reactivate-no-response',
    }),
  );
  assert.equal(reactivate.status, 200);
  assert.equal((await reactivate.json()).ticket.reactivated_count, 1);
  assert.equal(store.state.QueueTicket.length, 1);
  assert.equal(store.state.QueueTicket[0].status, 'waiting');
});

test('workspace keeps public panel disabled and only includes recent 48-hour window', async () => {
  const recent = {
    id: 'ticket-recent',
    organization_id: org,
    unit_id: unit.id,
    queue_id: queue.id,
    priority_id: priority.id,
    ticket_code: 'REC-099',
    daily_sequence: 99,
    status: 'waiting',
    issued_at: new Date().toISOString(),
    entered_queue_at: new Date().toISOString(),
  };
  const old = {
    ...recent,
    id: 'ticket-old',
    ticket_code: 'REC-001',
    issued_at: '2026-01-01T08:00:00.000Z',
    entered_queue_at: '2026-01-01T08:00:00.000Z',
  };
  const store = storage(seed({ QueueTicket: [recent, old] }));
  globalThis.__queueTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };

  const response = await handler(request({ action: 'workspace', unitId: unit.id }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(
    body.tickets.map((row) => row.id),
    [recent.id],
  );
  assert.equal(body.public_panel.enabled, false);
  assert.equal(JSON.stringify(body).includes('full_name'), false);
});
