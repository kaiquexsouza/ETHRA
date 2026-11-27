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
  professional_engagement_id: 'TEST-ENGAGEMENT',
  notes: 'PRIVATE APPOINTMENT NOTE',
};
const body = {
  area: 'attendance',
  action: 'check_in',
  appointmentId: appointment.id,
  identityConfirmed: true,
};
function fixture() {
  const store = storage(seed({ CareAppointment: [appointment], ClinicalVisit: [] }));
  const db = store.db;
  store.reads = [];
  store.db = new Proxy(db, {
    get(target, name) {
      const entity = target[name];
      return {
        ...entity,
        async filter(...args) {
          store.reads.push({ entity: name, args: structuredClone(args) });
          return entity.filter(...args);
        },
      };
    },
  });
  return store;
}
const businessWrites = (s) => s.writes.filter((w) => w.entity !== 'CommandExecution');
function grant(s) {
  return s.state.ClinicalAccessGrant[0];
}
for (const [label, modify, patch] of [
  [
    'admin without grant',
    (s) => {
      s.state.ClinicalAccessGrant = [];
      return { ...user, role: 'admin' };
    },
  ],
  [
    'admin simulated persona',
    (s) => ({ ...user, role: 'admin' }),
    { previewPermissions: ['screen.attendance', 'attendance.manage'] },
  ],
  ['preview marker', () => user, { preview: true }],
  [
    'billing role with unit scope',
    (s) => {
      grant(s).clinical_role = 'billing';
    },
  ],
  [
    'auditor with unit scope',
    (s) => {
      grant(s).clinical_role = 'auditor';
    },
  ],
  [
    'physician registration scope',
    (s) => {
      grant(s).access_scope = 'registration';
    },
  ],
  [
    'registration unit scope',
    (s) => {
      grant(s).clinical_role = 'registration';
    },
  ],
  [
    'registration missing attendance screen',
    (s) => {
      grant(s).clinical_role = 'registration';
      grant(s).access_scope = 'registration';
      s.state.AccessProfile[0].permissions = ['attendance.manage'];
    },
  ],
  [
    'missing attendance write',
    (s) => {
      s.state.AccessProfile[0].permissions = ['screen.clinical', 'screen.attendance'];
    },
  ],
  [
    'no clinical screen for physician',
    (s) => {
      s.state.AccessProfile[0].permissions = ['screen.attendance', 'attendance.manage'];
    },
  ],
  [
    'care team scope cannot run desk',
    (s) => {
      grant(s).access_scope = 'care_team';
    },
  ],
  ['inactive operator', () => ({ ...user, status: 'inactive' })],
  [
    'expired grant',
    (s) => {
      grant(s).ends_at = '2000-01-01';
    },
  ],
  [
    'future grant',
    (s) => {
      grant(s).starts_at = '2100-01-01';
    },
  ],
  [
    'malformed grant validity',
    (s) => {
      grant(s).starts_at = 'invalid';
    },
  ],
  [
    'revoked unit',
    (s) => {
      s.state.UserUnit = [];
    },
  ],
  [
    'foreign organization grant',
    (s) => {
      grant(s).organization_id = 'FOREIGN-ORG';
    },
  ],
  [
    'foreign unit grant',
    (s) => {
      grant(s).unit_id = 'OTHER-UNIT';
    },
  ],
  ['explicit conflicting organization', () => user, { organizationId: 'FOREIGN-ORG' }],
  [
    'excessive grants',
    (s) => {
      s.state.ClinicalAccessGrant = Array.from({ length: 101 }, (_, i) => ({
        ...grant(s),
        id: `G-${i}`,
      }));
    },
  ],
])
  test(`reception actor rejects ${label} before patient and command access`, async () => {
    const s = fixture();
    const actor = modify(s) || user;
    const result = await invoke(s, 'care', { ...body, ...patch }, actor);
    assert.equal(result.status, 403, JSON.stringify(result));
    assert.equal(s.writes.length, 0);
    assert.ok(
      !s.reads.some((r) =>
        ['Patient', 'ClinicalVisit', 'CareAppointment', 'CommandExecution'].includes(r.entity),
      ),
    );
  });

