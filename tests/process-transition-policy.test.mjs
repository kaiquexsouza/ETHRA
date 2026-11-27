import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke, storage } from './hospital-operations-fixture.mjs';

// TEST ONLY personas. Authority comes from profile + designated approver, never names.
const ORG = 'TEST-ORG';
const UNIT = 'TEST-UNIT';
const departments = {
  pharmacy: 'DEPT-PHARMACY',
  lab: 'DEPT-LAB',
  purchasing: 'DEPT-PURCHASING',
  finance: 'DEPT-FINANCE',
  warehouse: 'DEPT-WAREHOUSE',
};
const profiles = {
  requester: ['process.create', 'process.view'],
  chief: ['process.create', 'process.view', 'process.approve.origin', 'process.update'],
  purchasing: ['process.view', 'purchase.manage', 'purchase.approve'],
  finance: ['process.view', 'finance.manage'],
  warehouse: ['process.view', 'inventory.manage'],
};
const person = (id, profile, department, extra = {}) => ({
  id,
  role: 'user',
  status: 'active',
  organization_id: ORG,
  access_profile_id: `PROFILE-${profile}`,
  department_id: department,
  full_name: `TEST ONLY ${id}`,
  email: `${id}@test.invalid`,
  ...extra,
});
const people = {
  requester: person('requester', 'requester', departments.pharmacy),
  colleague: person('colleague', 'requester', departments.pharmacy),
  chief: person('chief', 'chief', departments.pharmacy),
  otherChief: person('other-chief', 'chief', departments.lab),
  buyer: person('buyer', 'purchasing', departments.purchasing),
  finance: person('finance', 'finance', departments.finance),
  warehouse: person('warehouse', 'warehouse', departments.warehouse),
  admin: { ...person('admin', 'requester', ''), role: 'admin' },
};

function seed(processPatch = {}) {
  return {
    Organization: [{ id: ORG, status: 'active' }],
    Unit: [{ id: UNIT, organization_id: ORG, code: 'TEST', status: 'active' }],
    Department: Object.values(departments).map((id) => ({
      id,
      organization_id: ORG,
      status: 'active',
    })),
    AccessProfile: Object.entries(profiles).map(([name, permissions]) => ({
      id: `PROFILE-${name}`,
      organization_id: ORG,
      status: 'active',
      permissions,
    })),
    User: Object.values(people),
    UserUnit: Object.values(people).map((user) => ({
      id: `LINK-${user.id}`,
      organization_id: ORG,
      unit_id: UNIT,
      user_id: user.id,
      status: 'active',
    })),
    Process: [
      {
        id: 'PROC-1',
        organization_id: ORG,
        unit_id: UNIT,
        process_type: 'purchase',
        protocol_number: 'TEST-2026-0001',
        year: 2026,
        sequence: 1,
        requester_name: 'TEST ONLY requester',
        priority: 'normal',
        subject: 'TEST ONLY gloves',
        description: 'TEST ONLY original description',
        status: 'pending_coordinator_approval',
        current_stage: 'coordinator_approval',
        current_department_id: departments.pharmacy,
        requester_user_id: people.requester.id,
        requester_department_id: departments.pharmacy,
        target_department_id: departments.purchasing,
        coordinator_user_id: people.chief.id,
        coordinator_name: 'TEST ONLY chief',
        coordinator_approval_status: 'pending',
        opened_at: '2026-11-01T10:00:00.000Z',
        last_movement_at: '2026-11-01T10:00:00.000Z',
        ...processPatch,
      },
    ],
  };
}

const approve = (patch = {}) => ({
  processId: 'PROC-1',
  movementType: 'coordinator_approved',
  actionLabel: 'TEST approve',
  note: '',
  patch: {
    status: 'in_review',
    current_stage: 'department_analysis',
    current_department_id: departments.purchasing,
    coordinator_approval_status: 'approved',
    ...patch,
  },
});
const move = (movementType, toStage, extra = {}) => ({
  processId: 'PROC-1',
  movementType,
  actionLabel: `TEST ${movementType}`,
  note: extra.note || '',
  patch: { status: 'in_progress', current_stage: toStage, ...(extra.patch || {}) },
  ...(extra.body || {}),
});
const stageOf = (store) => store.state.Process[0].current_stage;

test('requester and same-sector colleague cannot release their own request via API', async () => {
  for (const actor of [people.requester, people.colleague]) {
    const store = storage(seed());
    const result = await invoke(store, 'processes', approve(), actor);
    assert.equal(result.status, 403, actor.id);
    assert.equal(stageOf(store), 'coordinator_approval');
    assert.equal(store.state.ProcessMovement?.length || 0, 0);
  }
});

test('a chief of another sector cannot release, even holding process.approve.origin', async () => {
  const store = storage(seed());
  const result = await invoke(store, 'processes', approve(), people.otherChief);
  assert.equal(result.status, 403);
  assert.match(result.data.error, /chefia responsável/);
});

