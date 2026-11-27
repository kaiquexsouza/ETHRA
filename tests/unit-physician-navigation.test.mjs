import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  storage,
  seed,
  invoke,
  user,
  patient,
  visit,
  permissions,
} from './hospital-operations-fixture.mjs';
import {
  clinicalGreeting,
  clinicianDisplayName,
} from '../src/modules/clinical/config/clinicalGreeting.js';
import {
  resolveUnitSelection,
  readUnitPreference,
  saveUnitPreference,
} from '../src/platform/policies/activeUnitPolicy.js';
import { visibleNavigation } from '../src/lib/workspaceUX.js';
import { APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION } from '../src/config/navigationConfig.js';

const admin = { ...user, role: 'admin', organization_id: 'Superadmin ETHRA' };
const homeSeed = (extra = {}) =>
  seed({
    AccessProfile: [
      {
        id: user.access_profile_id,
        organization_id: user.organization_id,
        status: 'active',
        permissions: [...permissions, 'screen.clinical'],
      },
    ],
    Supplier: [
      {
        id: 'TEST-SUPPLIER',
        organization_id: user.organization_id,
        legal_name: 'TEST ONLY Supplier',
        status: 'active',
      },
    ],
    BillingSpecialty: [
      {
        id: 'TEST-SPECIALTY',
        organization_id: user.organization_id,
        name: 'TEST ONLY Specialty',
        status: 'active',
      },
    ],
    ...extra,
  });
const home = (store, payload = {}, actor = user) =>
  invoke(store, 'clinical', { action: 'clinical_home', ...payload }, actor);

