import { fail } from '../policy.mjs';
import { IDENTIFIER, LOCAL_DATA_LIMITS, propertiesFor } from './constants.mjs';
import { object } from './object.mjs';

function validateValue(value, definition, field) {
  if (value === null) {
    if (definition.nullable || definition.type === 'null' || definition.type?.includes?.('null'))
      return;
    throw fail('Campo não aceita nulo: ' + field);
  }
  const type = definition.type;
  if (type === 'string' && typeof value !== 'string') throw fail('Texto esperado: ' + field);
  if (type === 'number' && (typeof value !== 'number' || !Number.isFinite(value)))
    throw fail('Número finito esperado: ' + field);
  if (type === 'integer' && !Number.isSafeInteger(value)) throw fail('Inteiro esperado: ' + field);
  if (type === 'boolean' && typeof value !== 'boolean') throw fail('Booleano esperado: ' + field);
  if (type === 'object') {
    object(value, field);
    if (definition.properties) {
      for (const [key, nested] of Object.entries(value)) {
        if (definition.properties[key])
          validateValue(nested, definition.properties[key], field + '.' + key);
        else if (definition.additionalProperties === false)
          throw fail('Campo desconhecido: ' + field + '.' + key);
      }
      for (const key of definition.required || [])
        if (value[key] === undefined || value[key] === null)
          throw fail('Campo obrigatório: ' + field + '.' + key);
    }
  }
  if (type === 'array') {
    if (!Array.isArray(value)) throw fail('Lista esperada: ' + field);
    if (definition.items)
      value.forEach((item) => validateValue(item, definition.items, field + '[]'));
  }
  if (definition.enum && !definition.enum.includes(value)) throw fail('Opção inválida: ' + field);
  if (typeof value === 'number') {
    if (definition.minimum !== undefined && value < definition.minimum)
      throw fail('Valor abaixo do mínimo: ' + field);
    if (definition.maximum !== undefined && value > definition.maximum)
      throw fail('Valor acima do máximo: ' + field);
  }
  if (typeof value === 'string') {
    if (definition.minLength !== undefined && value.length < definition.minLength)
      throw fail('Texto curto demais: ' + field);
    if (definition.maxLength !== undefined && value.length > definition.maxLength)
      throw fail('Texto longo demais: ' + field);
    // Empty optional dates are a convention in current ETHRA forms.
    if (value && definition.format === 'date') {
      const date = new Date(value + 'T00:00:00Z');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(date.valueOf()) ||
        date.toISOString().slice(0, 10) !== value
      )
        throw fail('Data inválida: ' + field);
    }
    if (value && definition.format === 'date-time' && !Number.isFinite(Date.parse(value)))
      throw fail('Data/hora inválida: ' + field);
  }
}

export function validateDocument(schema, document) {
  object(document, schema.name);
  const definitions = propertiesFor(schema);
  for (const [field, value] of Object.entries(document)) {
    if (!IDENTIFIER.test(field) || !Object.hasOwn(definitions, field))
      throw fail('Campo desconhecido em ' + schema.name + ': ' + field);
    validateValue(value, definitions[field], schema.name + '.' + field);
  }
  for (const field of schema.required || [])
    if (document[field] === undefined || document[field] === null || document[field] === '')
      throw fail('Campo obrigatório: ' + schema.name + '.' + field);
  const encoded = JSON.stringify(document);
  if (Buffer.byteLength(encoded) > LOCAL_DATA_LIMITS.documentBytes)
    throw fail('Registro excede o limite.', 413);
  return encoded;
}

export function cleanPayload(payload) {
  object(payload, 'Registro');
  const seen = new WeakSet();
  function inspect(value, depth = 0) {
    if (depth > 64) throw fail('Registro excessivamente profundo.');
    if (value && typeof value === 'object') {
      if (seen.has(value)) throw fail('Registro contém referência circular.');
      seen.add(value);
      if (!Array.isArray(value)) object(value, 'Registro');
      for (const [key, nested] of Object.entries(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw fail('Campo reservado.');
        inspect(nested, depth + 1);
      }
      seen.delete(value);
    } else if (typeof value === 'number' && !Number.isFinite(value))
      throw fail('Número não finito.');
    else if (['function', 'symbol', 'bigint'].includes(typeof value)) throw fail('Valor não JSON.');
  }
  inspect(payload);
  return JSON.parse(JSON.stringify(payload));
}
