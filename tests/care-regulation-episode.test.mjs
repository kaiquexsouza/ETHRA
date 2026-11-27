import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, offer } from './hospital-operations-fixture.mjs';

const regulation = {
  id: 'TEST-REG',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  request_number: 'TEST-REG-001',
  request_type: 'consultation',
  priority: 'elective',
  status: 'authorized',
  mira_status: 'pending',
  clinical_summary: 'PRIVATE REGULATORY NARRATIVE',
  requested_by_user_id: user.id,
  requested_at: '2026-01-01T00:00:00Z',
  authorization_number: 'TEST REGULATION REF',
};
async function scheduled(store, extra = {}) {
  const { slot } = await offer(store);
  const body = {
    area: 'scheduling',
    action: 'create_appointment',
    patientId: patient.id,
    slotId: slot.id,
    appointmentType: 'consultation',
    procedureCode: 'TEST-PROC',
    procedureName: 'TEST ONLY appointment',
    regulationRequestId: regulation.id,
    ...extra,
  };
  return { body, result: await invoke(store, 'care', body) };
}
async function arrived(store) {
  const { result } = await scheduled(store);
  assert.equal(result.status, 200, JSON.stringify(result));
  const reception = await invoke(store, 'care', {
    area: 'attendance',
    action: 'check_in',
    appointmentId: result.data.appointment.id,
    identityConfirmed: true,
    queueId: 'TEST-QUEUE',
  });
  assert.equal(reception.status, 200, JSON.stringify(reception));
  return reception;
}

test('regulation → offer → attendance shares patient and episode but never marks external transmission', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const reception = await arrived(store);
  assert.equal(store.state.RegulationRequest[0].status, 'attended');
  assert.equal(store.state.RegulationRequest[0].visit_id, reception.data.visit.id);
  assert.equal(store.state.RegulationRequest[0].appointment_id, reception.data.appointment.id);
  assert.equal(store.state.RegulationRequest[0].mira_status, 'pending');
  assert.equal(store.state.RegulationRequest[0].clinical_summary, 'PRIVATE REGULATORY NARRATIVE');
  assert.equal(store.state.RegulationEvent.length, 2);
  assert.equal(store.state.Patient.length, 1);
  const episode = store.state.ClinicalVisit.find((row) => row.id === reception.data.visit.id);
  assert.equal(episode.regulation_request_id, regulation.id);
  assert.ok(!JSON.stringify(episode).includes('PRIVATE REGULATORY NARRATIVE'));
  await invoke(store, 'care', {
    area: 'attendance',
    action: 'check_in',
    appointmentId: reception.data.appointment.id,
    identityConfirmed: true,
  });
  assert.equal(store.state.RegulationEvent.length, 2);
});

test('arrival creates an episode that can receive a signed human triage before clinical service starts', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const reception = await arrived(store);
  const visitId = reception.data.visit.id;

  assert.equal(store.state.ClinicalVisit.find((row) => row.id === visitId)?.status, 'open');

  const triage = await invoke(store, 'clinical', {
    action: 'sign_record',
    patientId: patient.id,
    visitId,
    record_type: 'triage',
    content: {
      chief_complaint: 'TEST ONLY complaint recorded by clinician',
      priority_label: 'TEST ONLY human classification',
      pain_score: 2,
      systolic: 118,
      diastolic: 76,
      heart_rate: 74,
      source: 'client-value-must-be-normalized',
    },
  });

  assert.equal(triage.status, 200, JSON.stringify(triage));
  assert.equal(triage.data.record.record_type, 'triage');
  assert.equal(triage.data.record.patient_id, patient.id);
  assert.equal(triage.data.record.visit_id, visitId);
  assert.equal(triage.data.record.content.source, 'human_recorded');
  assert.equal(triage.data.record.content.priority_label, 'TEST ONLY human classification');
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
});

test('failure after appointment creation resumes the same appointment and regulatory link', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  store.failNext.push({ entity: 'RegulationRequest', operation: 'update' });
  const { body, result } = await scheduled(store, { commandId: 'REG-RETRY' });
  assert.equal(result.status, 500);
  assert.equal(store.state.CareAppointment.length, 1);
  const retry = await invoke(store, 'care', body);
  assert.equal(retry.status, 200, JSON.stringify(retry));
  assert.equal(store.state.CareAppointment.length, 1);
  assert.equal(store.state.RegulationRequest[0].appointment_id, retry.data.appointment.id);
  assert.equal(store.state.RegulationEvent.length, 1);
});

