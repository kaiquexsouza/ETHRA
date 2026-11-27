import { localRuntime } from '../../adapters/local/runtime.js';
import {
  assertDataPort,
  assertRepository,
  ETHRA_DATA_METHODS,
} from '../contracts/dataPortContract';
import { assertCurrentSingleSession } from '../../session/singleSessionGuard';

const cache = new Map();
const reads = new Set(['list', 'filter', 'get']);

export const localDataPort = assertDataPort({
  provider: 'local',
  repository(entityName) {
    if (cache.has(entityName)) return cache.get(entityName);
    const raw = localRuntime.entities[entityName];
    const repository = Object.fromEntries(
      ETHRA_DATA_METHODS.map((method) => [
        method,
        async (...args) => {
          await assertCurrentSingleSession(reads.has(method) ? {} : { maxAgeMs: 0 });
          return raw[method](...args);
        },
      ]),
    );
    const checked = assertRepository(repository, entityName);
    cache.set(entityName, checked);
    return checked;
  },
});
