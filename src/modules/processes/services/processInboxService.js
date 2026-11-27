import { ethraRuntime } from '@/platform/runtime';

async function invoke(payload) {
  try {
    const response = await ethraRuntime.functions.invoke('processInboxGateway', payload);
    const data = response?.data ?? response;
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    const status = error?.response?.status || error?.status;
    const message =
      status === 429
        ? 'A caixa de entrada está temporariamente ocupada. A atualização será tentada novamente.'
        : error?.response?.data?.error ||
          error?.data?.error ||
          error?.message ||
          'Não foi possível atualizar a caixa de entrada.';
    throw Object.assign(new Error(message), { status });
  }
}

export function loadSectorInbox({ unitId = '', previewPermissions = undefined } = {}) {
  return invoke({
    action: 'workspace',
    unitId,
    ...(previewPermissions ? { previewPermissions } : {}),
  });
}

export function acknowledgeSectorArrival({
  processId,
  sectorKey,
  deliveryKey,
  unitId,
  previewPermissions = undefined,
}) {
  return invoke({
    action: 'acknowledge',
    processId,
    sectorKey,
    deliveryKey,
    unitId,
    ...(previewPermissions ? { previewPermissions } : {}),
  });
}
