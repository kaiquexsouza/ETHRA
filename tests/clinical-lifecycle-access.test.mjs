import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';

const record = {
  id: 'TEST-LIFECYCLE-RECORD',
  organization_id: patient.organization_id,
  unit_id: patient.unit_id,
  patient_id: patient.id,
  visit_id: visit.id,
  record_type: 'nursing_diagnosis',
  author_user_id: user.id,
  author_name: 'TEST ONLY Nurse',
  authored_at: '2026-01-01T00:00:00Z',
  content: { diagnosis: 'TEST ONLY author content', text: 'TEST ONLY author content' },
  status: 'signed',
  version: 2,
  signed_at: '2026-01-01T01:00:00Z',
  signature_id: 'TEST-ORIGINAL-SIGNATURE',
  payload_hash: 'TEST-ORIGINAL-HASH',
  legal_hold: true,
};
const caseSeed = (action, extra = {}) => {
  const initial = seed();
  return seed({
    AccessProfile: [
      {
        ...initial.AccessProfile[0],
        permissions: [...initial.AccessProfile[0].permissions, 'screen.clinical'],
      },
    ],
    ClinicalAccessGrant: [{ ...initial.ClinicalAccessGrant[0], clinical_role: 'nurse' }],
    ClinicalVisit: [{ ...visit, status: 'in_progress' }],
    ClinicalRecord:
      action === 'close_visit'
        ? []
        : [{ ...record, status: action === 'discard_draft' ? 'draft' : 'signed' }],
    ...extra,
  });
};
const command = (action, extra = {}) => ({
  action,
  patientId: patient.id,
  visitId: visit.id,
  recordId: record.id,
  draftId: record.id,
  reason: 'TEST ONLY justified correction',
  summary: 'TEST ONLY completed episode',
  ...extra,
});
const noWrite = async (store, action, actor = user, extra = {}) => {
  const result = await invoke(store, 'clinical', command(action, extra), actor);
  assert.equal(result.status, 403, JSON.stringify(result));
  assert.equal(result.data.record, undefined);
  assert.equal(result.data.draft, undefined);
  assert.equal(store.writes.length, 0);
};

