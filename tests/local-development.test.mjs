import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';

test('developer server serves editable UI and authenticated API on the same origin', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ethra-dev-mode-'));
  const previous = process.env.VITE_ETHRA_RUNTIME;
  let app;
  try {
    app = await createLocalServer({ directory, development: true });
    const password = randomBytes(24).toString('base64url');
    const seed = await initializeLocal({ store: app.store, auth: app.auth, password });
    const db = app.store.entitiesFor(null, { serviceRole: true });
    for (const name of ['Contract', 'Process', 'Supplier', 'Patient', 'FinancialTitle'])
      assert.deepEqual(await db[name].list(), [], name + ' must start empty');
    assert.equal((await initializeLocal({ store: app.store, auth: app.auth })).created, false);
    const origin = await app.listen(0);
    const html = await (await fetch(origin + '/login')).text();
    assert.match(html, /@vite\/client/);
    assert.match(html, /src\/main\.jsx/);
    const module = await fetch(origin + '/src/components/AuthLayout.jsx');
    assert.equal(module.status, 200);
    assert.match(await module.text(), /Ambiente de demonstração/);
    const response = await fetch(origin + '/api/local/auth/login', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-ETHRA-Client': 'local-runtime',
      },
      body: JSON.stringify({ email: seed.user.email, password }),
    });
    assert.equal(response.status, 200, await response.text());
    assert.match(response.headers.get('set-cookie'), /HttpOnly/);
    const denied = await fetch(origin + '/api/local/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://foreign.example',
        'Content-Type': 'application/json',
        'X-ETHRA-Client': 'local-runtime',
      },
      body: JSON.stringify({ email: seed.user.email, password }),
    });
    assert.equal(denied.status, 403);
  } finally {
    await app?.close();
    if (previous === undefined) delete process.env.VITE_ETHRA_RUNTIME;
    else process.env.VITE_ETHRA_RUNTIME = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
