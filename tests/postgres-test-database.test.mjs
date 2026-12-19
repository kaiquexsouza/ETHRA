import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { SYSTEM_TABLES } from '../scripts/lib/postgres-schema.mjs';
import {
  assertTestDatabaseUrl,
  expectedTableCount,
  openTestDatabase,
  schemaSql,
  skipWithoutDatabase,
  testDatabaseUrl,
} from './postgres-test-database.mjs';

test('Banco de teste recusa endereço cujo banco não tem "test" no nome', () => {
  assert.throws(() => assertTestDatabaseUrl('postgres://u:p@localhost:5432/ethra'), /recusado/);
  assert.throws(() => assertTestDatabaseUrl('postgres://u:p@localhost:5432/'), /recusado/);
  assert.equal(assertTestDatabaseUrl('postgres://u:p@localhost:5432/ethra_test'), 'ethra_test');
});

test('SQL gerado troca o schema ethra pelo schema temporário em todas as referências', () => {
  const sql = schemaSql('ethra_test_x');
  assert.doesNotMatch(sql, /\bethra[.;]/);
  assert.match(sql, /CREATE SCHEMA IF NOT EXISTS "ethra_test_x";/);
  assert.equal(
    sql.match(/CREATE TABLE IF NOT EXISTS "ethra_test_x"\./g).length,
    expectedTableCount,
  );
});

test(
  'Banco de teste aplica o SQL gerado num schema próprio e o apaga ao fechar',
  { skip: skipWithoutDatabase },
  async () => {
    const db = await openTestDatabase();
    let closed = false;
    try {
      const tables = await db.pool.query(
        `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = $1`,
        [db.schema],
      );
      assert.equal(tables.rows[0].n, expectedTableCount);
      // Metadados só nas tabelas de entidade; as técnicas (s010_sequence) têm colunas próprias.
      const missing = await db.pool.query(
        `SELECT t.table_name FROM information_schema.tables t
          WHERE t.table_schema = $1 AND substring(t.table_name from 6) <> ALL($2) AND (
            SELECT count(*) FROM information_schema.columns c
             WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name
               AND c.column_name IN ('created_date', 'updated_date', 'created_by')) <> 3`,
        [db.schema, Object.keys(SYSTEM_TABLES)],
      );
      assert.deepEqual(missing.rows, []);
      await db.close();
      closed = true;
      const probe = new pg.Client({ connectionString: testDatabaseUrl });
      await probe.connect();
      try {
        const left = await probe.query(
          'SELECT 1 FROM information_schema.schemata WHERE schema_name = $1',
          [db.schema],
        );
        assert.equal(left.rowCount, 0);
      } finally {
        await probe.end();
      }
    } finally {
      if (!closed) await db.close();
    }
  },
);

// Prova que os testes rodam com sessões concorrentes de verdade, o que o SQLite não oferece.
test(
  'Banco de teste dá sessões concorrentes que disputam a mesma trava',
  { skip: skipWithoutDatabase },
  async () => {
    const db = await openTestDatabase();
    const a = await db.pool.connect();
    const b = await db.pool.connect();
    try {
      await a.query('BEGIN');
      await a.query('SELECT pg_advisory_xact_lock(424242)');
      const blocked = await b.query('SELECT pg_try_advisory_lock(424242) AS ok');
      assert.equal(blocked.rows[0].ok, false);
      await a.query('COMMIT');
      const free = await b.query('SELECT pg_try_advisory_lock(424242) AS ok');
      assert.equal(free.rows[0].ok, true);
      await b.query('SELECT pg_advisory_unlock(424242)');
    } finally {
      a.release();
      b.release();
      await db.close();
    }
  },
);
