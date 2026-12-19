import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  buildTableNameMap,
  renderPostgresSchema,
  renderSystemTables,
} from './lib/postgres-schema.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entityDir = path.join(root, 'base44/entities');
const outputDir = path.join(root, 'migration/postgres');
const retired = new Set(
  JSON.parse(fs.readFileSync(path.join(root, 'scripts/retired-artifacts.json'), 'utf8')),
);

const catalogRelative = 'server/schemas/tables.jsonc';
const catalogSource = fs.readFileSync(path.join(root, catalogRelative), 'utf8');
const parsedCatalog = ts.parseConfigFileTextToJson(catalogRelative, catalogSource);
if (parsedCatalog.error) throw new Error('JSONC inválido: ' + catalogRelative);
const catalog = parsedCatalog.config;

const rows = [];

for (const name of fs
  .readdirSync(entityDir)
  .filter((file) => file.endsWith('.jsonc'))
  .sort()) {
  const relative = 'base44/entities/' + name;
  if (retired.has(relative)) continue;
  const source = fs.readFileSync(path.join(root, relative), 'utf8');
  const parsed = ts.parseConfigFileTextToJson(relative, source);
  if (parsed.error) throw new Error('JSONC inválido: ' + relative);
  const schema = parsed.config;
  if (!schema?.name || schema.type !== 'object')
    throw new Error('Schema ETHRA inválido: ' + relative);
  rows.push({
    file: relative,
    source,
    schema,
  });
}

let tableNames;
try {
  tableNames = buildTableNameMap(
    catalog,
    rows.map((row) => row.schema.name),
  );
} catch (error) {
  console.error('FAIL ' + error.message);
  process.exit(1);
}

const sql = renderPostgresSchema(
  rows.map((row) => row.schema),
  tableNames,
  renderSystemTables(catalog),
);
// Hash com fim de linha LF: a mesma fonte dá o mesmo hash em cópia com CRLF (Windows).
const lf = (text) => text.replace(/\r\n/g, '\n');
const sourceHash = crypto
  .createHash('sha256')
  .update(
    rows
      .map(
        (row) => row.file + '\0' + crypto.createHash('sha256').update(lf(row.source)).digest('hex'),
      )
      .join('\n'),
  )
  .digest('hex');

const rlsSource = Object.fromEntries(
  rows.filter((row) => row.schema.rls).map((row) => [row.schema.name, row.schema.rls]),
);

const manifest = {
  product: 'ETHRA Hospital OS',
  target: 'postgresql',
  generator_version: 1,
  source_schema_count: rows.length,
  source_sha256: sourceHash,
  table_catalog_file: catalogRelative,
  table_catalog_sha256: crypto.createHash('sha256').update(lf(catalogSource)).digest('hex'),
  table_catalog_count: catalog.tables.length,
  sql_file: '0001_ethra_schema.sql',
  target_schema: 'ethra',
  id_strategy: 'preserve-source-id-as-text',
  rls_translation_status: 'not-automatic',
  foreign_key_translation_status: 'not-automatic',
  notes: [
    'RLS original is exported separately for manual policy translation.',
    'Cross-table foreign keys are intentionally not inferred from *_id field names.',
    'Table names come from the committed catalog (<letter><3 digits>_<entity>); the generator never computes numbers.',
    'The generated DDL is a migration baseline, not a production cutover plan.',
  ],
};

const artifacts = {
  '0001_ethra_schema.sql': sql,
  'schema-manifest.json': JSON.stringify(manifest, null, 2) + '\n',
  'rls-source.json': JSON.stringify(rlsSource, null, 2) + '\n',
};

const checkOnly = process.argv.includes('--check');
fs.mkdirSync(outputDir, { recursive: true });

if (checkOnly) {
  const drift = [];
  for (const [file, expected] of Object.entries(artifacts)) {
    const target = path.join(outputDir, file);
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (current !== expected) drift.push(file);
  }
  if (drift.length) {
    console.error(
      'FAIL PostgreSQL model drift: ' +
        drift.join(', ') +
        '. Execute npm run generate:postgres-model.',
    );
    process.exitCode = 1;
  } else {
    console.log('PASS PostgreSQL model: artifacts synchronized with active ETHRA schemas.');
  }
} else {
  for (const [file, content] of Object.entries(artifacts))
    fs.writeFileSync(path.join(outputDir, file), content);
}

console.log(
  JSON.stringify(
    {
      schemas: rows.length,
      source_sha256: sourceHash,
      sql: 'migration/postgres/0001_ethra_schema.sql',
      rls: Object.keys(rlsSource).length,
      mode: checkOnly ? 'check' : 'write',
    },
    null,
    2,
  ),
);
