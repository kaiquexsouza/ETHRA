import test from 'node:test';
import assert from 'node:assert/strict';
import {
  storage,
  seed,
  invoke,
  user,
  patient,
  visit,
  permissions,
  range,
  offer,
} from './hospital-operations-fixture.mjs';

const callCare = (store, area, action, payload = {}) =>
  invoke(store, 'care', { area, action, ...payload });
async function appointment(store, extra = {}) {
  const { slot } = await offer(store);
  const result = await callCare(store, 'scheduling', 'create_appointment', {
    patientId: patient.id,
    slotId: slot.id,
    appointmentType: 'consultation',
    procedureCode: 'TEST-PROC',
    procedureName: 'TEST ONLY Procedure',
    ...extra,
  });
  assert.equal(result.status, 200, JSON.stringify(result));
  return result.data.appointment;
}
async function asset(store, extra = {}) {
  const result = await invoke(store, 'assets', {
    area: 'assets',
    action: 'create_asset',
    assetCode: 'TEST-ASSET',
    name: 'TEST ONLY Equipment',
    location: 'TEST Location',
    ...extra,
  });
  assert.equal(result.status, 200, JSON.stringify(result));
  return result.data.asset;
}
async function bed(store, code = 'BED-1') {
  const result = await callCare(store, 'beds', 'create_bed', { code, name: 'TEST ONLY Bed' });
  assert.equal(result.status, 200, JSON.stringify(result));
  return result.data.bed;
}

for (const area of ['scheduling', 'attendance', 'guides', 'surgery', 'beds'])
  test(`${area}: area-specific access requires active unit and grant`, async () => {
    const store = storage(seed({ ClinicalAccessGrant: [] }));
    const result = await callCare(store, area, 'workspace');
    assert.equal(result.status, 403);
    assert.equal(store.writes.length, 0);
  });
for (const [label, modify] of [
  ['inactive user', (s) => ({ ...user, status: 'inactive' })],
  [
    'inactive profile',
    (s) => {
      s.state.AccessProfile[0].status = 'inactive';
      return user;
    },
  ],
  [
    'foreign profile',
    (s) => {
      s.state.AccessProfile[0].organization_id = 'FOREIGN-ORG';
      return user;
    },
  ],
  [
    'revoked unit',
    (s) => {
      s.state.UserUnit[0].status = 'inactive';
      return user;
    },
  ],
  [
    'expired grant',
    (s) => {
      s.state.ClinicalAccessGrant[0].ends_at = '2000-01-01T00:00:00Z';
      return user;
    },
  ],
  [
    'foreign grant',
    (s) => {
      s.state.ClinicalAccessGrant[0].organization_id = 'FOREIGN-ORG';
      return user;
    },
  ],
])
  test(`identity boundary rejects ${label}`, async () => {
    const store = storage(seed());
    const actor = modify(store);
    assert.equal(
      (await invoke(store, 'care', { area: 'scheduling', action: 'workspace' }, actor)).status,
      403,
    );
  });
