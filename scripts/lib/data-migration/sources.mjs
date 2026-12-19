// Origens da exportação: todas devolvem páginas ordenadas por id e a contagem por entidade.
export const PAGE_SIZE = 500;

// Armazenamento local (SQLite): usado no ensaio com dados sintéticos.
export function localStoreSource(store, { pageSize = PAGE_SIZE } = {}) {
  const db = store.entitiesFor(null, { serviceRole: true });
  return {
    describe: () => ({ kind: 'local-store' }),
    async count(entity) {
      let total = 0;
      for await (const page of this.pages(entity)) total += page.length;
      return total;
    },
    async *pages(entity) {
      for (let skip = 0; ; skip += pageSize) {
        const page = await db[entity].filter({}, 'id', pageSize, skip);
        if (page.length) yield page;
        if (page.length < pageSize) return;
      }
    },
  };
}

/**
 * Gateway de exportação publicado no Base44 (base44/functions/exportGateway).
 * O endereço e o token vêm de quem roda; nada disso fica no repositório.
 */
export function gatewaySource({ url, token, fetchImpl = fetch, pageSize = PAGE_SIZE }) {
  if (!url || !token) throw new Error('Gateway de exportação exige endereço e token.');
  async function call(body) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(`Gateway de exportação respondeu ${response.status}: ${payload.error || ''}`);
    return payload;
  }
  return {
    describe: () => ({ kind: 'base44-export-gateway', host: new URL(url).host }),
    async count(entity) {
      let total = 0;
      for (let skip = 0; ; ) {
        const result = await call({ action: 'count', entity, skip });
        total += result.counted;
        if (result.done) return total;
        skip = result.next_skip;
      }
    },
    async *pages(entity) {
      for (let skip = 0; ; skip += pageSize) {
        const { records } = await call({ action: 'page', entity, skip, limit: pageSize });
        if (records.length) yield records;
        if (records.length < pageSize) return;
      }
    },
  };
}
