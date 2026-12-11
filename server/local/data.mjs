import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertDirectOperation,
  combineSql,
  compileRowPolicy,
  compileUserPolicy,
  fail,
} from './policy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { IDENTIFIER, METADATA, LOCAL_DATA_LIMITS } from './data/constants.mjs';
import { parseJsonc } from './data/jsonc.mjs';
import { compileQuery, fieldExpression, safeRegex } from './data/query.mjs';
import { cleanPayload, validateDocument } from './data/validation.mjs';

// Stable public boundary; implementation is split by responsibility under data/.
export { LOCAL_DATA_LIMITS } from './data/constants.mjs';
export { parseJsonc } from './data/jsonc.mjs';
export { compileQuery } from './data/query.mjs';

export function createDataStore({
  filename = ':memory:',
  schemasDirectory = path.join(root, 'base44/entities'),
  retiredInventory = path.join(root, 'scripts/retired-artifacts.json'),
} = {}) {
  const retired = new Set(
    fs.existsSync(retiredInventory)
      ? JSON.parse(fs.readFileSync(retiredInventory, 'utf8')).map((file) => path.basename(file))
      : [],
  );
  const schemas = new Map();
  for (const file of fs
    .readdirSync(schemasDirectory)
    .filter((name) => name.endsWith('.jsonc') && !retired.has(name))
    .sort()) {
    const schema = parseJsonc(fs.readFileSync(path.join(schemasDirectory, file), 'utf8'));
    if (
      !IDENTIFIER.test(schema.name) ||
      schema.type !== 'object' ||
      !schema.properties ||
      schema.name + '.jsonc' !== file ||
      schemas.has(schema.name)
    )
      throw fail('Schema local inválido: ' + file);
    schemas.set(schema.name, schema);
  }
  if (!schemas.size) throw fail('Nenhum schema local disponível.');
  if (filename !== ':memory:')
    fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  database.exec(`CREATE TABLE IF NOT EXISTS ethra_documents (
    entity TEXT NOT NULL,
    id TEXT NOT NULL,
    document TEXT NOT NULL CHECK(json_valid(document)),
    PRIMARY KEY (entity, id)
  );
  CREATE INDEX IF NOT EXISTS ethra_documents_organization ON ethra_documents(entity, json_extract(document, '$.organization_id'));
  CREATE INDEX IF NOT EXISTS ethra_documents_unit ON ethra_documents(entity, json_extract(document, '$.unit_id'));
  CREATE INDEX IF NOT EXISTS ethra_documents_user ON ethra_documents(entity, json_extract(document, '$.user_id'));
  CREATE INDEX IF NOT EXISTS ethra_documents_created ON ethra_documents(entity, json_extract(document, '$.created_date'));
  CREATE INDEX IF NOT EXISTS ethra_documents_process ON ethra_documents(entity, json_extract(document, '$.process_id'));
  CREATE INDEX IF NOT EXISTS ethra_documents_unit_last_movement ON ethra_documents(entity, json_extract(document, '$.unit_id'), json_extract(document, '$.last_movement_at'));
  CREATE TABLE IF NOT EXISTS ethra_sequences (
    key TEXT NOT NULL PRIMARY KEY,
    value INTEGER NOT NULL CHECK(value >= 0)
  );`);
  database.function('ethra_regexp', { deterministic: true }, (pattern, value) =>
    typeof value === 'string' && safeRegex(pattern).test(value.slice(0, 100000)) ? 1 : 0,
  );
  const rawGet = database.prepare(
    'SELECT document FROM ethra_documents WHERE entity = ? AND id = ?',
  );
  const insert = database.prepare('INSERT INTO ethra_documents(entity,id,document) VALUES (?,?,?)');
  const update = database.prepare(
    'UPDATE ethra_documents SET document = ? WHERE entity = ? AND id = ?',
  );
  const remove = database.prepare('DELETE FROM ethra_documents WHERE entity = ? AND id = ?');
  const sequenceGet = database.prepare('SELECT value FROM ethra_sequences WHERE key = ?');
  const sequenceSet = database.prepare(
    'INSERT INTO ethra_sequences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );
  let closed = false;

  // Exclusão mútua entre comandos. Os gateways leem, calculam e gravam em várias
  // chamadas assíncronas; sem isso, dois pedidos paralelos se intercalam nos `await`
  // e perdem atualização (saldo) ou repetem numeração. Uma operação avulsa espera a
  // transação em curso; dentro de `transaction`, as operações passam direto (o
  // contexto assíncrono marca quem está dentro) e a transação é reentrante.
  // No PostgreSQL a mesma interface vira uma conexão do pool por transação.
  const transactionScope = new AsyncLocalStorage();
  let lockTail = Promise.resolve();
  const withLock = (task) => {
    const result = lockTail.then(task);
    lockTail = result.catch(() => undefined);
    return result;
  };
  const guarded =
    (task) =>
    async (...args) =>
      transactionScope.getStore() ? task(...args) : withLock(() => task(...args));
  async function transaction(work) {
    if (typeof work !== 'function') throw fail('Transação exige uma função.');
    if (transactionScope.getStore()) return work();
    return withLock(async () => {
      if (closed) throw fail('Banco local fechado.', 503);
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = await transactionScope.run({ id: randomUUID() }, work);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    });
  }
  // Número seguinte de uma sequência, sem repetir mesmo com pedidos paralelos.
  // `initial` roda só no primeiro uso e devolve o último número já emitido por
  // outro caminho (dados anteriores à sequência), para a numeração continuar dele.
  async function nextSequence(key, { initial } = {}) {
    if (typeof key !== 'string' || !key || key.length > 200) throw fail('Sequência inválida.');
    return transaction(async () => {
      const row = sequenceGet.get(key);
      const last = row ? row.value : Math.max(0, Number((await initial?.()) || 0));
      const value = last + 1;
      sequenceSet.run(key, value);
      return value;
    });
  }
  const readRaw = (entity, id) => {
    const row = rawGet.get(entity, id);
    return row ? JSON.parse(row.document) : null;
  };

  function compileScope(schema, user, compile) {
    // The existing ETHRA policy defines role=admin as a global administrator.
    if (user.role === 'admin') return { sql: '1', params: [] };
    const organizationId = user.organization_id;
    const organization = organizationId && readRaw('Organization', organizationId);
    if (!organizationId || !organization || organization.status !== 'active')
      return { sql: '0', params: [] };
    const parts = [];
    if (schema.name === 'Organization') parts.push(compile({ id: organizationId }));
    else if (schema.properties.organization_id)
      parts.push(compile({ organization_id: organizationId }));
    else return { sql: '0', params: [] };
    if (schema.name === 'Unit' || schema.properties.unit_id) {
      const memberships = database
        .prepare(
          "SELECT document FROM ethra_documents WHERE entity='UserUnit' AND json_extract(document,'$.user_id')=? AND json_extract(document,'$.organization_id')=? AND json_extract(document,'$.status')='active'",
        )
        .all(user.id, organizationId);
      const units = memberships
        .map((row) => JSON.parse(row.document).unit_id)
        .filter((id) => {
          const unit = readRaw('Unit', id);
          return unit?.organization_id === organizationId && unit.status === 'active';
        });
      const selected = user.active_unit_id;
      const allowed = selected ? units.filter((id) => id === selected) : units;
      if (schema.name === 'Unit') parts.push(compile({ id: { $in: allowed } }));
      else if (schema.required?.includes('unit_id'))
        parts.push(compile({ unit_id: { $in: allowed } }));
      else
        parts.push(
          compile({ $or: [{ unit_id: { $in: allowed } }, { unit_id: null }, { unit_id: '' }] }),
        );
    }
    return combineSql(parts);
  }

  // Records that belong to a process (documents, timeline, signatures) are readable
  // only when the caller can read the parent Process under its own policy
  // (participants, sectors, responsible users). The exported row RLS cannot express
  // this relationship, so the local runtime enforces it here. Rows without a
  // process_id (organization-level signatures) keep their own policy.
  const PROCESS_CHILD_ENTITIES = new Set(['ProcessDocument', 'ProcessMovement', 'ActionSignature']);
  function processParentPolicy(user) {
    const processSchema = schemas.get('Process');
    const compileProcess = (query) => compileQuery(processSchema, query);
    const parent = combineSql([
      compileRowPolicy(processSchema.rls?.read, user, compileProcess),
      compileScope(processSchema, user, compileProcess),
    ]);
    return {
      sql:
        "(COALESCE(json_extract(document, '$.process_id'), '') = '' OR json_extract(document, '$.process_id') IN (SELECT id FROM ethra_documents WHERE entity = 'Process' AND " +
        parent.sql +
        '))',
      params: parent.params,
    };
  }

  function entitiesFor(actor, { serviceRole = false } = {}) {
    // A snapshot prevents caller-owned objects being mutated after authentication.
    const user = actor ? structuredClone(actor) : null;
    const repositories = Object.create(null);
    for (const [entityName, schema] of schemas) {
      const compile = (query) => compileQuery(schema, query);
      function access(operation, patch) {
        if (closed) throw fail('Banco local fechado.', 503);
        assertDirectOperation(entityName, operation, user, patch, serviceRole);
        if (serviceRole) return { sql: '1', params: [] };
        const policy =
          entityName === 'User'
            ? compileUserPolicy(operation, user, compile)
            : compileRowPolicy(schema.rls?.[operation], user, compile);
        const parts = [policy, compileScope(schema, user, compile)];
        if (
          PROCESS_CHILD_ENTITIES.has(entityName) &&
          ['read', 'update'].includes(operation) &&
          user?.role !== 'admin'
        )
          parts.push(processParentPolicy(user));
        return combineSql(parts);
      }
      function assertRow(operation, row, patch) {
        const authorization = access(operation, patch);
        const allowed = database
          .prepare('SELECT 1 AS allowed FROM (SELECT ? AS document) WHERE ' + authorization.sql)
          .get(JSON.stringify(row), ...authorization.params);
        if (!allowed) throw fail('Registro fora do acesso autorizado.', 403, 'ETHRA_ACCESS_DENIED');
      }
      function find(
        query = {},
        sort = '-created_date',
        limit = LOCAL_DATA_LIMITS.defaultPageSize,
        skip = 0,
        fields,
      ) {
        const authorization = access('read');
        if (limit == null) limit = LOCAL_DATA_LIMITS.defaultPageSize;
        if (skip == null) skip = 0;
        if (
          !Number.isSafeInteger(limit) ||
          limit < 1 ||
          limit > LOCAL_DATA_LIMITS.pageSize ||
          !Number.isSafeInteger(skip) ||
          skip < 0 ||
          skip > LOCAL_DATA_LIMITS.maxOffset
        )
          throw fail('Paginação fora do limite permitido.');
        if (sort == null || sort === '') sort = '-created_date';
        if (typeof sort !== 'string') throw fail('Ordenação inválida.');
        const direction = sort.startsWith('-') ? 'DESC' : 'ASC';
        const field = sort.replace(/^[-+]/, '');
        const orderBy = fieldExpression(schema, field);
        if (
          fields !== undefined &&
          (!Array.isArray(fields) ||
            fields.length > 256 ||
            fields.some((name) => typeof name !== 'string'))
        )
          throw fail('Projeção de campos inválida.');
        fields?.forEach((name) => fieldExpression(schema, name));
        const condition = combineSql([authorization, compile(query)]);
        const rows = database
          .prepare(
            'SELECT document FROM ethra_documents WHERE entity = ? AND ' +
              condition.sql +
              ' ORDER BY ' +
              orderBy +
              ' ' +
              direction +
              ', id ASC LIMIT ? OFFSET ?',
          )
          .all(entityName, ...condition.params, limit, skip);
        return rows.map((result) => {
          const row = JSON.parse(result.document);
          return fields
            ? Object.fromEntries(
                fields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]),
              )
            : row;
        });
      }
      function create(payload) {
        const cleaned = cleanPayload(payload);
        access('create', cleaned);
        const protectedFields = serviceRole ? [] : Object.keys(METADATA);
        if (protectedFields.some((field) => Object.hasOwn(cleaned, field)))
          throw fail('Metadados são definidos pelo servidor.', 403);
        const now = new Date().toISOString();
        const defaults = Object.fromEntries(
          Object.entries(schema.properties)
            .filter(([, definition]) => definition.default !== undefined)
            .map(([key, definition]) => [key, structuredClone(definition.default)]),
        );
        const row = {
          ...defaults,
          ...cleaned,
          id: cleaned.id || randomUUID(),
          created_date: cleaned.created_date || now,
          updated_date: now,
          created_by: cleaned.created_by || user?.email || user?.id || 'local-service',
        };
        const encoded = validateDocument(schema, row);
        assertRow('create', row, cleaned);
        try {
          insert.run(entityName, row.id, encoded);
        } catch (error) {
          if (String(error.message).includes('UNIQUE constraint failed'))
            throw fail('Registro já existe.', 409, 'ETHRA_CONFLICT');
          throw error;
        }
        return structuredClone(row);
      }
      repositories[entityName] = Object.freeze({
        list: guarded((sort, limit, skip, fields) => find({}, sort, limit, skip, fields)),
        filter: guarded((query, sort, limit, skip, fields) =>
          find(query || {}, sort, limit, skip, fields),
        ),
        get: guarded((id) => {
          if (typeof id !== 'string' || !id) throw fail('ID inválido.');
          return find({ id }, 'id', 1)[0] || null;
        }),
        create: guarded((payload) => create(payload)),
        update: guarded((id, patch) => {
          if (typeof id !== 'string' || !id) throw fail('ID inválido.');
          const cleaned = cleanPayload(patch);
          access('update', cleaned);
          if (Object.keys(METADATA).some((field) => Object.hasOwn(cleaned, field)))
            throw fail('Metadados de registro são imutáveis.', 403);
          const previous = readRaw(entityName, id);
          if (!previous) throw fail('Registro não encontrado.', 404, 'ETHRA_NOT_FOUND');
          assertRow('update', previous, cleaned);
          const row = { ...previous, ...cleaned, updated_date: new Date().toISOString() };
          const encoded = validateDocument(schema, row);
          assertRow('update', row, cleaned);
          update.run(encoded, entityName, id);
          return structuredClone(row);
        }),
        delete: guarded((id) => {
          if (typeof id !== 'string' || !id) throw fail('ID inválido.');
          access('delete');
          const previous = readRaw(entityName, id);
          if (!previous) throw fail('Registro não encontrado.', 404, 'ETHRA_NOT_FOUND');
          assertRow('delete', previous);
          remove.run(entityName, id);
          return { id, deleted: true };
        }),
        bulkCreate: guarded((rows) => {
          if (!Array.isArray(rows) || !rows.length || rows.length > LOCAL_DATA_LIMITS.bulkSize)
            throw fail('Lote de criação fora do limite.');
          // Dentro de uma transação o lote vira ponto de salvamento; fora, é a própria transação.
          const nested = Boolean(transactionScope.getStore());
          const savepoint = 'bulk_' + randomUUID().replaceAll('-', '');
          database.exec(nested ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
          try {
            const created = rows.map(create);
            database.exec(nested ? `RELEASE ${savepoint}` : 'COMMIT');
            return created;
          } catch (error) {
            database.exec(nested ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}` : 'ROLLBACK');
            throw error;
          }
        }),
      });
    }
    return Object.freeze(repositories);
  }
  return Object.freeze({
    entitiesFor,
    transaction,
    nextSequence,
    schemaNames: Object.freeze([...schemas.keys()]),
    getSchema: (name) => (schemas.has(name) ? structuredClone(schemas.get(name)) : null),
    close: () => {
      if (!closed) database.close();
      closed = true;
    },
  });
}