function registration(s) {
  grant(s).clinical_role = 'registration';
  grant(s).access_scope = 'registration';
  s.state.AccessProfile[0].permissions = ['screen.attendance', 'attendance.manage', 'queue.manage'];
}
function assignOther(s) {
  registration(s);
  const candidate = { ...user, id: 'TEST-AUTHOR', access_profile_id: 'AUTHOR-PROFILE' };
  s.state.User.push(candidate);
  s.state.HealthProfessional[0].user_id = candidate.id;
  s.state.AccessProfile.push({
    id: 'AUTHOR-PROFILE',
    organization_id: 'TEST-ORG',
    status: 'active',
    permissions: ['screen.clinical'],
  });
  s.state.UserUnit.push({ ...s.state.UserUnit[0], id: 'AUTHOR-LINK', user_id: candidate.id });
  s.state.ClinicalAccessGrant.push({
    ...grant(s),
    id: 'AUTHOR-GRANT',
    user_id: candidate.id,
    clinical_role: 'physician',
    access_scope: 'unit',
  });
  return { candidate, grant: s.state.ClinicalAccessGrant[1], profile: s.state.AccessProfile[1] };
}
for (const [label, modify] of [
  [
    'missing user',
    (s, c) => {
      s.state.User = s.state.User.filter((u) => u.id !== c.candidate.id);
    },
  ],
  [
    'inactive user',
    (s, c) => {
      c.candidate.status = 'inactive';
    },
  ],
  [
    'foreign organization',
    (s, c) => {
      c.candidate.organization_id = 'FOREIGN-ORG';
    },
  ],
  [
    'inactive profile',
    (s, c) => {
      c.profile.status = 'inactive';
    },
  ],
  [
    'missing clinical screen',
    (s, c) => {
      c.profile.permissions = [];
    },
  ],
  [
    'missing unit',
    (s, c) => {
      s.state.UserUnit = s.state.UserUnit.filter((u) => u.user_id !== c.candidate.id);
    },
  ],
  [
    'revoked grant',
    (s, c) => {
      c.grant.status = 'revoked';
    },
  ],
  [
    'expired grant',
    (s, c) => {
      c.grant.ends_at = '2000-01-01';
    },
  ],
  [
    'future grant',
    (s, c) => {
      c.grant.starts_at = '2100-01-01';
    },
  ],
  [
    'foreign grant',
    (s, c) => {
      c.grant.organization_id = 'FOREIGN-ORG';
    },
  ],
  [
    'other unit',
    (s, c) => {
      c.grant.unit_id = 'OTHER-UNIT';
    },
  ],
  [
    'billing role',
    (s, c) => {
      c.grant.clinical_role = 'billing';
    },
  ],
  [
    'auditor role',
    (s, c) => {
      c.grant.clinical_role = 'auditor';
    },
  ],
  [
    'audit scope',
    (s, c) => {
      c.grant.access_scope = 'audit';
    },
  ],
  [
    'registration scope',
    (s, c) => {
      c.grant.clinical_role = 'registration';
      c.grant.access_scope = 'registration';
    },
  ],
  [
    'admin without grant',
    (s, c) => {
      c.candidate.role = 'admin';
      s.state.ClinicalAccessGrant = s.state.ClinicalAccessGrant.filter(
        (g) => g.user_id !== c.candidate.id,
      );
    },
  ],
])
  test(`reception does not assign author with ${label}`, async () => {
    const s = fixture(),
      c = assignOther(s);
    modify(s, c);
    const result = await invoke(s, 'care', body);
    assert.ok([403, 409].includes(result.status), JSON.stringify(result));
    assert.equal(businessWrites(s).length, 0);
  });

test('registration receives without becoming clinical team; assigned author is already authorized', async () => {
  const s = fixture(),
    c = assignOther(s);
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  const v = s.state.ClinicalVisit[0];
  assert.equal(v.responsible_user_id, c.candidate.id);
  assert.deepEqual(v.care_team_user_ids, [c.candidate.id]);
  assert.equal(v.status, 'open');
  assert.equal(s.state.ClinicalAccessGrant.length, 2);
  assert.ok(!JSON.stringify(r.data).includes('PRIVATE'));
});
test('registration without professional link creates an open episode without implicit author', async () => {
  const s = fixture();
  registration(s);
  s.state.CareAppointment[0].professional_engagement_id = '';
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.ClinicalVisit[0].responsible_user_id, '');
  assert.deepEqual(s.state.ClinicalVisit[0].care_team_user_ids, []);
});
test('care-team author can be designated by an authorized registration operator', async () => {
  const s = fixture(),
    c = assignOther(s);
  c.grant.access_scope = 'care_team';
  assert.equal((await invoke(s, 'care', body)).status, 200);
});
test('compatible second grant is considered', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant.unshift({ ...grant(s), id: 'G-AUDITOR', clinical_role: 'auditor' });
  assert.equal((await invoke(s, 'care', body)).status, 200);
});
test('global administrator with a real registration grant retains reception authorization', async () => {
  const s = fixture();
  registration(s);
  s.state.CareAppointment[0].professional_engagement_id = '';
  const r = await invoke(s, 'care', body, {
    ...user,
    role: 'admin',
    organization_id: 'GLOBAL ADMIN LABEL',
  });
  assert.equal(r.status, 200, JSON.stringify(r));
});
test('completed command cannot bypass a revoked clinical grant', async () => {
  const s = fixture();
  const command = { ...body, commandId: 'TEST-REPLAY' };
  assert.equal((await invoke(s, 'care', command, { ...user, role: 'admin' })).status, 200);
  s.state.ClinicalAccessGrant = [];
  s.writes.length = 0;
  s.reads.length = 0;
  const r = await invoke(s, 'care', command, { ...user, role: 'admin' });
  assert.equal(r.status, 403);
  assert.equal(s.writes.length, 0);
  assert.ok(!s.reads.some((r) => r.entity === 'CommandExecution'));
});
test('reception does not start a new visit for completed appointment missing its visit', async () => {
  const s = fixture();
  s.state.CareAppointment[0].status = 'completed';
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 409);
  assert.equal(businessWrites(s).length, 0);
});
test('inverse episode and appointment pointer must agree before writes', async () => {
  const s = fixture();
  s.state.CareAppointment[0].visit_id = 'TEST-VISIT';
  s.state.ClinicalVisit = [
    { ...visit, appointment_id: '' },
    { ...visit, id: 'INVERSE-VISIT', appointment_id: appointment.id },
  ];
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 409);
  assert.equal(businessWrites(s).length, 0);
});
test('retry links an in-progress episode as in-service, never completed', async () => {
  const s = fixture();
  s.state.ClinicalVisit = [{ ...visit, status: 'in_progress', appointment_id: appointment.id }];
  const r = await invoke(s, 'care', body);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(s.state.CareAppointment[0].status, 'in_service');
  assert.equal(s.state.ClinicalVisit.length, 1);
});
test('lookup of source episodes is limited and projects only operational metadata', async () => {
  const s = fixture();
  assert.equal((await invoke(s, 'care', body)).status, 200);
  const r = s.reads.find(
    (r) => r.entity === 'ClinicalVisit' && r.args[0].appointment_id === appointment.id,
  );
  assert.equal(r.args[2], 2);
  assert.ok(Array.isArray(r.args[4]));
  assert.ok(!r.args[4].includes('reason'));
});

