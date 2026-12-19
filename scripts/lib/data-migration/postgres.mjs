import fs from 'node:fs';
import path from 'node:path';
import { readEntity, verifyExport } from './export.mjs';
import { META_COLUMNS, columnName } from './model.mjs';
import { canonicalJson, compareIds, normalizeDocument, rowHash, sha256 } from './normalize.mjs';

const quote = (name) => '"' + String(name).replaceAll('"', '""') + '"';
const SAMPLE = 20;
const MAX_PARAMS = 60000;

// Trava contra ensaiar num banco de verdade: o nome do banco precisa conter "test".
export function assertTestDatabaseUrl(url) {
  const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  if (!/test/i.test(name))
    throw new Error(`Banco "${name}" recusado: o nome do banco de teste precisa conter "test".`);
  return name;
}

// SQL gerado com o schema "ethra" trocado em memória; o arquivo gerado nunca é alterado.
export function schemaSql(model, schema) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(path.dirname(model.sqlFile), 'schema-manifest.json'), 'utf8'),
  );
  const sql = fs.readFileSync(model.sqlFile, 'utf8');
  return sql.replace(new RegExp(`\\b${manifest.target_schema}(?=[.;])`, 'g'), quote(schema));
}

export async function createSchema(pool, model, schema) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new Error(`Nome de schema inválido: ${schema}`);
  await pool.query(schemaSql(model, schema));
}

const tableRef = (schema, model, entity) => quote(schema) + '.' + quote(model.tables.get(entity));

function columnsOf(schema) {
  return [...META_COLUMNS, ...Object.keys(schema.properties || {}).map(columnName)];
}

function jsonColumns(schema) {
  return new Set(
    Object.entries(schema.properties || {})
      .filter(([, property]) => ['array', 'object'].includes(property.type) || !property.type)
      .map(([name]) => columnName(name)),
  );
}

/**
 * Importa uma exportação verificada para tabelas vazias, numa transação só: ou entra tudo,
 * ou nada. Recusa registro com valor inválido em vez de gravar nulo no lugar dele.
 */
export async function importExport({ pool, schema, dir, model }) {
  const { manifest, problems } = await verifyExport(dir, model);
  if (problems.length) throw new Error('Exportação não confere:\n' + problems.join('\n'));
  const client = await pool.connect();
  const counts = {};
  try {
    await client.query('BEGIN');
    for (const entity of Object.keys(manifest.entities)) {
      const entitySchema = model.schemas.get(entity);
      const table = tableRef(schema, model, entity);
      const occupied = await client.query(`SELECT 1 FROM ${table} LIMIT 1`);
      if (occupied.rowCount) throw new Error(`${entity}: tabela de destino não está vazia.`);
      const columns = columnsOf(entitySchema);
      const json = jsonColumns(entitySchema);
      const batchSize = Math.max(1, Math.floor(MAX_PARAMS / columns.length));
      let batch = [];
      counts[entity] = 0;
      const flush = async () => {
        if (!batch.length) return;
        const params = [];
        const values = batch.map(
          (row) =>
            '(' +
            columns
              .map((column) => {
                const value = row[column];
                params.push(value !== null && json.has(column) ? JSON.stringify(value) : value);
                return '$' + params.length;
              })
              .join(',') +
            ')',
        );
        try {
          await client.query(
            `INSERT INTO ${table} (${columns.map(quote).join(',')}) VALUES ${values.join(',')}`,
            params,
          );
        } catch (error) {
          // A mensagem do PostgreSQL pode citar o valor do registro: sai só código e coluna.
          throw new Error(
            `${entity}: PostgreSQL recusou o lote a partir de ${batch[0].id} (código ${error.code || '?'}, coluna ${error.column || '?'}).`,
          );
        }
        counts[entity] += batch.length;
        batch = [];
      };
      for await (const document of readEntity(dir, entity)) {
        const { row, notes } = normalizeDocument(entitySchema, document);
        if (notes.invalid.length)
          throw new Error(
            `${entity} ${row.id}: valor inválido em ${notes.invalid.join(', ')}; rode o relatório.`,
          );
        batch.push(row);
        if (batch.length >= batchSize) await flush();
      }
      await flush();
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return counts;
}

/**
 * Compara cada tabela com a exportação: contagem, hash da projeção e, havendo diferença,
 * os ids que faltam, sobram ou mudaram. Diferença zero em todas = ok.
 */
export async function reconcilePostgres({ pool, schema, dir, model }) {
  const { manifest, problems } = await verifyExport(dir, model);
  if (problems.length) throw new Error('Exportação não confere:\n' + problems.join('\n'));
  const entities = {};
  for (const [entity, expected] of Object.entries(manifest.entities)) {
    const entitySchema = model.schemas.get(entity);
    const result = await pool.query(
      `SELECT row_to_json(t)::text AS j FROM ${tableRef(schema, model, entity)} t`,
    );
    const actualRows = result.rows
      .map(({ j }) => normalizeDocument(entitySchema, JSON.parse(j)).row)
      .sort((a, b) => compareIds(a.id, b.id));
    const actualSha = sha256(actualRows.map((row) => canonicalJson(row) + '\n').join(''));
    const item = {
      expected_count: expected.count,
      actual_count: actualRows.length,
      ok: actualRows.length === expected.count && actualSha === expected.normalized_sha256,
    };
    if (!item.ok) {
      const actual = new Map(actualRows.map((row) => [row.id, rowHash(row)]));
      const missing = [];
      const changed = [];
      for await (const document of readEntity(dir, entity)) {
        const row = normalizeDocument(entitySchema, document).row;
        if (!actual.has(row.id)) missing.push(row.id);
        else if (actual.get(row.id) !== rowHash(row)) changed.push(row.id);
        actual.delete(row.id);
      }
      Object.assign(item, {
        missing_ids: missing.slice(0, SAMPLE),
        changed_ids: changed.slice(0, SAMPLE),
        extra_ids: [...actual.keys()].slice(0, SAMPLE),
        missing: missing.length,
        changed: changed.length,
        extra: actual.size,
      });
    }
    entities[entity] = item;
  }
  return { ok: Object.values(entities).every((item) => item.ok), entities };
}

/**
 * Ensaio: em cada rodada cria um schema novo, importa, reconcilia e apaga.
 * Pronto quando todas as rodadas terminam com diferença zero.
 */
export async function rehearse({ pool, dir, model, runs = 2, keepSchema = false }) {
  if (!Number.isSafeInteger(runs) || runs < 1)
    throw new Error('O ensaio precisa de ao menos 1 rodada.');
  const results = [];
  for (let run = 1; run <= runs; run += 1) {
    const schema = `ethra_ensaio_${Date.now()}_${run}`;
    try {
      await createSchema(pool, model, schema);
      const imported = await importExport({ pool, schema, dir, model });
      const reconciliation = await reconcilePostgres({ pool, schema, dir, model });
      results.push({ run, schema, imported, ...reconciliation });
    } finally {
      if (!keepSchema) await pool.query(`DROP SCHEMA IF EXISTS ${quote(schema)} CASCADE`);
    }
  }
  return { ok: results.every((result) => result.ok), runs: results };
}
