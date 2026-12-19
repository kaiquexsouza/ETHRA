import fs from 'node:fs';
import crypto from 'node:crypto';
import pg from 'pg';

// Banco PostgreSQL de teste: cada abertura cria um schema próprio com o SQL gerado e o apaga ao fechar.
const sqlDir = new URL('../migration/postgres/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('schema-manifest.json', sqlDir), 'utf8'));

export const testDatabaseUrl = process.env.ETHRA_TEST_DATABASE_URL || '';
export const skipWithoutDatabase = testDatabaseUrl ? false : 'ETHRA_TEST_DATABASE_URL ausente';
export const expectedTableCount = manifest.table_catalog_count;

// Trava contra apontar o teste para um banco de verdade: o nome do banco precisa conter "test".
export function assertTestDatabaseUrl(url) {
  const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  if (!/test/i.test(name))
    throw new Error(`Banco "${name}" recusado: o nome do banco de teste precisa conter "test".`);
  return name;
}

export function schemaSql(schema) {
  const sql = fs.readFileSync(new URL(manifest.sql_file, sqlDir), 'utf8');
  return sql.replace(new RegExp(`\\b${manifest.target_schema}(?=[.;])`, 'g'), `"${schema}"`);
}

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