for (const action of ['discard_draft', 'mark_record_error', 'close_visit']) {
  for (const [name, change] of [
    [
      'no clinical grant',
      (s) => {
        s.ClinicalAccessGrant = [];
      },
    ],
    [
      'revoked grant',
      (s) => {
        s.ClinicalAccessGrant[0].status = 'revoked';
      },
    ],
    [
      'expired grant',
      (s) => {
        s.ClinicalAccessGrant[0].ends_at = '2000-01-01T00:00:00Z';
      },
    ],
    [
      'other organization grant',
      (s) => {
        s.ClinicalAccessGrant[0].organization_id = 'FOREIGN-ORG';
      },
    ],
    [
      'other unit grant',
      (s) => {
        s.ClinicalAccessGrant[0].unit_id = 'OTHER-UNIT';
      },
    ],
    [
      'audit-only scope',
      (s) => {
        s.ClinicalAccessGrant[0].access_scope = 'audit';
      },
    ],
    [
      'unrelated care team',
      (s) => {
        s.ClinicalAccessGrant[0].access_scope = 'care_team';
        s.ClinicalVisit[0].responsible_user_id = 'OTHER';
        s.ClinicalVisit[0].care_team_user_ids = [];
      },
    ],
  ]) {
    test(`${action}: administrator cannot bypass ${name}`, async () => {
      const initial = caseSeed(action);
      change(initial);
      const store = storage(initial);
      await noWrite(store, action, { ...user, role: 'admin' });
    });
  }
  test(`${action}: explicit preview is read-only even for a clinically granted administrator`, async () => {
    await noWrite(storage(caseSeed(action)), action, { ...user, role: 'admin' }, { preview: true });
  });
  for (const [name, change] of [
    [
      'inactive profile',
      (s) => {
        s.AccessProfile[0].status = 'inactive';
      },
    ],
    [
      'clinical permission removed',
      (s) => {
        s.AccessProfile[0].permissions = ['screen.billing'];
      },
    ],
    [
      'unit membership revoked',
      (s) => {
        s.UserUnit[0].status = 'inactive';
      },
    ],
  ]) {
    test(`${action}: active clinical grant does not override ${name}`, async () => {
      const initial = caseSeed(action);
      change(initial);
      await noWrite(storage(initial), action);
    });
  }
  test(`${action}: current authorized actor retains the normal workflow`, async () => {
    const store = storage(caseSeed(action));
    const before = structuredClone(store.state.ClinicalRecord[0]);
    const result = await invoke(store, 'clinical', command(action));
    assert.equal(result.status, 200, JSON.stringify(result));
    if (action === 'close_visit') {
      assert.equal(result.data.visit.status, 'completed');
      assert.equal(
        store.state.ClinicalRecord.filter((r) => r.record_type === 'discharge').length,
        1,
      );
      assert.equal(result.data.record.author_user_id, user.id);
    } else {
      const row = store.state.ClinicalRecord[0];
      assert.deepEqual(row.content, before.content);
      assert.equal(row.author_user_id, before.author_user_id);
      assert.equal(row.signature_id, before.signature_id);
      assert.equal(row.payload_hash, before.payload_hash);
      assert.equal(row.legal_hold, true);
      assert.equal(row.version, before.version + 1);
      assert.equal(row.status, action === 'discard_draft' ? 'cancelled' : 'entered_in_error');
      assert.equal(store.state.ClinicalRecord.length, 1);
    }
    assert.equal(store.state.ClinicalAccessLog.length, 1);
    assert.equal(
      store.writes.some((w) => w.operation === 'delete'),
      false,
    );
  });
  test(`${action}: global administrator with explicit clinical grant is not denied by its textual organization`, async () => {
    const store = storage(caseSeed(action));
    const result = await invoke(store, 'clinical', command(action), {
      ...user,
      role: 'admin',
      organization_id: 'GLOBAL-ADMIN-LABEL',
    });
    assert.equal(result.status, 200, JSON.stringify(result));
  });
}
for (const action of ['discard_draft', 'mark_record_error']) {
  test(`${action}: even a granted administrator cannot alter another professional author`, async () => {
    const initial = caseSeed(action);
    initial.ClinicalRecord[0].author_user_id = 'OTHER-AUTHOR';
    await noWrite(storage(initial), action, { ...user, role: 'admin' });
  });
  test(`${action}: a different clinical role cannot alter an old nursing record`, async () => {
    const initial = caseSeed(action);
    initial.ClinicalAccessGrant[0].clinical_role = 'physician';
    await noWrite(storage(initial), action);
  });
  test(`${action}: divergent record context is rejected before writing`, async () => {
    for (const patch of [
      { unit_id: 'OTHER-UNIT' },
      { organization_id: 'FOREIGN-ORG' },
      { visit_id: 'MISSING-VISIT' },
    ]) {
      const initial = caseSeed(action);
      Object.assign(initial.ClinicalRecord[0], patch);
      const store = storage(initial);
      const result = await invoke(store, 'clinical', command(action));
      assert.ok([403, 404, 409].includes(result.status), JSON.stringify(result));
      assert.equal(store.writes.length, 0);
    }
  });
}
test('closed encounter retry revalidates authorization before repairing its appointment', async () => {
  const initial = caseSeed('close_visit', { ClinicalAccessGrant: [] });
  initial.ClinicalVisit[0].status = 'completed';
  initial.ClinicalVisit[0].appointment_id = 'TEST-APPT';
  initial.CareAppointment = [
    {
      id: 'TEST-APPT',
      organization_id: patient.organization_id,
      unit_id: patient.unit_id,
      patient_id: patient.id,
      visit_id: visit.id,
      status: 'in_service',
    },
  ];
  const store = storage(initial);
  await noWrite(store, 'close_visit', { ...user, role: 'admin' });
  assert.equal(store.state.CareAppointment[0].status, 'in_service');
});
test('clinical pharmacy grant alone cannot close an encounter', async () => {
  const initial = caseSeed('close_visit');
  initial.ClinicalAccessGrant[0].clinical_role = 'pharmacy';
  await noWrite(storage(initial), 'close_visit');
});
for (const action of ['save_draft', 'sign_record']) {
  for (const [name, change] of [
    [
      'unit membership revoked',
      (s) => {
        s.UserUnit[0].status = 'inactive';
      },
    ],
    [
      'clinical permission removed',
      (s) => {
        s.AccessProfile[0].permissions = ['screen.billing'];
      },
    ],
  ]) {
    test(`${action}: the central session policy also rejects ${name}`, async () => {
      const initial = caseSeed(action, { ClinicalRecord: [] });
      change(initial);
      const store = storage(initial);
      await noWrite(store, action, user, {
        record_type: 'nursing_diagnosis',
        content: record.content,
      });
    });
  }
}
