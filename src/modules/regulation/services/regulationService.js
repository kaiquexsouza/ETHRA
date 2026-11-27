import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
const unwrap = (response) => response?.data || response || {};
const call = async (payload) => {
  try {
    const response = await ethraRuntime.functions.invoke('regulationGateway', payload);
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Não foi possível concluir a operação de Regulação.',
    );
  }
};
export const loadRegulationUnits = () => ethraData.Unit.filter({ status: 'active' });
export const listRegulationRequests = ({
  organizationId = '',
  unitId = '',
  status = '',
  patientId = '',
}) => call({ action: 'list', organizationId, unitId, status, patientId });
export const loadRegulationWorkspace = ({ unitId }) => call({ action: 'workspace', unitId });
export const createRegulationRequest = ({
  patientId,
  requestType = 'consultation',
  specialty = '',
  procedureCode = '',
  priority = 'elective',
  clinicalSummary = '',
  destinationUnitId = '',
  notes = '',
}) =>
  call({
    action: 'create',
    patientId,
    request_type: requestType,
    specialty,
    procedure_code: procedureCode,
    priority,
    clinical_summary: clinicalSummary,
    destination_unit_id: destinationUnitId,
    notes,
  });
export const transitionRegulationRequest = ({
  requestId,
  status,
  authorizationNumber = '',
  scheduledAt = '',
  attendedAt = '',
  returnReason = '',
  miraStatus = '',
  riraReference = '',
  externalSystem = '',
  externalId = '',
  note = '',
}) =>
  call({
    action: 'transition',
    requestId,
    status,
    authorization_number: authorizationNumber,
    scheduled_at: scheduledAt,
    attended_at: attendedAt,
    return_reason: returnReason,
    mira_status: miraStatus,
    rira_reference: riraReference,
    external_system: externalSystem,
    external_id: externalId,
    note,
  });
