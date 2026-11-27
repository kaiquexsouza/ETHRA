import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';
const appointment = {
  id: 'TEST-APPOINTMENT',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  appointment_number: 'TEST-AGD',
  appointment_type: 'consultation',
  scheduled_start: '2030-01-05T10:00:00Z',
  status: 'scheduled',
  created_by_id: user.id,
  created_at: '2026-01-01T00:00:00Z',
  notes: 'PRIVATE APPOINTMENT',
};
const ticket = {
  id: 'TEST-TICKET',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  queue_id: 'TEST-QUEUE',
  ticket_code: 'TEST-001',
  status: 'waiting',
  issued_at: '2026-01-01T00:00:00Z',
  patient_id: patient.id,
  appointment_id: appointment.id,
  notes: 'PRIVATE TICKET',
};
const regulation = {
  id: 'TEST-REG',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  status: 'scheduled',
  appointment_id: appointment.id,
  mira_status: 'pending',
  request_number: 'TEST-REG',
  request_type: 'consultation',
  priority: 'elective',
  requested_by_user_id: user.id,
  requested_at: '2026-01-01T00:00:00Z',
  clinical_summary: 'PRIVATE REGULATION',
};
const guide = {
  id: 'TEST-GUIDE',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  status: 'authorized',
  appointment_id: appointment.id,
  authorization_type: 'procedure',
  payer_type: 'SUS',
  instrument: 'other',
  created_by_id: user.id,
  created_at: '2026-01-01T00:00:00Z',
  justification: 'PRIVATE GUIDE',
};
const body = {
  area: 'attendance',
  action: 'check_in',
  appointmentId: appointment.id,
  identityConfirmed: true,
};
function fixture(extra = {}) {
  const s = storage(seed({ CareAppointment: [appointment], ClinicalVisit: [], ...extra }));
  s.reads = [];
  const db = s.db;
  s.db = new Proxy(db, {
    get(t, name) {
      const entity = t[name];
      return {
        ...entity,
        async filter(...args) {
          s.reads.push({ entity: name, args: structuredClone(args) });
          return entity.filter(...args);
        },
      };
    },
  });
  return s;
}
const writes = (s) => s.writes.filter((w) => w.entity !== 'CommandExecution');
function existing(s, status = 'open') {
  s.state.ClinicalVisit = [{ ...visit, status, appointment_id: appointment.id }];
  return s.state.ClinicalVisit[0];
}
for (const [label, modify, patch] of [
  [
    'ticket from another patient',
    (s) => {
      s.state.QueueTicket[0].patient_id = 'OTHER';
    },
  ],
  [
    'ticket from another appointment',
    (s) => {
      s.state.QueueTicket[0].appointment_id = 'OTHER';
    },
  ],
  [
    'ticket from another episode',
    (s) => {
      s.state.QueueTicket[0].visit_id = 'OTHER';
    },
  ],
  [
    'ticket from another unit',
    (s) => {
      s.state.QueueTicket[0].unit_id = 'OTHER-UNIT';
    },
  ],
  [
    'missing ticket',
    (s) => {
      s.state.QueueTicket = [];
    },
  ],
  [
    'missing queue',
    (s) => {
      s.state.QueueDefinition = [];
    },
  ],
  [
    'inactive queue',
    (s) => {
      s.state.QueueDefinition[0].status = 'inactive';
    },
  ],
  [
    'requested other queue',
    (s) => {
      s.state.QueueDefinition.push({ ...s.state.QueueDefinition[0], id: 'OTHER-QUEUE' });
    },
    { queueId: 'OTHER-QUEUE' },
  ],
  [
    'cancelled unlinked ticket',
    (s) => {
      s.state.QueueTicket[0].status = 'cancelled';
    },
  ],
  [
    'completed unlinked ticket',
    (s) => {
      s.state.QueueTicket[0].status = 'completed';
    },
  ],
  [
    'no queue permission for implicit binding',
    (s) => {
      s.state.AccessProfile[0].permissions = s.state.AccessProfile[0].permissions.filter(
        (p) => p !== 'queue.manage',
      );
    },
  ],
  [
    'conflicting episode ticket',
    (s) => {
      existing(s).queue_ticket_id = 'OTHER-TICKET';
      s.state.QueueTicket.push({ ...ticket, id: 'OTHER-TICKET' });
    },
  ],
])
  test(`preflight rejects ${label} without partial episode/appointment writes`, async () => {
    const s = fixture({ QueueTicket: [ticket] });
    s.state.CareAppointment[0].queue_ticket_id = ticket.id;
    modify(s);
    const r = await invoke(s, 'care', { ...body, ...patch });
    assert.ok([403, 404, 409].includes(r.status), JSON.stringify(r));
    assert.equal(writes(s).length, 0);
  });
