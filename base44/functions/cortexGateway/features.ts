// Server-owned release gates. Never accept feature overrides from a request.
const flag = (name: string, fallback: boolean) => {
  try {
    const value = globalThis.Deno?.env?.get(name);
    return value === 'true' ? true : value === 'false' ? false : fallback;
  } catch {
    return fallback;
  }
};
export const CORTEX_FLAGS = Object.freeze({
  enabled: flag('CORTEX_ENABLED', true),
  semanticPlanner: flag('CORTEX_SEMANTIC_PLANNER', true),
  aiProvider: 'auto',
  immersive3d: flag('CORTEX_IMMERSIVE3D', true),
  safeRemediation: flag('CORTEX_SAFE_REMEDIATION', false),
  businessActions: false,
  clinicalActions: false,
  clinicalNarrative: false,
  mutations: false,
  cacheTtlMs: 0,
});
export const PROPOSAL_STAGES = Object.freeze([
  'proposal',
  'preview',
  'human_confirmation',
  'idempotent_command',
  'signature_audit',
]);
export function executeProposal() {
  throw Object.assign(new Error('Ações do Cortex estão desativadas. Utilize o fluxo do domínio.'), {
    status: 403,
    code: 'readonly_enforced',
  });
}