test('care-team grant alone is not a hospital-wide administrative desk', async () => {
  const store = storage(seed());
  store.state.ClinicalAccessGrant[0].access_scope = 'care_team';
  assert.equal((await callCare(store, 'surgery', 'workspace')).status, 403);
});
test('selected unit cannot be forged by a client', async () => {
  const store = storage(seed());
  assert.equal(
    (await callCare(store, 'scheduling', 'workspace', { unitId: 'OTHER-UNIT' })).status,
    403,
  );
});
test('reception does not receive clinical narrative, identifiers or unrelated guide/surgery arrays', async () => {
  const store = storage(seed());
  const result = await callCare(store, 'attendance', 'workspace');
  assert.equal(result.status, 200);
  const text = JSON.stringify(result.data);
  assert.ok(!text.includes('PRIVATE NARRATIVE'));
  assert.ok(!text.includes('DO-NOT-EXPOSE'));
  assert.equal(result.data.authorizations.length, 0);
  assert.equal(result.data.surgeries.length, 0);
  assert.equal(result.data.visits[0].id, visit.id);
});
test('patient search uses MPI identity without leaking CPF/CNS or silently registering duplicates', async () => {
  const store = storage(seed());
  const r = await callCare(store, 'scheduling', 'search_patients', { query: 'TEST ONLY' });
  assert.equal(r.status, 200);
  assert.equal(r.data.patients.length, 1);
  assert.equal('cpf' in r.data.patients[0], false);
  assert.equal(store.state.Patient.length, 1);
});
test('read-only scheduling permission cannot create a slot', async () => {
  const store = storage(seed());
  store.state.AccessProfile[0].permissions = ['screen.scheduling'];
  const result = await callCare(store, 'scheduling', 'create_slot', {});
  assert.equal(result.status, 403);
});
test('command ID is bound to payload and retry does not duplicate a resource', async () => {
  const store = storage(seed());
  const body = {
    area: 'scheduling',
    action: 'create_resource',
    code: 'R',
    name: 'TEST Room',
    resourceType: 'consultation_room',
    commandId: 'same',
  };
  const first = await invoke(store, 'care', body);
  assert.equal(first.status, 200);
  const second = await invoke(store, 'care', body);
  assert.equal(second.data.resource.id, first.data.resource.id);
  assert.equal(second.data.idempotent, true);
  assert.equal((await invoke(store, 'care', { ...body, name: 'changed' })).status, 409);
});
test('schedule interval rejects ambiguous timezone and end before start', async () => {
  const store = storage(seed());
  const { resource } = await offer(store);
  for (const [startsAt, endsAt] of [
    ['2031-01-01T10:00', '2031-01-01T11:00'],
    ['2031-01-01T12:00:00Z', '2031-01-01T11:00:00Z'],
  ])
    assert.equal(
      (
        await callCare(store, 'scheduling', 'create_slot', {
          resourceId: resource.id,
          startsAt,
          endsAt,
          capacity: 1,
        })
      ).status,
      400,
    );
});
test('overlapping resource or professional offers are rejected', async () => {
  const store = storage(seed());
  const { resource } = await offer(store);
  assert.equal(
    (
      await callCare(store, 'scheduling', 'create_slot', {
        resourceId: resource.id,
        startsAt: range.start,
        endsAt: range.end,
        capacity: 2,
        status: 'open',
      })
    ).status,
    409,
  );
});
test('quota blocks a second booking; justified authorized fit-in is recorded', async () => {
  const store = storage(
    seed({
      Patient: [patient, { ...patient, id: 'SECOND-PATIENT', medical_record_number: 'TEST-MR-2' }],
    }),
  );
  const first = await appointment(store);
  const payload = {
    patientId: 'SECOND-PATIENT',
    slotId: first.schedule_slot_id,
    appointmentType: 'consultation',
    procedureName: 'TEST ONLY second',
  };
  assert.equal((await callCare(store, 'scheduling', 'create_appointment', payload)).status, 409);
  const fit = await callCare(store, 'scheduling', 'create_appointment', {
    ...payload,
    fitIn: true,
    fitInReason: 'TEST ONLY approved extra capacity',
  });
  assert.equal(fit.status, 200, JSON.stringify(fit));
  assert.equal(fit.data.appointment.fit_in, true);
});
test('fit-in never bypasses resource blocks or the explicit override permission', async () => {
  const store = storage(seed());
  const { slot } = await offer(store);
  store.state.AccessProfile[0].permissions = permissions.filter((p) => p !== 'scheduling.override');
  const payload = {
    patientId: patient.id,
    slotId: slot.id,
    procedureName: 'TEST',
    fitIn: true,
    fitInReason: 'TEST',
  };
  assert.equal((await callCare(store, 'scheduling', 'create_appointment', payload)).status, 403);
  store.state.AccessProfile[0].permissions = permissions;
  store.state.CareScheduleSlot[0].status = 'blocked';
  assert.equal((await callCare(store, 'scheduling', 'create_appointment', payload)).status, 409);
});
test('regulation source must belong to same patient and unit', async () => {
  const store = storage(
    seed({
      RegulationRequest: [
        {
          id: 'BAD-REG',
          organization_id: 'TEST-ORG',
          unit_id: 'OTHER-UNIT',
          patient_id: patient.id,
          status: 'authorized',
        },
      ],
    }),
  );
  const { slot } = await offer(store);
  assert.equal(
    (
      await callCare(store, 'scheduling', 'create_appointment', {
        patientId: patient.id,
        slotId: slot.id,
        procedureName: 'TEST',
        regulationRequestId: 'BAD-REG',
      })
    ).status,
    404,
  );
});
test('check-in requires explicit patient identity confirmation', async () => {
  const store = storage(seed());
  const a = await appointment(store);
  assert.equal(
    (await callCare(store, 'attendance', 'check_in', { appointmentId: a.id })).status,
    400,
  );
});
test('appointment → arrival → episode → queue keeps one patient and one source episode on retry', async () => {
  const store = storage(seed());
  const a = await appointment(store);
  const payload = { appointmentId: a.id, identityConfirmed: true, queueId: 'TEST-QUEUE' };
  const first = await callCare(store, 'attendance', 'check_in', payload);
  assert.equal(first.status, 200, JSON.stringify(first));
  const second = await callCare(store, 'attendance', 'check_in', payload);
  assert.equal(second.status, 200);
  assert.equal(second.data.visit.id, first.data.visit.id);
  assert.equal(second.data.ticket.id, first.data.ticket.id);
  assert.equal(store.state.ClinicalVisit.filter((v) => v.appointment_id === a.id).length, 1);
  assert.equal(store.state.QueueTicket.length, 1);
  assert.equal(store.state.Patient.length, 1);
  assert.equal(store.state.ClinicalAccessGrant.length, 1);
});
test('partial check-in resumes after failure updating appointment, without duplicating visit', async () => {
  const store = storage(seed());
  const a = await appointment(store);
  const payload = { appointmentId: a.id, identityConfirmed: true, commandId: 'RETRY-CHECKIN' };
  store.failNext.push({ entity: 'CareAppointment', operation: 'update' });
  assert.equal((await callCare(store, 'attendance', 'check_in', payload)).status, 500);
  const retry = await callCare(store, 'attendance', 'check_in', payload);
  assert.equal(retry.status, 200, JSON.stringify(retry));
  assert.equal(store.state.ClinicalVisit.filter((v) => v.appointment_id === a.id).length, 1);
});
test('queue partial failure resumes the existing ticket and source event', async () => {
  const store = storage(seed());
  const a = await appointment(store);
  const payload = {
    appointmentId: a.id,
    identityConfirmed: true,
    queueId: 'TEST-QUEUE',
    commandId: 'QUEUE-RETRY',
  };
  store.failNext.push({ entity: 'QueueEvent', operation: 'create' });
  assert.equal((await callCare(store, 'attendance', 'check_in', payload)).status, 500);
  assert.equal((await callCare(store, 'attendance', 'check_in', payload)).status, 200);
  assert.equal(store.state.QueueTicket.length, 1);
  assert.equal(store.state.QueueEvent.length, 1);
});
test('a forged appointment visit pointer is rejected', async () => {
  const store = storage(seed());
  const a = await appointment(store);
  store.state.CareAppointment[0].visit_id = 'BAD-VISIT';
  store.state.ClinicalVisit.push({ ...visit, id: 'BAD-VISIT', patient_id: 'ANOTHER' });
  assert.equal(
    (
      await callCare(store, 'attendance', 'check_in', {
        appointmentId: a.id,
        identityConfirmed: true,
      })
    ).status,
    409,
  );
});

