import { visibleSectors } from './policy.ts';
import { sessionAccess, requireUnit } from './unitAccess.ts';

export const fail = (message: string, status = 403) =>
  Object.assign(new Error(message), { status });

export async function readAll(
  repository: any,
  query: any,
  sort = 'id',
  fields?: string[],
  maximum = 5000,
) {
  const rows: any[] = [];
  const pageSize = 1000; // fewer offset scans; still bounded by `maximum`
  for (let skip = 0; skip <= maximum; skip += pageSize) {
    const page = await repository.filter(query, sort, pageSize, skip, fields);
    if (rows.length + page.length > maximum)
      throw fail(
        'O recorte ultrapassou o limite seguro da caixa de entrada. Selecione uma unidade; nenhum contador parcial foi apresentado.',
        422,
      );
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw fail('Não foi possível concluir a paginação da caixa de entrada.', 503);
}

export async function contextFor(db: any, user: any, body: any) {
  const access = await sessionAccess(db, user, body.previewPermissions);
  const scoped = body.unitId ? [requireUnit(access, body.unitId)] : access.units;
  return { ...access, units: scoped, sectors: visibleSectors(access.permissions) };
}
