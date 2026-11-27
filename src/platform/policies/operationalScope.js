import { RETIRED_ORGANIZATION_IDS, RETIRED_UNIT_IDS } from '../../config/retiredDataScopes.js';

// Only read queries are narrowed. No record is deleted, changed or renumbered by
// this adapter. Catalog/reference rows and authentication stay untouched.
const unscoped = new Set([
  'User',
  'ProcedureCatalog',
  'SusReferenceVersion',
  'CnesEstablishmentReference',
]);

/** @param {any} current @param {readonly string[]} blocked */
function withNinConstraint(current, blocked = []) {
  if (current === undefined) return { $nin: [...blocked] };
  if (typeof current === 'string') return blocked.includes(current) ? { $in: [] } : current;
  if (!current || typeof current !== 'object' || Array.isArray(current)) return current;
  if ('$eq' in current)
    return blocked.includes(current.$eq) ? { $in: [] } : { ...current, $nin: [...blocked] };
  if (Array.isArray(current.$in))
    return { ...current, $in: current.$in.filter((value) => !blocked.includes(value)) };
  return { ...current, $nin: [...new Set([...(current.$nin || []), ...blocked])] };
}

export function operationalQuery(entityName, query = {}) {
  if (unscoped.has(entityName)) return query;
  /** @type {Record<string, any>} */
  const scoped = { ...(query || {}) };
  if (entityName === 'Organization') {
    scoped.id = withNinConstraint(scoped.id, RETIRED_ORGANIZATION_IDS);
    return scoped;
  }
  scoped.organization_id = withNinConstraint(scoped.organization_id, RETIRED_ORGANIZATION_IDS);
  scoped.unit_id = withNinConstraint(scoped.unit_id, RETIRED_UNIT_IDS);
  return scoped;
}

export function isRetiredRecord(entityName, row) {
  if (!row || unscoped.has(entityName)) return false;
  return (
    (entityName === 'Organization' && RETIRED_ORGANIZATION_IDS.includes(row.id)) ||
    RETIRED_ORGANIZATION_IDS.includes(row.organization_id) ||
    RETIRED_UNIT_IDS.includes(row.unit_id)
  );
}

export function operationalEntities(entities) {
  const cache = new Map();
  return new Proxy(entities, {
    get(target, entityName) {
      if (typeof entityName !== 'string' || entityName === 'then' || entityName.startsWith('_'))
        return Reflect.get(target, entityName);
      if (cache.has(entityName)) return cache.get(entityName);
      const raw = Reflect.get(target, entityName);
      if (!raw || unscoped.has(entityName)) return raw;
      const scoped = new Proxy(raw, {
        get(handler, method) {
          if (method === 'list')
            return (sort, limit, skip, fields) =>
              handler.filter(operationalQuery(entityName), sort, limit, skip, fields);
          if (method === 'filter')
            return (query, sort, limit, skip, fields) =>
              handler.filter(operationalQuery(entityName, query), sort, limit, skip, fields);
          if (method === 'get')
            return async (id) => {
              const row = await handler.get(id);
              if (isRetiredRecord(entityName, row))
                throw new Error(
                  'Registro do ambiente de testes aposentado; indisponível na operação institucional.',
                );
              return row;
            };
          return Reflect.get(handler, method);
        },
      });
      cache.set(entityName, scoped);
      return scoped;
    },
  });
}

export function clearRetiredUnitSelection(storage) {
  try {
    if (RETIRED_UNIT_IDS.includes(storage?.getItem('ethra_unit'))) storage.removeItem('ethra_unit');
  } catch {
    // Browser privacy settings may disable storage. Do not block authentication.
  }
}
