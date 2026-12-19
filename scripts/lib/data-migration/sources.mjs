// Origens da exportação: todas devolvem páginas ordenadas por id e a contagem por entidade.
export const PAGE_SIZE = 500;

// Avança pelo que veio e só para em página vazia: página curta não quer dizer fim.
async function* paginate(fetchPage) {
  for (let skip = 0; ; ) {
    const page = await fetchPage(skip);
    if (!page.length) return;
    yield page;
    skip += page.length;
  }
}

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
    pages: (entity) => paginate((skip) => db[entity].filter({}, 'id', pageSize, skip)),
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
    pages: (entity) =>
      paginate(
        async (skip) => (await call({ action: 'page', entity, skip, limit: pageSize })).records,
      ),
  };
}
