import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
const commandId = () =>
  `CONDOC-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export async function uploadSignedContractDocument({ contractId, fileUri, fileName = '' }) {
  const response = await ethraRuntime.functions.invoke('contractDocumentGateway', {
    action: 'upload_signed_contract',
    commandId: commandId(),
    contractId,
    fileUri,
    fileName,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}
