import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {
  buildTableNameMap,
  postgresDefault,
  postgresType,
  renderPostgresSchema,
  snakeCase,
} from '../scripts/lib/postgres-schema.mjs';

const entry = (entity, table, status = 'active') => ({ entity, table, status });
const catalogOf = (...tables) => ({ version: 1, tables });

test('PostgreSQL target preserves source IDs and tenant fields without inventing foreign keys', () => {
  const sql = renderPostgresSchema(
    [
      {
        name: 'ExampleRecord',
        type: 'object',
        properties: {
          organization_id: { type: 'string' },
          unit_id: { type: 'string' },
          process_id: { type: 'string' },
          status: { type: 'string', enum: ['active', 'inactive'], default: 'active' },
        },
        required: ['organization_id', 'status'],
      },
    ],
    new Map([['ExampleRecord', 'c001_example_record']]),
  );

  assert.match(sql, /CREATE TABLE IF NOT EXISTS ethra\."c001_example_record"/);

  assert.match(sql, /"id" text PRIMARY KEY/);
  assert.match(sql, /"organization_id" text NOT NULL/);
  assert.match(sql, /"process_id" text/);
  assert.match(sql, /CHECK \("status" IN \('active', 'inactive'\)\)/);
  assert.doesNotMatch(sql, /(?:^|\n)\s*FOREIGN KEY\b/im);
  assert.doesNotMatch(sql, /(?:^|\n)\s*REFERENCES\b/im);
});

test('toda tabela tem as colunas de metadados que o servidor grava', () => {
  const sql = renderPostgresSchema(
    [{ name: 'ExampleRecord', type: 'object', properties: { status: { type: 'string' } } }],
    new Map([['ExampleRecord', 'c001_example_record']]),
  );
  assert.match(sql, /"created_date" timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /"updated_date" timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /"created_by" text/);
});

test('PostgreSQL type mapping keeps clinical and financial precision-friendly types', () => {
  assert.equal(postgresType({ type: 'string', format: 'date' }), 'date');
  assert.equal(postgresType({ type: 'string', format: 'date-time' }), 'timestamptz');
  assert.equal(postgresType({ type: 'number' }), 'numeric');
  assert.equal(postgresType({ type: 'integer' }), 'bigint');
  assert.equal(postgresType({ type: 'array' }), 'jsonb');
  assert.equal(postgresType({ type: 'object' }), 'jsonb');
});

test('PostgreSQL defaults are emitted without changing business values', () => {
  assert.equal(postgresDefault({ type: 'boolean', default: false }), ' DEFAULT false');
  assert.equal(postgresDefault({ type: 'number', default: 0 }), ' DEFAULT 0');
  assert.equal(postgresDefault({ type: 'string', default: 'ready' }), " DEFAULT 'ready'");
  assert.equal(postgresDefault({ type: 'array', default: [] }), " DEFAULT '[]'::jsonb");
});

test('schema names convert deterministically to snake_case', () => {
  assert.equal(snakeCase('ClinicalVisit'), 'clinical_visit');
  assert.equal(snakeCase('CnesEstablishmentReference'), 'cnes_establishment_reference');
  assert.equal(snakeCase('FinancialTitle'), 'financial_title');
});

test('catalog maps each active entity to its table name', () => {
  const map = buildTableNameMap(
    catalogOf(
      entry('Supplier', 'c001_supplier'),
      entry('Process', 't001_process'),
      entry('UserUnit', 'r001_user_unit'),
      entry(null, 'r002_process_participant_user'),
    ),
    ['Supplier', 'Process', 'UserUnit'],
  );
  assert.equal(map.get('Supplier'), 'c001_supplier');
  assert.equal(map.get('Process'), 't001_process');
  assert.equal(map.get('UserUnit'), 'r001_user_unit');
});

test('catalog fails when an active entity has no entry', () => {
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Supplier', 'c001_supplier')), ['Supplier', 'Unit']),
    /entidade ativa "Unit" sem entrada no catálogo/,
  );
});

test('catalog fails when an entry points to a missing or retired entity', () => {
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Ghost', 'c001_ghost')), []),
    /entidade "Ghost" inexistente ou aposentada/,
  );
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Supplier', 'c001_supplier', 'retired')), ['Supplier']),
    /retired aponta para entidade ativa "Supplier"/,
  );
});

