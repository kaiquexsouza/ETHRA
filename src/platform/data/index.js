import { base44DataPort } from './adapters/base44DataPort';
import { localDataPort } from './adapters/localDataPort';
import { ethraRuntimeMeta } from '@/platform/runtime';

const repositories = new Map();
const ports = { base44: base44DataPort, local: localDataPort };
const selectedPort = ports[ethraRuntimeMeta.provider];
if (!selectedPort) throw new Error('Data Port indisponível para o runtime desta instalação.');

/** @type {Record<string, any>} */
export const ethraData = new Proxy(/** @type {Record<string, any>} */ ({}), {
  get(_target, entityName) {
    if (typeof entityName !== 'string' || entityName === 'then') return undefined;
    if (!repositories.has(entityName))
      repositories.set(entityName, selectedPort.repository(entityName));
    return repositories.get(entityName);
  },
});

export const ethraDataMeta = Object.freeze({
  contractVersion: 1,
  provider: selectedPort.provider,
});