test('the same regulatory request cannot silently create a second appointment', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const { body, result } = await scheduled(store);
  assert.equal(result.status, 200);
  assert.equal((await invoke(store, 'care', body)).status, 409);
  assert.equal(store.state.CareAppointment.length, 1);
});

test('cancelled regulatory origin blocks arrival rather than recreating an episode', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const { result } = await scheduled(store);
  assert.equal(result.status, 200);
  store.state.RegulationRequest[0].status = 'cancelled';
  const reception = await invoke(store, 'care', {
    area: 'attendance',
    action: 'check_in',
    appointmentId: result.data.appointment.id,
    identityConfirmed: true,
  });
  assert.equal(reception.status, 409);
  assert.equal(
    store.state.ClinicalVisit.filter((row) => row.appointment_id === result.data.appointment.id)
      .length,
    0,
  );
});

test('signed clinical discharge closes the linked appointment without releasing a bed', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const reception = await arrived(store);
  const bedResult = await invoke(store, 'care', {
    area: 'beds',
    action: 'create_bed',
    code: 'CLOSE-BED',
    name: 'TEST ONLY Bed',
  });
  const occupied = await invoke(store, 'care', {
    area: 'beds',
    action: 'occupy_bed',
    bedId: bedResult.data.bed.id,
    visitId: reception.data.visit.id,
    reason: 'TEST ONLY occupancy',
  });
  assert.equal(occupied.status, 200, JSON.stringify(occupied));
  const closed = await invoke(store, 'clinical', {
    action: 'close_visit',
    patientId: patient.id,
    visitId: reception.data.visit.id,
    summary: 'TEST ONLY completed episode narrative',
  });
  assert.equal(closed.status, 200, JSON.stringify(closed));
  assert.equal(closed.data.care_projection.status, 'completed');
  assert.equal(store.state.CareAppointment[0].status, 'completed');
  assert.equal(store.state.BedResource[0].availability_status, 'occupied');
  assert.equal(
    store.state.ClinicalRecord.filter(
      (row) => row.record_type === 'discharge' && row.status === 'signed',
    ).length,
    1,
  );
  assert.ok(
    !JSON.stringify(store.state.CareOperationEvent).includes('completed episode narrative'),
  );
  const again = await invoke(store, 'clinical', {
    action: 'close_visit',
    patientId: patient.id,
    visitId: reception.data.visit.id,
  });
  assert.equal(again.status, 200);
  assert.equal(again.data.already_closed, true);
  assert.equal(
    store.state.ClinicalRecord.filter((row) => row.record_type === 'discharge').length,
    1,
  );
});

test('closing an already-closed episode still requires clinical authorization', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const reception = await arrived(store);
  store.state.ClinicalVisit.find((row) => row.id === reception.data.visit.id).status = 'completed';
  store.state.ClinicalAccessGrant = [];
  const result = await invoke(store, 'clinical', {
    action: 'close_visit',
    patientId: patient.id,
    visitId: reception.data.visit.id,
  });
  assert.equal(result.status, 403);
  assert.notEqual(store.state.CareAppointment[0].status, 'completed');
});

test('bed history includes occupancy, departure and hygiene evidence, not only bed registration', async () => {
  const store = storage(seed({ RegulationRequest: [regulation] }));
  const reception = await arrived(store);
  const bed = (
    await invoke(store, 'care', {
      area: 'beds',
      action: 'create_bed',
      code: 'HIST-BED',
      name: 'TEST ONLY Bed',
    })
  ).data.bed;
  const occupied = await invoke(store, 'care', {
    area: 'beds',
    action: 'occupy_bed',
    bedId: bed.id,
    visitId: reception.data.visit.id,
    reason: 'TEST occupancy',
  });
  await invoke(store, 'care', {
    area: 'beds',
    action: 'release_bed',
    occupancyId: occupied.data.occupancy.id,
    reason: 'TEST departure',
  });
  await invoke(store, 'care', {
    area: 'beds',
    action: 'set_bed_availability',
    bedId: bed.id,
    status: 'available',
    cleaningConfirmed: true,
    reason: 'TEST hygiene confirmed',
  });
  const result = await invoke(store, 'care', {
    area: 'beds',
    action: 'history',
    entityType: 'BedResource',
    entityId: bed.id,
  });
  assert.equal(result.status, 200);
  const actions = result.data.events.map((row) => row.action);
  for (const action of [
    'bed_created',
    'bed_occupied',
    'bed_vacated_requires_cleaning',
    'bed_cleaning_confirmed',
  ])
    assert.ok(actions.includes(action), action);
});
