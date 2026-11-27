import { requireUnit, readAll, deny } from './unitAccess.ts';
import { clinicalReadSession, clinicalReadGrants, canReadClinicalNarrative } from './readPolicy.ts';

export const CLINICAL_HISTORY_LIMIT = 5000;
const visitIndexFields = [
  'id',
  'organization_id',
  'unit_id',
  'patient_id',
  'responsible_user_id',
  'care_team_user_ids',
  'status',
  'started_at',
];
const sameScope = (row: any, scope: any) =>
  Object.entries(scope).every(([key, value]) => row?.[key] === value);
const onTeam = (visit: any, user: any) =>
  visit.responsible_user_id === user.id || (visit.care_team_user_ids || []).includes(user.id);

// Resolve access before reading narrative. Administrative roles never synthesize clinical grants.
export async function clinicalRecordReadContext(
  db: any,
  user: any,
  body: any,
  demographic = false,
) {
  const access = await clinicalReadSession(db, user, body, demographic);
  const patients = await db.Patient.filter({ id: String(body.patientId || '') }, 'id', 2);
  if (patients.length !== 1) throw deny('Paciente não localizado de forma unívoca.', 404);
  const patient = patients[0];
  const unit = requireUnit(access, patient.unit_id);
  if (unit.organization_id !== patient.organization_id || (body.unitId && body.unitId !== unit.id))
    throw deny('O prontuário não pertence à unidade e organização autorizadas nesta consulta.');
  const scope = { organization_id: unit.organization_id, unit_id: unit.id, patient_id: patient.id };
  const now = Date.now();
  const grants = await clinicalReadGrants(db, user, unit, access.permissions, demographic);
  // Index contains relationship metadata only; unrelated visit reasons are not loaded.
  const index = await readAll(
    db.ClinicalVisit,
    scope,
    '-started_at',
    visitIndexFields,
    CLINICAL_HISTORY_LIMIT,
  );
  if (index.some((v: any) => !sameScope(v, scope)))
    throw deny('Índice de episódios com contexto inconsistente.', 409);
  const requestedId = String(body.visitId || '');
  if (requestedId && !index.some((v: any) => v.id === requestedId))
    throw deny('Atendimento fora do contexto autorizado.');
  const broad =
    grants.find(
      (g: any) =>
        canReadClinicalNarrative(g, access.permissions) &&
        ['unit', 'audit'].includes(g.access_scope),
    ) || grants.find((g: any) => g.access_scope !== 'care_team');
  const restricted = Boolean(broad && !canReadClinicalNarrative(broad, access.permissions));
  const operationalFields = [
    'id',
    'organization_id',
    'unit_id',
    'patient_id',
    'visit_number',
    'visit_type',
    'status',
    'started_at',
    'ended_at',
    'department_id',
    'regulation_request_id',
    'professional_engagement_id',
    'health_professional_id',
    'responsible_user_id',
    'care_team_user_ids',
  ];
  let allowed = broad ? index : index.filter((v: any) => onTeam(v, user));
  let breakGlassId = '';
  if (
    !broad &&
    (!allowed.length || (requestedId && !allowed.some((v: any) => v.id === requestedId)))
  ) {
    // Existing, explicitly requested exceptional access only. This path never creates/renews it.
    const exceptions = await db.BreakGlassAccess.filter(
      { ...scope, user_id: user.id, status: 'active' },
      'id',
      101,
    );
    if (exceptions.length > 100)
      throw deny('Acessos excepcionais precisam de revisão administrativa.');
    const exception = exceptions.find(
      (x: any) =>
        sameScope(x, scope) &&
        x.user_id === user.id &&
        x.status === 'active' &&
        ['pending', 'validated'].includes(x.review_status) &&
        Date.parse(x.requested_at) <= now &&
        Date.parse(x.expires_at) > now,
    );
    if (!exception)
      throw deny('Sem relação assistencial ou acesso excepcional válido para este episódio.');
    allowed = index;
    breakGlassId = exception.id;
  }
  const ids = allowed.map((v: any) => v.id);
  const visits = ids.length
    ? await readAll(
        db.ClinicalVisit,
        { ...scope, id: { $in: ids } },
        '-started_at',
        restricted || body.action === 'get_patient' ? operationalFields : undefined,
        CLINICAL_HISTORY_LIMIT,
      )
    : [];
  const allowedIds = new Set(ids);
  if (
    visits.length !== ids.length ||
    visits.some(
      (v: any) =>
        !sameScope(v, scope) ||
        !allowedIds.has(v.id) ||
        (!broad && !breakGlassId && !onTeam(v, user)),
    )
  )
    throw deny('Episódios com contexto inconsistente.', 409);
  const historyScope = breakGlassId
    ? 'exceptional_patient_history'
    : broad?.access_scope === 'audit'
      ? 'audit_history'
      : broad
        ? 'authorized_unit_history'
        : 'care_team_history';
  const purposes: Record<string, string> = {
    patient_summary: 'Resumo longitudinal do cuidado',
    list_records: 'Continuidade do cuidado',
    export_record: 'Cópia estruturada do recorte clínico autorizado',
    get_patient: 'Consulta cadastral autorizada do paciente',
    list_visits: 'Consulta autorizada dos atendimentos',
  };
  return {
    patient,
    restricted,
    userId: user.id,
    unit,
    scope,
    visits,
    allowedIds,
    requestedId,
    breakGlassId,
    historyScope,
    purpose:
      broad?.access_scope === 'audit'
        ? 'Auditoria clínica autorizada'
        : purposes[body.action] || 'Consulta clínica autorizada',
  };
}

