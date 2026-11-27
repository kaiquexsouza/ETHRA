import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CONTRACT_PROCESS_FLOW,
  PURCHASE_PROCESS_FLOW,
  getProcessDisplayStage,
} from '../src/modules/processes/config/processConfig.js';

const read = (path) => fs.readFileSync(path, 'utf8');
const processDetail = read('src/pages/ProcessDetail.jsx');
const purchaseFlow = read('src/modules/purchases/components/PurchasePostAwardFlow.jsx');
const contractFlow = read('src/components/contracts/ContractProcessFlow.jsx');

test('purchase process stepper contains only operational stages', () => {
  assert.equal(PURCHASE_PROCESS_FLOW.includes('quotations'), false);
  assert.deepEqual(PURCHASE_PROCESS_FLOW, [
    'coordinator_approval',
    'department_analysis',
    'pricing',
    'supplier_documents',
    'purchase_completed',
    'finance_processing',
    'awaiting_delivery',
    'receiving',
    'awaiting_attestation',
    'finance_payment',
    'paid',
  ]);
});

test('contract process stepper removes obsolete active_contract state', () => {
  assert.equal(CONTRACT_PROCESS_FLOW.includes('active_contract'), false);
  for (const stage of [
    'coordinator_approval',
    'department_analysis',
    'market_research',
    'contract_documents',
    'draft',
    'legal_review',
    'formalization',
    'signatures',
    'contract_monitoring',
    'renewal',
    'closed',
  ])
    assert.ok(CONTRACT_PROCESS_FLOW.includes(stage), stage);
});

test('legacy/loop stages map to the real visual step', () => {
  assert.equal(getProcessDisplayStage('quotations'), 'pricing');
  assert.equal(getProcessDisplayStage('legal_adjustment'), 'legal_review');
  assert.equal(getProcessDisplayStage('active_contract'), 'contract_monitoring');
});

test('every purchase stage has a screen or action owner', () => {
  for (const stage of ['coordinator_approval', 'department_analysis', 'pricing'])
    assert.match(processDetail, new RegExp(stage));

  for (const stage of [
    'supplier_documents',
    'purchase_completed',
    'finance_processing',
    'awaiting_delivery',
    'receiving',
    'awaiting_attestation',
    'finance_payment',
    'paid',
  ])
    assert.match(purchaseFlow, new RegExp(stage));
});

test('every contract-specific stage has a screen or action owner', () => {
  for (const stage of [
    'market_research',
    'contract_documents',
    'draft',
    'legal_review',
    'formalization',
    'signatures',
    'contract_monitoring',
    'renewal',
    'closed',
  ])
    assert.match(contractFlow, new RegExp(stage));
});

test('purchase post-award navigates directly to receiving workspace', () => {
  assert.match(purchaseFlow, /\/almoxarifado\?tab=receipts/);
});
