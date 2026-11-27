// Generated from careOperationsGateway by scripts/sync-care-presence.mjs; do not edit.
// sha256: bf0a484fc010086885f3e3c7cc59d12fcba0f329344893db6511094b00a7dcb7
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
export const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);
export const areas: any = {
  scheduling: {
    screen: 'screen.scheduling',
    write: 'scheduling.manage',
    scopes: ['registration', 'regulation', 'unit'],
  },
  attendance: {
    screen: 'screen.attendance',
    write: 'attendance.manage',
    scopes: ['registration', 'unit'],
  },
  guides: {
    screen: 'screen.guides',
    write: 'guides.manage',
    scopes: ['registration', 'billing', 'regulation', 'unit'],
  },
  surgery: { screen: 'screen.surgery', write: 'surgery.manage', scopes: ['unit'] },
  beds: { screen: 'screen.beds', write: 'beds.manage', scopes: ['registration', 'unit'] },
};
export async function readAll(entity: any, query: any, sort = 'id', maximum = 10000) {
  const result: any[] = [];
  for (let skip = 0; skip <= maximum; skip += 250) {
    const page = await entity.filter(query, sort, 250, skip);
    if (!Array.isArray(page) || result.length + page.length > maximum)
      throw new CareError(
        'Recorte excede o limite seguro. Reduza o período; nenhum resultado parcial foi utilizado.',
        413,
      );
    result.push(...page);
    if (page.length < 250) return result;
  }
  throw new CareError('Não foi possível concluir a paginação.', 503);
}
export function currentGrant(grant: any) {
  return (
    grant.status === 'active' &&
    (!grant.starts_at || Date.parse(grant.starts_at) <= Date.now()) &&
    (!grant.ends_at || Date.parse(grant.ends_at) >= Date.now())
  );
}
export async function accessFor(db: any, user: any, area: string, write = false) {
  if (!user?.id) throw new CareError('Sessão necessária.', 401);
  if (user.status === 'inactive') throw new CareError('Usuário inativo.', 403);
  const policy = areas[area];
  if (!policy) throw new CareError('Área operacional inválida.');
  if (user.role === 'admin')
    return { user, area, policy, admin: true, permissions: ['*'], links: [], grants: [] };
  if (!user.organization_id || !user.access_profile_id)
    throw new CareError('Vínculo institucional e perfil necessários.', 403);
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      organization_id: user.organization_id,
      status: 'active',
    })
  )[0];
  const permissions = Array.isArray(profile?.permissions) ? profile.permissions : [];
  if (!has(permissions, policy.screen) || (write && !has(permissions, policy.write)))
    throw new CareError('Seu perfil não permite esta operação.', 403);
  const links = await readAll(db.UserUnit, {
    user_id: user.id,
    organization_id: user.organization_id,
    status: 'active',
  });
  const grants = (
    await readAll(db.ClinicalAccessGrant, {
      user_id: user.id,
      organization_id: user.organization_id,
      status: 'active',
    })
  ).filter((grant) => currentGrant(grant) && policy.scopes.includes(grant.access_scope));
  return { user, area, policy, admin: false, permissions, links, grants };
}
export async function unitsFor(db: any, access: any) {
  const units = await readAll(db.Unit, {
    status: 'active',
    ...(!access.admin ? { organization_id: access.user.organization_id } : {}),
  });
  const orgs = await readAll(db.Organization, {
    status: 'active',
    ...(!access.admin ? { id: access.user.organization_id } : {}),
  });
  return units.filter(
    (unit) =>
      orgs.some((org) => org.id === unit.organization_id) &&
      (access.admin ||
        (access.links.some((link: any) => link.unit_id === unit.id) &&
          access.grants.some((grant: any) => grant.unit_id === unit.id))),
  );
}
export async function unitFor(db: any, access: any, id: string) {
  if (!id) throw new CareError('Selecione a unidade.');
  const unit = (await unitsFor(db, access)).find((row) => row.id === id);
  if (!unit)
    throw new CareError(
      'Sem vínculo e concessão vigente para esta unidade. Solicite a configuração do acesso ao administrador.',
      403,
    );
  return unit;
}
export const scope = (unit: any) => ({ organization_id: unit.organization_id, unit_id: unit.id });
export async function logRead(db: any, access: any, unit: any, action: string, ids: string[]) {
  // Restricted metadata audit, without duplicating names, CNS/CPF or clinical narrative.
  return db.CareOperationEvent.create({
    ...scope(unit),
    entity_type: 'care_workspace',
    entity_id: unit.id,
    action,
    actor_user_id: access.user.id,
    actor_name: access.user.full_name || access.user.email || '',
    occurred_at: nowIso(),
    references: { area: access.area, patient_ids: [...new Set(ids)] },
  });
}
