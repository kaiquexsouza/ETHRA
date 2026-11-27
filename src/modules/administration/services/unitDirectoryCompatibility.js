import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

// Compatibility ONLY for a deployed inbox that predates list_units. All reads use
// the caller's normal RLS-protected Data Port. This never authorizes an operation,
// calls service-role APIs, changes membership or reads operational/clinical data.
const fail = (message, status = 403) => Object.assign(new Error(message), { status });
const signature = (user) =>
  [user?.id, user?.role, user?.organization_id, user?.access_profile_id, user?.status].join(':');
const validSession = (user) => {
  if (!user?.id) throw fail('Sessão expirada. Entre novamente para carregar as unidades.', 401);
  if (user.status === 'inactive') throw fail('Usuário inativo.');
  return user;
};

async function readDirectory(entity, query, fields) {
  const result = [];
  const pageSize = 250;
  const maximum = 10000;
  for (let skip = 0; skip <= maximum; skip += pageSize) {
    const page = await ethraData[entity].filter(query, 'id', pageSize, skip, fields);
    if (!Array.isArray(page))
      throw fail('Resposta inválida ao consultar o cadastro de unidades.', 502);
    if (result.length + page.length > maximum)
      throw fail(
        'A consulta de unidades excedeu o limite seguro. Nenhuma lista parcial foi apresentada.',
        413,
      );
    result.push(...page);
    if (page.length < pageSize) return result;
  }
  throw fail('Não foi possível concluir a consulta de unidades.', 503);
}

export async function loadCompatibleUnitDirectory({ expectedUserId = '' } = {}) {
  const user = validSession(await ethraRuntime.auth.me());
  if (expectedUserId && user.id !== expectedUserId)
    throw fail('A sessão mudou. Atualize o aplicativo antes de escolher a unidade.', 409);
  const admin = user.role === 'admin';
  if (!admin) {
    if (!user.organization_id || !user.access_profile_id)
      throw fail('Vínculo institucional e perfil não configurados.');
    const profiles = await readDirectory(
      'AccessProfile',
      {
        id: user.access_profile_id,
        organization_id: user.organization_id,
        status: 'active',
      },
      ['id', 'organization_id', 'status', 'permissions'],
    );
    const profile = profiles.find(
      (item) =>
        item.id === user.access_profile_id &&
        item.organization_id === user.organization_id &&
        item.status === 'active' &&
        Array.isArray(item.permissions),
    );
    if (!profile) throw fail('Perfil ativo da organização não localizado.');
  }
  const organizations = await readDirectory(
    'Organization',
    {
      status: 'active',
      ...(!admin ? { id: user.organization_id } : {}),
    },
    ['id', 'status'],
  );
  const organizationIds = new Set(
    organizations
      .filter((item) => item.status === 'active' && (admin || item.id === user.organization_id))
      .map((item) => item.id),
  );
  const units = await readDirectory(
    'Unit',
    {
      status: 'active',
      ...(!admin ? { organization_id: user.organization_id } : {}),
    },
    ['id', 'organization_id', 'code', 'name', 'time_zone', 'status'],
  );
  const links = admin
    ? []
    : await readDirectory(
        'UserUnit',
        {
          user_id: user.id,
          organization_id: user.organization_id,
          status: 'active',
        },
        ['id', 'user_id', 'organization_id', 'unit_id', 'status'],
      );
  const allowed = units.filter(
    (unit) =>
      typeof unit.id === 'string' &&
      unit.id &&
      unit.status === 'active' &&
      organizationIds.has(unit.organization_id) &&
      (admin ||
        (unit.organization_id === user.organization_id &&
          links.some(
            (link) =>
              link.user_id === user.id &&
              link.organization_id === unit.organization_id &&
              link.unit_id === unit.id &&
              link.status === 'active',
          ))),
  );
  const current = validSession(await ethraRuntime.auth.me());
  if (signature(current) !== signature(user))
    throw fail('A sessão mudou durante a consulta. Atualize o aplicativo.', 409);
  return [
    ...new Map(
      allowed.map((unit) => [
        unit.id,
        {
          id: unit.id,
          organization_id: unit.organization_id,
          code: unit.code || '',
          name: unit.name || '',
          time_zone: unit.time_zone || '',
        },
      ]),
    ).values(),
  ].sort((a, b) => a.code.localeCompare(b.code, 'pt-BR') || a.id.localeCompare(b.id));
}

export function unsupportedUnitDirectoryAction(error) {
  const status = Number(error?.response?.status || error?.status || 0);
  const message = error?.response?.data?.error || error?.data?.error || error?.message || '';
  // Never retry a denied, expired, rate-limited or failed privileged call through another route.
  return (
    [0, 200, 400].includes(status) &&
    String(message).trim() === 'Ação da caixa de entrada não reconhecida.'
  );
}
