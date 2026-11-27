import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
const commandId = (prefix = 'CON') =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export async function registerContractAddendum({
  contractId,
  addendumNumber,
  addendumType = 'term',
  signatureDate,
  effectiveFrom = '',
  newEndDate = '',
  valueChange = 0,
  newContractValue = '',
  subjectChange = '',
  justification = '',
  fileUri,
  fileName = '',
  notes = '',
}) {
  const response = await ethraRuntime.functions.invoke('contractLifecycleGateway', {
    action: 'register_addendum',
    commandId: commandId('CONADD'),
    contractId,
    addendumNumber,
    addendumType,
    signatureDate,
    effectiveFrom,
    newEndDate,
    valueChange: Number(valueChange || 0),
    newContractValue,
    subjectChange,
    justification,
    fileUri,
    fileName,
    notes,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function updateContractRecord({ contractId, patch }) {
  const response = await ethraRuntime.functions.invoke('contractLifecycleGateway', {
    action: 'update_contract',
    commandId: commandId('CONEDIT'),
    contractId,
    patch,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function terminateContract({
  contractId,
  terminationDate,
  reason,
  fileUri,
  fileName,
}) {
  const response = await ethraRuntime.functions.invoke('contractLifecycleGateway', {
    action: 'terminate_contract',
    commandId: commandId('CONTERM'),
    contractId,
    terminationDate,
    reason,
    fileUri,
    fileName,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}
