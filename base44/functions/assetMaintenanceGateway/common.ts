export class CareError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const text = (value: any) => (typeof value === 'string' ? value.trim() : '');
export const nowIso = () => new Date().toISOString();
export const scope = (unit: any) => ({ organization_id: unit.organization_id, unit_id: unit.id });
export const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);
export function reason(value: any) {
  const result = text(value);
  if (!result) throw new CareError('Preencha a justificativa ou descrição obrigatória.');
  return result;
}
export async function readAll(entity: any, query: any, sort = 'id') {
  const rows: any[] = [];
  for (let skip = 0; skip <= 10000; skip += 250) {
    const page = await entity.filter(query, sort, 250, skip);
    if (rows.length + page.length > 10000)
      throw new CareError('Recorte amplo demais. Nenhum resultado parcial foi utilizado.', 413);
    rows.push(...page);
    if (page.length < 250) return rows;
  }
  throw new CareError('Limite de leitura atingido.', 413);
}
export async function accessFor(db: any, user: any, area: string, write: boolean) {
  if (!user?.id) throw new CareError('Sessão necessária.', 401);
  if (user.status === 'inactive') throw new CareError('Usuário inativo.', 403);
  if (!['assets', 'maintenance'].includes(area)) throw new CareError('Área inválida.');
  if (user.role === 'admin') return { user, area, admin: true, permissions: ['*'], links: [] };
  if (!user.organization_id || !user.access_profile_id)
    throw new CareError('Vínculo institucional obrigatório.', 403);
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      organization_id: user.organization_id,
      status: 'active',
    })
  )[0];
  const permissions = Array.isArray(profile?.permissions) ? profile.permissions : [];
  if (!has(permissions, `screen.${area}`) || (write && !has(permissions, `${area}.manage`)))
    throw new CareError('Operação não autorizada para seu perfil.', 403);
  const links = await readAll(db.UserUnit, {
    user_id: user.id,
    organization_id: user.organization_id,
    status: 'active',
  });
  return { user, area, admin: false, permissions, links };
}
export async function unitsFor(db: any, access: any) {
  const units = await readAll(db.Unit, {
    status: 'active',
    ...(!access.admin ? { organization_id: access.user.organization_id } : {}),
  });
  const organizations = await readAll(db.Organization, { status: 'active' });
  return units.filter(
    (unit) =>
      organizations.some((org) => org.id === unit.organization_id) &&
      (access.admin || access.links.some((link: any) => link.unit_id === unit.id)),
  );
}
export async function unitFor(db: any, access: any, id: string) {
  const unit = (await unitsFor(db, access)).find((row) => row.id === id);
  if (!unit) throw new CareError('Unidade não autorizada.', 403);
  return unit;
}
export async function record(db: any, entity: string, id: string, unit: any) {
  if (!id) throw new CareError('Selecione o registro vinculado.');
  const row = (await db[entity].filter({ id, ...scope(unit) }))[0];
  if (!row) throw new CareError('Registro fora do contexto autorizado.', 404);
  return row;
}
export async function createOnce(
  db: any,
  entity: string,
  unit: any,
  command: string,
  payload: any,
) {
  const rows = await db[entity].filter({ ...scope(unit), command_id: command }, 'id', 2);
  if (rows.length > 1) throw new CareError('Duplicidade de comando: concilie os registros.', 409);
  return rows[0] || db[entity].create({ ...scope(unit), ...payload, command_id: command });
}
export async function assignedUser(db: any, unit: any, id: string) {
  if (!id) return '';
  const user = (await db.User.filter({ id, organization_id: unit.organization_id }))[0];
  const links = await db.UserUnit.filter({
    user_id: id,
    organization_id: unit.organization_id,
    unit_id: unit.id,
    status: 'active',
  });
  if (!user || user.status === 'inactive' || (!links.length && user.role !== 'admin'))
    throw new CareError('Responsável não possui vínculo ativo na unidade.', 409);
  return user.id;
}
export const blockingOrder = (row: any) =>
  !['completed', 'cancelled'].includes(row.status) &&
  (row.blocks_use === true ||
    (row.blocks_use == null && ['corrective', 'calibration'].includes(row.maintenance_type)));
export async function assetEvent(
  db: any,
  access: any,
  unit: any,
  asset: any,
  type: string,
  command: string,
  details: any = {},
) {
  return createOnce(db, 'HospitalAssetEvent', unit, `${command}:event:${type}`, {
    asset_id: asset.id,
    event_type: type,
    reason: details.reason || type,
    actor_user_id: access.user.id,
    occurred_at: nowIso(),
    ...details,
  });
}
