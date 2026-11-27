// Authoritative session/unit policy. Mirrored into read gateways by scripts/sync-unit-access.mjs.
export const deny = (message: string, status = 403) =>
  Object.assign(new Error(message), { status });

export async function readAll(
  entity: any,
  query: any,
  sort = 'id',
  fields?: string[],
  maximum = 10000,
) {
  const rows: any[] = [];
  for (let skip = 0; skip <= maximum; skip += 250) {
    const page = await entity.filter(query, sort, 250, skip, fields);
    if (!Array.isArray(page) || rows.length + page.length > maximum)
      throw deny('Recorte excede o limite seguro. Nenhum resultado parcial foi utilizado.', 413);
    rows.push(...page);
    if (page.length < 250) return rows;
  }
  throw deny('Não foi possível concluir a consulta.', 503);
}

export const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);

export async function sessionAccess(db: any, user: any, previewPermissions?: any) {
  if (!user?.id) throw deny('Sessão necessária.', 401);
  if (user.status === 'inactive') throw deny('Usuário inativo.');

  const admin = user.role === 'admin';
  if (previewPermissions !== undefined && (!admin || !Array.isArray(previewPermissions)))
    throw deny('Simulação de perfil não autorizada.');

  let permissions = ['*'];
  if (!admin) {
    if (!user.organization_id || !user.access_profile_id)
      throw deny('Vínculo institucional e perfil não configurados.');

    const profile = (
      await db.AccessProfile.filter({
        id: user.access_profile_id,
        organization_id: user.organization_id,
        status: 'active',
      })
    )[0];

    if (!profile || !Array.isArray(profile.permissions))
      throw deny('Perfil ativo da organização não localizado.');
    permissions = profile.permissions;
  } else if (Array.isArray(previewPermissions)) {
    permissions = previewPermissions.filter((code) => typeof code === 'string' && code !== '*');
  }

  // Superadmin ETHRA is global by role. Its textual organization_id is deliberately
  // not used as a tenant key. This prevents a false unit denial when the admin
  // previews an operational persona. Ordinary users still require organization +
  // active UserUnit membership.
  let units: any[] = [];
  if (admin) {
    const [activeOrganizations, activeUnits] = await Promise.all([
      readAll(db.Organization, { status: 'active' }),
      readAll(db.Unit, { status: 'active' }),
    ]);
    const organizationIds = new Set(activeOrganizations.map((row: any) => String(row.id || '')));
    units = activeUnits.filter((unit: any) =>
      organizationIds.has(String(unit.organization_id || '')),
    );
  } else {
    const organization = (
      await db.Organization.filter({
        id: user.organization_id,
        status: 'active',
      })
    )[0];
    if (!organization) throw deny('Organização ativa do usuário não localizada.');

    const [organizationUnits, links] = await Promise.all([
      readAll(db.Unit, {
        status: 'active',
        organization_id: user.organization_id,
      }),
      readAll(db.UserUnit, {
        user_id: user.id,
        organization_id: user.organization_id,
        status: 'active',
      }),
    ]);

    const memberships = new Set(
      links
        .filter((link) => link.organization_id === user.organization_id && link.unit_id)
        .map((link) => String(link.unit_id)),
    );
    units = organizationUnits.filter(
      (unit) =>
        unit.organization_id === user.organization_id &&
        unit.id &&
        memberships.has(String(unit.id)),
    );
  }

  units.sort(
    (a: any, b: any) =>
      String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR') ||
      String(a.id).localeCompare(String(b.id)),
  );

  return {
    user,
    admin,
    permissions,
    units,
    preview: admin && Array.isArray(previewPermissions),
  };
}

export function requireUnit(access: any, unitId: string) {
  const requested = String(unitId || '').trim();
  if (!requested) throw deny('Selecione uma unidade no topo para esta operação.', 400);

  const unit = access.units.find((row: any) => String(row?.id || '') === requested);
  if (!unit)
    throw deny(
      'Você não possui acesso à unidade selecionada. Atualize a página ou escolha outra unidade autorizada.',
    );

  return unit;
}
