import { sessionAccess, has, deny } from './unitAccess.ts';

import { canReadClinicalNarrative, canRegisterClinicalGrant } from './clinicalGrantPolicy.ts';
export { canReadClinicalNarrative } from './clinicalGrantPolicy.ts';

const operationalGrant = (grant: any, permissions: string[]) =>
  (grant.clinical_role === 'billing' &&
    grant.access_scope === 'billing' &&
    has(permissions, 'screen.billing')) ||
  (grant.clinical_role === 'regulation' &&
    grant.access_scope === 'regulation' &&
    has(permissions, 'screen.regulation')) ||
  canRegisterClinicalGrant(grant, permissions);

export async function clinicalReadSession(db: any, user: any, body: any, demographic = false) {
  if (body.preview === true)
    throw deny('A simulação de perfil não permite abrir dados de pacientes.');
  const access = await sessionAccess(db, user, body.previewPermissions);
  if (access.preview) throw deny('A simulação de perfil não personifica um profissional.');
  const screens = demographic
    ? ['screen.clinical', 'screen.billing', 'screen.regulation', 'screen.attendance']
    : ['screen.clinical'];
  if (!screens.some((code) => has(access.permissions, code)))
    throw deny('O perfil ativo não possui acesso a esta consulta de pacientes.');
  return access;
}

export async function clinicalReadGrants(
  db: any,
  user: any,
  unit: any,
  permissions: string[],
  demographic = false,
) {
  const rows = await db.ClinicalAccessGrant.filter(
    { user_id: user.id, organization_id: unit.organization_id, unit_id: unit.id, status: 'active' },
    'id',
    101,
  );
  if (rows.length > 100) throw deny('As concessões clínicas precisam de revisão administrativa.');
  const now = Date.now();
  const grants = rows.filter(
    (g: any) =>
      g.user_id === user.id &&
      g.organization_id === unit.organization_id &&
      g.unit_id === unit.id &&
      g.status === 'active' &&
      (!g.starts_at || Date.parse(g.starts_at) <= now) &&
      (!g.ends_at || Date.parse(g.ends_at) >= now) &&
      (canReadClinicalNarrative(g, permissions) ||
        (demographic && operationalGrant(g, permissions))),
  );
  if (!grants.length)
    throw deny(
      'Este perfil não possui acesso ao conteúdo longitudinal do prontuário ou ao recorte cadastral solicitado. É necessária uma concessão vigente compatível com a tela e a unidade, inclusive para administradores.',
    );
  return grants;
}
