import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDataStore } from '../server/local/data.mjs';

// Contrato de transação e de sequência do armazenamento. Vale para qualquer
// implementação (SQLite hoje, PostgreSQL depois): comandos que gravam em várias
// tabelas são atômicos, pedidos paralelos não perdem atualização e a numeração
// não repete.
const balance = (quantity) => ({
  organization_id: 'org-a',
  unit_id: 'unit-a',
  location_id: 'loc-a',
  product_id: 'prod-a',
  quantity,
});
const movement = (quantity) => ({
  organization_id: 'org-a',
  unit_id: 'unit-a',
  movement_type: 'adjustment_plus',
  product_id: 'prod-a',
  quantity,
  occurred_at: '2026-01-01T00:00:00.000Z',
  performed_by_id: 'u-1',
  performed_by_name: '[DEMO] Teste',
  status: 'posted',
});

function setup(t, filename = ':memory:') {
  const store = createDataStore({ filename });
  t.after(() => store.close());
  return { store, db: store.entitiesFor(null, { serviceRole: true }) };
}

test('falha no meio da transação desfaz as gravações de todas as tabelas', async (t) => {
  const { store, db } = setup(t);
  await assert.rejects(
    store.transaction(async () => {
      await db.InventoryBalance.create({ id: 'b-1', ...balance(5) });
      await db.InventoryMovement.create({ id: 'm-1', ...movement(5) });
      throw new Error('falha no meio');
    }),
    /falha no meio/,
  );
  assert.equal((await db.InventoryBalance.filter({})).length, 0);
  assert.equal((await db.InventoryMovement.filter({})).length, 0);
});

test('transação concluída grava todas as tabelas juntas', async (t) => {
  const { store, db } = setup(t);
  const result = await store.transaction(async () => {
    await db.InventoryBalance.create({ id: 'b-1', ...balance(5) });
    await db.InventoryMovement.create({ id: 'm-1', ...movement(5) });
    return 'ok';
  });
  assert.equal(result, 'ok');
  assert.equal((await db.InventoryBalance.filter({})).length, 1);
  assert.equal((await db.InventoryMovement.filter({})).length, 1);
});

test('leitura, cálculo e gravação em transações paralelas não perdem atualização', async (t) => {
  const { store, db } = setup(t);
  await db.InventoryBalance.create({ id: 'b-1', ...balance(0) });
  const increment = () =>
    store.transaction(async () => {
      const [current] = await db.InventoryBalance.filter({ id: 'b-1' });
      await new Promise((resolve) => setImmediate(resolve));
      await db.InventoryBalance.update('b-1', { quantity: current.quantity + 1 });
    });
  await Promise.all(Array.from({ length: 25 }, increment));
  assert.equal((await db.InventoryBalance.get('b-1')).quantity, 25);
});

test('a mesma sequência de leitura e gravação sem transação perde atualização (o defeito)', async (t) => {
  const { db } = setup(t);
  await db.InventoryBalance.create({ id: 'b-1', ...balance(0) });
  const increment = async () => {
    const [current] = await db.InventoryBalance.filter({ id: 'b-1' });
    await new Promise((resolve) => setImmediate(resolve));
    await db.InventoryBalance.update('b-1', { quantity: current.quantity + 1 });
  };
  await Promise.all(Array.from({ length: 25 }, increment));
  assert.ok((await db.InventoryBalance.get('b-1')).quantity < 25);
});

test('transação aninhada junta-se à externa e a falha externa desfaz tudo', async (t) => {
  const { store, db } = setup(t);
  await assert.rejects(
    store.transaction(async () => {
      await db.InventoryBalance.create({ id: 'b-1', ...balance(1) });
      await store.transaction(async () => {
        await db.InventoryMovement.create({ id: 'm-1', ...movement(1) });
      });
      throw new Error('externa falhou');
    }),
    /externa falhou/,
  );
  assert.equal((await db.InventoryBalance.filter({})).length, 0);
  assert.equal((await db.InventoryMovement.filter({})).length, 0);
});

test('bulkCreate dentro da transação é desfeito sozinho sem derrubar a transação', async (t) => {
  const { store, db } = setup(t);
  await store.transaction(async () => {
    await db.InventoryBalance.create({ id: 'b-1', ...balance(1) });
    await assert.rejects(
      db.InventoryMovement.bulkCreate([
        { id: 'm-1', ...movement(1) },
        { id: 'm-2', ...movement(1), status: 'inexistente' },
      ]),
    );
  });
  assert.equal((await db.InventoryBalance.filter({})).length, 1);
  assert.equal((await db.InventoryMovement.filter({})).length, 0);
});

test('gravação avulsa espera a transação em curso e sobrevive ao desfazer dela', async (t) => {
  const { store, db } = setup(t);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const inside = store
    .transaction(async () => {
      await db.InventoryBalance.create({ id: 'b-1', ...balance(1) });
      await gate;
      throw new Error('desfaz');
    })
    .catch(() => 'desfeita');
  await new Promise((resolve) => setImmediate(resolve));
  const outside = db.InventoryMovement.create({ id: 'm-1', ...movement(1) });
  release();
  assert.equal(await inside, 'desfeita');
  await outside;
  assert.equal((await db.InventoryBalance.filter({})).length, 0);
  assert.equal((await db.InventoryMovement.filter({})).length, 1);
});

test('sequência entrega números únicos e crescentes em pedidos paralelos', async (t) => {
  const { store } = setup(t);
  const numbers = await Promise.all(
    Array.from({ length: 30 }, () => store.nextSequence('inventory_count:unit-a:2026')),
  );
  assert.deepEqual(
    [...numbers].sort((a, b) => a - b),
    Array.from({ length: 30 }, (_, i) => i + 1),
  );
  assert.equal(await store.nextSequence('inventory_count:unit-b:2026'), 1);
});

test('sequência continua do último número já emitido e chama `initial` só uma vez', async (t) => {
  const { store } = setup(t);
  let calls = 0;
  const initial = async () => {
    calls += 1;
    return 7;
  };
  const numbers = await Promise.all(
    Array.from({ length: 5 }, () => store.nextSequence('s', { initial })),
  );
  assert.deepEqual(
    [...numbers].sort((a, b) => a - b),
    [8, 9, 10, 11, 12],
  );
  assert.equal(calls, 1);
});

test('sequência desfeita junto com a transação não deixa buraco', async (t) => {
  const { store } = setup(t);
  await assert.rejects(
    store.transaction(async () => {
      assert.equal(await store.nextSequence('s'), 1);
      throw new Error('desfaz');
    }),
  );
  assert.equal(await store.nextSequence('s'), 1);
});

test('sequência persiste ao fechar e reabrir o banco', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-sequence-'));
  const filename = path.join(directory, 'database.sqlite');
  const first = createDataStore({ filename });
  const second = createDataStore({ filename });
  t.after(() => {
    first.close();
    second.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  assert.equal(await first.nextSequence('s'), 1);
  assert.equal(await first.nextSequence('s'), 2);
  first.close();
  assert.equal(await second.nextSequence('s'), 3);
});