for (const [label, modify] of [
  [
    'other episode',
    (s) => {
      s.state.RegulationRequest[0].visit_id = 'OTHER';
    },
  ],
  [
    'other patient',
    (s) => {
      s.state.RegulationRequest[0].patient_id = 'OTHER';
    },
  ],
  [
    'other unit',
    (s) => {
      s.state.RegulationRequest[0].unit_id = 'OTHER-UNIT';
    },
  ],
  [
    'other appointment',
    (s) => {
      s.state.RegulationRequest[0].appointment_id = 'OTHER';
    },
  ],
  [
    'cancelled status',
    (s) => {
      s.state.RegulationRequest[0].status = 'cancelled';
    },
  ],
  [
    'conflicting episode regulation',
    (s) => {
      existing(s).regulation_request_id = 'OTHER';
    },
  ],
  [
    'episode missing source appointment',
    (s) => {
      existing(s).appointment_id = '';
      s.state.CareAppointment[0].visit_id = visit.id;
    },
  ],
])
  test(`regulation preflight rejects ${label} before business writes`, async () => {
    const s = fixture({ RegulationRequest: [regulation] });
    s.state.CareAppointment[0].regulation_request_id = regulation.id;
    modify(s);
    const r = await invoke(s, 'care', body);
    assert.ok([403, 404, 409].includes(r.status), JSON.stringify(r));
    assert.equal(writes(s).length, 0);
  });
for (const [label, modify] of [
  [
    'other patient',
    (s) => {
      s.state.CareAuthorization[0].patient_id = 'OTHER';
    },
  ],
  [
    'other unit',
    (s) => {
      s.state.CareAuthorization[0].unit_id = 'OTHER-UNIT';
    },
  ],
  [
    'other visit',
    (s) => {
      s.state.CareAuthorization[0].visit_id = 'OTHER';
    },
  ],
  [
    'other appointment',
    (s) => {
      s.state.CareAuthorization[0].appointment_id = 'OTHER';
    },
  ],
  [
    'denied',
    (s) => {
      s.state.CareAuthorization[0].status = 'denied';
    },
  ],
  [
    'cancelled',
    (s) => {
      s.state.CareAuthorization[0].status = 'cancelled';
    },
  ],
  [
    'expired',
    (s) => {
      s.state.CareAuthorization[0].status = 'expired';
    },
  ],
  [
    'used for new arrival',
    (s) => {
      s.state.CareAuthorization[0].status = 'used';
    },
  ],
])
  test(`guide reference ${label} is rejected before opening episode`, async () => {
    const s = fixture({ CareAuthorization: [guide] });
    s.state.CareAppointment[0].authorization_id = guide.id;
    modify(s);
    const r = await invoke(s, 'care', body);
    assert.ok([403, 404, 409].includes(r.status), JSON.stringify(r));
    assert.equal(writes(s).length, 0);
  });
