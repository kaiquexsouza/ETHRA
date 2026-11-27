import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');

test('ETHRA Command Center keeps Ctrl+K and permission-aware operational shortcuts', () => {
  const source = read('src/components/app/PageFinder.jsx');
  assert.match(source, /ETHRA Command Center/);
  assert.match(source, /event\.key\.toLowerCase\(\) === 'k'/);
  assert.match(source, /\/protocolos\/novo\?type=purchase/);
  assert.match(source, /\/almoxarifado\?tab=receipts/);
  assert.match(source, /\/prontuario/);
  assert.match(source, /hasPermission\(item\.permission\)/);
});

test('ETHRA motion components respect reduced-motion preferences', () => {
  const source = read('src/components/ethra/EthraMotion.jsx');
  assert.match(source, /useReducedMotion/);
  assert.match(source, /reduce \? false/);
  assert.match(source, /duration: 0/);
});

test('process and receiving workspaces expose operational steppers', () => {
  const process = read('src/pages/ProcessDetail.jsx');
  const receiving = read('src/modules/inventory/components/PurchaseReceiptPanel.jsx');
  assert.match(process, /EthraProcessStepper/);
  assert.match(process, /getProcessFlow\(process\.process_type\)/);
  assert.match(receiving, /'awaiting_delivery'/);
  assert.match(receiving, /'awaiting_attestation'/);
  assert.match(receiving, /'finance_payment'/);
});

test('Clinical next action drives visit, initial assessment and evolution without changing clinical rules', () => {
  const source = read('src/pages/Clinical.jsx');
  assert.match(source, /EthraNextAction/);
  assert.match(source, /Avaliação inicial ainda não registrada/);
  assert.match(source, /record_type: initialAssessment \? 'medical_note' : 'initial_assessment'/);
  assert.match(source, /setClinicalTab\('write'\)/);
});

test('warehouse deep-link opens the requested operational tab', () => {
  const source = read('src/pages/Warehouse.jsx');
  assert.match(source, /useSearchParams/);
  assert.match(source, /searchParams\.get\('tab'\)/);
  assert.match(source, /const tab = allowedTab/);
  assert.match(source, /setSearchParams/);
  assert.doesNotMatch(source, /setTab\(requestedTab\)/);
});

test('status badges and chips remain single-line across the design system', () => {
  const badge = read('src/components/common/StatusBadge.jsx');
  const css = read('src/index.css');
  assert.match(badge, /whitespace-nowrap/);
  assert.match(css, /\[data-status-badge='true'\]/);
  assert.match(css, /white-space: nowrap !important/);
});
