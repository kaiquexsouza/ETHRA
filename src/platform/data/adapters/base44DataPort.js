import { ethraRuntime } from '@/platform/runtime';
import { assertDataPort, assertRepository } from '@/platform/data/contracts/dataPortContract';
import { assertCurrentSingleSession } from '@/platform/session/singleSessionGuard';

const cache = new Map();

function repositoryFor(entityName) {
  if (cache.has(entityName)) return cache.get(entityName);

  const raw = ethraRuntime.entities?.[entityName];
  if (!raw) throw new Error(`Entity "${entityName}" não disponível no runtime atual.`);

  const guardRead = async () => assertCurrentSingleSession();
  const guardWrite = async () => assertCurrentSingleSession({ maxAgeMs: 0 });
  const repository = {
    list: async (sort, limit, skip, fields) => {
      await guardRead();
      return raw.list(sort, limit, skip, fields);
    },
    filter: async (query, sort, limit, skip, fields) => {
      await guardRead();
      return raw.filter(query || {}, sort, limit, skip, fields);
    },
    get: async (id) => {
      await guardRead();
      return raw.get(id);
    },
    create: async (payload) => {
      await guardWrite();
      return raw.create(payload);
    },
    update: async (id, patch) => {
      await guardWrite();
      return raw.update(id, patch);
    },
    bulkCreate: async (rows) => {
      await guardWrite();
      return raw.bulkCreate(rows);
    },
    delete: async (id) => {
      await guardWrite();
      return raw.delete(id);
    },
  };

  const checked = assertRepository(repository, entityName);
  cache.set(entityName, checked);
  return checked;
}

export const base44DataPort = assertDataPort({
  provider: 'base44',
  repository: repositoryFor,
});