test('no new queue ticket for completed episode, before linking appointment', async () => {
  const s = fixture();
  existing(s, 'completed');
  const r = await invoke(s, 'care', { ...body, queueId: 'TEST-QUEUE' });
  assert.equal(r.status, 409);
  assert.equal(writes(s).length, 0);
});
test('source ticket in a different queue is not accepted after partial failure', async () => {
  const s = fixture({
    QueueTicket: [{ ...ticket, queue_id: 'OTHER-QUEUE', command_id: `arrival:${appointment.id}` }],
  });
  s.state.QueueDefinition.push({ ...s.state.QueueDefinition[0], id: 'OTHER-QUEUE' });
  const r = await invoke(s, 'care', { ...body, queueId: 'TEST-QUEUE' });
  assert.equal(r.status, 409);
  assert.equal(writes(s).length, 0);
});
test('source-ticket recovery rejects duplicate arrival tickets before new episode', async () => {
  const s = fixture({
    QueueTicket: [
      { ...ticket, command_id: `arrival:${appointment.id}` },
      { ...ticket, id: 'DUP', command_id: `arrival:${appointment.id}` },
    ],
  });
  const r = await invoke(s, 'care', { ...body, queueId: 'TEST-QUEUE' });
  assert.equal(r.status, 409);
  assert.equal(writes(s).length, 0);
});
test('existing episode ticket is reused when appointment pointer was not saved', async () => {
  const s = fixture({ QueueTicket: [{ ...ticket, visit_id: visit.id }] });
  existing(s).queue_ticket_id = ticket.id;
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.ticket.id, ticket.id);
  assert.equal(s.state.CareAppointment[0].queue_ticket_id, ticket.id);
  assert.equal(s.state.QueueTicket.length, 1);
});
test('source ticket is recovered without resubmitting queue selector', async () => {
  const s = fixture({
    QueueTicket: [{ ...ticket, visit_id: visit.id, command_id: `arrival:${appointment.id}` }],
  });
  existing(s);
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.ticket.id, ticket.id);
  assert.equal(s.state.CareAppointment[0].queue_ticket_id, ticket.id);
  assert.equal(s.state.QueueEvent.length, 1);
});
test('first arrival with pre-issued ticket has consistent patient and episode references', async () => {
  const s = fixture({ QueueTicket: [ticket] });
  s.state.CareAppointment[0].queue_ticket_id = ticket.id;
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.QueueTicket[0].visit_id, r.data.visit.id);
  assert.equal(s.state.ClinicalVisit[0].queue_ticket_id, ticket.id);
  assert.ok(!JSON.stringify(r.data).includes('PRIVATE'));
  assert.equal(s.state.QueueTicket.length, 1);
});
test('completed matching episode and ticket are reusable without queue mutation permission', async () => {
  const s = fixture({ QueueTicket: [{ ...ticket, status: 'completed', visit_id: visit.id }] });
  existing(s, 'completed').queue_ticket_id = ticket.id;
  Object.assign(s.state.CareAppointment[0], {
    visit_id: visit.id,
    queue_ticket_id: ticket.id,
    status: 'completed',
  });
  s.state.AccessProfile[0].permissions = s.state.AccessProfile[0].permissions.filter(
    (p) => p !== 'queue.manage',
  );
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.ok(!s.writes.some((w) => w.entity === 'QueueTicket'));
});
test('preflight uses scoped bounded metadata reads, no patient or regulatory narrative', async () => {
  const s = fixture({ RegulationRequest: [regulation], CareAuthorization: [guide] });
  Object.assign(s.state.CareAppointment[0], {
    regulation_request_id: regulation.id,
    authorization_id: guide.id,
  });
  assert.equal((await invoke(s, 'care', body)).status, 200);
  for (const entity of ['Patient', 'RegulationRequest', 'CareAuthorization']) {
    const reads = s.reads.filter((r) => r.entity === entity);
    assert.ok(reads.length);
    for (const r of reads) {
      assert.equal(r.args[2], 2);
      assert.ok(Array.isArray(r.args[4]));
      for (const field of ['clinical_summary', 'cpf', 'cns', 'full_name', 'notes', 'justification'])
        assert.ok(!r.args[4].includes(field));
    }
  }
});
for (const [entity, operation] of [
  ['ClinicalVisit', 'create'],
  ['CareAppointment', 'update'],
  ['QueueTicket', 'create'],
  ['QueueEvent', 'create'],
  ['ClinicalVisit', 'update'],
  ['RegulationRequest', 'update'],
  ['RegulationEvent', 'create'],
  ['CareOperationEvent', 'create'],
])
  test(`retry recovers injected ${entity}.${operation} failure with one episode and ticket`, async () => {
    const s = fixture({ RegulationRequest: [regulation] });
    s.state.CareAppointment[0].regulation_request_id = regulation.id;
    const cmd = { ...body, commandId: `FAULT-${entity}-${operation}`, queueId: 'TEST-QUEUE' };
    s.failNext.push({ entity, operation });
    assert.equal((await invoke(s, 'care', cmd)).status, 500);
    const r = await invoke(s, 'care', cmd);
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(s.state.ClinicalVisit.length, 1);
    assert.equal(s.state.QueueTicket.length, 1);
    assert.equal(s.state.QueueEvent.length, 1);
    assert.equal(s.state.RegulationEvent.length, 1);
    const a = s.state.CareAppointment[0],
      v = s.state.ClinicalVisit[0],
      t = s.state.QueueTicket[0];
    assert.equal(a.visit_id, v.id);
    assert.equal(a.queue_ticket_id, t.id);
    assert.equal(v.queue_ticket_id, t.id);
    assert.equal(t.visit_id, v.id);
    assert.equal(s.state.RegulationRequest[0].visit_id, v.id);
    assert.ok(!JSON.stringify(s.state.CareOperationEvent).includes('PRIVATE'));
  });

