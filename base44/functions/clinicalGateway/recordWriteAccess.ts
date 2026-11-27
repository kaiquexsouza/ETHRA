import { canAuthorClinicalRecords } from './clinicalGrantPolicy.ts';
import { sessionAccess, has, requireUnit } from './unitAccess.ts';

const deny = (message: string, status = 403) => Object.assign(new Error(message), { status });
const sameContext = (row: any, patient: any, visit: any) =>
  row?.organization_id === patient.organization_id &&
  row?.unit_id === patient.unit_id &&
  row?.patient_id === patient.id &&
  row?.visit_id === visit.id;

// Administrative authority and break-glass never confer authority to author clinical records.
export async function clinicalRecordWriteGrants(
  db: any,
  user: any,
  patient: any,
  visit: any,
  preview = false,
) {
  if (
    preview ||
    !user?.id ||
    user.status === 'inactive' ||
    !patient?.id ||
    visit?.organization_id !== patient.organization_id ||
    visit?.unit_id !== patient.unit_id ||
    visit?.patient_id !== patient.id
  )
    throw deny('O contexto atual não permite registrar atos assistenciais.');
  const access = await sessionAccess(db, user);
  if (!has(access.permissions, 'screen.clinical'))
    throw deny('O perfil ativo não possui acesso ao prontuário.');
  const unit = requireUnit(access, patient.unit_id);
  if (unit.organization_id !== patient.organization_id)
    throw deny('A unidade assistencial não pertence à organização autorizada.');
  const rows = await db.ClinicalAccessGrant.filter(
    {
      user_id: user.id,
      organization_id: patient.organization_id,
      unit_id: patient.unit_id,
      status: 'active',
    },
    'id',
    101,
  );
  if (rows.length > 100)
    throw deny('As concessões clínicas precisam de revisão administrativa antes de registrar.');
  const now = Date.now();
  const grants = rows.filter(
    (g: any) =>
      g.user_id === user.id &&
      g.organization_id === patient.organization_id &&
      g.unit_id === patient.unit_id &&
      g.status === 'active' &&
      canAuthorClinicalRecords(g, access.permissions) &&
      (!g.starts_at || Date.parse(g.starts_at) <= now) &&
      (!g.ends_at || Date.parse(g.ends_at) >= now) &&
      (g.access_scope === 'unit' ||
        (g.access_scope === 'care_team' &&
          (visit.responsible_user_id === user.id ||
            (visit.care_team_user_ids || []).includes(user.id)))),
  );
  if (!grants.length)
    throw deny(
      'Esta ação exige uma concessão clínica vigente nesta unidade e vínculo com a equipe quando exigido. O acesso administrativo não substitui essa concessão.',
    );
  return grants;
}

export async function clinicalRecordWriteType(
  db: any,
  grants: any[],
  patient: any,
  visit: any,
  recordType: string,
  draft: any,
  amendsId = '',
) {
  if (draft && !sameContext(draft, patient, visit))
    throw deny('O registro não pertence ao contexto assistencial autorizado.');
  const types = [recordType, draft?.record_type].filter(Boolean);
  const ancestors = new Map<string, any>();
  // Follow original types through addenda. Bound reads and reject cyclic/ambiguous lineage.
  for (const root of new Set([amendsId, String(draft?.amends_record_id || '')].filter(Boolean))) {
    let cursor = root;
    const path = new Set<string>();
    while (cursor) {
      if (path.has(cursor))
        throw deny('A cadeia de adendos contém um ciclo e precisa de revisão.', 409);
      path.add(cursor);
      let original = ancestors.get(cursor);
      if (!original) {
        if (ancestors.size >= 8)
          throw deny(
            'A cadeia de adendos excede o limite de conferência automática e precisa de revisão.',
            409,
          );
        const originals = await db.ClinicalRecord.filter(
          {
            id: cursor,
            organization_id: patient.organization_id,
            unit_id: patient.unit_id,
            patient_id: patient.id,
            visit_id: visit.id,
          },
          'id',
          2,
        );
        original = originals.length === 1 ? originals[0] : null;
        if (
          !original ||
          !sameContext(original, patient, visit) ||
          !['signed', 'amended'].includes(original.status)
        )
          throw deny(
            'O adendo exige um registro assinado do mesmo paciente, atendimento e unidade.',
            409,
          );
        ancestors.set(cursor, original);
        types.push(original.record_type);
      }
      cursor = String(original.amends_record_id || '');
    }
  }
  const nursing = types.some((type: string) => String(type || '').startsWith('nursing_'));
  const triage = types.includes('triage');
  const grant = grants.find(
    (g: any) =>
      (!nursing || g.clinical_role === 'nurse') &&
      (!triage || ['physician', 'nurse'].includes(g.clinical_role)),
  );
  if (!grant)
    throw deny(
      nursing
        ? 'Registro de Enfermagem exige concessão clínica de Enfermagem vigente, inclusive para rascunhos e adendos. Solicite a revisão do vínculo à administração clínica.'
        : 'Triagem exige concessão clínica vigente de médico ou de Enfermagem.',
    );
  return grant;
}
