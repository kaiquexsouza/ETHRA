import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const rows = Array.from({ length: 1203 }, (_, index) => ({
  id: 'u-' + String(index).padStart(5, '0'),
  name: '[DEMO] ' + index,
}));
const calls = [];
const db = new Proxy(
  {},
  {
    get: (_target, name) => ({
      async filter(query, sort, limit, skip) {
        calls.push({ name, query, sort, limit, skip });
        return name === 'Unit' ? structuredClone(rows.slice(skip, skip + limit)) : [];
      },
    }),
  },
);

const bundle = await build({
  entryPoints: ['base44/functions/exportGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'export-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'export-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'export-test' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__exportTestClient;',
        }));
      },
    },
  ],
});

let handler;
const env = {};
const previousDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    handler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = { env: { get: (key) => env[key] } };
test.after(() => {
  globalThis.Deno = previousDeno;
});

const asUser = (role) => {
  globalThis.__exportTestClient = {
    auth: { me: async () => (role ? { id: 'user-1', role } : null) },
    asServiceRole: { entities: db },
  };
};
const call = async (body, method = 'POST') => {
  const response = await handler(
    new Request('https://unit-test.invalid/export', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: response.status, body: await response.json() };
};

test('Exportação fica desligada sem ETHRA_EXPORT_ENABLED, mesmo para administrador', async () => {
  asUser('admin');
  delete env.ETHRA_EXPORT_ENABLED;
  const result = await call({ action: 'count', entity: 'Unit' });
  assert.equal(result.status, 403);
  assert.match(result.body.error, /desligada/);
});

test('Exportação só atende administrador autenticado e por POST', async () => {
  env.ETHRA_EXPORT_ENABLED = 'true';
  asUser(null);
  assert.equal((await call({ action: 'count', entity: 'Unit' })).status, 401);
  asUser('user');
  assert.equal((await call({ action: 'count', entity: 'Unit' })).status, 403);
  asUser('admin');
  assert.equal((await call(null, 'GET')).status, 405);
});

test('Exportação recusa ação, entidade e paginação fora do contrato', async () => {
  env.ETHRA_EXPORT_ENABLED = 'true';
  asUser('admin');
  assert.equal((await call({ action: 'delete', entity: 'Unit' })).status, 400);
  assert.equal((await call({ action: 'page', entity: 'unit; drop' })).status, 400);
  assert.equal((await call({ action: 'page', entity: 'Unit', limit: 501 })).status, 400);
  assert.equal((await call({ action: 'page', entity: 'Unit', skip: -1 })).status, 400);
});

test('Página vem ordenada por id e a contagem não devolve registros', async () => {
  env.ETHRA_EXPORT_ENABLED = 'true';
  asUser('admin');
  calls.length = 0;
  const page = await call({ action: 'page', entity: 'Unit', skip: 1200, limit: 500 });
  assert.equal(page.status, 200);
  assert.deepEqual(
    page.body.records.map((row) => row.id),
    ['u-01200', 'u-01201', 'u-01202'],
  );
  assert.deepEqual(calls[0], { name: 'Unit', query: {}, sort: 'id', limit: 500, skip: 1200 });

  const count = await call({ action: 'count', entity: 'Unit' });
  assert.deepEqual(count.body, { counted: 1203, done: true });
  assert.equal(JSON.stringify(count.body).includes('[DEMO]'), false);
});

test('Administrador inativo não exporta', async () => {
  env.ETHRA_EXPORT_ENABLED = 'true';
  globalThis.__exportTestClient = {
    auth: { me: async () => ({ id: 'user-1', role: 'admin', status: 'inactive' }) },
    asServiceRole: { entities: db },
  };
  assert.equal((await call({ action: 'count', entity: 'Unit' })).status, 403);
});

test('Contagem segue até a página vazia quando o provedor devolve menos que 500', async () => {
  env.ETHRA_EXPORT_ENABLED = 'true';
  const capped = new Proxy(
    {},
    {
      get: () => ({
        filter: async (_query, _sort, limit, skip) => rows.slice(skip, skip + Math.min(limit, 100)),
      }),
    },
  );
  globalThis.__exportTestClient = {
    auth: { me: async () => ({ id: 'user-1', role: 'admin' }) },
    asServiceRole: { entities: capped },
  };
  let total = 0;
  for (let skip = 0; ; ) {
    const { body } = await call({ action: 'count', entity: 'Unit', skip });
    total += body.counted;
    if (body.done) break;
    skip = body.next_skip;
  }
  assert.equal(total, 1203);
});
