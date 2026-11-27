import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  storage,
  seed,
  invoke,
  user,
  process,
  arrival,
  permissions,
  ackBody,
} from './process-inbox-fixture.mjs';

const withPermissions = (codes, extra = {}) =>
  seed({
    AccessProfile: [
      { id: 'profile', organization_id: 'org', status: 'active', permissions: codes },
    ],
    ...extra,
  });

test('released protocol arrives in Purchasing without creating another process', async () => {
  const store = storage(seed());
  const { status, data } = await invoke(store);
  assert.equal(status, 200);
  assert.equal(data.sectors.find((sector) => sector.key === 'purchases').unread, 1);
  assert.equal(data.processes[0].recipient, true);
  assert.equal(data.processes[0].origin_label, 'TEST ONLY Origin');
  assert.equal(data.processes[0].delivery_key, 'request-1:purchases:arrival-1');
  assert.deepEqual(store.writes, []);
  assert.equal(JSON.stringify(data).includes('PRIVATE_DESCRIPTION'), false);
  assert.equal('snapshot' in data.processes[0], false);
});

test('origin approval is not a Purchasing arrival', async () => {
  const store = storage(
    seed({
      Process: [
        {
          ...process,
          current_stage: 'coordinator_approval',
          status: 'pending_coordinator_approval',
          coordinator_approval_status: 'pending',
          current_department_id: 'origin',
        },
      ],
      ProcessMovement: [],
    }),
  );
  const { data } = await invoke(store);
  assert.equal(data.sectors.find((sector) => sector.key === 'purchases').total, 0);
  assert.equal(data.processes[0].recipient, false);
});

test('only assigned origin approver receives approval work', async () => {
  const store = storage(
    withPermissions(['screen.protocols', 'process.view', 'process.approve.origin'], {
      Process: [
        {
          ...process,
          current_stage: 'coordinator_approval',
          status: 'pending_coordinator_approval',
          current_department_id: 'origin',
          coordinator_user_id: user.id,
        },
      ],
      ProcessMovement: [],
    }),
  );
  assert.equal((await invoke(store)).data.sectors[0].unread, 1);
  store.state.Process[0].coordinator_user_id = 'someone-else';
  assert.equal((await invoke(store)).data.sectors[0].unread, 0);
});

for (const [stage, sector, codes] of [
  ['pricing', 'purchases', permissions],
  ['finance_processing', 'finance', ['screen.finance', 'finance.manage']],
  ['awaiting_delivery', 'inventory', ['screen.inventory', 'inventory.manage']],
  ['receiving', 'inventory', ['screen.inventory', 'inventory.manage']],
  ['finance_payment', 'finance', ['screen.finance', 'finance.manage']],
]) {
  test(`stage ${stage} is addressed to ${sector}`, async () => {
    const store = storage(
      withPermissions(codes, { Process: [{ ...process, current_stage: stage }] }),
    );
    const { data } = await invoke(store);
    assert.equal(data.processes[0].sector_key, sector);
    assert.equal(data.sectors.find((item) => item.key === sector).total, 1);
  });
}

test('after handoff Purchasing follows the request without counting it as received', async () => {
  const store = storage(
    seed({
      Process: [{ ...process, current_stage: 'receiving', current_department_id: 'warehouse' }],
    }),
  );
  const { data } = await invoke(store);
  assert.equal(data.processes.length, 1);
  assert.equal(data.processes[0].sector_key, 'inventory');
  assert.equal(data.processes[0].recipient, false);
  assert.equal(data.sectors.find((sector) => sector.key === 'purchases').total, 0);
});

test('contract analysis is received in Contracts and legal review goes to Legal', async () => {
  const store = storage(
    withPermissions(
      ['screen.contracts', 'contract.manage', 'screen.protocols', 'legal.opinion.create'],
      { Process: [{ ...process, process_type: 'contracting' }] },
    ),
  );
  assert.equal((await invoke(store)).data.processes[0].sector_key, 'contracts');
  store.state.Process[0].current_stage = 'legal_review';
  const { data } = await invoke(store);
  assert.equal(data.sectors.find((sector) => sector.key === 'contracts').total, 0);
  assert.equal(data.sectors.find((sector) => sector.key === 'legal').total, 1);
});

test('attestation and return go back to requesting sector without auto-approval', async () => {
  const store = storage(
    withPermissions(['screen.protocols', 'process.view'], {
      Process: [{ ...process, current_stage: 'awaiting_attestation', requester_user_id: user.id }],
    }),
  );
  assert.equal((await invoke(store)).data.sectors[0].total, 1);
  store.state.Process[0].status = 'returned';
  store.state.Process[0].current_stage = 'request';
  assert.equal((await invoke(store)).data.sectors[0].total, 1);
  assert.deepEqual(store.writes, []);
});

