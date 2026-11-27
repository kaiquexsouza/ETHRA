import { assertEthraRuntime } from './contracts/runtimeContract';
import { providerRuntime, providerRuntimeMeta } from '@/platform/adapters/providerRuntime';

const metaEnv = /** @type {any} */ (import.meta).env || {};
const requestedProvider = String(metaEnv.VITE_ETHRA_RUNTIME || providerRuntimeMeta.provider)
  .trim()
  .toLowerCase();

if (requestedProvider !== providerRuntimeMeta.provider)
  throw new Error(
    `Runtime ETHRA "${requestedProvider}" não disponível neste build. Provider incluído: ${providerRuntimeMeta.provider}.`,
  );

export const ethraRuntime = assertEthraRuntime(providerRuntime, requestedProvider);
export const ethraRuntimeMeta = Object.freeze({
  ...providerRuntimeMeta,
  provider: String(providerRuntimeMeta.provider),
  requestedProvider,
});

export function getEthraRuntimeProvider() {
  return ethraRuntimeMeta.provider;
}