test('designated chief releases and the process reaches the destination sector', async () => {
  const store = storage(seed());
  const result = await invoke(
    store,
    'processes',
    approve({ coordinator_approved_by_user_id: people.chief.id }),
    people.chief,
  );
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(stageOf(store), 'department_analysis');
  assert.equal(store.state.Process[0].current_department_id, departments.purchasing);
  assert.equal(store.state.ProcessMovement[0].snapshot.transition_kind, 'decision');
});

test('release cannot be redirected to an arbitrary sector or registered in another name', async () => {
  const store = storage(seed());
  const redirected = await invoke(
    store,
    'processes',
    approve({ current_department_id: departments.finance }),
    people.chief,
  );
  assert.equal(redirected.status, 400);
  const impersonated = await invoke(
    store,
    'processes',
    approve({ coordinator_approved_by_user_id: people.admin.id }),
    people.chief,
  );
  assert.equal(impersonated.status, 400);
  assert.equal(stageOf(store), 'coordinator_approval');
});

test('return and rejection require a meaningful reason', async () => {
  for (const [movementType, status] of [
    ['coordinator_returned', 'returned'],
    ['coordinator_rejected', 'rejected'],
  ]) {
    const store = storage(seed());
    const body = {
      processId: 'PROC-1',
      movementType,
      actionLabel: 'TEST',
      note: 'curto',
      patch: { status },
    };
    assert.equal((await invoke(store, 'processes', body, people.chief)).status, 400);
    body.note = 'Especificação de tamanho ausente no item.';
    assert.equal((await invoke(store, 'processes', body, people.chief)).status, 200);
    assert.equal(store.state.Process[0].status, status);
  }
});

test('admin override of the origin release is allowed only with justification', async () => {
  const store = storage(seed());
  assert.equal((await invoke(store, 'processes', approve(), people.admin)).status, 400);
  const body = approve({ coordinator_approved_by_user_id: people.admin.id });
  body.note = 'Chefia em férias; liberação administrativa registrada.';
  const result = await invoke(store, 'processes', body, people.admin);
  assert.equal(result.status, 200);
  assert.equal(store.state.ProcessMovement[0].snapshot.administrative_override, true);
});

test('purchasing cannot skip the workflow (pricing → paid / finance authorization)', async () => {
  const store = storage(
    seed({
      status: 'in_progress',
      current_stage: 'pricing',
      current_department_id: departments.purchasing,
    }),
  );
  for (const target of ['paid', 'finance_payment', 'awaiting_delivery']) {
    const result = await invoke(store, 'processes', move('stage_changed', target), people.buyer);
    assert.equal(result.status, 409, target);
  }
  assert.equal(stageOf(store), 'pricing');
});

test('only finance authorizes the commitment before delivery', async () => {
  const at = {
    status: 'in_progress',
    current_stage: 'finance_processing',
    current_department_id: departments.finance,
  };
  for (const actor of [people.buyer, people.warehouse, people.chief]) {
    const store = storage(seed(at));
    const result = await invoke(
      store,
      'processes',
      move('stage_changed', 'awaiting_delivery'),
      actor,
    );
    assert.equal(result.status, 403, actor.id);
  }
  const store = storage(seed(at));
  const ok = await invoke(
    store,
    'processes',
    move('stage_changed', 'awaiting_delivery', {
      patch: { current_department_id: departments.warehouse },
    }),
    people.finance,
  );
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(stageOf(store), 'awaiting_delivery');
});

test('finance returns to purchasing only to an allowed stage, with reason, and history keeps it', async () => {
  const store = storage(
    seed({
      status: 'in_progress',
      current_stage: 'finance_processing',
      current_department_id: departments.finance,
    }),
  );
  const notAllowed = await invoke(
    store,
    'processes',
    move('returned', 'pricing', { note: 'Documento fiscal do fornecedor vencido.' }),
    people.finance,
  );
  assert.equal(notAllowed.status, 400);
  const noReason = await invoke(
    store,
    'processes',
    move('returned', 'purchase_completed'),
    people.finance,
  );
  assert.equal(noReason.status, 400);
  const returned = await invoke(
    store,
    'processes',
    move('returned', 'supplier_documents', {
      note: 'Certidão trabalhista do fornecedor vencida.',
      patch: { current_department_id: departments.purchasing },
    }),
    people.finance,
  );
  assert.equal(returned.status, 200, JSON.stringify(returned.data));
  assert.equal(stageOf(store), 'supplier_documents');
  const movement = store.state.ProcessMovement.at(-1);
  assert.equal(movement.from_stage, 'finance_processing');
  assert.equal(movement.snapshot.transition_kind, 'return');
  assert.match(movement.note, /Certidão/);

  // Purchasing corrects and the same protocol goes back to Finance.
  for (const to of ['purchase_completed', 'finance_processing'])
    assert.equal(
      (await invoke(store, 'processes', move('stage_changed', to), people.buyer)).status,
      200,
      to,
    );
  assert.equal(stageOf(store), 'finance_processing');
  assert.equal(store.state.ProcessMovement.length, 3);
});

