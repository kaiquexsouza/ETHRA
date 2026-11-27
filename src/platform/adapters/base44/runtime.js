import { createClient } from '@base44/sdk';
import { base44Params } from './params';
import { clearRetiredUnitSelection, operationalEntities } from '../../policies/operationalScope.js';

const { appId, token, functionsVersion, appBaseUrl } = base44Params;

const client = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  appBaseUrl,
});

try {
  if (typeof window !== 'undefined') clearRetiredUnitSelection(window.localStorage);
} catch {
  // Browser privacy settings must not block authentication.
}

const scopedEntities = operationalEntities(client.entities);
const sessionInvalidationCodes = new Set([
  'ETHRA_SESSION_REPLACED',
  'ETHRA_SESSION_INACTIVE',
  'ETHRA_SESSION_REQUIRED',
]);

function sessionCode(value) {
  const data = value?.response?.data || value?.data || value || {};
  const message = String(data?.error || data?.message || value?.message || '');
  return data?.code || value?.code || message.match(/(ETHRA_SESSION_[A-Z_]+)/)?.[1] || '';
}

function notifyInvalidatedSession(value) {
  const code = sessionCode(value);
  if (!sessionInvalidationCodes.has(code) || typeof window === 'undefined') return;
  const data = value?.response?.data || value?.data || value || {};
  window.dispatchEvent(
    new CustomEvent('ethra:session-invalidated', {
      detail: {
        code,
        message:
          String(data?.error || data?.message || value?.message || '').replace(
            /^ETHRA_SESSION_[A-Z_]+:\s*/i,
            '',
          ) || 'Sua sessão não está mais ativa. Entre novamente.',
      },
    }),
  );
}

const guardedFunctions = new Proxy(client.functions, {
  get(target, property) {
    if (property !== 'invoke') return Reflect.get(target, property);
    return async (...args) => {
      try {
        const response = await Reflect.apply(target.invoke, target, args);
        notifyInvalidatedSession(response);
        return response;
      } catch (error) {
        notifyInvalidatedSession(error);
        throw error;
      }
    };
  },
});

export const base44Runtime = new Proxy(client, {
  get(target, property) {
    if (property === 'entities') return scopedEntities;
    if (property === 'functions') return guardedFunctions;
    return Reflect.get(target, property);
  },
});

export const base44RuntimeMeta = Object.freeze({
  provider: 'base44',
  portable: false,
  description: 'Adapter atual da infraestrutura Base44 para o contrato de runtime ETHRA.',
});
