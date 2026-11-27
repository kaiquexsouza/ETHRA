import test from 'node:test';
import assert from 'node:assert/strict';
import {
  postgresDefault,
  postgresType,
  renderPostgresSchema,
  snakeCase,
} from '../scripts/lib/postgres-schema.mjs';

test('PostgreSQL target preserves source IDs and tenant fields without inventing foreign keys', () => {
  const sql = renderPostgresSchema([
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
  ]);

  assert.match(sql, /"id" text PRIMARY KEY/);
  assert.match(sql, /"organization_id" text NOT NULL/);
  assert.match(sql, /"process_id" text/);
  assert.match(sql, /CHECK \("status" IN \('active', 'inactive'\)\)/);
  assert.doesNotMatch(sql, /(?:^|\n)\s*FOREIGN KEY\b/im);
  assert.doesNotMatch(sql, /(?:^|\n)\s*REFERENCES\b/im);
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