export async function readAuthorizedClinicalRecords(db: any, context: any, action: string) {
  const visitIds =
    action === 'list_records' && context.requestedId
      ? [context.requestedId]
      : [...context.allowedIds];
  if (!visitIds.length) return [];
  const query = { ...context.scope, visit_id: { $in: visitIds } };
  const records = await readAll(
    db.ClinicalRecord,
    {
      ...query,
      status: {
        $in:
          action === 'patient_summary'
            ? ['signed', 'amended']
            : ['signed', 'amended', 'entered_in_error'],
      },
    },
    '-signed_at',
    undefined,
    CLINICAL_HISTORY_LIMIT,
  );
  if (action === 'list_records') {
    const drafts = await readAll(
      db.ClinicalRecord,
      { ...query, status: 'draft', author_user_id: context.userId },
      '-draft_saved_at',
      undefined,
      CLINICAL_HISTORY_LIMIT - records.length,
    );
    records.push(...drafts);
  }
  if (records.some((r: any) => !sameScope(r, context.scope) || !context.allowedIds.has(r.visit_id)))
    throw deny('Registros com contexto assistencial inconsistente.', 409);
  return records;
}

const signatureFields = [
  'id',
  'organization_id',
  'unit_id',
  'entity_id',
  'action_type',
  'action_label',
  'user_id',
  'user_name',
  'signed_at',
  'signature_method',
  'assurance_level',
  'signature_standard',
  'certificate_subject',
  'certificate_issuer',
  'certificate_serial',
  'certificate_chain_status',
  'revocation_status',
  'timestamp_status',
  'validation_status',
  'paperless_eligible',
  'payload_hash',
];
export async function readAuthorizedClinicalSignatures(db: any, context: any, records: any[]) {
  if (!records.length) return [];
  return readAll(
    db.ActionSignature,
    {
      organization_id: context.unit.organization_id,
      unit_id: context.unit.id,
      entity_type: 'clinical',
      entity_id: { $in: records.map((r: any) => r.id) },
    },
    'signed_at',
    signatureFields,
    CLINICAL_HISTORY_LIMIT,
  );
}
