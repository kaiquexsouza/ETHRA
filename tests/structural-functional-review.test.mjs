import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user } from './hospital-operations-fixture.mjs';
import { filterProtocols, protocolDay } from '../src/modules/processes/config/protocolList.js';

const admin = { ...user, role: 'admin', organization_id: 'LEGACY-TEXT-LABEL' };
const year = Number(
  new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(
    new Date(),
  ),
);
const form = {
  unit_id: 'TEST-UNIT',
  process_type: 'purchase',
  priority: 'normal',
  subject: 'TEST ONLY supplies',
  description: 'TEST ONLY description',
  requester_department_id: 'TEST-DEPT',
  target_department_id: 'BUY-DEPT',
};
const request = {
  action: 'create_process',
  commandId: 'TEST-PROTOCOL-CREATE',
  form,
  requestItems: [{ description: 'TEST ONLY item', specification: '', quantity: 2, unit: 'UN' }],
};
const processSeed = (extra = {}) =>
  seed({
    Department: [
      {
        id: 'TEST-DEPT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        name: 'TEST ONLY department',
        status: 'active',
        approval_required: false,
      },
      {
        id: 'BUY-DEPT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        name: 'Compras',
        status: 'active',
      },
    ],
    ...extra,
  });
test('server allocates protocol after every historical page, preserves all old numbers and signs creation', async () => {
  const history = Array.from({ length: 520 }, (_, i) => ({
    id: String(i).padStart(4, '0'),
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    year,
    sequence: i + 1,
    protocol_number: 'TEST-' + year + '-' + (i + 1),
  }));
  history.push({
    id: 'z-legacy',
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    year,
    protocol_number: 'TEST-' + year + '-900010',
  });
  const store = storage(processSeed({ Process: history }));
  const result = await invoke(store, 'processes', request, admin);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.process.sequence, 900011);
  assert.equal(result.data.process.organization_id, 'TEST-ORG');
  assert.deepEqual(store.state.Process.slice(0, history.length), history);
  assert.equal(store.state.PurchaseItem.length, 1);
  assert.equal(store.state.ActionSignature.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.ProcessMovement.length, 1);
  const again = await invoke(store, 'processes', request, admin);
  assert.equal(again.data.idempotent, true);
  assert.equal(store.state.Process.length, history.length + 1);
  assert.equal(store.state.PurchaseItem.length, 1);
});
for (const entity of ['PurchaseItem', 'ProcessMovement', 'ActionSignature', 'AuditLedgerEvent']) {
  test('protocol retry recovers a partial ' + entity + ' failure without duplication', async () => {
    const store = storage(processSeed());
    store.failNext.push({ entity, operation: 'create' });
    const failed = await invoke(store, 'processes', request, admin);
    assert.equal(failed.status, 500);
    const retry = await invoke(store, 'processes', request, admin);
    assert.equal(retry.status, 200, JSON.stringify(retry.data));
    for (const name of [
      'Process',
      'PurchaseItem',
      'PurchaseItemChange',
      'ProcessMovement',
      'ActionSignature',
      'AuditLedgerEvent',
    ])
      assert.equal(store.state[name].length, 1, name);
  });
}
test('same opening command cannot be reused with a changed request', async () => {
  const store = storage(processSeed());
  assert.equal((await invoke(store, 'processes', request, admin)).status, 200);
  const changed = await invoke(
    store,
    'processes',
    { ...request, form: { ...form, subject: 'changed' } },
    admin,
  );
  assert.equal(changed.status, 409);
  assert.equal(store.state.Process.length, 1);
});
test('process opening requires both permission and membership even with a forged user organization', async () => {
  const store = storage(processSeed());
  assert.equal((await invoke(store, 'processes', request)).status, 403);
  store.state.AccessProfile[0].permissions.push('process.create');
  assert.equal(
    (await invoke(store, 'processes', { ...request, form: { ...form, unit_id: 'OTHER-UNIT' } }))
      .status,
    403,
  );
  assert.equal(store.writes.length, 0);
  assert.equal((await invoke(store, 'processes', request)).status, 200);
});
test('ordinary process actor cannot replay another unit or another actor command', async () => {
  const store = storage(
    processSeed({
      Process: [
        {
          id: 'p',
          organization_id: 'TEST-ORG',
          unit_id: 'OTHER-UNIT',
          current_stage: 'department_analysis',
          process_type: 'purchase',
          requester_user_id: user.id,
        },
      ],
    }),
  );
  store.state.CommandExecution = [
    {
      id: 'e',
      organization_id: 'TEST-ORG',
      command_id: 'shared',
      entity_id: 'p',
      actor_user_id: admin.id,
      status: 'completed',
      result: { secret: 'should not leak' },
    },
  ];
  const result = await invoke(store, 'processes', {
    processId: 'p',
    commandId: 'shared',
    movementType: 'note_added',
    actionLabel: 'TEST ONLY',
  });
  assert.equal(result.status, 403);
  assert.equal(JSON.stringify(result.data).includes('should not leak'), false);
  assert.equal(store.writes.length, 0);
});
test('billing workspace opens without competence across periods and exposes no notes or identifiers', async () => {
  const events = ['2025-12', '2026-09'].map((competence, i) => ({
    id: 'e' + i,
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    competence,
    status: 'validation',
    procedure_code: 'TEST',
    patient_id: 'PRIVATE',
    validation_errors: ['TEST ONLY pending'],
  }));
  const store = storage(
    seed({ BillingEvent: [...events, { ...events[0], id: 'foreign', unit_id: 'OTHER-UNIT' }] }),
  );
  const result = await invoke(store, 'billing', { action: 'workspace' });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.deepEqual(result.data.competences, ['2026-09', '2025-12']);
  assert.equal(result.data.events.length, 2);
  assert.equal(JSON.stringify(result.data.events).includes('PRIVATE'), false);
  assert.equal(store.writes.length, 0);
  assert.equal(
    (await invoke(store, 'billing', { action: 'workspace', unitId: 'OTHER-UNIT' })).status,
    403,
  );
});
test('billing workspace includes every page and pending batch but excludes settled batches', async () => {
  const store = storage(
    seed({
      BillingEvent: Array.from({ length: 501 }, (_, i) => ({
        id: 'e' + i,
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        competence: '2026-09',
        status: 'ready',
      })),
      BillingBatch: [
        {
          id: 'b1',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          competence: '2026-08',
          status: 'validated',
        },
        {
          id: 'b2',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          competence: '2026-09',
          status: 'paid',
        },
      ],
    }),
  );
  const result = await invoke(store, 'billing', { action: 'workspace' });
  assert.equal(result.data.events.length, 501);
  assert.deepEqual(
    result.data.batches.map((x) => x.id),
    ['b1'],
  );
});
test('protocol filters use local creation day, fallback date, accents, numeric ordering and unit', () => {
  const rows = [
    {
      id: 'a',
      unit_id: 'u',
      year: 2026,
      protocol_number: 'U-2026-9',
      requester_name: 'João',
      subject: 'TEST',
      opened_at: '2026-09-23T02:00:00Z',
      process_type: 'purchase',
      status: 'in_review',
    },
    {
      id: 'b',
      unit_id: 'u',
      year: 2026,
      protocol_number: 'U-2026-10',
      requester_name: 'João',
      created_date: '2026-09-23T12:00:00Z',
      process_type: 'purchase',
      status: 'in_review',
    },
    {
      id: 'c',
      unit_id: 'other',
      year: 2026,
      protocol_number: 'U-2026-8',
      opened_at: '2026-09-24T00:00:00Z',
    },
  ];
  assert.equal(protocolDay(rows[0]), '2026-09-22');
  assert.deepEqual(
    filterProtocols(rows, {
      unitId: 'u',
      from: '2026-09-22',
      to: '2026-09-22',
      requester: 'joao',
      type: 'purchase',
      status: 'in_review',
      year: '2026',
      protocol: '2026-9',
    }).map((x) => x.id),
    ['a'],
  );
  assert.deepEqual(
    filterProtocols(rows, { unitId: 'u', order: 'number_asc' }).map((x) => x.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    filterProtocols(rows, { unitId: 'u' }).map((x) => x.id),
    ['b', 'a'],
  );
});

test('accountability report requires an authorized unit and never mutates or exposes financial attachments', async () => {
  const scoped = { organization_id: 'TEST-ORG', unit_id: 'TEST-UNIT' };
  const store = storage(
    seed({
      FinancialTitle: [
        {
          ...scoped,
          id: 't',
          title_type: 'payable',
          origin_type: 'purchase',
          origin_entity_id: 'p',
          status: 'paid',
          net_value: 20,
          settled_value: 20,
          proof_file_uri: 'PRIVATE-PROOF',
        },
      ],
      FinancialSettlement: [
        {
          ...scoped,
          id: 's',
          title_id: 't',
          title_type: 'payable',
          settlement_date: '2026-09-23',
          amount: 20,
          status: 'posted',
          bank_reference: 'PRIVATE-BANK',
        },
      ],
    }),
  );
  const denied = await invoke(store, 'finance', { action: 'accountability' });
  assert.equal(denied.status, 403);
  store.state.AccessProfile[0].permissions.push('screen.reports');
  const allowed = await invoke(store, 'finance', { action: 'accountability' });
  assert.equal(allowed.status, 200, JSON.stringify(allowed.data));
  assert.equal(allowed.data.titles.length, 1);
  assert.equal(allowed.data.settlements[0].amount, 20);
  assert.equal(JSON.stringify(allowed.data).includes('PRIVATE'), false);
  assert.equal(
    (await invoke(store, 'finance', { action: 'accountability', unitId: 'OTHER-UNIT' })).status,
    403,
  );
  assert.equal(store.writes.length, 0);
});
test('finance refuses synchronization of an unassigned unit before any write', async () => {
  const store = storage(seed());
  store.state.AccessProfile[0].permissions.push('finance.manage');
  const result = await invoke(store, 'finance', { action: 'sync_titles', unitId: 'OTHER-UNIT' });
  assert.equal(result.status, 403);
  assert.equal(store.writes.length, 0);
});
