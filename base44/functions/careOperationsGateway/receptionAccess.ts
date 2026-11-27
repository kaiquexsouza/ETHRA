import { CareError, areas, has } from './common.ts';
import { clinicalReadSession, clinicalReadGrants } from './readPolicy.ts';
import { requireUnit } from './unitAccess.ts';
import { canRegisterClinicalGrant, canAuthorClinicalRecords } from './clinicalGrantPolicy.ts';

const translate = (error: any): never => {
  if (error instanceof CareError) throw error;
  if ([400, 401, 403, 409, 413].includes(error?.status))
    throw new CareError(error.message, error.status);
  throw error;
};

// Run before command-cache lookup as well as before a new command. Admin has no implicit grant.
export async function receptionContext(db: any, user: any, body: any) {
  try {
    const session = await clinicalReadSession(db, user, body, true);
    if (
      !has(session.permissions, 'screen.attendance') ||
      !has(session.permissions, 'attendance.manage')
    )
      throw new CareError('Seu perfil não permite registrar o comparecimento.', 403);
    const unit = requireUnit(session, String(body.unitId || ''));
    if (body.organizationId && body.organizationId !== unit.organization_id)
      throw new CareError(
        'O comparecimento não pertence à organização da unidade autorizada.',
        403,
      );
    const grants = await clinicalReadGrants(db, user, unit, session.permissions, true);
    if (
      !grants.some(
        (g: any) =>
          canRegisterClinicalGrant(g, session.permissions) ||
          (canAuthorClinicalRecords(g, session.permissions) && g.access_scope === 'unit'),
      )
    )
      throw new CareError(
        'Recepção exige concessão vigente de cadastro ou de autoria na unidade. Auditoria e escopo de equipe não autorizam o balcão de atendimento.',
        403,
      );
    return { unit, access: { ...session, area: 'attendance', policy: areas.attendance, grants } };
  } catch (error) {
    return translate(error);
  }
}

// Validate an existing professional's account; never create accounts, memberships or grants.
export async function validateReceptionResponsible(db: any, unit: any, id: string) {
  if (!id) return;
  try {
    const users = await db.User.filter({ id }, 'id', 2, 0, [
      'id',
      'status',
      'role',
      'organization_id',
      'access_profile_id',
    ]);
    if (users.length !== 1 || users[0].id !== id || users[0].status === 'inactive')
      throw new CareError('Usuário do profissional indisponível para vincular o episódio.', 409);
    const user = users[0];
    const session = await clinicalReadSession(db, user, {});
    const candidateUnit = requireUnit(session, unit.id);
    if (candidateUnit.organization_id !== unit.organization_id)
      throw new CareError('Profissional fora da organização assistencial autorizada.', 403);
    const grants = await clinicalReadGrants(db, user, unit, session.permissions);
    if (!grants.some((g: any) => canAuthorClinicalRecords(g, session.permissions)))
      throw new CareError(
        'O responsável precisa de concessão de autoria clínica vigente nesta unidade.',
        403,
      );
  } catch (error) {
    return translate(error);
  }
}
