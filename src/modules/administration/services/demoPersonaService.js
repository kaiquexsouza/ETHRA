import { ethraRuntime } from '@/platform/runtime';
import { markPersonaSwitch } from '@/platform/session/personaSwitch';

/** @returns {Promise<{enabled: boolean, reason?: string, personas: any[]}>} */
export async function loadDemoPersonas() {
  if (typeof ethraRuntime.auth?.demoPersonas !== 'function')
    return { enabled: false, personas: [] };
  const result = await ethraRuntime.auth.demoPersonas();
  return {
    enabled: Boolean(result?.enabled),
    reason: result?.reason || '',
    personas: result?.personas || [],
  };
}

/**
 * Real session switch to a fictitious [DEMO] account. The page reloads on the same
 * route so the presenter keeps the context (e.g. the same protocol) in the new role.
 */
/** @param {string} email @param {{ returnTo?: string }} [options] */
export async function switchDemoPersona(email, { returnTo = '' } = {}) {
  if (typeof ethraRuntime.auth?.demoLogin !== 'function')
    throw new Error('Troca de persona disponível somente na demonstração local.');
  markPersonaSwitch(true);
  try {
    await ethraRuntime.auth.demoLogin(email);
  } catch (error) {
    markPersonaSwitch(false);
    throw error;
  }
  if (typeof window !== 'undefined') {
    // Keep the same protocol open: each sector reaches it through the detail route its
    // profile can use (/processo/:id resolves that after the new session loads).
    const processMatch = window.location.pathname.match(
      /^\/(?:protocolos|compras\/processos|financeiro\/processos|almoxarifado\/processos|contratos\/processos)\/([^/]+)$/,
    );
    const current =
      processMatch && processMatch[1] !== 'novo'
        ? `/processo/${processMatch[1]}`
        : window.location.pathname + window.location.search;
    const target = returnTo || current;
    window.location.assign(target.startsWith('/') && !target.startsWith('//') ? target : '/');
  }
}