test('administrator with a textual organization label can access the active institution units without editing their account', async () => {
  const store = storage(homeSeed());
  const result = await invoke(store, 'inbox', { action: 'list_units', unitId: '' }, admin);
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.ok(result.data.units.some((unit) => unit.id === 'TEST-UNIT'));
  assert.ok(result.data.units.some((unit) => unit.id === 'OTHER-UNIT'));
  assert.equal(admin.organization_id, 'Superadmin ETHRA');
  assert.equal(store.writes.length, 0);
  const inbox = await invoke(store, 'inbox', { action: 'workspace', unitId: 'OTHER-UNIT' }, admin);
  assert.equal(inbox.status, 200, JSON.stringify(inbox));
});
test('the same administrative unit remains available during a restricted visual warehouse preview', async () => {
  const result = await invoke(
    storage(homeSeed()),
    'inbox',
    {
      action: 'workspace',
      unitId: 'OTHER-UNIT',
      previewPermissions: ['screen.inventory', 'inventory.view', 'inventory.manage'],
    },
    admin,
  );
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.preview, true);
  assert.equal(
    result.data.sectors.some((sector) => sector.key === 'purchases'),
    false,
  );
});
test('ordinary unit-bound user cannot query another unit through inbox or inventory API', async () => {
  const store = storage(homeSeed());
  for (const gateway of ['inbox', 'inventoryRead'])
    assert.equal(
      (await invoke(store, gateway, { action: 'workspace', unitId: 'OTHER-UNIT' })).status,
      403,
    );
});
test('inactive organization disappears even from the administrative unit list', async () => {
  const store = storage(homeSeed());
  store.state.Organization[0].status = 'inactive';
  const r = await invoke(store, 'inbox', { action: 'list_units', unitId: '' }, admin);
  assert.equal(
    r.data.units.some((row) => row.organization_id === 'TEST-ORG'),
    false,
  );
});
test('foreign profile and revoked unit are refused in the shared unit policy', async () => {
  for (const mutation of [
    (s) => {
      s.state.AccessProfile[0].organization_id = 'FOREIGN-ORG';
    },
    (s) => {
      s.state.UserUnit[0].status = 'inactive';
    },
  ]) {
    const store = storage(homeSeed());
    mutation(store);
    assert.equal((await invoke(store, 'inventoryRead', { action: 'workspace' })).status, 403);
  }
});
test('request-only reader gets their own requests and cannot fetch balances, costs or another colleagues requests', async () => {
  const store = storage(
    homeSeed({
      InventoryBalance: [
        {
          id: 'B',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          quantity: 900,
          average_cost: 88,
        },
      ],
      InventoryRequest: [
        {
          id: 'MINE',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          requester_user_id: user.id,
        },
        {
          id: 'OTHER',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          requester_user_id: 'colleague',
        },
      ],
      InventoryRequestItem: [
        {
          id: 'LINE',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          request_id: 'MINE',
          product_id: 'P',
          quantity_requested: 3,
          unit_cost: 123,
        },
      ],
    }),
  );
  store.state.AccessProfile[0].permissions = ['screen.inventory', 'inventory.request'];
  const r = await invoke(store, 'inventoryRead', { action: 'workspace' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.scope, 'own_requests');
  assert.deepEqual(
    r.data.requests.map((x) => x.id),
    ['MINE'],
  );
  for (const key of ['balances', 'batches', 'movements', 'counts', 'countItems', 'suppliers'])
    assert.deepEqual(r.data[key], []);
  assert.equal(JSON.stringify(r.data).includes('unit_cost'), false);
  assert.equal(store.writes.length, 0);
});
test('inventory workspace requires concrete unit, never implicit first or all units', async () => {
  assert.equal(
    (await invoke(storage(homeSeed()), 'inventoryRead', { action: 'workspace', unitId: '' }, admin))
      .status,
    400,
  );
});
test('client-supplied preview permissions cannot elevate an ordinary user', async () => {
  assert.equal(
    (
      await invoke(storage(homeSeed()), 'inventoryRead', {
        action: 'workspace',
        previewPermissions: ['*'],
      })
    ).status,
    403,
  );
});
test('new requisition cannot reference source location in an unauthorized unit', async () => {
  const store = storage(
    homeSeed({
      InventoryLocation: [
        { id: 'SOURCE', organization_id: 'TEST-ORG', unit_id: 'OTHER-UNIT', status: 'active' },
        { id: 'DEST', organization_id: 'TEST-ORG', unit_id: 'TEST-UNIT', status: 'active' },
      ],
    }),
  );
  const r = await invoke(store, 'requests', {
    action: 'create',
    sourceLocationId: 'SOURCE',
    destinationLocationId: 'DEST',
    items: [{ product_id: 'TEST-P', quantity_requested: 1 }],
  });
  assert.equal(r.status, 403, JSON.stringify(r));
  assert.equal(store.writes.length, 0);
});

test('active unit policy always resolves one concrete authorized unit and retires consolidated mode', () => {
  const rows = [{ id: 'one' }, { id: 'two' }];
  const obsolete = resolveUnitSelection(rows, 'obsolete');
  assert.equal(obsolete.status, 'selected');
  assert.equal(obsolete.unitId, 'one');
  assert.equal(obsolete.autoSelected, true);
  const empty = resolveUnitSelection(rows, '');
  assert.equal(empty.status, 'selected');
  assert.equal(empty.unitId, 'one');
  assert.equal(resolveUnitSelection(rows, '*').unitId, 'one');
  assert.equal(resolveUnitSelection(rows, 'two').unitId, 'two');
  assert.equal(resolveUnitSelection([], 'obsolete').hasScope, false);
});
test('unit preference is isolated from another user and stored values do not authorize access', () => {
  const data = new Map(),
    storage = {
      getItem: (key) => data.get(key) || null,
      setItem: (key, value) => data.set(key, value),
    };
  saveUnitPreference(storage, 'first', 'one');
  assert.equal(readUnitPreference(storage, 'second'), '');
  assert.equal(readUnitPreference(storage, 'first'), 'one');
  assert.equal(resolveUnitSelection([], readUnitPreference(storage, 'first')).hasScope, false);
});
for (const [clock, label] of [
  ['04:59', 'Boa noite'],
  ['05:00', 'Bom dia'],
  ['11:59', 'Bom dia'],
  ['12:00', 'Boa tarde'],
  ['17:59', 'Boa tarde'],
  ['18:00', 'Boa noite'],
])
  test(`configured greeting boundary ${clock}`, () => {
    assert.equal(
      clinicalGreeting(new Date(`2026-09-22T${clock}:00-03:00`), 'America/Sao_Paulo'),
      label,
    );
  });
test('greeting uses unit timezone rather than browser timezone and falls back safely', () => {
  const instant = new Date('2026-09-22T15:30:00Z');
  assert.equal(clinicalGreeting(instant, 'America/Sao_Paulo'), 'Boa tarde');
  assert.equal(clinicalGreeting(instant, 'America/Manaus'), 'Bom dia');
  assert.equal(clinicalGreeting(instant, 'INVALID'), 'Boa tarde');
});
test('clinical display name preserves accents/compound names without duplicated or inferred honorific', () => {
  assert.equal(
    clinicianDisplayName({ status: 'linked', display_name: 'Júlio César', salutation: 'Dr.' }),
    'Dr. Júlio César',
  );
  assert.equal(
    clinicianDisplayName({ status: 'linked', display_name: 'Dra. Ana Lúcia', salutation: 'Dra.' }),
    'Dra. Ana Lúcia',
  );
  assert.equal(clinicianDisplayName({ status: 'linked', display_name: 'Ana Lúcia' }), 'Ana Lúcia');
  assert.equal(
    clinicianDisplayName({ status: 'preview', display_name: 'TEST ONLY Admin', salutation: 'Dr.' }),
    'TEST ONLY Admin',
  );
});
test('real clinical home resolves identity by user id and not a requested doctor identity', async () => {
  const store = storage(homeSeed());
  Object.assign(store.state.HealthProfessional[0], {
    full_name: 'Júlio César',
    display_name: 'Júlio',
    salutation: 'Dr.',
  });
  const r = await home(store, { professionalId: 'FORGED', userId: 'OTHER' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.identity.professional_id, 'TEST-PROVIDER');
  assert.equal(r.data.identity.display_name, 'Júlio');
  assert.equal(r.data.identity.salutation, 'Dr.');
});
test('open episodes from reception and in-progress episodes are both counted without rewriting statuses', async () => {
  const a = {
    id: 'APT',
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    patient_id: patient.id,
    status: 'arrived',
  };
  const store = storage(
    homeSeed({
      ClinicalVisit: [
        { ...visit, appointment_id: 'APT' },
        { ...visit, id: 'SECOND', status: 'in_progress' },
        { ...visit, id: 'DONE', status: 'completed', ended_at: new Date().toISOString() },
        { ...visit, id: 'CANCEL', status: 'cancelled' },
      ],
      CareAppointment: [a],
      ClinicalRecord: [
        {
          id: 'DRAFT',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          patient_id: patient.id,
          visit_id: visit.id,
          status: 'draft',
          record_type: 'medical_note',
        },
      ],
    }),
  );
  const r = await home(store);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.summary.my_open_visits, 2);
  assert.equal(r.data.summary.my_unique_patients, 1);
  assert.equal(r.data.summary.waiting_visits, 1);
  assert.equal(r.data.summary.in_progress_visits, 1);
  assert.equal(r.data.summary.without_signed_record, 2);
  assert.equal(store.state.ClinicalVisit[0].status, 'open');
  assert.equal(
    r.data.worklists.my_open_visits.some((x) => x.id === 'CANCEL'),
    false,
  );
  for (const row of r.data.worklists.my_open_visits) {
    assert.ok(row.href.includes(`visitId=${row.id}`));
    assert.ok(row.href.includes(`patientId=${patient.id}`));
  }
});
test('unit-wide grant does not label other physicians episodes as mine', async () => {
  const store = storage(
    homeSeed({
      ClinicalVisit: [
        visit,
        {
          ...visit,
          id: 'OTHER-VISIT',
          patient_id: 'OTHER-PATIENT',
          responsible_user_id: 'OTHER',
          care_team_user_ids: ['OTHER'],
        },
      ],
      Patient: [patient, { ...patient, id: 'OTHER-PATIENT', full_name: 'PRIVATE OTHER' }],
    }),
  );
  const r = await home(store);
  assert.equal(r.data.summary.open_visits, 2);
  assert.equal(r.data.summary.my_open_visits, 1);
  assert.equal(JSON.stringify(r.data.worklists).includes('OTHER-PATIENT'), false);
});
test('clinical worklists omit clinical narratives and full identity documents', async () => {
  const r = await home(storage(homeSeed()));
  const serialized = JSON.stringify(r.data);
  assert.equal(serialized.includes('PRIVATE NARRATIVE'), false);
  assert.equal(serialized.includes('DO-NOT-EXPOSE'), false);
});
test('drafts do not satisfy the signed-record indicator', async () => {
  const store = storage(
    homeSeed({
      ClinicalRecord: [
        {
          id: 'DRAFT',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          patient_id: patient.id,
          visit_id: visit.id,
          status: 'draft',
          record_type: 'medical_note',
          content: { text: 'SECRET' },
        },
      ],
    }),
  );
  assert.equal((await home(store)).data.summary.without_signed_record, 1);
  Object.assign(store.state.ClinicalRecord[0], {
    status: 'signed',
    signed_at: new Date().toISOString(),
  });
  assert.equal((await home(store)).data.summary.without_signed_record, 0);
});
test('today agenda can show an assigned patient without inventing a visit', async () => {
  const store = storage(
    homeSeed({
      CareAppointment: [
        {
          id: 'TODAY',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          patient_id: patient.id,
          health_professional_id: 'TEST-PROVIDER',
          professional_engagement_id: 'TEST-ENGAGEMENT',
          status: 'scheduled',
          scheduled_start: new Date().toISOString(),
        },
      ],
    }),
  );
  const r = await home(store);
  assert.equal(r.data.worklists.today_appointments.length, 1);
  assert.equal(r.data.worklists.today_appointments[0].href, '');
  assert.equal(store.state.ClinicalVisit.length, 1);
});
for (const [label, change, expected] of [
  [
    'missing professional',
    (s) => {
      s.state.HealthProfessional = [];
    },
    'missing_professional',
  ],
  [
    'ambiguous professional',
    (s) => {
      s.state.HealthProfessional.push({ ...s.state.HealthProfessional[0], id: 'DUPLICATE' });
    },
    'ambiguous_professional',
  ],
  [
    'expired engagement',
    (s) => {
      s.state.ProfessionalEngagement[0].ends_on = '2000-01-01';
    },
    'missing_engagement',
  ],
])
  test(`identity diagnosis: ${label} is not a fake empty queue`, async () => {
    const store = storage(homeSeed());
    change(store);
    const r = await home(store);
    assert.equal(r.status, 200);
    assert.equal(r.data.identity.status, expected);
    assert.equal(r.data.summary, null);
    assert.ok(r.data.message);
  });
test('administrator physician preview neither impersonates nor returns a real physicians patients', async () => {
  const store = storage(homeSeed());
  const r = await home(store, { preview: true }, admin);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.identity.status, 'preview');
  assert.equal(r.data.identity.salutation, '');
  assert.equal(r.data.summary, null);
  assert.deepEqual(r.data.worklists, {});
  assert.equal(JSON.stringify(r.data).includes(patient.full_name), false);
  assert.equal(store.writes.length, 0);
});
test('ordinary doctor cannot request administrative preview mode', async () => {
  assert.equal((await home(storage(homeSeed()), { preview: true })).status, 403);
});
test('revoked clinical grant is an error, not a successful empty list', async () => {
  const store = storage(homeSeed());
  store.state.ClinicalAccessGrant = [];
  const r = await home(store);
  assert.equal(r.status, 403);
  assert.equal(r.data.summary, undefined);
});
test('completed episode filter does not contaminate open counts', async () => {
  const store = storage(
    homeSeed({
      ClinicalVisit: [
        visit,
        { ...visit, id: 'HISTORIC', status: 'completed', ended_at: '2025-08-10T12:00:00Z' },
      ],
    }),
  );
  const r = await home(store, { dateFrom: '2025-08-01', dateTo: '2025-08-31' });
  assert.equal(r.data.summary.my_open_visits, 1);
  assert.equal(r.data.worklists.completed_visits[0].id, 'HISTORIC');
});
for (const [label, adminRole, codes, expected] of [
  ['administrator', true, [], 'Estoque / Almoxarifado'],
  ['warehouse operator', false, ['screen.inventory', 'inventory.manage'], 'Estoque / Almoxarifado'],
  ['requester', false, ['screen.inventory', 'inventory.request'], 'Minhas requisições'],
])
  test(`one stock navigation entry for ${label}`, () => {
    const rows = visibleNavigation(
      APP_NAVIGATION_SECTIONS,
      NAVIGATION_PERMISSION,
      adminRole,
      (code) => codes.includes(code),
    ).flatMap((x) => x.items);
    const stock = rows.filter(
      (x) => x.path.startsWith('/almoxarifado') || x.path === '/requisicoes',
    );
    assert.equal(stock.length, 1);
    assert.equal(stock[0].label, expected);
  });
test('shared unit policy is identical across isolated gateway packages', () => {
  const source = fs.readFileSync('base44/functions/processInboxGateway/unitAccess.ts', 'utf8');
  for (const gateway of ['inventoryWorkspaceGateway', 'inventoryRequestGateway', 'clinicalGateway'])
    assert.equal(fs.readFileSync(`base44/functions/${gateway}/unitAccess.ts`, 'utf8'), source);
});
