import { ORGANIZATIONS, RUNS, PROTECTED } from './retiredScopes.ts';

export function retiredQuery(entity: string) {
  if (entity === 'Organization') return { id: { $in: ORGANIZATIONS } };
  if (entity === 'LabSimulationRun') return { id: { $in: RUNS } };
  if (['LabGeneratedObject', 'LabSimulationEvent', 'LabFinding'].includes(entity))
    return { run_id: { $in: RUNS } };
  return { organization_id: { $in: ORGANIZATIONS } };
}

export function mayDelete(entity: string, row: any) {
  if (
    !row?.id ||
    ['User', 'ProcedureCatalog', 'SusReferenceVersion', 'CnesEstablishmentReference'].includes(
      entity,
    )
  )
    return false;
  if (PROTECTED.some((p) => p.entity === entity && p.id === row.id)) return false;
  // Nothing under legal hold is ever deleted, whatever the entity or scope.
  if (row.legal_hold === true) return false;
  if (entity === 'Organization')
    return (
      ORGANIZATIONS.includes(row.id) &&
      row.status === 'inactive' &&
      /^ETHRA LAB\b/.test(row.name || '')
    );
  if (entity === 'LabSimulationRun')
    return (
      RUNS.includes(row.id) &&
      ORGANIZATIONS.includes(row.lab_organization_id) &&
      !['draft', 'running'].includes(row.status)
    );
  if (['LabGeneratedObject', 'LabSimulationEvent', 'LabFinding'].includes(entity))
    return RUNS.includes(row.run_id);
  return ORGANIZATIONS.includes(row.organization_id);
}

export const stable = (value: any): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  return (
    '{' +
    Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + stable(value[k]))
      .join(',') +
    '}'
  );
};
export async function digest(value: any) {
  const bytes = new TextEncoder().encode(stable(value));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function allRows(entity: any, query: any) {
  const rows: any[] = [];
  for (let skip = 0; skip < 20000; skip += 500) {
    const page = await entity.filter(query, 'id', 500, skip);
    if (!Array.isArray(page))
      throw new Error('Consulta sem resposta válida; limpeza interrompida.');
    rows.push(...page);
    if (page.length < 500) return rows;
  }
  throw new Error('Consulta ultrapassa o limite seguro. Nenhuma limpeza automática permitida.');
}
