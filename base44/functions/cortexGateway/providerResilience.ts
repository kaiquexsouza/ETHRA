import type { CortexAIProvider } from './aiProvider.ts';
const circuits = new Map<string, { failures: number; openUntil: number }>();
export function resilientProvider(
  provider: CortexAIProvider,
  config: any,
  state = circuits,
  now = Date.now,
) {
  const key = provider.id + ':' + config.model;
  return {
    id: provider.id,
    async plan(input: any) {
      const circuit = state.get(key) || { failures: 0, openUntil: 0 };
      if (circuit.openUntil > now()) throw new Error('provider_circuit_open');
      for (let attempt = 0; attempt <= config.retries; attempt++) {
        let timer: any;
        try {
          const output = await Promise.race([
            provider.plan(input),
            new Promise((_, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    Object.assign(new Error('provider_timeout'), { code: 'provider_timeout' }),
                  ),
                config.timeoutMs,
              );
            }),
          ]);
          state.set(key, { failures: 0, openUntil: 0 });
          return output;
        } catch (error) {
          const status = Number(error?.status || error?.response?.status || 0);
          const transient = [429, 502, 503, 504].includes(status);
          // A timeout may still be running upstream: never duplicate an unconfirmed request.
          if (attempt < config.retries && transient) {
            await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
            continue;
          }
          circuit.failures++;
          if (circuit.failures >= config.failureThreshold)
            circuit.openUntil = now() + config.cooldownMs;
          state.set(key, circuit);
          throw error;
        } finally {
          clearTimeout(timer);
        }
      }
      throw new Error('provider_unavailable');
    },
  };
}