test('attended regulatory request without reconciled episode does not open another', async () => {
  const s = fixture({ RegulationRequest: [{ ...regulation, status: 'attended' }] });
  s.state.CareAppointment[0].regulation_request_id = regulation.id;
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 409);
  assert.equal(writes(s).length, 0);
});
for (const relation of ['regulation', 'guide'])
  test(`existing episode missing ${relation} origin is not silently repurposed`, async () => {
    const s = fixture({ RegulationRequest: [regulation], CareAuthorization: [guide] });
    existing(s);
    s.state.CareAppointment[0][
      relation === 'regulation' ? 'regulation_request_id' : 'authorization_id'
    ] = relation === 'regulation' ? regulation.id : guide.id;
    assert.equal((await invoke(s, 'care', body)).status, 409);
    assert.equal(writes(s).length, 0);
  });
test('pending guide preserves reception without treating it as approved', async () => {
  const s = fixture({ CareAuthorization: [{ ...guide, status: 'pending' }] });
  s.state.CareAppointment[0].authorization_id = guide.id;
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.CareAuthorization[0].status, 'pending');
  assert.ok(!s.writes.some((w) => w.entity === 'CareAuthorization'));
});
test('used guide of the same episode is preserved during reconciliation', async () => {
  const s = fixture({ CareAuthorization: [{ ...guide, status: 'used', visit_id: visit.id }] });
  existing(s).primary_authorization_id = guide.id;
  s.state.CareAppointment[0].authorization_id = guide.id;
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.CareAuthorization[0].status, 'used');
});
test('failure linking pre-issued ticket resumes without creating another ticket or episode', async () => {
  const s = fixture({ QueueTicket: [ticket] });
  s.state.CareAppointment[0].queue_ticket_id = ticket.id;
  const cmd = { ...body, commandId: 'LINK-TICKET-RETRY' };
  s.failNext.push({ entity: 'QueueTicket', operation: 'update' });
  assert.equal((await invoke(s, 'care', cmd)).status, 500);
  const r = await invoke(s, 'care', cmd);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.ClinicalVisit.length, 1);
  assert.equal(s.state.QueueTicket.length, 1);
  assert.equal(s.state.QueueTicket[0].visit_id, r.data.visit.id);
});
for (const step of ['appointment_queue_pointer', 'command_completion'])
  test(`retry recovers failure at ${step}`, async () => {
    const s = fixture(),
      db = s.db;
    let fail = true;
    s.db = new Proxy(db, {
      get(t, name) {
        const entity = t[name];
        return {
          ...entity,
          async update(id, patch) {
            if (
              fail &&
              ((step === 'appointment_queue_pointer' &&
                name === 'CareAppointment' &&
                patch.queue_ticket_id) ||
                (step === 'command_completion' &&
                  name === 'CommandExecution' &&
                  patch.status === 'completed'))
            ) {
              fail = false;
              throw new Error('TEST ONLY precise failure');
            }
            return entity.update(id, patch);
          },
        };
      },
    });
    const cmd = { ...body, queueId: 'TEST-QUEUE', commandId: step };
    assert.equal((await invoke(s, 'care', cmd)).status, 500);
    assert.equal(fail, false);
    const r = await invoke(s, 'care', cmd);
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(s.state.ClinicalVisit.length, 1);
    assert.equal(s.state.QueueTicket.length, 1);
    assert.equal(s.state.CareAppointment[0].queue_ticket_id, s.state.QueueTicket[0].id);
    assert.equal(s.state.ClinicalVisit[0].queue_ticket_id, s.state.QueueTicket[0].id);
    assert.equal(s.state.QueueEvent.length, 1);
  });
