import crypto from 'node:crypto';

const quote = (value) => '"' + String(value).replaceAll('"', '""') + '"';
const literal = (value) => "'" + String(value).replaceAll("'", "''") + "'";

export function snakeCase(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

export function postgresType(property = {}) {
  if (property.type === 'string') {
    if (property.format === 'date') return 'date';
    if (property.format === 'date-time') return 'timestamptz';
    return 'text';
  }
  if (property.type === 'integer') return 'bigint';
  if (property.type === 'number') return 'numeric';
  if (property.type === 'boolean') return 'boolean';
  if (property.type === 'array' || property.type === 'object') return 'jsonb';
  return 'jsonb';
}

export function postgresDefault(property = {}) {
  if (property.default === undefined) return '';
  const value = property.default;
  if (property.type === 'boolean') return value ? ' DEFAULT true' : ' DEFAULT false';
  if (property.type === 'integer' || property.type === 'number') return ' DEFAULT ' + Number(value);
  if (property.type === 'array' || property.type === 'object')
    return ' DEFAULT ' + literal(JSON.stringify(value)) + '::jsonb';
  return ' DEFAULT ' + literal(value);
}

const inlineEnumCheck = (column, property = {}) => {
  if (!Array.isArray(property.enum) || !property.enum.length) return '';
  return (
    ' CHECK (' +
    quote(column) +
    ' IN (' +
    property.enum.map((value) => literal(value)).join(', ') +
    '))'
  );
};

const indexName = (table, column) => {
  const hash = crypto
    .createHash('sha1')
    .update(table + ':' + column)
    .digest('hex')
    .slice(0, 10);
  return 'idx_' + hash;
};

export const TABLE_NAME_PATTERN = /^[ctlsre][0-9]{3}_[a-z0-9_]+$/;
export const TABLE_NAME_MAX_LENGTH = 63;
const TABLE_STATUSES = new Set(['active', 'retired']);
// Letras cujo nome depois do código não precisa repetir o snake_case da entidade.
const FREE_NAME_LETTERS = new Set(['r', 'e']);

// Tabelas técnicas do servidor, sem entidade (letra s; "system" no catálogo diz qual).
export const SYSTEM_TABLES = {
  // Numeração atômica (nextSequence): uma linha por chave, último número emitido.
  sequence: [
    '  "key" text PRIMARY KEY CHECK ("key" <> \'\')',
    '  "value" bigint NOT NULL CHECK ("value" >= 0)',
    '  "updated_date" timestamptz NOT NULL DEFAULT now()',
  ],
};

/**
 * Valida o catálogo de nomes de tabela (server/schemas/tables.jsonc) contra as
 * entidades ativas e devolve um Map entidade -> nome da tabela.
 * Junta todos os problemas e lança um único erro com uma linha por problema.
 */
export function buildTableNameMap(catalog, entityNames = []) {
  const errors = [];
  const active = new Set(entityNames);
  const tables = Array.isArray(catalog?.tables) ? catalog.tables : null;
  if (catalog?.version !== 1) errors.push('catálogo: "version" deve ser 1');
  if (!tables) errors.push('catálogo: "tables" deve ser uma lista');

  const byEntity = new Map();
  const names = new Set();
  const numbers = new Map();

  for (const [index, entry] of (tables || []).entries()) {
    const where = 'entrada ' + (index + 1) + ' (' + (entry?.entity ?? entry?.table ?? '?') + ')';
    const table = entry?.table;
    if (typeof table !== 'string' || !TABLE_NAME_PATTERN.test(table)) {
      errors.push(where + ': nome "' + table + '" não bate com ' + TABLE_NAME_PATTERN);
      continue;
    }
    if (table.length > TABLE_NAME_MAX_LENGTH)
      errors.push(
        where + ': nome "' + table + '" passa de ' + TABLE_NAME_MAX_LENGTH + ' caracteres',
      );
    if (!TABLE_STATUSES.has(entry.status))
      errors.push(where + ': status "' + entry.status + '" deve ser active ou retired');

    const letter = table[0];
    const number = Number(table.slice(1, 4));
    const rest = table.slice(5);
    if (names.has(table)) errors.push(where + ': nome "' + table + '" repetido');
    names.add(table);
    const used = numbers.get(letter) || new Set();
    if (used.has(number))
      errors.push(
        where +
          ': número ' +
          letter +
          String(number).padStart(3, '0') +
          ' repetido na letra ' +
          letter,
      );
    used.add(number);
    numbers.set(letter, used);

    const entity = entry.entity;
    if (entity == null || entity === '') {
      if (letter === 's') {
        if (!Object.hasOwn(SYSTEM_TABLES, entry.system ?? ''))
          errors.push(where + ': tabela s sem entidade precisa de "system" conhecido');
        else if (rest !== entry.system)
          errors.push(where + ': nome depois do código deve ser "' + entry.system + '"');
      } else if (!FREE_NAME_LETTERS.has(letter))
        errors.push(where + ': só tabelas r, e e técnicas s podem ficar sem entidade');
    } else if (entry.status === 'active') {
      if (!active.has(entity))
        errors.push(where + ': entidade "' + entity + '" inexistente ou aposentada');
      if (byEntity.has(entity))
        errors.push(where + ': entidade "' + entity + '" tem mais de uma entrada ativa');
      byEntity.set(entity, table);
    } else if (active.has(entity)) {
      errors.push(where + ': entrada retired aponta para entidade ativa "' + entity + '"');
    }
    if (entity && !FREE_NAME_LETTERS.has(letter) && rest !== snakeCase(entity))
      errors.push(
        where + ': nome depois do código é "' + rest + '", esperado "' + snakeCase(entity) + '"',
      );
  }

  for (const entity of active)
    if (!byEntity.has(entity))
      errors.push('entidade ativa "' + entity + '" sem entrada no catálogo');

  for (const [letter, used] of numbers) {
    const max = Math.max(...used);
    for (let n = 1; n <= max; n += 1)
      if (!used.has(n))
        errors.push(
          'letra ' +
            letter +
            ': buraco no número ' +
            String(n).padStart(3, '0') +
            ' (use uma entrada retired)',
        );
  }

  if (errors.length) throw new Error('Catálogo de tabelas inválido:\n- ' + errors.join('\n- '));
  return byEntity;
}

const tableNameFor = (schema, tableNames) => {
  const table = tableNames?.get(schema.name);
  if (!table) throw new Error('Sem nome de tabela no catálogo para a entidade ' + schema.name);
  return table;
};

export function renderPostgresTable(schema, tableNames) {
  const table = tableNameFor(schema, tableNames);
  const required = new Set(schema.required || []);
  const properties = schema.properties || {};
  // Metadados que o servidor grava em toda entidade (ordenação padrão: -created_date).
  const columns = [
    '  "id" text PRIMARY KEY',
    '  "created_date" timestamptz NOT NULL DEFAULT now()',
    '  "updated_date" timestamptz NOT NULL DEFAULT now()',
    '  "created_by" text',
  ];

  for (const [name, property] of Object.entries(properties)) {
    const parts = [
      '  ' + quote(snakeCase(name)),
      postgresType(property),
      required.has(name) ? 'NOT NULL' : '',
    ].filter(Boolean);
    let definition = parts.join(' ') + postgresDefault(property);
    definition += inlineEnumCheck(snakeCase(name), property);
    columns.push(definition);
  }

  const statements = [
    'CREATE TABLE IF NOT EXISTS ethra.' + quote(table) + ' (',
    columns.join(',\n'),
    ');',
  ];

  const indexCandidates = [
    'organization_id',
    'unit_id',
    'process_id',
    'contract_id',
    'patient_id',
    'supplier_id',
    'status',
    'created_at',
    'occurred_at',
    'competence',
  ];

  for (const column of indexCandidates) {
    if (!(column in properties)) continue;
    statements.push(
      'CREATE INDEX IF NOT EXISTS ' +
        quote(indexName(table, column)) +
        ' ON ethra.' +
        quote(table) +
        ' (' +
        quote(column) +
        ');',
    );
  }

  return statements.join('\n');
}

// DDL das tabelas técnicas ativas do catálogo, na ordem do catálogo.
export function renderSystemTables(catalog) {
  return (catalog?.tables || [])
    .filter((entry) => entry.status === 'active' && entry.system && !entry.entity)
    .map((entry) =>
      [
        'CREATE TABLE IF NOT EXISTS ethra.' + quote(entry.table) + ' (',
        SYSTEM_TABLES[entry.system].join(',\n'),
        ');',
      ].join('\n'),
    );
}

export function renderPostgresSchema(schemas = [], tableNames = new Map(), systemTables = []) {
  const sorted = [...schemas].sort((a, b) => a.name.localeCompare(b.name));
  return [
    '-- ETHRA Hospital OS — PostgreSQL portability baseline',
    '-- Generated from active product schemas. Do not edit this file manually.',
    '-- IDs remain text to preserve source identifiers during migration.',
    '-- RLS policies and foreign keys require explicit migration design and are NOT generated here.',
    '',
    'CREATE SCHEMA IF NOT EXISTS ethra;',
    '',
    ...sorted.map((schema) => renderPostgresTable(schema, tableNames)),
    ...systemTables,
    '',
  ].join('\n\n');
}
