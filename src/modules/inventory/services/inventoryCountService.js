import { ethraRuntime } from '@/platform/runtime';

const makeCommandId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
const unwrap = (response) => response?.data || response || {};
const call = async (payload) => {
  const response = await ethraRuntime.functions.invoke('inventoryCountGateway', payload);
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
};

export const openInventoryCountSecure = ({ unitId, locationId, notes = '' }) =>
  call({
    action: 'open',
    commandId: makeCommandId('INV-CNT-OPEN'),
    unitId,
    locationId,
    notes,
  }).then((r) => r.count);
export const postInventoryCountSecure = ({ countId, items }) =>
  call({ action: 'post', commandId: makeCommandId('INV-CNT-POST'), countId, items }).then(
    (r) => r.count,
  );
