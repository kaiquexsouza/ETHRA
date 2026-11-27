import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['base44/functions/inventoryPlanningGateway/planning.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const moduleUrl =
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64');
const { analyzeSupplyPlanning } = await import(moduleUrl);

const now = '2026-09-21T12:00:00.000Z';
const unit = { id: 'unit-a', code: 'A', name: 'TEST ONLY Unit A' };
const otherUnit = { id: 'unit-b', code: 'B', name: 'TEST ONLY Unit B' };
const product = {
  id: 'prod-a',
  organization_id: 'org',
  code: 'MAT-001',
  description: 'TEST ONLY Gaze',
  unit: 'UN',
  minimum_stock: 10,
  maximum_stock: 100,
  reorder_point: 15,
  status: 'active',
};
const location = {
  id: 'loc-a',
  organization_id: 'org',
  unit_id: unit.id,
  name: 'TEST ONLY Central',
  location_type: 'central',
  status: 'active',
};
const sector = {
  id: 'loc-sector',
  organization_id: 'org',
  unit_id: unit.id,
  name: 'TEST ONLY Sector',
  location_type: 'sector',
  status: 'active',
};

const base = (overrides = {}) => ({
  now,
  unit,
  units: [unit],
  products: [product],
  locations: [location],
  allLocations: [location],
  balances: [{ location_id: location.id, unit_id: unit.id, product_id: product.id, quantity: 8 }],
  allBalances: [
    { location_id: location.id, unit_id: unit.id, product_id: product.id, quantity: 8 },
  ],
  movements: [],
  requests: [],
  requestItems: [],
  processes: [],
  purchaseItems: [],
  receiptLines: [],
  receipts: [],
  aliases: [],
  movementReadLimitReached: false,
  ...overrides,
});

test('supply planning explicitly refuses to invent consumption forecast without history', () => {
  const data = analyzeSupplyPlanning(base());
  const row = data.rows[0];
  assert.equal(row.daily_average, null);
  assert.equal(row.monthly_average, null);
  assert.equal(row.coverage_days, null);
  assert.equal(row.data_sufficient, false);
  assert.match(row.data_note, /dados insuficientes/i);
  assert.equal(row.reorder_risk, true);
});

test('same-unit surplus is recommended before a new purchase', () => {
  const data = analyzeSupplyPlanning(
    base({
      locations: [location, sector],
      allLocations: [location, sector],
      balances: [
        { location_id: location.id, unit_id: unit.id, product_id: product.id, quantity: 8 },
        { location_id: sector.id, unit_id: unit.id, product_id: product.id, quantity: 70 },
      ],
      allBalances: [
        { location_id: location.id, unit_id: unit.id, product_id: product.id, quantity: 8 },
        { location_id: sector.id, unit_id: unit.id, product_id: product.id, quantity: 70 },
      ],
    }),
  );
  const row = data.rows.find((item) => item.location_id === location.id);
  assert.equal(row.recommendation.action, 'transfer_same_unit');
  assert.match(row.recommendation.explanation, /saldo|unidade|protegido/i);
  assert.ok(data.summary.transfer_opportunities >= 1);
});

test('authorized other-unit surplus is considered after same-unit stock', () => {
  const external = {
    id: 'loc-b',
    organization_id: 'org',
    unit_id: otherUnit.id,
    name: 'TEST ONLY Other Central',
    location_type: 'central',
    status: 'active',
  };
  const data = analyzeSupplyPlanning(
    base({
      units: [unit, otherUnit],
      allLocations: [location, external],
      allBalances: [
        { location_id: location.id, unit_id: unit.id, product_id: product.id, quantity: 8 },
        { location_id: external.id, unit_id: otherUnit.id, product_id: product.id, quantity: 80 },
      ],
    }),
  );
  assert.equal(data.rows[0].recommendation.action, 'transfer_other_unit');
});

test('open purchase coverage is preferred over suggesting a duplicate purchase', () => {
  const process = {
    id: 'process-1',
    unit_id: unit.id,
    process_type: 'purchase',
    current_stage: 'awaiting_delivery',
  };
  const item = {
    id: 'item-1',
    unit_id: unit.id,
    process_id: process.id,
    description: 'TEST ONLY Gaze',
    quantity: 50,
    status: 'active',
  };
  const data = analyzeSupplyPlanning(
    base({
      processes: [process],
      purchaseItems: [item],
    }),
  );
  assert.equal(data.rows[0].in_purchase, 50);
  assert.equal(data.rows[0].in_transit, 50);
  assert.equal(data.rows[0].recommendation.action, 'wait_open_purchase');
});

test('ABC XYZ are only emitted when history supports the classification', () => {
  const dates = [
    '2026-04-25T12:00:00.000Z',
    '2026-05-25T12:00:00.000Z',
    '2026-06-25T12:00:00.000Z',
    '2026-07-25T12:00:00.000Z',
    '2026-08-25T12:00:00.000Z',
    '2026-09-10T12:00:00.000Z',
  ];
  const movements = dates.map((occurred_at, index) => ({
    id: 'issue-' + index,
    unit_id: unit.id,
    source_location_id: location.id,
    product_id: product.id,
    movement_type: 'issue',
    quantity: 10,
    unit_cost: 2,
    total_value: 20,
    occurred_at,
    status: 'posted',
  }));
  const data = analyzeSupplyPlanning(base({ movements }));
  const row = data.rows[0];
  assert.equal(row.abc, 'A');
  assert.equal(row.xyz, 'X');
  assert.equal(row.abc_xyz, 'AX');
  assert.ok(row.daily_average > 0);
  assert.ok(row.history_days >= 90);
});
