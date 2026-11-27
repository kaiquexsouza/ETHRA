// Backend-only settings. Request bodies cannot override model, credentials or release gates.
const env = (key: string) => {
  try {
    return globalThis.Deno?.env?.get(key) || '';
  } catch {
    return '';
  }
};
const numeric = (value: string, fallback: number, min: number, max: number) =>
  value && Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
export function providerConfig(read = env) {
  const requested = read('CORTEX_AI_PROVIDER') || 'auto';
  const apiKey = read('OPENAI_API_KEY');
  const provider =
    requested === 'deterministic'
      ? 'deterministic'
      : (requested === 'openai' || requested === 'auto') && apiKey
        ? 'openai'
        : 'native';
  return Object.freeze({
    provider,
    apiKey,
    model: read('CORTEX_AI_MODEL') || (provider === 'openai' ? 'gpt-6-astra' : 'gpt_5_6_sol'),
    temperature: numeric(read('CORTEX_AI_TEMPERATURE'), 0, 0, 1),
    maxTokens: numeric(read('CORTEX_AI_MAX_TOKENS'), 2400, 256, 8000),
    timeoutMs: numeric(read('CORTEX_AI_TIMEOUT_MS'), 18000, 1000, 45000),
    retries: numeric(read('CORTEX_AI_RETRIES'), 1, 0, 1),
    failureThreshold: 3,
    cooldownMs: 60000,
  });
}
export function publicProviderConfig(config = providerConfig()) {
  return {
    provider: config.provider,
    model: config.provider === 'deterministic' ? null : config.model,
    timeoutMs: config.timeoutMs,
    retries: config.retries,
    temperature:
      config.provider === 'openai' && !/^gpt-[56]/.test(config.model) ? config.temperature : null,
    maxTokens: config.provider === 'openai' ? config.maxTokens : null,
    parameterNotice:
      config.provider === 'native'
        ? 'InvokeLLM aceita seleção de modelo; temperatura e limite de saída são geridos pela plataforma.'
        : 'Modelos de raciocínio usam seus parâmetros compatíveis, sem temperatura forçada.',
  };
}
