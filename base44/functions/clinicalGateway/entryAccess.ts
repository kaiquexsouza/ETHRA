import { clinicalReadSession, clinicalReadGrants } from './readPolicy.ts';
import { requireUnit, deny } from './unitAccess.ts';

import { canAuthorClinicalGrant, canRegisterClinicalGrant } from './clinicalGrantPolicy.ts';
export const isClinicalEntryAuthor = canAuthorClinicalGrant;
const demographicActions = new Set(['create_patient', 'update_patient', 'create_visit']);

// No implicit administrator grant. Exceptional reading never authorizes a business mutation.
export async function clinicalEntryContext(db: any, user: any, body: any) {
  const demographic = demographicActions.has(body.action);
  const access = await clinicalReadSession(db, user, body, demographic);
  let patient: any = null;
  if (['update_patient', 'create_visit', 'break_glass'].includes(body.action)) {
    const rows = await db.Patient.filter(
      { id: String(body.patientId || ''), unit_id: { $in: access.units.map((u: any) => u.id) } },
      'id',
      2,
      0,
      ['id', 'organization_id', 'unit_id', 'status', 'deceased'],
    );
    if (rows.length !== 1) throw deny('Paciente não localizado no contexto autorizado.', 404);
    patient = rows[0];
  }
  const unit = requireUnit(access, patient?.unit_id || String(body.unitId || ''));
  if (
    (patient && patient.organization_id !== unit.organization_id) ||
    (body.unitId && body.unitId !== unit.id) ||
    (body.organizationId && body.organizationId !== unit.organization_id) ||
    (body.patient?.organization_id && body.patient.organization_id !== unit.organization_id) ||
    (body.patient?.unit_id && body.patient.unit_id !== unit.id)
  )
    throw deny('A operação não pertence à unidade e organização autorizadas.');
  const grants = await clinicalReadGrants(db, user, unit, access.permissions, demographic);
  const registration = (g: any) => canRegisterClinicalGrant(g, access.permissions);
  const author = (g: any) => isClinicalEntryAuthor(g, access.permissions);
  if (demographic) {
    const broad = grants.some(
      (g: any) => registration(g) || (author(g) && g.access_scope === 'unit'),
    );
    if (!broad) {
      if (
        body.action !== 'create_visit' ||
        !grants.some((g: any) => author(g) && g.access_scope === 'care_team')
      )
        throw deny(
          'A ação cadastral exige concessão vigente de cadastro ou de autoria na unidade. Auditoria e leitura operacional não autorizam alteração.',
        );
      const scope = {
        organization_id: unit.organization_id,
        unit_id: unit.id,
        patient_id: patient.id,
      };
      const visits = await db.ClinicalVisit.filter(
        {
          ...scope,
          $or: [{ responsible_user_id: user.id }, { care_team_user_ids: { $all: [user.id] } }],
        },
        'id',
        1,
        0,
        [
          'id',
          'organization_id',
          'unit_id',
          'patient_id',
          'responsible_user_id',
          'care_team_user_ids',
        ],
      );
      if (
        !visits.some(
          (v: any) =>
            v.organization_id === unit.organization_id &&
            v.unit_id === unit.id &&
            v.patient_id === patient.id &&
            (v.responsible_user_id === user.id || (v.care_team_user_ids || []).includes(user.id)),
        )
      )
        throw deny(
          'Abrir outro atendimento exige vínculo assistencial prévio com este paciente. O acesso excepcional de leitura não substitui esse vínculo.',
        );
    }
  }
  return { access, unit, patient, grants };
}

// Organization-wide uniqueness checks must never disclose the owner in another unit.
export async function assertPatientIdentifierAvailable(
  db: any,
  organizationId: string,
  field: string,
  value: string,
  currentId = '',
) {
  if (!value) return;
  const rows = await db.Patient.filter(
    { organization_id: organizationId, [field]: value },
    'id',
    2,
    0,
    ['id'],
  );
  if (rows.some((row: any) => row.id !== currentId))
    throw deny(
      'Já existe cadastro com este identificador na organização. Solicite a conciliação cadastral à equipe autorizada.',
      409,
    );
}

// Readable reference (e.g. ATD-2026-3F9A1C07B2): 40 random bits, unique without a shared counter.
export const clinicalReference = (prefix: string) =>
  `${prefix}-${new Date().getUTCFullYear()}-${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
