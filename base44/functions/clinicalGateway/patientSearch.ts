import { literalSearch } from './patientSearchPattern.ts';
import { requireUnit, readAll, deny } from './unitAccess.ts';
import { clinicalReadSession, clinicalReadGrants } from './readPolicy.ts';

const fields = [
  'id',
  'organization_id',
  'unit_id',
  'medical_record_number',
  'full_name',
  'social_name',
  'birth_date',
  'sex',
  'cpf',
  'cns',
  'status',
];
export async function searchClinicalPatients(db: any, user: any, body: any) {
  const access = await clinicalReadSession(db, user, body, true);
  const unit = requireUnit(access, String(body.unitId || ''));
  if (body.organizationId && body.organizationId !== unit.organization_id)
    throw deny('A organização informada não corresponde à unidade autorizada.');
  const grants = await clinicalReadGrants(db, user, unit, access.permissions, true);
  const queryText = String(body.query || '').trim();
  if (queryText.length > 128) throw deny('Use até 128 caracteres para localizar o paciente.', 400);
  const query: any = { organization_id: unit.organization_id, unit_id: unit.id, status: 'active' };
  if (!grants.some((g: any) => g.access_scope !== 'care_team')) {
    const visits = await readAll(
      db.ClinicalVisit,
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
        $or: [{ responsible_user_id: user.id }, { care_team_user_ids: { $all: [user.id] } }],
      },
      'id',
      [
        'id',
        'organization_id',
        'unit_id',
        'patient_id',
        'responsible_user_id',
        'care_team_user_ids',
      ],
      5000,
    );
    const ids = [
      ...new Set(
        visits
          .filter(
            (v: any) =>
              v.organization_id === unit.organization_id &&
              v.unit_id === unit.id &&
              (v.responsible_user_id === user.id || (v.care_team_user_ids || []).includes(user.id)),
          )
          .map((v: any) => v.patient_id),
      ),
    ];
    query.id = { $in: ids };
  }
  if (queryText) {
    const pattern = literalSearch(queryText);
    query.$or = ['full_name', 'social_name', 'medical_record_number', 'cpf', 'cns'].map((key) => ({
      [key]: { $regex: pattern },
    }));
  }
  const rows =
    query.id?.$in.length === 0 ? [] : await db.Patient.filter(query, 'full_name', 51, 0, fields);
  if (
    !Array.isArray(rows) ||
    rows.some(
      (p: any) =>
        p.organization_id !== unit.organization_id ||
        p.unit_id !== unit.id ||
        p.status !== 'active',
    )
  )
    throw deny('Resultado cadastral fora do contexto solicitado.', 409);
  const patients = rows
    .slice(0, 50)
    .map((row: any) =>
      Object.fromEntries(fields.filter((key) => key in row).map((key) => [key, row[key]])),
    );
  // One bounded metadata event, using the existing operational read-audit model.
  await db.CareOperationEvent.create({
    organization_id: unit.organization_id,
    unit_id: unit.id,
    entity_type: 'care_workspace',
    entity_id: unit.id,
    action: 'clinical_patient_search',
    actor_user_id: user.id,
    actor_name: user.full_name || user.email || '',
    occurred_at: new Date().toISOString(),
    references: { area: 'clinical_patient_directory', patient_ids: patients.map((p: any) => p.id) },
  });
  return {
    patients,
    has_more: rows.length > 50,
    complete: rows.length <= 50,
    message:
      rows.length > 50
        ? 'Há mais pacientes. Refine a busca com nome completo, CPF, CNS ou número do prontuário.'
        : '',
  };
}