test('a decision taken on an obsolete screen is refused (expectedStage)', async () => {
  const store = storage(
    seed({
      status: 'in_progress',
      current_stage: 'awaiting_delivery',
      current_department_id: departments.warehouse,
    }),
  );
  const result = await invoke(
    store,
    'processes',
    move('stage_changed', 'awaiting_delivery', { body: { expectedStage: 'finance_processing' } }),
    people.finance,
  );
  assert.equal(result.status, 409);
  assert.match(result.data.error, /movimentado por outra pessoa/);
});

test('correction persists the new text and preserves the previous version in history', async () => {
  const store = storage(
    seed({
      status: 'returned',
      coordinator_approval_status: 'returned',
      returned_reason: 'Faltou tamanho',
    }),
  );
  const body = {
    processId: 'PROC-1',
    movementType: 'corrected',
    actionLabel: 'TEST correction',
    note: 'Corrigido',
    patch: {
      subject: 'TEST ONLY gloves size M',
      description: 'TEST ONLY corrected description',
      status: 'pending_coordinator_approval',
      current_stage: 'coordinator_approval',
      current_department_id: departments.pharmacy,
      current_responsible_user_id: people.chief.id,
      coordinator_approval_status: 'pending',
      returned_reason: '',
    },
  };
  assert.equal((await invoke(store, 'processes', body, people.colleague)).status, 403);
  const result = await invoke(store, 'processes', body, people.requester);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const saved = store.state.Process[0];
  assert.equal(saved.subject, 'TEST ONLY gloves size M');
  assert.equal(saved.status, 'pending_coordinator_approval');
  const snapshot = store.state.ProcessMovement.at(-1).snapshot;
  assert.equal(snapshot.previous_subject, 'TEST ONLY gloves');
  assert.equal(snapshot.previous_description, 'TEST ONLY original description');
});

test('every acting sector keeps longitudinal read access to the dossier', async () => {
  const store = storage(
    seed({
      status: 'in_progress',
      current_stage: 'finance_processing',
      current_department_id: departments.finance,
      participant_user_ids: [people.requester.id],
      participant_department_ids: [departments.pharmacy, departments.purchasing],
    }),
  );
  const result = await invoke(
    store,
    'processes',
    move('returned', 'supplier_documents', {
      note: 'Certidão trabalhista do fornecedor vencida.',
      patch: { current_department_id: departments.purchasing },
    }),
    people.finance,
  );
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const saved = store.state.Process[0];
  assert.ok(saved.participant_user_ids.includes(people.finance.id));
  assert.ok(saved.participant_department_ids.includes(departments.finance));
  assert.ok(saved.participant_department_ids.includes(departments.pharmacy));
  // The client cannot inject participants.
  const injected = await invoke(
    store,
    'processes',
    move('stage_changed', 'purchase_completed', {
      patch: { participant_department_ids: [departments.lab] },
    }),
    people.buyer,
  );
  assert.equal(injected.status, 200);
  assert.ok(!store.state.Process[0].participant_department_ids.includes(departments.lab));
});

test('receiving stages must match the receipts actually posted', async () => {
  const at = {
    status: 'in_progress',
    current_stage: 'awaiting_delivery',
    current_department_id: departments.warehouse,
  };
  const empty = storage({
    ...seed(at),
    PurchaseItem: [{ id: 'ITEM', process_id: 'PROC-1', quantity: 200 }],
  });
  const none = await invoke(
    empty,
    'processes',
    move('stage_changed', 'receiving'),
    people.warehouse,
  );
  assert.equal(none.status, 409);
  assert.match(none.data.error, /Nenhum recebimento/);

  const partial = storage({
    ...seed(at),
    PurchaseItem: [{ id: 'ITEM', process_id: 'PROC-1', quantity: 200 }],
    InventoryPurchaseReceiptLine: [
      {
        id: 'L1',
        purchase_process_id: 'PROC-1',
        purchase_item_id: 'ITEM',
        quantity_received: 100,
        status: 'posted',
      },
    ],
  });
  const skip = await invoke(
    partial,
    'processes',
    move('stage_changed', 'awaiting_attestation'),
    people.warehouse,
  );
  assert.equal(skip.status, 409);
  const ok = await invoke(
    partial,
    'processes',
    move('stage_changed', 'receiving'),
    people.warehouse,
  );
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
});

test('closed processes accept no further stage movement', async () => {
  const store = storage(seed({ status: 'completed', current_stage: 'paid' }));
  const body = move('stage_changed', 'finance_payment', { note: 'Tentativa de reabrir processo.' });
  assert.equal((await invoke(store, 'processes', body, people.admin)).status, 409);
});
