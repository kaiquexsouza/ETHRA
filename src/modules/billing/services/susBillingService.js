import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
const call = async (payload) => {
  let response;
  try {
    response = await ethraRuntime.functions.invoke('susBillingGateway', payload);
  } catch (e) {
    throw new Error(
      e?.response?.data?.error || e?.data?.error || e.message || 'Falha na referência SUS.',
    );
  }
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
};

export const loadSusBillingCockpit = ({ organizationId = '', unitId = '', competence = '' }) =>
  call({ action: 'cockpit', organizationId, unitId, competence });
export const syncBillingReferenceData = ({
  organizationId = '',
  unitId = '',
  competence = '',
  referenceType,
}) => call({ action: 'sync_reference_data', organizationId, unitId, competence, referenceType });
export const runSusPreAudit = ({ organizationId = '', unitId = '', competence = '' }) =>
  call({ action: 'preaudit', organizationId, unitId, competence });
export const resolveSusIssue = ({ issueId, resolutionNote = '' }) =>
  call({ action: 'resolve_issue', issueId, resolutionNote });
export const prepareSusTransmission = ({ batchId, destinationSystemId, transmissionType }) =>
  call({ action: 'prepare_transmission', batchId, destinationSystemId, transmissionType });
export const updateSusTransmission = ({
  transmissionId,
  status,
  externalProtocol = '',
  responseSummary = '',
}) =>
  call({
    action: 'update_transmission',
    transmissionId,
    status,
    externalProtocol,
    responseSummary,
  });
export const registerBillingImport = ({
  organizationId = '',
  unitId = '',
  sourceSystemId,
  profileId = '',
  competence = '',
  importType,
  fileName = '',
  fileUri = '',
  fileFormat = 'other',
  parserStatus = 'not_analyzed',
  detectedColumns = [],
  previewRows = [],
  fieldMapping = {},
}) =>
  call({
    action: 'register_import',
    organizationId,
    unitId,
    sourceSystemId,
    profileId,
    competence,
    importType,
    fileName,
    fileUri,
    fileFormat,
    parserStatus,
    detectedColumns,
    previewRows,
    fieldMapping,
  });
export const saveBillingImportProfile = ({
  organizationId = '',
  sourceSystemId,
  profileId = '',
  name,
  importType,
  fileFormat,
  delimiter = '',
  encoding = 'UTF-8',
  hasHeader = true,
  fieldMapping = {},
  requiredFields = [],
  notes = '',
}) =>
  call({
    action: 'save_import_profile',
    organizationId,
    sourceSystemId,
    profileId,
    name,
    importType,
    fileFormat,
    delimiter,
    encoding,
    hasHeader,
    fieldMapping,
    requiredFields,
    notes,
  });
export const createBillingSourceSystem = ({
  organizationId = '',
  unitId = '',
  name,
  code,
  authority_level,
  authority_name,
  system_role,
  integration_mode,
  supported_flows = [],
  external_url = '',
  documentation_url = '',
  status = 'mapping',
  notes = '',
}) =>
  call({
    action: 'create_source_system',
    organizationId,
    unitId,
    name,
    code,
    authority_level,
    authority_name,
    system_role,
    integration_mode,
    supported_flows,
    external_url,
    documentation_url,
    status,
    notes,
  });
export const updateBillingSourceSystem = ({ sourceSystemId, patch }) =>
  call({ action: 'update_source_system', sourceSystemId, patch });
export const validateBillingImportRows = ({ jobId, rows = [], mapping = {} }) =>
  call({ action: 'validate_import_rows', jobId, rows, mapping });
export const commitBillingImportRows = ({ jobId, rows = [], mapping = {} }) =>
  call({ action: 'commit_import_rows', jobId, rows, mapping });
export const evaluateBillingCompetence = ({ organizationId = '', unitId = '', competence }) =>
  call({ action: 'evaluate_competence', organizationId, unitId, competence });
export const closeBillingCompetence = ({
  organizationId = '',
  unitId = '',
  competence,
  note = '',
}) => call({ action: 'close_competence', organizationId, unitId, competence, note });
export const reopenBillingCompetence = ({ organizationId = '', unitId = '', competence, reason }) =>
  call({ action: 'reopen_competence', organizationId, unitId, competence, reason });

export const diagnoseSigtapCatalogue = ({ organizationId, competence }) =>
  call({ action: 'diagnose_reference', organizationId, competence });
