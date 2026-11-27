import { ethraRuntime } from '@/platform/runtime';

export const SESSION_REPLACED_CODES = new Set([
  'ETHRA_SESSION_REPLACED',
  'ETHRA_SESSION_INACTIVE',
  'ETHRA_SESSION_REQUIRED',
]);

function normalizeGatewayError(error, fallback = 'Não foi possível validar a sessão.') {
  const payload = error?.response?.data || error?.data || {};
  const message = payload?.error || payload?.message || error?.message || fallback;
  const code =
    payload?.code || error?.code || String(message).match(/(ETHRA_SESSION_[A-Z_]+)/)?.[1] || '';
  return Object.assign(new Error(String(message).replace(/^ETHRA_SESSION_[A-Z_]+:\s*/i, '')), {
    code,
    status: Number(error?.response?.status || error?.status || 0),
    cause: error,
  });
}

async function invokeSession(action) {
  try {
    const response = await ethraRuntime.functions.invoke('sessionGateway', { action });
    const data = response?.data ?? response;
    if (data?.error) {
      throw Object.assign(new Error(data.error), {
        code: data.code || '',
        status: Number(response?.status || 0),
      });
    }
    return data || {};
  } catch (error) {
    throw normalizeGatewayError(error);
  }
}

export function isSessionInvalidationError(error) {
  return SESSION_REPLACED_CODES.has(String(error?.code || ''));
}

export function isFreshLoginRequiredError(error) {
  return String(error?.code || '') === 'ETHRA_SESSION_FRESH_LOGIN_REQUIRED';
}

export async function claimSingleSession() {
  return invokeSession('claim');
}

export async function bootstrapSingleSession() {
  return invokeSession('bootstrap');
}

export async function validateSingleSession() {
  return invokeSession('validate');
}

export async function revokeSingleSession() {
  return invokeSession('revoke');
}
