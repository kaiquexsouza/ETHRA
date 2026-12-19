import crypto from 'node:crypto';
import { META_COLUMNS, columnName, isReferenceColumn } from './model.mjs';

// JSON com chaves ordenadas: o mesmo registro sempre dá o mesmo texto e o mesmo hash.
export function canonicalJson(value) {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value))
    return '[' + value.map((v) => canonicalJson(v) ?? 'null').join(',') + ']';
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return (
    '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  );
}

export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
export const compareIds = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const DATE = /^\d{4}-\d{2}-\d{2}/;
const ZONE = /(Z|[+-]\d{2}(:?\d{2})?)$/i;
const metaProperty = { type: 'string', format: 'date-time' };

// Data e hora sem fuso é tratada como UTC, para não depender do fuso da máquina.
function normalizeDateTime(value) {
  const text = String(value).trim();
  const time = Date.parse(
    DATE.test(text) && !ZONE.test(text) && text.length > 10 ? text + 'Z' : text,
  );
  return Number.isNaN(time) ? { invalid: true } : { value: new Date(time).toISOString() };
}

// Valor no formato que a coluna PostgreSQL guarda; { invalid } quando a coluna recusaria.
export function normalizeValue(name, property = {}, value) {
  if (value === undefined || value === null) return { value: null };
  const emptyToNull =
    value === '' &&
    (property.format === 'date' ||
      property.format === 'date-time' ||
      ['integer', 'number', 'boolean'].includes(property.type) ||
      isReferenceColumn(name, property) ||
      (Array.isArray(property.enum) && !property.enum.includes('')));
  if (emptyToNull) return { value: null, emptied: true };
  switch (property.type) {
    case 'string':
      // O PostgreSQL recusa o caractere nulo em texto.
      if (typeof value !== 'string' || value.includes('\u0000')) return { invalid: true };
      if (property.format === 'date') {
        if (!DATE.test(value) || Number.isNaN(Date.parse(value.slice(0, 10))))
          return { invalid: true };
        return { value: value.slice(0, 10) };
      }
      if (property.format === 'date-time') return normalizeDateTime(value);
      if (Array.isArray(property.enum) && !property.enum.includes(value)) return { invalid: true };
      return { value };
    case 'integer':
    case 'number': {
      const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof number !== 'number' || !Number.isFinite(number)) return { invalid: true };
      if (property.type === 'integer' && !Number.isInteger(number)) return { invalid: true };
      return { value: number };
    }
    case 'boolean':
      return typeof value === 'boolean' ? { value } : { invalid: true };
    default:
      return { value: JSON.parse(canonicalJson(value)) };
  }
}

/**
 * Projeta um registro nas colunas da tabela tipada.
 * Devolve a linha normalizada e o que muda no caminho: campos descartados (fora do schema),
 * valores inválidos, '' que vira nulo e padrões aplicados a campos ausentes.
 */
export function normalizeDocument(schema, document) {
  const row = {};
  const notes = { dropped: [], invalid: [], emptied: [], defaulted: [] };
  const properties = schema.properties || {};
  for (const name of META_COLUMNS) {
    const result =
      name === 'created_date' || name === 'updated_date'
        ? normalizeValue(name, metaProperty, document[name])
        : document[name] == null
          ? { value: null }
          : { value: String(document[name]) };
    if (result.invalid) notes.invalid.push(name);
    row[name] = result.invalid ? null : result.value;
  }
  for (const [name, property] of Object.entries(properties)) {
    const column = columnName(name);
    if (!(name in document) && property.default !== undefined) {
      row[column] = normalizeValue(name, property, property.default).value ?? null;
      notes.defaulted.push(name);
      continue;
    }
    const result = normalizeValue(name, property, document[name]);
    if (result.invalid) notes.invalid.push(name);
    if (result.emptied) notes.emptied.push(name);
    row[column] = result.invalid ? null : result.value;
  }
  for (const name of Object.keys(document))
    if (!(name in properties) && !META_COLUMNS.includes(name)) notes.dropped.push(name);
  return { row, notes };
}

export const rowHash = (row) => sha256(canonicalJson(row));