for (const status of ['cancelled', 'completed', 'rejected']) {
  test(`${status} process never generates a pending arrival`, async () => {
    const { data } = await invoke(storage(seed({ Process: [{ ...process, status }] })));
    assert.equal(data.sectors.find((sector) => sector.key === 'purchases').total, 0);
    assert.equal(data.processes[0].terminal, true);
  });
}

test('viewing persists only the authenticated users receipt and is idempotent', async () => {
  const store = storage(seed());
  const before = structuredClone(store.state.Process);
  const row = (await invoke(store)).data.processes[0];
  const ack = await invoke(store, user, { ...ackBody(row), userId: 'forged' });
  assert.equal(ack.status, 200);
  assert.equal(store.state.ProcessInboxReceipt[0].user_id, user.id);
  assert.equal((await invoke(store)).data.processes[0].unread, false);
  assert.equal((await invoke(store, user, ackBody(row))).data.idempotent, true);
  assert.equal(store.writes.length, 1);
  assert.equal(store.writes[0].entity, 'ProcessInboxReceipt');
  assert.deepEqual(store.state.Process, before);
});

test('one colleague reading does not clear another colleagues badge', async () => {
  const store = storage(seed());
  const row = (await invoke(store)).data.processes[0];
  await invoke(store, user, ackBody(row));
  const colleague = { ...user, id: 'colleague' };
  store.state.UserUnit.push({
    user_id: colleague.id,
    organization_id: 'org',
    unit_id: 'unit',
    status: 'active',
  });
  assert.equal((await invoke(store, colleague)).data.processes[0].unread, true);
});

test('comments and internal stage progress do not repeat arrival alerts', async () => {
  const store = storage(seed());
  const row = (await invoke(store)).data.processes[0];
  await invoke(store, user, ackBody(row));
  store.state.Process[0].current_stage = 'pricing';
  store.state.Process[0].last_movement_at = '2026-09-22T11:00:00Z';
  store.state.ProcessMovement.push({
    ...arrival,
    id: 'internal',
    movement_type: 'approved',
    from_stage: 'department_analysis',
    to_stage: 'pricing',
    from_department_id: 'purchasing',
    occurred_at: '2026-09-22T11:00:00Z',
    snapshot: { status_before: 'in_review', status_after: 'in_progress' },
  });
  store.state.ProcessMovement.push({
    ...arrival,
    id: 'comment',
    movement_type: 'comment',
    from_stage: 'pricing',
    to_stage: 'pricing',
    from_department_id: 'purchasing',
    occurred_at: '2026-09-22T11:05:00Z',
    snapshot: {},
  });
  assert.equal((await invoke(store)).data.processes[0].unread, false);
});

test('a returned-and-released request becomes new again and stale acknowledgement is rejected', async () => {
  const store = storage(seed());
  const row = (await invoke(store)).data.processes[0];
  await invoke(store, user, ackBody(row));
  store.state.ProcessMovement.push({
    ...arrival,
    id: 'arrival-2',
    occurred_at: '2026-09-22T12:00:00Z',
  });
  const next = (await invoke(store)).data.processes[0];
  assert.equal(next.unread, true);
  assert.notEqual(next.delivery_key, row.delivery_key);
  assert.equal((await invoke(store, user, ackBody(row))).status, 409);
});

test('unit restrictions reject other units and cross-tenant records even with forged links', async () => {
  const store = storage(
    seed({
      Process: [
        process,
        { ...process, id: 'other', unit_id: 'unit-other' },
        { ...process, id: 'foreign', organization_id: 'foreign' },
      ],
    }),
  );
  assert.deepEqual(
    (await invoke(store, user, { action: 'workspace' })).data.processes.map((row) => row.id),
    [process.id],
  );
  assert.equal(
    (await invoke(store, user, { action: 'workspace', unitId: 'unit-other' })).status,
    403,
  );
  store.state.UserUnit.push({
    user_id: user.id,
    organization_id: 'foreign',
    unit_id: 'unit-foreign',
    status: 'active',
  });
  assert.equal(
    (await invoke(store, user, { action: 'workspace', unitId: 'unit-foreign' })).status,
    403,
  );
});

for (const [label, change] of [
  ['inactive user', (store) => ({ ...user, status: 'inactive' })],
  [
    'inactive profile',
    (store) => {
      store.state.AccessProfile[0].status = 'inactive';
      return user;
    },
  ],
  [
    'foreign profile',
    (store) => {
      store.state.AccessProfile[0].organization_id = 'foreign';
      return user;
    },
  ],
  [
    'revoked unit',
    (store) => {
      store.state.UserUnit[0].status = 'inactive';
      return user;
    },
  ],
]) {
  test(`access is denied for ${label}`, async () => {
    const store = storage(seed());
    assert.equal((await invoke(store, change(store))).status, 403);
    assert.deepEqual(store.writes, []);
  });
}

