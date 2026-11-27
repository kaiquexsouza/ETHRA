import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
const commandId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

async function invoke(action, payload = {}) {
  const response = await ethraRuntime.functions.invoke('inventoryRequestGateway', {
    action,
    ...payload,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function createInventoryRequestSecure(payload) {
  return invoke('create', { ...payload, commandId: commandId('INVREQ-CREATE') });
}

export async function approveInventoryRequestSecure({ requestId, items }) {
  return invoke('approve', { requestId, items, commandId: commandId('INVREQ-APPROVE') });
}

export async function finalizeInventoryRequestDeliverySecure({ requestId }) {
  return invoke('finalize_delivery', { requestId, commandId: commandId('INVREQ-DELIVER') });
}
