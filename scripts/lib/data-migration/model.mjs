import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJsonc } from '../../../server/local/data/jsonc.mjs';
import { snakeCase } from '../postgres-schema.mjs';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const META_COLUMNS = ['id', 'created_date', 'updated_date', 'created_by'];

const readJsonc = (file) => parseJsonc(fs.readFileSync(file, 'utf8'));

// Tudo que a migração precisa saber do modelo, lido das mesmas fontes do gerador.
export function loadMigrationModel(root = defaultRoot) {
  const retired = new Set(
    JSON.parse(fs.readFileSync(path.join(root, 'scripts/retired-artifacts.json'), 'utf8')),
  );
  const schemas = new Map();
  const entityDir = path.join(root, 'base44/entities');
  for (const file of fs.readdirSync(entityDir).sort()) {
    if (!file.endsWith('.jsonc') || retired.has('base44/entities/' + file)) continue;
    const schema = readJsonc(path.join(entityDir, file));
    schemas.set(schema.name, schema);
  }
  const catalog = readJsonc(path.join(root, 'server/schemas/tables.jsonc'));
  const tables = new Map(
    catalog.tables
      .filter((entry) => entry.status === 'active' && entry.entity)
      .map((entry) => [entry.entity, entry.table]),
  );
  return {
    schemas,
    tables,
    relations: readJsonc(path.join(root, 'server/schemas/relations.jsonc')),
    constraints: readJsonc(path.join(root, 'server/schemas/constraints.jsonc')),
    sqlFile: path.join(root, 'migration/postgres/0001_ethra_schema.sql'),
  };
}

export const columnName = (property) => snakeCase(property);

// Alvos de uma coluna *_id: { targets } , { exception } ou null quando falta decisão.
export function resolveRelation(relations, entity, column) {
  const specific = entity + '.' + column;
  if (relations.exceptions?.[specific]) return { exception: relations.exceptions[specific] };
  if (relations.targets?.[specific]) return { targets: [relations.targets[specific]].flat() };
  if (relations.exceptions?.[column]) return { exception: relations.exceptions[column] };
  if (relations.targets?.[column]) return { targets: [relations.targets[column]].flat() };
  for (const [suffix, target] of Object.entries(relations.suffixes || {}))
    if (column.endsWith(suffix)) return { targets: [target].flat() };
  return null;
}

export const statusField = (rule) => rule.status_field || 'status';

export const isReferenceColumn = (name, property) =>
  name.endsWith('_id') && property?.type === 'string';

// Problemas nos catálogos de relações e restrições; lista vazia = catálogo coerente.
export function modelIssues(model) {
  const issues = [];
  const used = new Set();
  for (const [entity, schema] of model.schemas) {
    for (const [name, property] of Object.entries(schema.properties || {})) {
      if (!isReferenceColumn(name, property)) continue;
      const relation = resolveRelation(model.relations, entity, name);
      if (!relation) issues.push(`${entity}.${name}: sem alvo nem exceção em relations.jsonc`);
      for (const target of relation?.targets || [])
        if (!model.schemas.has(target))
          issues.push(`${entity}.${name}: alvo ${target} não é entidade ativa`);
      used.add(entity + '.' + name).add(name);
    }
  }
  for (const key of [
    ...Object.keys(model.relations.targets || {}),
    ...Object.keys(model.relations.exceptions || {}),
  ])
    if (!used.has(key)) issues.push(`relations.jsonc: "${key}" não corresponde a coluna existente`);
  const onDelete = model.relations.on_delete || {};
  for (const key of [...(onDelete.cascade || []), ...(onDelete.set_null || [])]) {
    const [entity, column] = key.split('.');
    if (!resolveRelation(model.relations, entity, column)?.targets || !used.has(key))
      issues.push(`relations.jsonc: on_delete "${key}" não é coluna com chave estrangeira`);
  }
  for (const key of onDelete.set_null || [])
    if (model.schemas.get(key.split('.')[0])?.required?.includes(key.split('.')[1]))
      issues.push(`relations.jsonc: on_delete "${key}" anula coluna obrigatória`);
  for (const rule of model.constraints.unique || []) {
    const schema = model.schemas.get(rule.entity);
    if (!schema) {
      issues.push(`constraints.jsonc: entidade ${rule.entity} inexistente`);
      continue;
    }
    const filtered = rule.except_status || rule.only_status;
    for (const column of [...rule.columns, ...(filtered ? [statusField(rule)] : [])])
      if (!(column in schema.properties))
        issues.push(`constraints.jsonc: ${rule.entity}.${column} inexistente`);
  }
  return issues;
}
