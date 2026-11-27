import { fail, combineSql } from '../policy.mjs';
import { IDENTIFIER, LOCAL_DATA_LIMITS, propertiesFor } from './constants.mjs';
import { object } from './object.mjs';

export function safeRegex(pattern) {
  if (typeof pattern !== 'string' || pattern.length > 1024) throw fail('Padrão de busca inválido.');
  let inClass = false;
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '\\') {
      index += 1;
      if (index >= pattern.length || /[0-9pPkKg]/.test(pattern[index]))
        throw fail('Operador de busca não permitido.');
    } else if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (!inClass && /[()*+?{}|]/.test(char))
      throw fail('Use texto literal na busca; quantificadores não são permitidos.');
  }
  try {
    return new RegExp(pattern, 'u');
  } catch {
    throw fail('Padrão de busca inválido.');
  }
}

function valueForSql(value) {
  if (value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw fail('Comparação exige valor JSON escalar.');
}

export function fieldExpression(schema, field) {
  if (!IDENTIFIER.test(field) || !Object.hasOwn(propertiesFor(schema), field))
    throw fail('Campo desconhecido em ' + schema.name + ': ' + field);
  return `json_extract(document, '$.${field}')`;
}

function equality(schema, field, value, negate = false) {
  const expression = fieldExpression(schema, field);
  const scalar = valueForSql(value);
  let sql, params;
  if (scalar === null) {
    sql = expression + ' IS NULL';
    params = [];
  } else if (propertiesFor(schema)[field]?.type === 'array') {
    sql = `EXISTS (SELECT 1 FROM json_each(${expression}) WHERE value IS ?)`;
    params = [scalar];
  } else {
    sql = expression + ' IS ?';
    params = [scalar];
  }
  return { sql: negate ? 'NOT (' + sql + ')' : sql, params };
}

export function compileQuery(schema, query = {}, state = { depth: 0, terms: 0 }) {
  object(query, 'Filtro');
  if (state.depth > LOCAL_DATA_LIMITS.queryDepth) throw fail('Filtro excessivamente profundo.');
  const clauses = [];
  for (const [field, condition] of Object.entries(query)) {
    state.terms += 1;
    if (state.terms > LOCAL_DATA_LIMITS.queryTerms) throw fail('Filtro excessivamente grande.');
    if (field === '$and' || field === '$or') {
      if (!Array.isArray(condition) || condition.length > LOCAL_DATA_LIMITS.queryTerms)
        throw fail('Operador lógico exige uma lista limitada.');
      const children = condition.map((child) => {
        state.depth += 1;
        try {
          return compileQuery(schema, child, state);
        } finally {
          state.depth -= 1;
        }
      });
      clauses.push(combineSql(children, field === '$or' ? 'OR' : 'AND'));
      continue;
    }
    const expression = fieldExpression(schema, field);
    if (condition === null || typeof condition !== 'object') {
      clauses.push(equality(schema, field, condition));
      continue;
    }
    object(condition, 'Comparação');
    if (!Object.keys(condition).length) throw fail('Comparação vazia não é permitida.');
    for (const [operator, value] of Object.entries(condition)) {
      if (operator === '$eq' || operator === '$ne') {
        clauses.push(equality(schema, field, value, operator === '$ne'));
      } else if (['$gt', '$gte', '$lt', '$lte'].includes(operator)) {
        const comparison = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' }[operator];
        clauses.push({ sql: expression + ' ' + comparison + ' ?', params: [valueForSql(value)] });
      } else if (operator === '$in' || operator === '$nin' || operator === '$all') {
        if (!Array.isArray(value) || value.length > LOCAL_DATA_LIMITS.inValues)
          throw fail('Lista de comparação inválida ou excessiva.');
        if (operator === '$all' && propertiesFor(schema)[field]?.type !== 'array')
          throw fail('$all exige um campo de lista.');
        // json_each(?) keeps a 10,000-id gateway search below SQLite's parameter/AST limits.
        const scalars = value.map(valueForSql);
        let sql;
        if (operator === '$all') {
          sql = `NOT EXISTS (SELECT 1 FROM json_each(?) AS wanted WHERE NOT EXISTS (SELECT 1 FROM json_each(${expression}) AS present WHERE present.value IS wanted.value))`;
        } else if (propertiesFor(schema)[field]?.type === 'array') {
          sql = `EXISTS (SELECT 1 FROM json_each(${expression}) AS present JOIN json_each(?) AS wanted ON present.value IS wanted.value)`;
        } else if (!scalars.includes(null)) {
          // IN (subquery) lets SQLite use the json_extract expression indexes.
          sql = `${expression} IN (SELECT value FROM json_each(?))`;
        } else {
          sql = `EXISTS (SELECT 1 FROM json_each(?) AS wanted WHERE wanted.value IS ${expression})`;
        }
        clauses.push({
          sql: operator === '$nin' ? 'NOT (' + sql + ')' : sql,
          params: [JSON.stringify(scalars)],
        });
      } else if (operator === '$exists') {
        if (typeof value !== 'boolean') throw fail('$exists exige booleano.');
        clauses.push({
          sql: `json_type(document, '$.${field}') IS ${value ? 'NOT ' : ''}NULL`,
          params: [],
        });
      } else if (operator === '$regex') {
        safeRegex(value);
        clauses.push({ sql: 'ethra_regexp(?, ' + expression + ') = 1', params: [value] });
      } else throw fail('Operador não suportado: ' + operator);
    }
  }
  return combineSql(clauses);
}
