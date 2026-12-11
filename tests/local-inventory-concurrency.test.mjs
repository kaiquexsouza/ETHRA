import test from 'node:test';
import assert from 'node:assert/strict';
import { createGatewayHarness, seedStock, ORG, UNIT } from './local-gateway-fixture.mjs';

// Estoque sob pedidos paralelos: sem a fila única do servidor, comandos que leem o saldo,
// calculam e gravam não podem perder atualização, duplicar saldo nem repetir numeração.
const YEAR = new Date().getFullYear();

test('baixas paralelas nunca passam do saldo e o saldo bate com os movimentos', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { quantity: 10 });
  const results = await Promise.all(
    Array.from({ length: 16 }, () =>
      call('inventoryGateway', {
        action: 'issue',
        locationId: 'loc-a',
        productId: 'prod-1',
        quantity: 1,
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 10);
  assert.equal(results.filter((r) => r.status !== 200).length, 6);
  const balances = await db.InventoryBalance.filter({ location_id: 'loc-a' });
  assert.equal(balances.length, 1);
  assert.equal(balances[0].quantity, 0);
  const movements = await db.InventoryMovement.filter({ movement_type: 'issue' }, 'id', 100);
  assert.equal(movements.length, 10);
});

test('entradas paralelas num produto sem saldo criam um único saldo com a soma', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db);
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      call('inventoryGateway', {
        action: 'receipt',
        locationId: 'loc-a',
        productId: 'prod-1',
        quantity: 1,
        unitCost: 3,
      }),
    ),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    Array(12).fill(200),
  );
  const balances = await db.InventoryBalance.filter({ location_id: 'loc-a', product_id: 'prod-1' });
  assert.equal(balances.length, 1);
  assert.equal(balances[0].quantity, 12);
  assert.equal((await db.InventoryMovement.filter({}, 'id', 100)).length, 12);
});

test('transferências paralelas conservam o total entre os dois estoques', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { locations: ['loc-a', 'loc-b'], quantity: 20 });
  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      call('inventoryGateway', {
        action: 'transfer',
        sourceLocationId: 'loc-a',
        destinationLocationId: 'loc-b',
        productId: 'prod-1',
        quantity: 2,
      }),
    ),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    Array(8).fill(200),
  );
  const [source] = await db.InventoryBalance.filter({ location_id: 'loc-a' });
  const destination = await db.InventoryBalance.filter({ location_id: 'loc-b' });
  assert.equal(destination.length, 1);
  assert.equal(source.quantity + destination[0].quantity, 20);
  assert.equal(source.quantity, 4);
});

test('aberturas paralelas em estoques diferentes recebem números únicos e em sequência', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  const locations = ['loc-1', 'loc-2', 'loc-3', 'loc-4', 'loc-5', 'loc-6'];
  await seedStock(db, { locations });
  const results = await Promise.all(
    locations.map((locationId) => call('inventoryCountGateway', { action: 'open', locationId })),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    Array(6).fill(200),
  );
  const numbers = results.map((r) => r.body.count.count_number).sort();
  assert.deepEqual(
    numbers,
    Array.from({ length: 6 }, (_, i) => `INV-${YEAR}-${String(i + 1).padStart(4, '0')}`),
  );
});

test('aberturas paralelas no mesmo estoque deixam só um inventário aberto', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { quantity: 5 });
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      call('inventoryCountGateway', { action: 'open', locationId: 'loc-a' }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.deepEqual(
    results.filter((r) => r.status !== 200).map((r) => r.status),
    Array(4).fill(409),
  );
  assert.equal((await db.InventoryCount.filter({ location_id: 'loc-a' })).length, 1);
  assert.equal((await db.InventoryCountItem.filter({})).length, 1);
});

test('a numeração continua do maior número já existente na unidade no ano', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { locations: ['loc-a', 'loc-b'] });
  await db.InventoryCount.create({
    organization_id: ORG,
    unit_id: UNIT,
    location_id: 'loc-b',
    count_number: `INV-${YEAR}-0007`,
    status: 'posted',
    opened_by_id: 'u',
    opened_by_name: '[DEMO]',
    opened_at: new Date().toISOString(),
  });
  const { status, body } = await call('inventoryCountGateway', {
    action: 'open',
    locationId: 'loc-a',
  });
  assert.equal(status, 200);
  assert.equal(body.count.count_number, `INV-${YEAR}-0008`);
});

test('falha no meio do fechamento do inventário não deixa ajuste pela metade', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { quantity: 5 });
  await db.InventoryProduct.create({
    id: 'prod-2',
    organization_id: ORG,
    code: 'P2',
    description: '[DEMO] Produto 2',
    unit: 'UN',
    status: 'active',
  });
  await db.InventoryBalance.create({
    organization_id: ORG,
    unit_id: UNIT,
    location_id: 'loc-a',
    product_id: 'prod-2',
    quantity: 2,
    average_cost: 1,
  });
  // Contagem montada à mão para fixar a ordem de processamento (mais novo primeiro):
  // o item bom é gravado antes de o item inviável falhar.
  const count = await db.InventoryCount.create({
    organization_id: ORG,
    unit_id: UNIT,
    location_id: 'loc-a',
    count_number: `INV-${YEAR}-0001`,
    status: 'open',
    opened_by_id: 'u',
    opened_by_name: '[DEMO]',
    opened_at: new Date().toISOString(),
  });
  const countItem = (product_id, system_quantity, created_date) =>
    db.InventoryCountItem.create({
      organization_id: ORG,
      unit_id: UNIT,
      count_id: count.id,
      location_id: 'loc-a',
      product_id,
      system_quantity,
      counted_quantity: system_quantity,
      difference: 0,
      created_date,
    });
  const good = await countItem('prod-1', 5, '2026-02-01T00:00:00.000Z');
  const bad = await countItem('prod-2', 10, '2026-01-01T00:00:00.000Z');
  const opened = { body: { count } };
  const posted = await call('inventoryCountGateway', {
    action: 'post',
    countId: opened.body.count.id,
    items: [
      { id: good.id, counted_quantity: 7 },
      { id: bad.id, counted_quantity: 0 },
    ],
  });
  assert.equal(posted.status, 500);
  assert.match(posted.body.error, /negativo/);
  const balances = await db.InventoryBalance.filter({ location_id: 'loc-a' }, 'id', 10);
  assert.deepEqual(balances.map((b) => b.quantity).sort(), [2, 5]);
  assert.equal((await db.InventoryMovement.filter({})).length, 0);
  assert.equal((await db.InventoryCount.get(opened.body.count.id)).status, 'open');
  const [journal] = await db.CommandExecution.filter({ command_type: 'inventory_count_post' });
  assert.equal(journal.status, 'failed');
});

test('fechamentos paralelos do mesmo inventário ajustam o estoque uma única vez', async (t) => {
  const { db, call } = await createGatewayHarness(t);
  await seedStock(db, { quantity: 5 });
  const opened = await call('inventoryCountGateway', { action: 'open', locationId: 'loc-a' });
  const [item] = await db.InventoryCountItem.filter({ count_id: opened.body.count.id });
  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      call('inventoryCountGateway', {
        action: 'post',
        countId: opened.body.count.id,
        items: [{ id: item.id, counted_quantity: 8 }],
      }),
    ),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    Array(4).fill(200),
  );
  const [balance] = await db.InventoryBalance.filter({ location_id: 'loc-a' });
  assert.equal(balance.quantity, 8);
  assert.equal((await db.InventoryMovement.filter({})).length, 1);
});