async function guide(store, extra = {}) {
  const result = await callCare(store, 'guides', 'create_authorization', {
    patientId: patient.id,
    visitId: visit.id,
    authorizationType: 'procedure',
    procedureCode: 'TEST-PROC',
    procedureName: 'TEST ONLY Procedure',
    requestedQuantity: 2,
    payerType: 'SUS',
    instrument: 'APAC',
    ...extra,
  });
  assert.equal(result.status, 200, JSON.stringify(result));
  return result.data.authorization;
}
const decision = {
  status: 'authorized',
  authorizationNumber: 'TEST-AUTH-1',
  authorizedQuantity: 2,
  validFrom: '2030-01-01',
  validTo: '2030-01-31',
  evidenceReference: 'TEST ONLY document reference',
  decisionNote: 'TEST ONLY decision received',
};
test('guide cannot be born externally authorized or used without quantity evidence', async () => {
  const store = storage(seed());
  const r = await callCare(store, 'guides', 'create_authorization', {
    patientId: patient.id,
    procedureName: 'TEST',
    procedureCode: 'TEST',
    requestedQuantity: 1,
    status: 'authorized',
  });
  assert.equal(r.status, 400);
  const g = await guide(store);
  assert.equal(
    (
      await callCare(store, 'guides', 'set_authorization_status', {
        authorizationId: g.id,
        status: 'used',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await callCare(store, 'guides', 'set_authorization_status', {
        authorizationId: g.id,
        ...decision,
        evidenceReference: '',
      })
    ).status,
    400,
  );
});
test('guide records decision, quantity, validity and same-episode identity', async () => {
  const store = storage(seed());
  const g = await guide(store);
  const r = await callCare(store, 'guides', 'set_authorization_status', {
    authorizationId: g.id,
    ...decision,
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.authorization.authorized_quantity, 2);
  assert.equal(r.data.authorization.visit_id, visit.id);
  assert.equal(store.state.ClinicalRecord?.length || 0, 0);
});
test('guide refuses impossible or inverted dates', async () => {
  const store = storage(seed());
  const g = await guide(store);
  for (const validFrom of ['2030-02-30', '2030-02-01'])
    assert.equal(
      (
        await callCare(store, 'guides', 'set_authorization_status', {
          authorizationId: g.id,
          ...decision,
          validFrom,
        })
      ).status,
      400,
    );
});

test('bed vacancy means cleaning, not clinical discharge or automatic availability', async () => {
  const store = storage(seed());
  const b = await bed(store);
  const occupied = await callCare(store, 'beds', 'occupy_bed', {
    bedId: b.id,
    visitId: visit.id,
    reason: 'TEST ONLY admission',
  });
  assert.equal(occupied.status, 200, JSON.stringify(occupied));
  const released = await callCare(store, 'beds', 'release_bed', {
    occupancyId: occupied.data.occupancy.id,
    reason: 'TEST ONLY departure',
  });
  assert.equal(released.status, 200, JSON.stringify(released));
  assert.equal(store.state.BedResource[0].availability_status, 'cleaning');
  assert.equal(store.state.ClinicalVisit[0].status, 'open');
  assert.equal(
    (
      await callCare(store, 'beds', 'occupy_bed', {
        bedId: b.id,
        visitId: visit.id,
        reason: 'TEST',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await callCare(store, 'beds', 'set_bed_availability', {
        bedId: b.id,
        status: 'available',
        reason: 'TEST cleaning',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await callCare(store, 'beds', 'set_bed_availability', {
        bedId: b.id,
        status: 'available',
        reason: 'TEST cleaning checked',
        cleaningConfirmed: true,
      })
    ).status,
    200,
  );
});
test('same episode cannot occupy two beds without a transfer', async () => {
  const store = storage(seed());
  const b = await bed(store),
    other = await bed(store, 'BED-2');
  assert.equal(
    (
      await callCare(store, 'beds', 'occupy_bed', {
        bedId: b.id,
        visitId: visit.id,
        reason: 'TEST',
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await callCare(store, 'beds', 'occupy_bed', {
        bedId: other.id,
        visitId: visit.id,
        reason: 'TEST',
      })
    ).status,
    409,
  );
});
test('bed transfer preserves both occupancy histories and leaves old bed cleaning', async () => {
  const store = storage(seed());
  const b = await bed(store),
    other = await bed(store, 'BED-2');
  const first = await callCare(store, 'beds', 'occupy_bed', {
    bedId: b.id,
    visitId: visit.id,
    reason: 'TEST',
  });
  const transfer = await callCare(store, 'beds', 'transfer_bed', {
    occupancyId: first.data.occupancy.id,
    bedId: other.id,
    reason: 'TEST transfer',
  });
  assert.equal(transfer.status, 200, JSON.stringify(transfer));
  assert.equal(store.state.BedOccupancy.filter((r) => r.status === 'active').length, 1);
  assert.equal(store.state.BedResource.find((r) => r.id === b.id).availability_status, 'cleaning');
  assert.equal(store.state.ClinicalVisit[0].bed_occupancy_id, transfer.data.occupancy.id);
});
test('reservation for another episode blocks occupancy', async () => {
  const store = storage(
    seed({ ClinicalVisit: [visit, { ...visit, id: 'OTHER-VISIT', visit_number: 'TEST-V2' }] }),
  );
  const b = await bed(store);
  assert.equal(
    (
      await callCare(store, 'beds', 'reserve_bed', {
        bedId: b.id,
        visitId: 'OTHER-VISIT',
        reservedUntil: '2099-01-01T00:00:00Z',
        reason: 'TEST',
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await callCare(store, 'beds', 'occupy_bed', {
        bedId: b.id,
        visitId: visit.id,
        reason: 'TEST',
      })
    ).status,
    409,
  );
});

async function surgicalPlan(store, extra = {}) {
  const room = await callCare(store, 'surgery', 'create_resource', {
    code: 'OR-1',
    name: 'TEST ONLY Operating Room',
    resourceType: 'operating_room',
  });
  const plan = {
    patientId: patient.id,
    visitId: visit.id,
    procedureCode: 'TEST-PROC',
    procedureName: 'TEST ONLY Surgery',
    scheduledAt: range.start,
    scheduledEnd: range.end,
    roomResourceId: room.data.resource.id,
    teamEngagementIds: ['TEST-ENGAGEMENT'],
    ...extra,
  };
  return { plan, result: await callCare(store, 'surgery', 'create_surgical_case', plan) };
}
test('surgery requires matching episode, room, time interval and verifies conflict', async () => {
  const store = storage(seed());
  const { plan, result } = await surgicalPlan(store);
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal((await callCare(store, 'surgery', 'create_surgical_case', plan)).status, 409);
});
test('surgery progresses through recovery rather than treating in-room as completed', async () => {
  const store = storage(seed());
  const { result } = await surgicalPlan(store);
  const id = result.data.surgical_case.id;
  assert.equal(
    (
      await callCare(store, 'surgery', 'set_surgical_status', {
        caseId: id,
        status: 'completed',
        reason: 'TEST',
      })
    ).status,
    409,
  );
  for (const status of ['confirmed', 'in_room', 'recovery', 'completed']) {
    const r = await callCare(store, 'surgery', 'set_surgical_status', {
      caseId: id,
      status,
      reason: 'TEST ONLY human operational confirmation',
    });
    assert.equal(r.status, 200, JSON.stringify(r));
  }
  assert.equal(store.state.ClinicalVisit[0].status, 'open');
});
test('maintenance-blocked asset cannot be booked for surgery', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const order = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_order',
    assetId: a.id,
    maintenanceType: 'corrective',
    priority: 'normal',
    problemDescription: 'TEST fault',
    blocksUse: true,
  });
  assert.equal(order.status, 200, JSON.stringify(order));
  const { result } = await surgicalPlan(store, { equipmentAssetIds: [a.id] });
  assert.equal(result.status, 409);
});
test('maintenance started after planning is checked again before surgery confirmation', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const { result } = await surgicalPlan(store, { equipmentAssetIds: [a.id] });
  assert.equal(result.status, 200);
  await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_order',
    assetId: a.id,
    problemDescription: 'TEST fault',
    blocksUse: true,
  });
  assert.equal(
    (
      await callCare(store, 'surgery', 'set_surgical_status', {
        caseId: result.data.surgical_case.id,
        status: 'confirmed',
        reason: 'TEST',
      })
    ).status,
    409,
  );
});

test('asset physical transfer preserves identity and history, without financial writes', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const r = await invoke(store, 'assets', {
    area: 'assets',
    action: 'transfer_asset',
    assetId: a.id,
    location: 'TEST New location',
    responsibleUserId: user.id,
    reason: 'TEST transfer',
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.asset.id, a.id);
  assert.ok(
    store.state.HospitalAssetEvent.some(
      (e) => e.from_location === 'TEST Location' && e.to_location === 'TEST New location',
    ),
  );
  assert.equal(
    store.writes.some((w) =>
      ['FinancialTitle', 'FinancialSettlement', 'InventoryMovement'].includes(w.entity),
    ),
    false,
  );
});
test('completing one OS never releases an asset while another blocking OS exists', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const first = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_order',
    assetId: a.id,
    problemDescription: 'TEST first',
    blocksUse: true,
    assignedTo: user.id,
  });
  await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_order',
    assetId: a.id,
    problemDescription: 'TEST second',
    blocksUse: true,
  });
  let r = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'set_order_status',
    orderId: first.data.order.id,
    status: 'in_progress',
    assignedTo: user.id,
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  r = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'set_order_status',
    orderId: first.data.order.id,
    status: 'completed',
    resolution: 'TEST execution complete',
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(store.state.HospitalAsset[0].status, 'maintenance');
  assert.equal(
    (
      await invoke(store, 'assets', {
        area: 'assets',
        action: 'release_asset',
        assetId: a.id,
        reason: 'TEST release',
      })
    ).status,
    409,
  );
});
test('OS requires accountable assignment and completion narrative', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const r = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_order',
    assetId: a.id,
    problemDescription: 'TEST',
  });
  assert.equal(
    (
      await invoke(store, 'assets', {
        area: 'maintenance',
        action: 'set_order_status',
        orderId: r.data.order.id,
        status: 'in_progress',
      })
    ).status,
    400,
  );
});
test('preventive plan uses declared interval and generates one work order per due cycle', async () => {
  const store = storage(seed());
  const a = await asset(store);
  const r = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'create_plan',
    assetId: a.id,
    name: 'TEST plan',
    maintenanceType: 'inspection',
    intervalDays: 30,
    nextDueOn: '2020-01-01',
    referenceNote: 'TEST ONLY manufacturer plan',
    blocksUse: false,
  });
  assert.equal(r.status, 200, JSON.stringify(r));
  const one = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'generate_plan_order',
    planId: r.data.plan.id,
  });
  const two = await invoke(store, 'assets', {
    area: 'maintenance',
    action: 'generate_plan_order',
    planId: r.data.plan.id,
  });
  assert.equal(one.status, 200, JSON.stringify(one));
  assert.equal(two.data.order.id, one.data.order.id);
  assert.equal(store.state.MaintenanceWorkOrder.length, 1);
});
test('asset workspace requires scoped unit and never grants clinical access', async () => {
  const store = storage(seed());
  assert.equal(
    (await invoke(store, 'assets', { area: 'assets', action: 'workspace', unitId: 'OTHER-UNIT' }))
      .status,
    403,
  );
  const before = store.state.ClinicalAccessGrant.length;
  await asset(store);
  assert.equal(store.state.ClinicalAccessGrant.length, before);
});

