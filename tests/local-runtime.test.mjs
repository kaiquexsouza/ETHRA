import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRuntime } from '../src/platform/adapters/local/runtime.js';
import { assertEthraRuntime } from '../src/platform/contracts/runtimeContract.js';

function harness(result = { id: 'local-user' }, status = 200) {
  const calls = [];
  const runtime = createLocalRuntime({
    fetchImpl: async (url, init) => {
      calls.push({ url, ...init });
      return Response.json(result, { status });
    },
  });
  return { runtime, calls };
}

test('local runtime keeps authentication on the same origin without a browser token', async () => {
  const { runtime, calls } = harness();
  assert.equal(assertEthraRuntime(runtime, 'local'), runtime);
  assert.equal(await runtime.auth.isAuthenticated(), true);
  await runtime.auth.loginViaEmailPassword('dev@example.test', 'private-password');
  assert.equal(calls[0].url, '/api/local/auth/me');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].url, '/api/local/auth/login');
  assert.deepEqual(JSON.parse(calls[1].body), {
    email: 'dev@example.test',
    password: 'private-password',
  });
  for (const call of calls) {
    assert.equal(call.credentials, 'same-origin');
    assert.equal(call.redirect, 'error');
    assert.equal(call.cache, 'no-store');
    assert.equal(call.headers['X-ETHRA-Client'], 'local-runtime');
    assert.equal(call.headers.Authorization, undefined);
  }
});

test('only an explicit unauthenticated response becomes false; outages remain errors', async () => {
  assert.equal(
    await harness({ error: 'Entre novamente.' }, 401).runtime.auth.isAuthenticated(),
    false,
  );
  await assert.rejects(
    harness({ error: 'Permissão negada.' }, 403).runtime.auth.isAuthenticated(),
    {
      status: 403,
    },
  );
  await assert.rejects(
    harness({ error: 'Banco indisponível.' }, 503).runtime.auth.isAuthenticated(),
    {
      status: 503,
      message: 'Banco indisponível.',
    },
  );
});

test('entity adapter preserves positional query arguments and gateway responses', async () => {
  const { runtime, calls } = harness([{ id: 'contract-a', unit_id: 'unit-a' }]);
  assert.equal(runtime.entities.Contract, runtime.entities.Contract);
  assert.equal(runtime.entities.then, undefined);
  assert.deepEqual(
    await runtime.entities.Contract.filter({ unit_id: 'unit-a' }, '-end_date', 20, 0, ['id']),
    [{ id: 'contract-a', unit_id: 'unit-a' }],
  );
  assert.equal(calls[0].url, '/api/local/entities/Contract/filter');
  assert.deepEqual(JSON.parse(calls[0].body).args, [
    { unit_id: 'unit-a' },
    '-end_date',
    20,
    0,
    ['id'],
  ]);
  assert.deepEqual(
    await runtime.functions.invoke('cortexGateway', { action: 'query', unit_id: 'unit-a' }),
    {
      data: [{ id: 'contract-a', unit_id: 'unit-a' }],
    },
  );
  assert.equal(calls[1].url, '/api/local/functions/cortexGateway');
  assert.deepEqual(JSON.parse(calls[1].body), { action: 'query', unit_id: 'unit-a' });
});

test('anonymous startup and expired cookies do not trigger a login redirect loop', async () => {
  const previousWindow = globalThis.window;
  const events = [];
  globalThis.window = { dispatchEvent: (event) => events.push(event) };
  try {
    for (const code of ['ETHRA_SESSION_REQUIRED', 'ETHRA_SESSION_INACTIVE']) {
      const { runtime } = harness({ code, error: 'Entre novamente.' }, 401);
      assert.equal(await runtime.auth.isAuthenticated(), false);
      assert.equal(events.length, 0, 'Auth probes must settle without forced logout.');
    }
    await assert.rejects(harness({ code: 'ETHRA_SESSION_INACTIVE' }, 401).runtime.auth.me());
    assert.equal(events.length, 1, 'Authenticated session calls must still notify expiration.');
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('resource names cannot escape the installation API path', async () => {
  const { runtime, calls } = harness();
  for (const name of ['../auth/logout', 'https://example.test', '//external', 'x?redirect=evil']) {
    assert.throws(() => runtime.entities[name], /recurso local inválido/);
    await assert.rejects(runtime.functions.invoke(name), /recurso local inválido/);
  }
  assert.equal(calls.length, 0);
});

test('gateway denial keeps status, code and response payload for domain error handling', async () => {
  const payload = { error: 'Unidade não autorizada.', code: 'ETHRA_UNIT_FORBIDDEN' };
  const { runtime } = harness(payload, 403);
  await assert.rejects(
    runtime.functions.invoke('cortexGateway', { unit_id: 'forbidden' }),
    (error) => {
      assert.equal(error.status, 403);
      assert.equal(error.code, payload.code);
      assert.deepEqual(error.response, { status: 403, data: payload });
      assert.deepEqual(error.data, payload);
      return true;
    },
  );
});

test('invalid server data fails explicitly instead of returning fake records', async () => {
  const runtime = createLocalRuntime({
    fetchImpl: async () => new Response('<html>unavailable</html>', { status: 502 }),
  });
  await assert.rejects(runtime.entities.Contract.list(), {
    code: 'ETHRA_LOCAL_INVALID_RESPONSE',
    status: 502,
  });
});

test('private files use multipart uploads and same-origin signing requests', async () => {
  const { runtime, calls } = harness({ file_uri: 'local-private://file-a' });
  const file = new File(['%PDF-test'], 'licenca.pdf', { type: 'application/pdf' });
  assert.deepEqual(await runtime.integrations.Core.UploadPrivateFile({ file }), {
    file_uri: 'local-private://file-a',
  });
  assert.equal(calls[0].url, '/api/local/integrations/UploadPrivateFile');
  assert.equal(calls[0].headers['Content-Type'], undefined);
  assert.equal(calls[0].body.get('file').name, 'licenca.pdf');
  await runtime.integrations.Core.CreateFileSignedUrl({
    file_uri: 'local-private://file-a',
    expires_in: 60,
  });
  assert.equal(calls[1].url, '/api/local/integrations/CreateFileSignedUrl');
  assert.deepEqual(JSON.parse(calls[1].body), {
    file_uri: 'local-private://file-a',
    expires_in: 60,
  });
  assert.throws(
    () => runtime.integrations.Core.UploadPrivateFile({ file: 'http://external/file.pdf' }),
    /Selecione um arquivo/,
  );
});

test('local logout refuses external return destinations and announces invalid sessions', async () => {
  const previousWindow = globalThis.window;
  const destinations = [];
  const events = [];
  globalThis.window = {
    location: { origin: 'http://127.0.0.1:4173', assign: (path) => destinations.push(path) },
    dispatchEvent: (event) => events.push(event),
  };
  try {
    const { runtime } = harness();
    await runtime.auth.logout('https://external.example/login');
    assert.equal(destinations[0], '/login');
    runtime.auth.redirectToLogin('//external.example');
    assert.equal(destinations[1], '/login?returnTo=%2F');
    runtime.auth.redirectToLogin('/contracts?unit=unit-a');
    assert.equal(destinations[2], '/login?returnTo=%2Fcontracts%3Funit%3Dunit-a');
    await assert.rejects(
      harness(
        { code: 'ETHRA_SESSION_REPLACED', error: 'Sessão substituída.' },
        401,
      ).runtime.entities.Contract.list(),
    );
    assert.equal(events[0].type, 'ethra:session-invalidated');
    assert.equal(events[0].detail.code, 'ETHRA_SESSION_REPLACED');
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
