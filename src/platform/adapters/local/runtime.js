import { ETHRA_DATA_METHODS } from '../../data/contracts/dataPortContract.js';

const API_PREFIX = '/api/local/';
const INVALID_SESSION_CODES = new Set([
  'ETHRA_SESSION_REPLACED',
  'ETHRA_SESSION_INACTIVE',
  'ETHRA_SESSION_REQUIRED',
]);
const INTEGRATION_NAMES = [
  'UploadPrivateFile',
  'CreateFileSignedUrl',
  'InvokeLLM',
  'SendEmail',
  'ExtractDataFromUploadedFile',
];

function resourceName(value) {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,99}$/.test(value))
    throw new Error('Nome de recurso local inválido.');
  return value;
}

function notifyInvalidatedSession(payload) {
  if (!INVALID_SESSION_CODES.has(payload?.code) || typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('ethra:session-invalidated', {
      detail: {
        code: payload.code,
        message: payload.error || payload.message || 'Sua sessão não está mais ativa.',
      },
    }),
  );
}

/** A redirect is always relative to this installation, never to an external identity provider. */
function safeLocalPath(value, fallback = '/') {
  if (!value || typeof window === 'undefined') return fallback;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') ? path : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The server owns authentication, authorization, persistence and gateway execution.
 * No token, role, unit selection or endpoint URL is read from browser storage.
 * @param {{ fetchImpl?: typeof fetch }} options
 */
export function createLocalRuntime({
  fetchImpl = (input, init) => globalThis.fetch(input, init),
} = {}) {
  /** @param {string} path @param {{method?: string, payload?: any, notifySession?: boolean}} options */
  async function request(
    path,
    { method = 'POST', payload = undefined, notifySession = true } = {},
  ) {
    const multipart = typeof FormData !== 'undefined' && payload instanceof FormData;
    const response = await fetchImpl(API_PREFIX + path, {
      method,
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-ETHRA-Client': 'local-runtime',
        ...(!multipart && method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method === 'GET' ? undefined : multipart ? payload : JSON.stringify(payload ?? {}),
    });

    let data;
    try {
      data = response.status === 204 ? null : await response.json();
    } catch {
      throw Object.assign(new Error('O servidor local retornou uma resposta inválida.'), {
        status: response.status,
        code: 'ETHRA_LOCAL_INVALID_RESPONSE',
      });
    }
    if (!response.ok) {
      const message =
        data?.error || data?.message || `Falha no servidor local (${response.status}).`;
      const error = Object.assign(new Error(String(message)), {
        status: response.status,
        code: data?.code || '',
        data,
        response: { status: response.status, data },
      });
      if (notifySession) notifyInvalidatedSession(data);
      throw error;
    }
    if (notifySession) notifyInvalidatedSession(data);
    return data;
  }

  const repositories = new Map();
  const entities = new Proxy(/** @type {Record<string, any>} */ ({}), {
    get(_target, entityName) {
      if (typeof entityName !== 'string' || entityName === 'then') return undefined;
      const name = resourceName(entityName);
      if (!repositories.has(name))
        repositories.set(
          name,
          Object.freeze(
            Object.fromEntries(
              ETHRA_DATA_METHODS.map((method) => [
                method,
                (...args) => request(`entities/${name}/${method}`, { payload: { args } }),
              ]),
            ),
          ),
        );
      return repositories.get(name);
    },
  });

  const auth = {
    me: () => request('auth/me', { method: 'GET' }),
    async isAuthenticated() {
      try {
        // An anonymous/expired browser is expected at startup. Announcing this
        // probe as a forced logout would reload /login indefinitely.
        await request('auth/me', { method: 'GET', notifySession: false });
        return true;
      } catch (error) {
        if (error.status === 401) return false;
        throw error;
      }
    },
    loginViaEmailPassword: (email, password) =>
      request('auth/login', { payload: { email, password } }),
    async logout(redirectTo) {
      const result = await request('auth/logout');
      if (redirectTo && typeof window !== 'undefined')
        window.location.assign(safeLocalPath(redirectTo, '/login'));
      return result;
    },
    redirectToLogin(returnTo) {
      if (typeof window !== 'undefined')
        window.location.assign(`/login?returnTo=${encodeURIComponent(safeLocalPath(returnTo))}`);
    },
    updateMe: (profile) => request('auth/update', { payload: profile }),
    // Local demonstration only. The server keeps it disabled unless demo mode is on
    // and every organization is marked [DEMO].
    demoPersonas: () =>
      request('auth/demo/personas', { method: 'GET', notifySession: false }).catch(() => ({
        enabled: false,
        personas: [],
      })),
    demoLogin: (email) => request('auth/demo/login', { payload: { email } }),
    inviteUser: (email, role) => request('auth/invite', { payload: { email, role } }),
    resetPasswordRequest: (email) => request('auth/reset-password-request', { payload: { email } }),
    resetPassword: (payload) => request('auth/reset-password', { payload }),
  };

  const integrations = {
    Core: Object.freeze(
      Object.fromEntries(
        INTEGRATION_NAMES.map((name) => [
          name,
          (/** @type {any} */ payload = {}) => {
            if (name !== 'UploadPrivateFile') return request(`integrations/${name}`, { payload });
            if (!(payload.file instanceof Blob))
              throw new Error('Selecione um arquivo para enviar.');
            const form = new FormData();
            form.append('file', payload.file, payload.file.name || 'documento');
            return request(`integrations/${name}`, { payload: form });
          },
        ]),
      ),
    ),
  };

  return Object.freeze({
    auth,
    app: { getPublicSettings: () => request('app/public', { method: 'GET' }) },
    entities,
    functions: {
      async invoke(name, payload = {}) {
        return { data: await request(`functions/${resourceName(name)}`, { payload }) };
      },
    },
    integrations,
  });
}

export const localRuntime = createLocalRuntime();
export const localRuntimeMeta = Object.freeze({
  provider: 'local',
  portable: true,
  description: 'Runtime ETHRA independente, conectado ao servidor e banco desta instalação.',
});
export { localRuntime as providerRuntime, localRuntimeMeta as providerRuntimeMeta };