test('client cannot invent permissions or another recipient', async () => {
  const store = storage(seed());
  assert.equal(
    (await invoke(store, user, { action: 'workspace', previewPermissions: ['*'] })).status,
    403,
  );
  const row = (await invoke(store)).data.processes[0];
  assert.equal((await invoke(store, user, { ...ackBody(row), sectorKey: 'finance' })).status, 409);
});

test('admin persona preview neither widens another users permissions nor writes read receipts', async () => {
  const store = storage(seed());
  const admin = { ...user, role: 'admin' };
  const previewPermissions = ['screen.purchases', 'purchase.manage'];
  const row = (
    await invoke(store, admin, { action: 'workspace', unitId: 'unit', previewPermissions })
  ).data.processes[0];
  assert.equal(
    (await invoke(store, admin, { ...ackBody(row), previewPermissions })).data.persisted,
    false,
  );
  assert.equal(store.writes.length, 0);
});

test('a sector-only user opens the detail through their existing authorized screen', async () => {
  const store = storage(
    withPermissions(['screen.inventory', 'inventory.manage'], {
      Process: [{ ...process, current_stage: 'receiving' }],
    }),
  );
  const { data } = await invoke(store);
  assert.equal(data.processes[0].href, '/almoxarifado/processos/request-1');
});

test('workspace paginates beyond one page without silently losing arrivals', async () => {
  const processes = Array.from({ length: 1010 }, (_, index) => ({
    ...process,
    id: `page-${index}`,
  }));
  const store = storage(seed({ Process: processes, ProcessMovement: [] }));
  const { data } = await invoke(store);
  assert.equal(data.processes.length, 1010);
  assert.equal(data.sectors.find((sector) => sector.key === 'purchases').unread, 1010);
  assert.ok(store.calls.some((call) => call.entity === 'Process' && call.skip === 1000));
});

test('sector screens, sidebar popup, persistent read marker and workflow refresh are wired', () => {
  for (const page of ['ProcessModule', 'ContractsRegistry', 'Warehouse', 'FinanceHub', 'Protocols'])
    assert.match(fs.readFileSync(`src/pages/${page}.jsx`, 'utf8'), /SectorInboxPanel/);
  assert.match(fs.readFileSync('src/components/app/Sidebar.jsx', 'utf8'), /SectorInboxBadge/);
  assert.match(fs.readFileSync('src/components/app/AppLayout.jsx', 'utf8'), /SectorInboxProvider/);
  assert.match(fs.readFileSync('src/pages/ProcessDetail.jsx', 'utf8'), /ProcessInboxReadMarker/);
  assert.match(fs.readFileSync('src/lib/signedActions.js', 'utf8'), /ethra:process-changed/);
});

test('closed history is limited to the most recent rows and the response says so', async () => {
  const closed = Array.from({ length: 205 }, (_, index) => ({
    ...process,
    id: `closed-${index}`,
    status: 'completed',
    current_stage: 'paid',
    last_movement_at: `2026-10-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z`,
  }));
  const store = storage(seed({ Process: [process, ...closed] }));
  const { status, data } = await invoke(store);
  assert.equal(status, 200);
  assert.equal(data.closed_limit, 200);
  assert.equal(data.closed_has_more, true);
  assert.equal(data.processes.filter((row) => row.terminal).length, 200);
  // Active work is never cut by the closed-history limit.
  assert.equal(data.processes.filter((row) => !row.terminal).length, 1);
  assert.equal(data.sectors.find((sector) => sector.key === 'purchases').unread, 1);
});

test('protocol directory filters on the server and declares truncation', async () => {
  const rows = Array.from({ length: 2005 }, (_, index) => ({
    ...process,
    id: `list-${index}`,
    year: index < 2003 ? 2026 : 2025,
    process_type: index % 2 ? 'purchase' : 'contracting',
    sequence: index + 1,
    opened_at: `2026-0${(index % 9) + 1}-10T10:00:00Z`,
  }));
  const store = storage(seed({ Process: rows }));
  const all = await invoke(store, user, { action: 'list_protocols', unitId: 'unit' });
  assert.equal(all.status, 200);
  assert.equal(all.data.truncated, true);
  assert.equal(all.data.processes.length, 2000);
  const filtered = await invoke(store, user, {
    action: 'list_protocols',
    unitId: 'unit',
    year: '2025',
  });
  assert.equal(filtered.data.truncated, false);
  assert.equal(filtered.data.processes.length, 2);
  assert.ok(filtered.data.processes.every((row) => row.year === 2025));
  const purchases = await invoke(store, user, {
    action: 'list_protocols',
    unitId: 'unit',
    year: '2026',
    type: 'purchase',
    order: 'number_asc',
  });
  assert.ok(purchases.data.processes.every((row) => row.process_type === 'purchase'));
  assert.equal(purchases.data.processes.length, 1001);
});
