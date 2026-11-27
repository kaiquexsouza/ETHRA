import {
  isSessionInvalidationError,
  validateSingleSession,
} from '@/modules/administration/services/sessionService';

const DEFAULT_CACHE_MS = 5000;
let lastValidatedAt = 0;
let inFlight = null;

function notifyInvalidSession(error) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('ethra:session-invalidated', {
      detail: {
        code: error?.code || 'ETHRA_SESSION_INACTIVE',
        message: error?.message || 'Sua sessão não está mais ativa. Entre novamente.',
      },
    }),
  );
}

export function resetSingleSessionGuard() {
  lastValidatedAt = 0;
  inFlight = null;
}

export async function assertCurrentSingleSession({ maxAgeMs = DEFAULT_CACHE_MS } = {}) {
  const now = Date.now();
  if (lastValidatedAt && now - lastValidatedAt < maxAgeMs) return true;
  if (inFlight) return inFlight;

  inFlight = validateSingleSession()
    .then(() => {
      lastValidatedAt = Date.now();
      return true;
    })
    .catch((error) => {
      lastValidatedAt = 0;
      if (isSessionInvalidationError(error)) notifyInvalidSession(error);
      throw error;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}
