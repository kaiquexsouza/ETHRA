import { ethraRuntime } from '@/platform/runtime';
const pendingCommands = new Map();
const reads = new Set(['list_units', 'workspace', 'search_patients', 'history']);
export async function careOperation(action, payload = {}) {
  const key = JSON.stringify({ action, payload });
  const body = /** @type {any} */ ({ ...payload, action });
  if (!reads.has(action)) {
    if (!pendingCommands.has(key)) pendingCommands.set(key, crypto.randomUUID());
    body.commandId = payload.commandId || pendingCommands.get(key);
  }
  try {
    const response = await ethraRuntime.functions.invoke('careOperationsGateway', body);
    const data = response?.data ?? response;
    if (data?.error) throw new Error(data.error);
    pendingCommands.delete(key);
    if (!reads.has(action) && typeof window !== 'undefined')
      window.dispatchEvent(new Event('ethra:care-changed'));
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Operação indisponível. Confira o estado antes de repetir.',
    );
  }
}
export const loadCareUnits = async (area = 'scheduling') =>
  (await careOperation('list_units', { area })).units || [];
export const loadCareWorkspace = (payload) => careOperation('workspace', payload);
export const searchCarePatients = (payload) => careOperation('search_patients', payload);
export const createCareAppointment = (payload) =>
  careOperation('create_appointment', { area: 'scheduling', ...payload });
export const setCareAppointmentStatus = (payload) =>
  careOperation('set_appointment_status', { area: 'scheduling', ...payload });
export const checkInCareAppointment = (payload) =>
  careOperation('check_in', { area: 'attendance', ...payload });
export const createCareAuthorization = (payload) =>
  careOperation('create_authorization', { area: 'guides', ...payload });
export const setCareAuthorizationStatus = (payload) =>
  careOperation('set_authorization_status', { area: 'guides', ...payload });
export const createBedResource = (payload) =>
  careOperation('create_bed', { area: 'beds', ...payload });
export const occupyBedResource = (payload) =>
  careOperation('occupy_bed', { area: 'beds', ...payload });
export const releaseBedResource = (payload) =>
  careOperation('release_bed', { area: 'beds', ...payload });
export const createSurgicalCase = (payload) =>
  careOperation('create_surgical_case', { area: 'surgery', ...payload });
export const setSurgicalCaseStatus = (payload) =>
  careOperation('set_surgical_status', { area: 'surgery', ...payload });
