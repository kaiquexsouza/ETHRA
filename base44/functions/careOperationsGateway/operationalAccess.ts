import { CareError, areas, has, currentGrant } from './common.ts';
import { sessionAccess, requireUnit } from './unitAccess.ts';
import {
  canReadClinicalNarrative,
  canAuthorClinicalRecords,
  canRegisterClinicalGrant,
} from './clinicalGrantPolicy.ts';

const fields = [
  'id',
  'user_id',
  'organization_id',
  'unit_id',
  'clinical_role',
  'access_scope',
  'status',
  'starts_at',
  'ends_at',
];

// Screen, role and scope must all agree. Team/audit scope is never a hospital-wide desk.
function compatible(grant: any, permissions: string[], policy: any, write: boolean) {
  if (!policy.scopes.includes(grant.access_scope)) return false;
  if (grant.access_scope === 'unit')
    return write
      ? canAuthorClinicalRecords(grant, permissions)
      : canReadClinicalNarrative(grant, permissions);
  if (canRegisterClinicalGrant(grant, permissions)) return true;
  return (
    (grant.clinical_role === 'billing' &&
      grant.access_scope === 'billing' &&
      has(permissions, 'screen.billing')) ||
    (grant.clinical_role === 'regulation' &&
      grant.access_scope === 'regulation' &&
      has(permissions, 'screen.regulation'))
  );
}

// Identifiable reads and all operational writes use this gate BEFORE command replay.
// Aggregate operational presence retains its separate minimal, audited read policy.
export async function operationalContext(db: any, user: any, body: any, write: boolean) {
  try {
    if (body.preview === true || body.previewPermissions !== undefined)
      throw new CareError(
        'A simulação de perfil não permite consultar pacientes ou executar operações assistenciais. Retorne ao perfil real.',
        403,
      );
    const area = String(body.area || '').trim(),
      policy = areas[area];
    if (!policy) throw new CareError('Área operacional inválida.');
    const session = await sessionAccess(db, user);
    if (
      !has(session.permissions, policy.screen) ||
      (write && !has(session.permissions, policy.write))
    )
      throw new CareError('Seu perfil não permite esta operação.', 403);
    const listing = body.action === 'list_units';
    const unit = listing ? null : requireUnit(session, String(body.unitId || ''));
    if (
      body.organizationId &&
      ((unit && body.organizationId !== unit.organization_id) ||
        (!session.admin && body.organizationId !== user.organization_id))
    )
      throw new CareError('A organização informada não corresponde ao contexto autorizado.', 403);
    const candidates = unit
      ? [unit]
      : session.units.filter(
          (u: any) => !body.organizationId || u.organization_id === body.organizationId,
        );
    const query = unit
      ? { unit_id: unit.id, organization_id: unit.organization_id }
      : {
          unit_id: { $in: candidates.map((u: any) => u.id) },
          organization_id: { $in: [...new Set(candidates.map((u: any) => u.organization_id))] },
        };
    const maximum = listing ? 1000 : 100;
    const rows = candidates.length
      ? await db.ClinicalAccessGrant.filter(
          { ...query, user_id: user.id, status: 'active' },
          'id',
          maximum + 1,
          0,
          fields,
        )
      : [];
    if (!Array.isArray(rows) || rows.length > maximum)
      throw new CareError(
        'As concessões assistenciais excedem o recorte seguro e precisam de revisão administrativa.',
        403,
      );
    const counts = new Map<string, number>();
    const grants = rows.filter((g: any) => {
      const validUnit = candidates.some(
        (u: any) => u.id === g.unit_id && u.organization_id === g.organization_id,
      );
      if (g.user_id !== user.id || !validUnit) return false;
      const key = `${g.organization_id}:${g.unit_id}`;
      counts.set(key, (counts.get(key) || 0) + 1);
      return currentGrant(g) && compatible(g, session.permissions, policy, write);
    });
    if ([...counts.values()].some((count) => count > 100))
      throw new CareError('As concessões da unidade precisam de revisão administrativa.', 403);
    if (unit && !grants.length)
      throw new CareError(
        'Esta operação exige uma concessão assistencial vigente, com papel e escopo compatíveis nesta unidade, inclusive para administradores. Solicite revisão do acesso ao responsável.',
        403,
      );
    const units = candidates.filter((u: any) =>
      grants.some((g: any) => g.unit_id === u.id && g.organization_id === u.organization_id),
    );
    return { unit, access: { ...session, units, area, policy, grants } };
  } catch (error) {
    if (error instanceof CareError) throw error;
    if ([400, 401, 403, 409, 413].includes(error?.status))
      throw new CareError(error.message, error.status);
    throw error;
  }
}
