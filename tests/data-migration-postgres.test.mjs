import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { exportData } from '../scripts/lib/data-migration/export.mjs';
import {
  assertTestDatabaseUrl,
  createSchema,
  importExport,
  reconcilePostgres,
  rehearse,
} from '../scripts/lib/data-migration/postgres.mjs';
import { model, skipWithoutDatabase, testDatabaseUrl } from './postgres-test-database.mjs';
import { arraySource, tempDir, validData } from './data-migration-fixture.mjs';

const options = { skip: skipWithoutDatabase };

// Apaga os schemas criados e só depois fecha o pool.
function openPool(t) {
  assertTestDatabaseUrl(testDatabaseUrl);
  const pool = new pg.Pool({ connectionString: testDatabaseUrl });
  pool.schemas = [];
  t.after(async () => {
    for (const schema of pool.schemas)
      await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await pool.end();
  });
  return pool;
}

async function freshSchema(t, pool) {
  const schema = `ethra_test_mig_${process.pid}_${Date.now()}`;
  pool.schemas.push(schema);
  await createSchema(pool, model, schema);
  return schema;
}

async function exported(t, data) {
  const dir = tempDir(t);
  await exportData({ source: arraySource(data), model, dir });
  return dir;
}

test('Ensaio importa e reconcilia duas vezes seguidas com diferença zero', options, async (t) => {
  const pool = openPool(t);
  const dir = await exported(t, validData());
  const result = await rehearse({ pool, dir, model, runs: 2 });
  assert.equal(result.ok, true, JSON.stringify(result.runs.map((run) => run.entities)));
  assert.equal(result.runs.length, 2);
  assert.equal(result.runs[1].imported.InventoryBalance, 2);
  const left = await pool.query(
    "SELECT count(*)::int AS n FROM information_schema.schemata WHERE schema_name LIKE 'ethra_ensaio_%'",
  );
  assert.equal(left.rows[0].n, 0);
});

test('Reconciliação aponta id alterado, apagado e sobrando', options, async (t) => {
  const pool = openPool(t);
  const schema = await freshSchema(t, pool);
  const dir = await exported(t, validData());
  await importExport({ pool, schema, dir, model });
  await pool.query(
    `UPDATE "${schema}"."${model.tables.get('InventoryBalance')}" SET quantity = 13 WHERE id = 'bal-1'`,
  );
  await pool.query(`DELETE FROM "${schema}"."${model.tables.get('Unit')}" WHERE id = 'unit-1'`);
  await pool.query(
    `INSERT INTO "${schema}"."${model.tables.get('Organization')}" (id, name, status) VALUES ('org-x', 'x', 'active')`,
  );
  const result = await reconcilePostgres({ pool, schema, dir, model });
  assert.equal(result.ok, false);
  assert.deepEqual(result.entities.InventoryBalance.changed_ids, ['bal-1']);
  assert.deepEqual(result.entities.Unit.missing_ids, ['unit-1']);
  assert.deepEqual(result.entities.Organization.extra_ids, ['org-x']);
  assert.equal(result.entities.Supplier.ok, true);
});

test('Importação recusa valor inválido e não deixa nada gravado', options, async (t) => {
  const pool = openPool(t);
  const schema = await freshSchema(t, pool);
  const data = validData();
  data.Unit[0].status = 'desconhecido';
  const dir = await exported(t, data);
  await assert.rejects(
    importExport({ pool, schema, dir, model }),
    /unit-1: valor inválido em status/,
  );
  const organizations = await pool.query(
    `SELECT count(*)::int AS n FROM "${schema}"."${model.tables.get('Organization')}"`,
  );
  assert.equal(organizations.rows[0].n, 0);
});

test('Importação recusa tabela de destino com dados', options, async (t) => {
  const pool = openPool(t);
  const schema = await freshSchema(t, pool);
  const dir = await exported(t, validData());
  await importExport({ pool, schema, dir, model });
  await assert.rejects(importExport({ pool, schema, dir, model }), /não está vazia/);
});

test('Recusa do PostgreSQL vira mensagem sem o valor do registro', options, async (t) => {
  const pool = openPool(t);
  const schema = await freshSchema(t, pool);
  const data = validData();
  // Passa na normalização, mas não cabe em bigint: só o banco recusa.
  data.InventoryProductGroup = [
    {
      id: 'grp-1',
      created_date: '2026-01-01T00:00:00Z',
      updated_date: '2026-01-01T00:00:00Z',
      organization_id: 'org-1',
      code: 'G1',
      name: 'G',
      status: 'active',
      sort_order: 1e20,
    },
  ];
  const dir = await exported(t, data);
  const error = await importExport({ pool, schema, dir, model }).catch((caught) => caught);
  assert.match(error.message, /InventoryProductGroup: PostgreSQL recusou o lote a partir de grp-1/);
  assert.doesNotMatch(error.message, /100000000000000000000|1e\+?20/);
});
