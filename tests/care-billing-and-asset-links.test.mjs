import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke, user, patient, visit } from './hospital-operations-fixture.mjs';

const guide = {
  id: 'TEST-GUIDE',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  visit_id: visit.id,
  authorization_type: 'procedure',
  procedure_code: 'TEST-PROC',
  procedure_name: 'TEST ONLY Procedure',
  payer_type: 'SUS',
  instrument: 'APAC',
  authorization_number: 'TEST-AUTH',
  evidence_reference: 'TEST ONLY documented decision',
  authorized_quantity: 2,
  status: 'authorized',
  valid_from: '2030-01-01',
  valid_to: '2030-01-31',
  created_by_id: user.id,
  created_at: '2026-01-01T00:00:00Z',
};
const production = {
  id: 'TEST-EVENT',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  visit_id: visit.id,
  procedure_code: 'TEST-PROC',
  procedure_name: 'TEST ONLY Procedure',
  performed_at: '2030-01-05T10:00:00Z',
  quantity: 1,
  payer_type: 'SUS',
  billing_type: 'APAC',
  competence: '2030-01',
  status: 'validation',
  batch_id: '',
  unit_value: 123,
  total_value: 123,
  created_at: '2030-01-05T11:00:00Z',
  created_by_id: user.id,
};
const bind = (store, extra = {}) =>
  invoke(store, 'billing', {
    action: 'bind_care_authorization',
    eventId: production.id,
    authorizationId: guide.id,
    ...extra,
  });
test('billing binds a documented guide to the same episode without declaring transmission or payment', async () => {
  const store = storage(seed({ CareAuthorization: [guide], BillingEvent: [production] }));
  const result = await bind(store);
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.requires_revalidation, true);
  assert.equal(result.data.official_submission, false);
  assert.equal(store.state.BillingEvent[0].status, 'validation');
  assert.equal(store.state.BillingEvent[0].total_value, 123);
  assert.equal(store.state.CareAuthorizationUsage.length, 1);
  assert.equal(store.state.CareAuthorizationUsage[0].visit_id, visit.id);
  assert.equal((await bind(store)).data.idempotent, true);
  assert.equal(store.state.CareAuthorizationUsage.length, 1);
});
for (const [label, patch] of [
  ['patient', { patient_id: 'OTHER' }],
  ['episode', { visit_id: 'OTHER' }],
  ['unit', { unit_id: 'OTHER-UNIT' }],
  ['procedure', { procedure_code: 'OTHER' }],
  ['payer', { payer_type: 'self_pay' }],
  ['instrument', { instrument: 'AIH' }],
  ['validity', { valid_to: '2020-01-01' }],
  ['documentary evidence', { evidence_reference: '' }],
  ['status', { status: 'pending' }],
  ['quantity', { authorized_quantity: 0.5 }],
])
  test(`billing refuses guide mismatch: ${label}`, async () => {
    const store = storage(
      seed({ CareAuthorization: [{ ...guide, ...patch }], BillingEvent: [production] }),
    );
    assert.equal((await bind(store)).status, 409);
    assert.equal(store.state.CareAuthorizationUsage?.length || 0, 0);
  });
test('authorization balance includes reserved quantities from another billing event', async () => {
  const store = storage(
    seed({
      CareAuthorization: [guide],
      BillingEvent: [production, { ...production, id: 'TEST-EVENT-2', quantity: 2 }],
    }),
  );
  assert.equal((await bind(store)).status, 200);
  assert.equal((await bind(store, { eventId: 'TEST-EVENT-2' })).status, 409);
});
test('a guide already tied to production cannot be cancelled as if unused', async () => {
  const store = storage(seed({ CareAuthorization: [guide], BillingEvent: [production] }));
  await bind(store);
  const result = await invoke(store, 'care', {
    area: 'guides',
    action: 'set_authorization_status',
    authorizationId: guide.id,
    status: 'cancelled',
    decisionNote: 'TEST',
    evidenceReference: 'TEST',
  });
  assert.equal(result.status, 409);
});
test('a production in a closed competence or batch cannot be silently linked', async () => {
  for (const extra of [
    {
      BillingCompetence: [
        {
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          competence: '2030-01',
          status: 'closed',
        },
      ],
    },
    { BillingEvent: [{ ...production, batch_id: 'BATCH' }] },
  ]) {
    const store = storage(
      seed({ CareAuthorization: [guide], BillingEvent: [production], ...extra }),
    );
    assert.equal((await bind(store)).status, 409);
  }
});
test('billing schema rejects foreign access even when clinical registration permits reception', async () => {
  const store = storage(seed({ CareAuthorization: [guide], BillingEvent: [production] }));
  store.state.ClinicalAccessGrant[0].access_scope = 'registration';
  assert.equal((await bind(store)).status, 403);
});

test('asset references one specific physical unit of a posted receipt; no stock or financial write', async () => {
  const receipt = {
    id: 'TEST-RECEIPT',
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    receipt_number: 'TEST-REC-1',
    purchase_process_id: 'TEST-PURCHASE',
    status: 'posted',
    match_status: 'matched',
  };
  const line = {
    id: 'TEST-LINE',
    organization_id: 'TEST-ORG',
    unit_id: 'TEST-UNIT',
    receipt_id: receipt.id,
    purchase_process_id: 'TEST-PURCHASE',
    purchase_item_id: 'TEST-ITEM',
    product_id: 'TEST-PRODUCT',
    quantity_received: 2,
    status: 'posted',
  };
  const store = storage(
    seed({ InventoryPurchaseReceipt: [receipt], InventoryPurchaseReceiptLine: [line] }),
  );
  const create = (code, index) =>
    invoke(store, 'assets', {
      area: 'assets',
      action: 'create_asset',
      assetCode: code,
      name: 'TEST ONLY Equipment',
      location: 'TEST location',
      receiptLineId: line.id,
      sourceItemIndex: index,
    });
  const first = await create('ASSET-1', 1);
  assert.equal(first.status, 200, JSON.stringify(first));
  assert.equal(first.data.asset.purchase_process_id, 'TEST-PURCHASE');
  assert.equal((await create('ASSET-DUP', 1)).status, 409);
  assert.equal((await create('ASSET-OUT', 3)).status, 400);
  assert.equal((await create('ASSET-2', 2)).status, 200);
  assert.equal(
    store.writes.some((row) =>
      ['InventoryMovement', 'FinancialTitle', 'FinancialSettlement'].includes(row.entity),
    ),
    false,
  );
});
test('asset receipt source rejects unresolved fiscal divergence', async () => {
  const store = storage(
    seed({
      InventoryPurchaseReceipt: [
        {
          id: 'R',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          status: 'posted',
          match_status: 'divergent',
          review_status: 'pending',
        },
      ],
      InventoryPurchaseReceiptLine: [
        {
          id: 'L',
          organization_id: 'TEST-ORG',
          unit_id: 'TEST-UNIT',
          receipt_id: 'R',
          status: 'posted',
          quantity_received: 1,
        },
      ],
    }),
  );
  const result = await invoke(store, 'assets', {
    area: 'assets',
    action: 'create_asset',
    assetCode: 'TEST-X',
    name: 'TEST',
    location: 'TEST',
    receiptLineId: 'L',
    sourceItemIndex: 1,
  });
  assert.equal(result.status, 409);
});
