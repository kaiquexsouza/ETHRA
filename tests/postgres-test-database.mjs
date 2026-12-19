import crypto from 'node:crypto';
import pg from 'pg';
import { loadMigrationModel } from '../scripts/lib/data-migration/model.mjs';
import {
  assertTestDatabaseUrl,
  schemaSql as modelSchemaSql,
} from '../scripts/lib/data-migration/postgres.mjs';

export { assertTestDatabaseUrl };

// Banco PostgreSQL de teste: cada abertura cria um schema próprio com o SQL gerado e o apaga ao fechar.
export const model = loadMigrationModel();

export const testDatabaseUrl = process.env.ETHRA_TEST_DATABASE_URL || '';
export const skipWithoutDatabase = testDatabaseUrl ? false : 'ETHRA_TEST_DATABASE_URL ausente';
export const expectedTableCount = model.tables.size;

export const schemaSql = (schema) => modelSchemaSql(model, schema);

export async function openTestDatabase() {
  assertTestDatabaseUrl(testDatabaseUrl);
  const schema = `ethra_test_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const pool = new pg.Pool({
    connectionString: testDatabaseUrl,
    options: `-c search_path=${schema}`,
  });
  try {
    await pool.query(schemaSql(schema));
  } catch (error) {
    await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await pool.end();
    throw error;
  }
  return {
    pool,
    schema,
    async close() {
      try {
        await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await pool.end();
      }
    },
  };
}
