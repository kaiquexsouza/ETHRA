import { ethraRuntime } from '@/platform/runtime';

const call = async (payload) => {
  try {
    const response = await ethraRuntime.functions.invoke('billingGateway', payload);
    const data = response?.data || response || {};
    if (data.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error.message ||
        'Não foi possível concluir a operação de faturamento.',
    );
  }
};
export const loadBillingWorkspace = ({ unitId, organizationId = '' }) =>
  call({ action: 'workspace', unitId, organizationId });
export const loadBillingUnits = async () => (await call({ action: 'list_units' })).units || [];
export const listProcedureCatalogForCompetence = async ({
  organizationId,
  unitId,
  competence,
  instrument = 'BPA_I',
  codingSystem = 'SIGTAP',
}) =>
  (
    await call({
      action: 'list_catalogue',
      organizationId,
      unitId,
      referenceCompetence: competence,
      instrument,
      codingSystem,
    })
  ).procedures || [];
export const listBillingEvents = ({
  organizationId = '',
  unitId = '',
  competence = '',
  status = '',
}) => call({ action: 'list_events', organizationId, unitId, competence, status });
export const listContractRatesForEngagement = ({
  organizationId,
  unitId,
  professionalEngagementId,
  performedAt,
  procedureCode = '',
}) =>
  call({
    action: 'list_contract_rates',
    organizationId,
    unitId,
    professionalEngagementId,
    performedAt,
    procedureCode,
  });
export const captureBillingEvent = (payload) => call({ ...payload, action: 'capture' });
export const listClinicalBillingCandidates = ({ organizationId, unitId }) =>
  call({ action: 'clinical_candidates', organizationId, unitId });
export const captureClinicalBillingCandidate = ({
  organizationId,
  unitId,
  clinicalRecordId,
  competence,
  referenceCompetence = competence,
  billingType,
  payerType,
}) =>
  call({
    action: 'capture_clinical_candidate',
    organizationId,
    unitId,
    clinicalRecordId,
    competence,
    referenceCompetence,
    billingType,
    payerType,
  });
export const validateBillingEvent = ({ eventId, patch = {} }) =>
  call({ action: 'validate', eventId, patch });
export const createBillingBatch = ({
  organizationId,
  unitId,
  competence,
  payerType,
  billingType,
  notes = '',
  requestKey = crypto.randomUUID(),
}) =>
  call({
    action: 'create_batch',
    organizationId,
    unitId,
    competence,
    payer_type: payerType,
    billing_type: billingType,
    notes,
    request_key: requestKey,
  });
export const listBillingBatches = ({ organizationId = '', unitId = '', competence = '' }) =>
  call({ action: 'list_batches', organizationId, unitId, competence });
export const updateBillingBatchStatus = ({ batchId, status }) =>
  call({ action: 'batch_status', batchId, status });
export const forwardContractCompetenceToFinance = ({ organizationId, unitId, competence }) =>
  call({
    action: 'forward_contract_competence',
    organizationId,
    unitId,
    competence,
  });

export const loadContractBillingWorkspace = ({ organizationId, unitId, competence }) =>
  call({
    action: 'contract_entry_workspace',
    organizationId,
    unitId,
    competence,
  });

export const createContractBillingEntry = ({
  organizationId,
  unitId,
  competence,
  contractId,
  serviceRateId,
  quantity,
  performedOn,
  professionalEngagementId = '',
  notes = '',
}) =>
  call({
    action: 'create_contract_entry',
    organizationId,
    unitId,
    competence,
    contractId,
    serviceRateId,
    quantity: Number(quantity),
    performedOn,
    professionalEngagementId,
    notes,
  });

export const cancelContractBillingEntry = ({ organizationId, unitId, entryId, reason = '' }) =>
  call({
    action: 'cancel_contract_entry',
    organizationId,
    unitId,
    entryId,
    reason,
  });
export const resumeBillingBatch = (batchId) => call({ action: 'resume_batch', batchId });
export const checkBillingPreparation = ({ organizationId, unitId, competence, workflow }) =>
  call({ action: 'preflight', organizationId, unitId, competence, workflow });

export function downloadPreparationSummary(summary) {
  if (!summary || summary.purpose !== 'CONFERENCIA_INTERNA_NAO_TRANSMITIR')
    throw new Error('Resumo de conferência inválido.');
  const blob = new Blob([JSON.stringify(summary, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ETHRA-CONFERENCIA-INTERNA-${summary.workflow}-${summary.presentation_competence}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Generates the BPA-I text file (DATASUS layout) for a checked internal batch, or the
// list of pending data. It never transmits anything.
export const exportBpaFile = ({ batchId, destinationName, destinationType, ine = '' }) =>
  call({ action: 'export_bpa_file', batchId, destinationName, destinationType, ine });