test('catalog fails on a repeated number or name in the same letter', () => {
  assert.throws(
    () =>
      buildTableNameMap(catalogOf(entry('Unit', 'c001_unit'), entry('Supplier', 'c001_supplier')), [
        'Unit',
        'Supplier',
      ]),
    /número c001 repetido na letra c/,
  );
  assert.throws(
    () =>
      buildTableNameMap(catalogOf(entry('Unit', 'c001_unit'), entry('Unit', 'c001_unit')), [
        'Unit',
      ]),
    /nome "c001_unit" repetido/,
  );
});

test('catalog fails when the name breaks the pattern or exceeds 63 characters', () => {
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Unit', 'C001_Unit')), ['Unit']),
    /não bate com/,
  );
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Unit', 'x001_unit')), ['Unit']),
    /não bate com/,
  );
  const longEntity = 'A'.repeat(60);
  const longTable = 'c001_' + 'a'.repeat(60);
  assert.equal(longTable.length > 63, true);
  assert.throws(
    () => buildTableNameMap(catalogOf(entry(longEntity, longTable)), [longEntity]),
    /passa de 63 caracteres/,
  );
});

test('catalog fails when the name after the code differs from the entity snake_case', () => {
  assert.throws(
    () => buildTableNameMap(catalogOf(entry('Supplier', 'c001_vendor')), ['Supplier']),
    /esperado "supplier"/,
  );
  // r and e are free: the name describes the relation or the list.
  assert.doesNotThrow(() =>
    buildTableNameMap(catalogOf(entry('UserUnit', 'r001_user_unit_link')), ['UserUnit']),
  );
});

test('catalog fails on a gap in a letter sequence unless the number is retired', () => {
  assert.throws(
    () =>
      buildTableNameMap(catalogOf(entry('Unit', 'c001_unit'), entry('Supplier', 'c003_supplier')), [
        'Unit',
        'Supplier',
      ]),
    /letra c: buraco no número 002/,
  );
  assert.doesNotThrow(() =>
    buildTableNameMap(
      catalogOf(
        entry('Unit', 'c001_unit'),
        entry('Old', 'c002_old', 'retired'),
        entry('Supplier', 'c003_supplier'),
      ),
      ['Unit', 'Supplier'],
    ),
  );
});

test('renderPostgresSchema refuses an entity without a table name', () => {
  assert.throws(
    () => renderPostgresSchema([{ name: 'Unit', type: 'object', properties: {} }], new Map()),
    /Sem nome de tabela no catálogo para a entidade Unit/,
  );
});

test('index names follow the new table name', () => {
  const schema = { name: 'Unit', type: 'object', properties: { status: { type: 'string' } } };
  const a = renderPostgresSchema([schema], new Map([['Unit', 'c002_unit']]));
  const b = renderPostgresSchema([schema], new Map([['Unit', 'c009_unit']]));
  const idx = (sql) => sql.match(/INDEX IF NOT EXISTS "(idx_[0-9a-f]+)"/)[1];
  assert.notEqual(idx(a), idx(b));
});

test('the committed catalog covers exactly the active entities and validates', () => {
  const retired = new Set(JSON.parse(fs.readFileSync('scripts/retired-artifacts.json', 'utf8')));
  const entities = fs
    .readdirSync('base44/entities')
    .filter((file) => file.endsWith('.jsonc') && !retired.has('base44/entities/' + file))
    .map((file) => file.replace(/\.jsonc$/, ''));
  const source = fs.readFileSync('server/schemas/tables.jsonc', 'utf8');
  const parsed = ts.parseConfigFileTextToJson('server/schemas/tables.jsonc', source);
  assert.equal(parsed.error, undefined);
  const map = buildTableNameMap(parsed.config, entities);
  assert.equal(map.size, 121);
  assert.equal(entities.length, 121);
});

test('Catálogo aceita tabela técnica s sem entidade só com "system" conhecido e nome certo', () => {
  const base = [entry('Organization', 'c001_organization')];
  const withSystem = (system, table) =>
    catalogOf(...base, { entity: null, table, status: 'active', system });
  assert.doesNotThrow(() =>
    buildTableNameMap(withSystem('sequence', 's001_sequence'), ['Organization']),
  );
  assert.throws(
    () => buildTableNameMap(withSystem('desconhecida', 's001_desconhecida'), ['Organization']),
    /precisa de "system" conhecido/,
  );
  assert.throws(
    () => buildTableNameMap(withSystem('sequence', 's001_outra'), ['Organization']),
    /deve ser "sequence"/,
  );
  assert.throws(
    () => buildTableNameMap(catalogOf(...base, entry(null, 't001_solta')), ['Organization']),
    /só tabelas r, e e técnicas s/,
  );
});
