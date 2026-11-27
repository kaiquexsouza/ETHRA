export const ETHRA_RUNTIME_REQUIRED_CAPABILITIES = Object.freeze([
  'auth',
  'app',
  'entities',
  'functions',
  'integrations',
]);

export function assertEthraRuntime(runtime, provider = 'unknown') {
  if (!runtime || typeof runtime !== 'object')
    throw new Error(`Runtime ETHRA inválido para o provider "${provider}".`);
  const missing = ETHRA_RUNTIME_REQUIRED_CAPABILITIES.filter((capability) => !runtime[capability]);
  if (missing.length)
    throw new Error(
      `Runtime ETHRA "${provider}" sem capacidades obrigatórias: ${missing.join(', ')}.`,
    );
  if (typeof runtime.functions?.invoke !== 'function')
    throw new Error(`Runtime ETHRA "${provider}" sem functions.invoke().`);
  return runtime;
}
