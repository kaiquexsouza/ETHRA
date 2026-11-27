import { ethraRuntime } from '@/platform/runtime';
const commands = new Map();
const reads = new Set(['list_units', 'workspace', 'history']);
export async function assetOperation(action, payload = {}) {
  const key = JSON.stringify({ action, payload });
  const body = /** @type {any} */ ({ ...payload, action });
  if (!reads.has(action)) {
    if (!commands.has(key)) commands.set(key, crypto.randomUUID());
    body.commandId = payload.commandId || commands.get(key);
  }
  try {
    const response = await ethraRuntime.functions.invoke('assetMaintenanceGateway', body);
    const data = response?.data ?? response;
    if (data?.error) throw new Error(data.error);
    commands.delete(key);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Operação de patrimônio/manutenção indisponível.',
    );
  }
}
export const loadAssetUnits = async (area = 'assets') =>
  (await assetOperation('list_units', { area })).units || [];
export const loadAssetMaintenanceWorkspace = (payload) => assetOperation('workspace', payload);
export const createHospitalAsset = (payload) =>
  assetOperation('create_asset', { area: 'assets', ...payload });
export const createMaintenanceOrder = (payload) =>
  assetOperation('create_order', { area: 'maintenance', ...payload });
export const setMaintenanceOrderStatus = (payload) =>
  assetOperation('set_order_status', { area: 'maintenance', ...payload });