test('the first team member is not silently assigned as surgeon', async () => {
  const store = storage(seed());
  const { result } = await surgicalPlan(store);
  assert.equal(result.status, 200);
  assert.equal(result.data.surgical_case.surgeon_professional_id, '');
  assert.equal(result.data.surgical_case.surgeon_engagement_id, '');
});

test('surgeon is derived only from the explicitly selected valid engagement', async () => {
  const store = storage(seed());
  const { result } = await surgicalPlan(store, { surgeonEngagementId: 'TEST-ENGAGEMENT' });
  assert.equal(result.status, 200);
  assert.equal(result.data.surgical_case.surgeon_professional_id, 'TEST-PROVIDER');
});

test('the same professional with another engagement cannot join overlapping surgical cases', async () => {
  const store = storage(seed());
  store.state.ProfessionalEngagement.push({
    ...store.state.ProfessionalEngagement[0],
    id: 'SECOND-ENGAGEMENT',
  });
  const { result } = await surgicalPlan(store);
  assert.equal(result.status, 200);
  const room = await callCare(store, 'surgery', 'create_resource', {
    code: 'OR-2',
    name: 'TEST ONLY other room',
    resourceType: 'operating_room',
  });
  const other = await callCare(store, 'surgery', 'create_surgical_case', {
    patientId: patient.id,
    visitId: visit.id,
    procedureName: 'TEST ONLY overlap',
    scheduledAt: range.start,
    scheduledEnd: range.end,
    roomResourceId: room.data.resource.id,
    teamEngagementIds: ['SECOND-ENGAGEMENT'],
  });
  assert.equal(other.status, 409);
});
