export const SAFE_REMEDIATIONS = Object.freeze([
  'clear_context',
  'refresh_workspace',
  'retry_read',
]);
export async function runSafeRemediation(action, { enabled, scopeKey, currentScope, handlers }) {
  if (!enabled || !SAFE_REMEDIATIONS.includes(action))
    throw new Error('Esta remediação não está habilitada.');
  if (!scopeKey || scopeKey !== currentScope())
    throw new Error('O contexto mudou; remediação cancelada.');
  const handler = handlers[action];
  if (typeof handler !== 'function') throw new Error('Remediação indisponível nesta sessão.');
  await handler();
  return { action, attempted: true };
}
