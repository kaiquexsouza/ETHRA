import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

const unwrap = (response) => response?.data || response || {};
const call = async (payload) => {
  try {
    const response = await ethraRuntime.functions.invoke('clinicalGateway', payload);
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Não foi possível concluir a operação clínica.',
    );
  }
};

export const loadClinicalReferenceData = async () => {
  const [units, departments] = await Promise.all([
    ethraData.Unit.filter({ status: 'active' }),
    ethraData.Department.filter({ status: 'active' }),
  ]);
  return { units, departments };
};
export const searchPatients = ({ query = '', unitId = '', organizationId = '' }) =>
  call({ action: 'search_patients', query, unitId, organizationId });
export const getPatient = ({ patientId, visitId = '', purpose = 'Continuidade do cuidado' }) =>
  call({ action: 'get_patient', patientId, visitId, purpose });
export const getClinicalHome = ({ unitId, preview = false, dateFrom = '', dateTo = '' }) =>
  call({
    action: 'clinical_home',
    unitId,
    preview,
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
  });
export const getClinicalPatientSummary = ({
  patientId,
  visitId = '',
  purpose = 'Resumo longitudinal do cuidado',
}) => call({ action: 'patient_summary', patientId, visitId, purpose });
export const getClinicalProfessionalContext = ({ unitId, at = '' }) =>
  call({ action: 'professional_context', unitId, at });
export const createPatient = ({ unitId, patient }) =>
  call({ action: 'create_patient', unitId, patient });
export const updatePatient = ({ patientId, patient }) =>
  call({ action: 'update_patient', patientId, patient });
export const createVisit = ({
  patientId,
  visitType = 'outpatient',
  departmentId = '',
  responsibleUserId = '',
  careTeamUserIds = [],
  reason = '',
  regulationRequestId = '',
}) =>
  call({
    action: 'create_visit',
    patientId,
    visit_type: visitType,
    department_id: departmentId,
    responsible_user_id: responsibleUserId,
    care_team_user_ids: careTeamUserIds,
    reason,
    regulation_request_id: regulationRequestId,
  });
export const listVisits = ({ patientId }) => call({ action: 'list_visits', patientId });
export const listClinicalRecords = ({
  patientId,
  visitId = '',
  purpose = 'Continuidade do cuidado',
}) => call({ action: 'list_records', patientId, visitId, purpose });
/** Certificate signature providers and whether each one is usable in this installation. */
export const listSignatureProviders = () => call({ action: 'signature_providers' });
/** Signs a signed record's payload hash with the author's certificate (provider adapter). */
export const certifyClinicalRecord = ({ patientId, visitId = '', recordId, provider }) =>
  call({ action: 'qualified_sign_record', patientId, visitId, recordId, provider });
/** Recomputes content hash, signature and audit ledger link of the patient's signed records. */
export const verifyClinicalRecordIntegrity = ({
  patientId,
  visitId = '',
  purpose = 'Verificação de integridade',
}) => call({ action: 'verify_record_integrity', patientId, visitId, purpose });
export const exportClinicalRecordPackage = ({
  patientId,
  visitId = '',
  purpose = 'Cópia/exportação do prontuário clínico',
}) => call({ action: 'export_record', patientId, visitId, purpose });
/** FHIR R4 document of one encounter, validated on the server; never transmitted. */
export const exportClinicalFhirDocument = ({
  patientId,
  visitId = '',
  purpose = 'Documento FHIR R4 do atendimento',
}) => call({ action: 'export_fhir', patientId, visitId, purpose });
export const saveClinicalDraft = ({
  patientId,
  visitId,
  draftId = '',
  recordType,
  content,
  amendsRecordId = '',
  professionalEngagementId = '',
  eventOccurredAt = '',
  retroactiveReason = '',
}) =>
  call({
    action: 'save_draft',
    patientId,
    visitId,
    draft_id: draftId,
    record_type: recordType,
    content,
    amends_record_id: amendsRecordId,
    professional_engagement_id: professionalEngagementId,
    ...(eventOccurredAt ? { event_occurred_at: eventOccurredAt } : {}),
    ...(retroactiveReason ? { retroactive_reason: retroactiveReason } : {}),
  });
export const discardClinicalDraft = ({ draftId }) => call({ action: 'discard_draft', draftId });
export const closeClinicalVisit = ({ patientId, visitId, summary, disposition = 'completed' }) =>
  call({ action: 'close_visit', patientId, visitId, summary, disposition });
export const signClinicalRecord = ({
  patientId,
  visitId,
  recordType,
  content,
  amendsRecordId = '',
  fhirResourceType = '',
  fhirResourceId = '',
  professionalEngagementId = '',
  draftId = '',
  eventOccurredAt = '',
  retroactiveReason = '',
}) =>
  call({
    action: 'sign_record',
    patientId,
    visitId,
    draft_id: draftId,
    record_type: recordType,
    content,
    amends_record_id: amendsRecordId,
    fhir_resource_type: fhirResourceType,
    fhir_resource_id: fhirResourceId,
    professional_engagement_id: professionalEngagementId,
    ...(eventOccurredAt ? { event_occurred_at: eventOccurredAt } : {}),
    ...(retroactiveReason ? { retroactive_reason: retroactiveReason } : {}),
  });
export const markClinicalRecordInError = ({ recordId, reason }) =>
  call({ action: 'mark_record_error', recordId, reason });
export const requestBreakGlass = ({ patientId, justification }) =>
  call({ action: 'break_glass', patientId, justification });
