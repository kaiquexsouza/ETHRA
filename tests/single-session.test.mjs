import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const clone = (value) => structuredClone(value);

function matches(row, query) {
  return Object.entries(query || {}).every(([key, value]) => row[key] === value);
}

function makeStore(initial = {}) {
  const state = clone({ UserSession: [], ...initial });
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500) {
            const desc = String(sort).startsWith('-');
            const field = desc ? String(sort).slice(1) : String(sort);
            return clone(
              state[name]
                .filter((row) => matches(row, query))
                .sort(
                  (a, b) =>
                    String(a[field] || '').localeCompare(String(b[field] || '')) * (desc ? -1 : 1),
                )
                .slice(0, limit),
            );
          },
          async create(data) {
            const row = {
              ...clone(data),
              id: `${String(name)}-${state[name].length + 1}`,
            };
            state[name].push(row);
            return clone(row);
          },
          async update(id, patch) {
            const index = state[name].findIndex((row) => row.id === id);
            if (index < 0) throw new Error(`Missing ${String(name)} ${id}`);
            state[name][index] = { ...state[name][index], ...clone(patch) };
            return clone(state[name][index]);
          },
        };
      },
    },
  );
  return { state, db };
}

function b64url(value) {
  return Buffer.from(JSON.stringify(value))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function token({ iat = Math.floor(Date.now() / 1000), marker = 'a' } = {}) {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ iat, sub: marker })}.${marker}`;
}

const actor = {
  id: 'user-1',
  role: 'user',
  status: 'active',
  organization_id: 'org-1',
  email: 'test@example.invalid',
};

async function bundleSessionGateway() {
  const bundled = await build({
    entryPoints: ['base44/functions/sessionGateway/entry.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'single-session-sdk',
        setup(builder) {
          builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
            path: 'sdk',
            namespace: 'single-session-test',
          }));
          builder.onLoad({ filter: /.*/, namespace: 'single-session-test' }, () => ({
            contents:
              'export const createClientFromRequest=()=>globalThis.__singleSessionTestClient;',
          }));
        },
      },
    ],
  });

  let handler;
  const oldDeno = globalThis.Deno;
  globalThis.Deno = {
    serve(fn) {
      handler = fn;
    },
  };
  await import(
    'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64')
  );
  globalThis.Deno = oldDeno;
  return handler;
}

const sessionHandler = await bundleSessionGateway();

async function invokeSession(store, accessToken, action, user = actor) {
  globalThis.__singleSessionTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const response = await sessionHandler(
    new Request('https://test.invalid/functions/sessionGateway', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/153.0',
        'X-Forwarded-For': '203.0.113.42',
      },
      body: JSON.stringify({ action }),
    }),
  );
  return { status: response.status, data: await response.json() };
}

test('first authenticated browser bootstraps the migration session once', async () => {
  const store = makeStore();
  const a = token({ marker: 'a' });
  const first = await invokeSession(store, a, 'bootstrap');
  const again = await invokeSession(store, a, 'bootstrap');

  assert.equal(first.status, 200);
  assert.equal(first.data.active, true);
  assert.equal(first.data.migration_bootstrap, true);
  assert.equal(again.status, 200);
  assert.equal(again.data.bootstrap, false);
  assert.equal(store.state.UserSession.length, 1);
  assert.equal(store.state.UserSession[0].status, 'active');
  assert.equal(store.state.UserSession[0].session_hash.includes(a), false);
  assert.equal(store.state.UserSession[0].ip_hash.includes('203.0.113.42'), false);
});

test('a new credential login replaces the previous browser session', async () => {
  const store = makeStore();
  const a = token({ marker: 'a' });
  const b = token({ marker: 'b' });

  await invokeSession(store, a, 'bootstrap');
  const claim = await invokeSession(store, b, 'claim');
  const oldCheck = await invokeSession(store, a, 'validate');
  const newCheck = await invokeSession(store, b, 'validate');

  assert.equal(claim.status, 200);
  assert.equal(claim.data.replaced_previous, true);
  assert.equal(oldCheck.status, 409);
  assert.equal(oldCheck.data.code, 'ETHRA_SESSION_REPLACED');
  assert.equal(newCheck.status, 200);

  const active = store.state.UserSession.filter((row) => row.status === 'active');
  const replaced = store.state.UserSession.filter((row) => row.status === 'replaced');
  assert.equal(active.length, 1);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].replaced_by_ref, active[0].session_ref);
});

test('same browser token is idempotent and supports multiple tabs', async () => {
  const store = makeStore();
  const a = token({ marker: 'a' });

  const first = await invokeSession(store, a, 'claim');
  const second = await invokeSession(store, a, 'claim');
  const validate = await invokeSession(store, a, 'validate');

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(validate.status, 200);
  assert.equal(store.state.UserSession.filter((row) => row.status === 'active').length, 1);
  assert.equal(store.state.UserSession.length, 1);
});

test('revoked or replaced credential cannot resurrect itself by refreshing', async () => {
  const store = makeStore();
  const a = token({ marker: 'a' });
  const b = token({ marker: 'b' });

  await invokeSession(store, a, 'bootstrap');
  await invokeSession(store, b, 'claim');
  await invokeSession(store, b, 'revoke');

  const oldRefresh = await invokeSession(store, a, 'bootstrap');
  const formerWinnerRefresh = await invokeSession(store, b, 'bootstrap');

  assert.equal(oldRefresh.status, 401);
  assert.equal(oldRefresh.data.code, 'ETHRA_SESSION_INACTIVE');
  assert.equal(formerWinnerRefresh.status, 401);
  assert.equal(formerWinnerRefresh.data.code, 'ETHRA_SESSION_INACTIVE');
  assert.equal(store.state.UserSession.filter((row) => row.status === 'active').length, 0);
});

test('a fresh credential can log in after a normal logout', async () => {
  const store = makeStore();
  const a = token({ marker: 'a' });
  const b = token({ marker: 'b' });

  await invokeSession(store, a, 'claim');
  await invokeSession(store, a, 'revoke');
  const next = await invokeSession(store, b, 'claim');

  assert.equal(next.status, 200);
  assert.equal((await invokeSession(store, b, 'validate')).status, 200);
  assert.equal(store.state.UserSession.filter((row) => row.status === 'active').length, 1);
});

test('claim requires a fresh JWT credential and rejects an unprovable opaque token', async () => {
  const store = makeStore();
  const attempt = await invokeSession(store, 'opaque-token-without-iat', 'claim');
  assert.equal(attempt.status, 403);
  assert.equal(attempt.data.code, 'ETHRA_SESSION_FRESH_LOGIN_REQUIRED');
  assert.equal(store.state.UserSession.length, 0);
});

test('an old JWT cannot use claim to steal the session back', async () => {
  const store = makeStore();
  const fresh = token({ marker: 'fresh' });
  const stale = token({
    marker: 'stale',
    iat: Math.floor(Date.now() / 1000) - 3600,
  });

  await invokeSession(store, fresh, 'claim');
  const attempt = await invokeSession(store, stale, 'claim');

  assert.equal(attempt.status, 403);
  assert.equal(attempt.data.code, 'ETHRA_SESSION_FRESH_LOGIN_REQUIRED');
  assert.equal((await invokeSession(store, fresh, 'validate')).status, 200);
});

test('near-simultaneous logins converge to at most one active session', async () => {
  const store = makeStore();
  const a = token({ marker: 'race-a' });
  const b = token({ marker: 'race-b' });

  await Promise.all([invokeSession(store, a, 'claim'), invokeSession(store, b, 'claim')]);

  const active = store.state.UserSession.filter((row) => row.status === 'active');
  assert.equal(active.length, 1);

  const va = await invokeSession(store, a, 'validate');
  const vb = await invokeSession(store, b, 'validate');
  assert.equal([va.status, vb.status].filter((status) => status === 200).length, 1);
});

async function bundleRuntime() {
  const bundled = await build({
    entryPoints: ['base44/functions/sessionGateway/runtime.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'single-session-runtime-sdk',
        setup(builder) {
          builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
            path: 'sdk',
            namespace: 'single-session-runtime-test',
          }));
          builder.onLoad({ filter: /.*/, namespace: 'single-session-runtime-test' }, () => ({
            contents:
              'export const createClientFromRequest=()=>globalThis.__singleSessionRuntimeClient;',
          }));
        },
      },
    ],
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64')
  );
}

const runtimeModule = await bundleRuntime();

async function fingerprintFor(accessToken) {
  return runtimeModule.requestSessionFingerprint(
    new Request('https://test.invalid', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
}

test('server runtime blocks an old credential before business gateway logic', async () => {
  const a = token({ marker: 'runtime-a' });
  const b = token({ marker: 'runtime-b' });
  const store = makeStore({
    UserSession: [
      {
        id: 'session-b',
        user_id: actor.id,
        session_hash: await fingerprintFor(b),
        session_ref: 'bbbb',
        status: 'active',
        claimed_at: new Date().toISOString(),
      },
    ],
  });

  globalThis.__singleSessionRuntimeClient = {
    auth: { me: async () => actor },
    asServiceRole: { entities: store.db },
  };

  const runtime = runtimeModule.createRuntimeFromRequest(
    new Request('https://test.invalid/functions/financialCoreGateway', {
      headers: { Authorization: `Bearer ${a}` },
    }),
  );

  await assert.rejects(
    () => runtime.auth.me(),
    /ETHRA_SESSION_REPLACED: Sua sessão foi encerrada/i,
  );
});

test('server runtime does not grant administrators a single-session bypass', async () => {
  const a = token({ marker: 'admin-a' });
  const b = token({ marker: 'admin-b' });
  const admin = { ...actor, id: 'admin-1', role: 'admin' };
  const store = makeStore({
    UserSession: [
      {
        id: 'session-b',
        user_id: admin.id,
        session_hash: await fingerprintFor(b),
        session_ref: 'admin-b',
        status: 'active',
        claimed_at: new Date().toISOString(),
      },
    ],
  });

  globalThis.__singleSessionRuntimeClient = {
    auth: { me: async () => admin },
    asServiceRole: { entities: store.db },
  };

  const runtime = runtimeModule.createRuntimeFromRequest(
    new Request('https://test.invalid/functions/secureAudit', {
      headers: { Authorization: `Bearer ${a}` },
    }),
  );

  await assert.rejects(() => runtime.auth.me(), /ETHRA_SESSION_REPLACED/i);
});

test('frontend login claims the session before navigating into the app', () => {
  const source = fs.readFileSync('src/pages/Login.jsx', 'utf8');
  assert.match(
    source,
    /loginViaEmailPassword[\s\S]*claimSingleSession[\s\S]*window\.location\.href/,
  );
  assert.match(source, /session_replaced/);
});

test('authenticated shell validates on heartbeat, focus, visibility and token storage changes', () => {
  const source = fs.readFileSync('src/lib/AuthContext.jsx', 'utf8');
  assert.match(source, /SESSION_HEARTBEAT_MS\s*=\s*20000/);
  assert.match(source, /addEventListener\('focus'/);
  assert.match(source, /visibilitychange/);
  assert.match(source, /base44_access_token/);
  assert.match(source, /ethra:session-invalidated/);
});

test('Data Port revalidates every write even when read validation is briefly cached', () => {
  const source = fs.readFileSync('src/platform/data/adapters/base44DataPort.js', 'utf8');
  assert.match(source, /guardWrite[\s\S]*maxAgeMs:\s*0/);
  assert.match(source, /create:[\s\S]*guardWrite/);
  assert.match(source, /update:[\s\S]*guardWrite/);
  assert.match(source, /delete:[\s\S]*guardWrite/);
});

test('all backend provider adapters carry the same single-session guard', () => {
  const root = 'base44/functions';
  const runtimes = fs
    .readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'entry.ts')),
    )
    .map((entry) => fs.readFileSync(path.join(root, entry.name, 'runtime.ts'), 'utf8'));
  assert.equal(runtimes.length, 29);
  assert.equal(new Set(runtimes).size, 1);
  assert.match(runtimes[0], /assertSingleSession/);
  assert.match(runtimes[0], /UserSession\.filter/);
});

test('sessionGateway alone can explicitly bypass the guard to manage session state', async () => {
  const a = token({ marker: 'skip-a' });
  globalThis.__singleSessionRuntimeClient = {
    auth: { me: async () => actor },
    asServiceRole: { entities: makeStore().db },
  };
  const runtime = runtimeModule.createRuntimeFromRequest(
    new Request('https://test.invalid/functions/sessionGateway', {
      headers: { Authorization: `Bearer ${a}` },
    }),
    { skipSingleSessionGuard: true },
  );
  assert.equal((await runtime.auth.me()).id, actor.id);
});