test('persisted legacy check-in replies are minimized after current authorization', async () => {
  const s = fixture(),
    command = { ...body, commandId: 'LEGACY-REPLAY' };
  assert.equal((await invoke(s, 'care', command)).status, 200);
  const cached = s.state.CommandExecution[0].result.data;
  cached.appointment.notes = 'LEGACY PRIVATE NOTE';
  cached.visit.reason = 'LEGACY PRIVATE REASON';
  cached.ticket = {
    id: 'TICKET',
    ticket_code: 'T1',
    status: 'waiting',
    patient_name: 'LEGACY PRIVATE NAME',
  };
  cached.arbitrary = 'LEGACY PRIVATE EXTRA';
  s.writes.length = 0;
  const r = await invoke(s, 'care', command);
  assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.data).includes('LEGACY PRIVATE'));
  assert.equal(r.data.idempotent, true);
  assert.equal(s.writes.length, 0);
});
test('completed command is unavailable after attendance permission removal', async () => {
  const s = fixture(),
    command = { ...body, commandId: 'PERMISSION-REPLAY' };
  assert.equal((await invoke(s, 'care', command)).status, 200);
  s.state.AccessProfile[0].permissions = ['screen.clinical'];
  s.writes.length = 0;
  assert.equal((await invoke(s, 'care', command)).status, 403);
  assert.equal(s.writes.length, 0);
});
test('break-glass does not authorize reception without a real grant', async () => {
  const s = fixture();
  s.state.ClinicalAccessGrant = [];
  s.state.BreakGlassAccess = [
    {
      user_id: user.id,
      patient_id: patient.id,
      unit_id: 'TEST-UNIT',
      organization_id: 'TEST-ORG',
      status: 'active',
      expires_at: '2100-01-01',
    },
  ];
  assert.equal((await invoke(s, 'care', body, { ...user, role: 'admin' })).status, 403);
  assert.equal(s.writes.length, 0);
});
for (const status of ['arrived', 'in_service'])
  test(`missing episode for ${status} requires reconciliation without new writes`, async () => {
    const s = fixture();
    s.state.CareAppointment[0].status = status;
    assert.equal((await invoke(s, 'care', body)).status, 409);
    assert.equal(businessWrites(s).length, 0);
  });
for (const status of ['cancelled', 'unknown'])
  test(`existing ${status} episode cannot be reconciled as completed`, async () => {
    const s = fixture();
    s.state.ClinicalVisit = [{ ...visit, status, appointment_id: appointment.id }];
    assert.equal((await invoke(s, 'care', body)).status, 409);
    assert.equal(businessWrites(s).length, 0);
  });
test('source lookup refuses duplicate episodes without writing', async () => {
  const s = fixture();
  s.state.ClinicalVisit = [
    { ...visit, appointment_id: appointment.id },
    { ...visit, id: 'DUPLICATE', appointment_id: appointment.id },
  ];
  assert.equal((await invoke(s, 'care', body)).status, 409);
  assert.equal(businessWrites(s).length, 0);
});
test('author account lookup requests only current authorization metadata', async () => {
  const s = fixture();
  assignOther(s);
  assert.equal((await invoke(s, 'care', body)).status, 200);
  const r = s.reads.find((r) => r.entity === 'User' && r.args[0].id === 'TEST-AUTHOR');
  assert.equal(r.args[2], 2);
  assert.deepEqual(r.args[4], ['id', 'status', 'role', 'organization_id', 'access_profile_id']);
});
