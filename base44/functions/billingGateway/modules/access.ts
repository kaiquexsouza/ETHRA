import { BillingError } from './policy.ts';

export async function readAll(entity: any, query: any, sort = 'id', maximum = 20000) {
  const rows: any[] = [];
  const size = 500;
  for (let skip = 0; skip <= maximum; skip += size) {
    const page = await entity.filter(query, sort, size, skip);
    if (!Array.isArray(page)) throw new BillingError('Resposta de dados inválida.', 502);
    if (rows.length + page.length > maximum)
      throw new BillingError(
        'Recorte muito amplo. Reduza a competência/unidade antes de continuar.',
        413,
      );
    rows.push(...page);
    if (page.length < size) return rows;
  }
  throw new BillingError('Limite de leitura atingido; resultado parcial não será utilizado.', 413);
}
export function grantIsCurrent(grant: any, now = Date.now()) {
  const starts = grant.starts_at ? Date.parse(grant.starts_at) : -Infinity;
  const ends = grant.ends_at ? Date.parse(grant.ends_at) : Infinity;
  return grant.status === 'active' && starts <= now && ends >= now;
}
export async function accessFor(db: any, user: any, write = false) {
  if (!user?.id) throw new BillingError('Sessão necessária.', 401);
  if (user.status === 'inactive') throw new BillingError('Usuário inativo.', 403);
  if (user.role === 'admin')
    return { user, admin: true, permissions: ['*'], grants: [], links: [] };
  const profiles = user.access_profile_id
    ? await db.AccessProfile.filter({
        id: user.access_profile_id,
        status: 'active',
        organization_id: user.organization_id,
      })
    : [];
  const permissions = profiles[0]?.permissions || [];
  const has = (code: string) =>
    Array.isArray(permissions) && (permissions.includes('*') || permissions.includes(code));
  if (!has('screen.billing') || (write && !has('billing.manage')))
    throw new BillingError(
      write
        ? 'Seu perfil não permite operar o faturamento.'
        : 'Seu perfil não possui acesso ao faturamento.',
      403,
    );
  const [grants, links] = await Promise.all([
    readAll(db.ClinicalAccessGrant, {
      user_id: user.id,
      organization_id: user.organization_id,
      status: 'active',
    }),
    readAll(db.UserUnit, {
      user_id: user.id,
      organization_id: user.organization_id,
      status: 'active',
    }),
  ]);
  const allowedScopes = write ? ['billing', 'unit'] : ['billing', 'unit', 'audit'];
  return {
    user,
    admin: false,
    permissions,
    links,
    grants: grants.filter((g) => grantIsCurrent(g) && allowedScopes.includes(g.access_scope)),
  };
}
export async function unitFor(db: any, access: any, unitId: string, requestedOrg = '') {
  if (!unitId) throw new BillingError('Selecione a unidade para esta operação.');
  const unit = (await db.Unit.filter({ id: unitId, status: 'active' }))[0];
  if (!unit) throw new BillingError('Unidade indisponível.', 404);
  if (requestedOrg && requestedOrg !== unit.organization_id)
    throw new BillingError('Unidade fora da organização solicitada.', 403);
  if (
    !access.admin &&
    (unit.organization_id !== access.user.organization_id ||
      !access.links.some((link: any) => link.unit_id === unit.id) ||
      !access.grants.some(
        (grant: any) => grant.unit_id === unit.id && grant.organization_id === unit.organization_id,
      ))
  )
    throw new BillingError('Sem concessão vigente para esta unidade.', 403);
  const organization = (
    await db.Organization.filter({ id: unit.organization_id, status: 'active' })
  )[0];
  if (!organization) throw new BillingError('Organização inativa ou indisponível.', 403);
  return unit;
}
export async function allowedUnits(db: any, access: any) {
  const units = await readAll(
    db.Unit,
    access.admin
      ? { status: 'active' }
      : { organization_id: access.user.organization_id, status: 'active' },
  );
  const organizations = await readAll(
    db.Organization,
    access.admin ? { status: 'active' } : { id: access.user.organization_id, status: 'active' },
  );
  return units.filter(
    (unit) =>
      organizations.some((org) => org.id === unit.organization_id) &&
      (access.admin ||
        (access.links.some((link: any) => link.unit_id === unit.id) &&
          access.grants.some(
            (grant: any) =>
              grant.unit_id === unit.id && grant.organization_id === unit.organization_id,
          ))),
  );
}
export async function scopedRecord(db: any, entityName: string, id: string, access: any) {
  if (!id) throw new BillingError('Registro não informado.');
  const query: any = { id };
  if (!access.admin) query.organization_id = access.user.organization_id;
  const record = (await db[entityName].filter(query))[0];
  if (!record) throw new BillingError('Registro indisponível.', 404);
  const unit = await unitFor(db, access, record.unit_id, record.organization_id);
  return { record, unit };
}
