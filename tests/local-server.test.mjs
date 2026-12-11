import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';

test('independent local server exercises real HTTP, SQLite, files and Cortex gateways', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'ETHRA-local-server-'));
  const password = randomBytes(24).toString('base64url');
  let app;
  let origin;
  let cookie = '';
  let seed;
  let document;
  let fileUri;
  let signedUrl;
  const pdfBytes = Buffer.from('%PDF-1.4\n% ETHRA automated private-storage test fixture\n%%EOF');

  async function request(path, { method = 'POST', payload, headers = {}, session = cookie } = {}) {
    const multipart = payload instanceof FormData;
    const response = await fetch(origin + '/api/local/' + path, {
      method,
      headers: {
        Origin: origin,
        'X-ETHRA-Client': 'local-runtime',
        ...(method !== 'GET' && !multipart ? { 'Content-Type': 'application/json' } : {}),
        ...(session ? { Cookie: session } : {}),
        ...headers,
      },
      ...(method !== 'GET' ? { body: multipart ? payload : JSON.stringify(payload ?? {}) } : {}),
      redirect: 'error',
    });
    return { response, status: response.status, data: await response.json() };
  }
  const entity = (name, method, ...args) =>
    request(`entities/${name}/${method}`, { payload: { args } });
  const gateway = (name, payload) => request(`functions/${name}`, { payload });
  const ok = (result) => assert.equal(result.status, 200, JSON.stringify(result.data));
  const cortex = (action, extra = {}) =>
    gateway('cortexGateway', {
      action,
      contractVersion: 'cortex-host-v1',
      unitId: seed.unit.id,
      useAI: false,
      ...extra,
    });

  try {
    app = await createLocalServer({ directory, env: { CORTEX_AI_PROVIDER: 'deterministic' } });
    seed = await initializeLocal({ store: app.store, auth: app.auth, password, directory: null });
    origin = await app.listen(0);

    await t.test('unauthenticated data is denied and gateway inventory is available', async () => {
      const health = await request('health', { method: 'GET' });
      ok(health);
      assert.equal(health.data.gateways, 29);
      assert.equal((await request('auth/me', { method: 'GET' })).status, 401);
      assert.equal((await entity('InstitutionalDocument', 'list')).status, 401);
      const bad = await request('auth/login', {
        payload: { email: seed.user.email, password: 'incorrect' },
      });
      assert.equal(bad.status, 401);
    });

    await t.test(
      'login preserves real session claim, bootstrap and authorized unit selection',
      async () => {
        const login = await request('auth/login', {
          payload: { email: seed.user.email, password },
        });
        ok(login);
        const setCookie = login.response.headers.get('set-cookie');
        assert.match(setCookie, /HttpOnly/);
        assert.match(setCookie, /SameSite=Strict/);
        cookie = setCookie.split(';')[0];
        assert.equal(login.data.user.id, seed.user.id);
        ok(await gateway('sessionGateway', { action: 'claim' }));
        ok(await gateway('sessionGateway', { action: 'bootstrap' }));
        const me = await request('auth/me', { method: 'GET' });
        ok(me);
        assert.equal(me.data.id, seed.user.id);
        const units = await gateway('processInboxGateway', { action: 'list_units' });
        ok(units);
        assert.equal(units.data.complete, true);
        assert.ok(units.data.units.some((unit) => unit.id === seed.unit.id));
        ok(await gateway('processInboxGateway', { action: 'workspace', unitId: seed.unit.id }));
      },
    );

    await t.test(
      'private PDF uploads and institutional expiry records use persistent data',
      async () => {
        const form = new FormData();
        form.append(
          'file',
          new File([pdfBytes], 'documento-teste.pdf', { type: 'application/pdf' }),
        );
        const uploaded = await request('integrations/UploadPrivateFile', { payload: form });
        ok(uploaded);
        fileUri = uploaded.data.file_uri;
        assert.match(fileUri, /^local-private:\/\/[a-f0-9]{48}$/);
        const created = await entity('InstitutionalDocument', 'create', {
          organization_id: seed.organization.id,
          unit_id: seed.unit.id,
          category: 'permit',
          document_type: '[DEMO] Licença de teste',
          name: '[DEMO] Alvará de teste',
          number: 'TEST-001',
          issuer: '[DEMO] Emissor',
          issue_date: '2026-01-01',
          expiry_date: '2027-01-01',
          status: 'regular',
          renewal_status: 'not_started',
          file_uri: fileUri,
          file_name: 'documento-teste.pdf',
          mime_type: 'application/pdf',
          uploaded_by_id: seed.user.id,
        });
        ok(created);
        document = created.data;
        const listed = await entity(
          'InstitutionalDocument',
          'filter',
          { unit_id: seed.unit.id },
          '-expiry_date',
          20,
          0,
        );
        ok(listed);
        assert.equal(listed.data.find((row) => row.id === document.id)?.expiry_date, '2027-01-01');
        const signature = await gateway('secureAudit', {
          organizationId: seed.organization.id,
          unitId: seed.unit.id,
          entityType: 'institutional_document',
          entityId: document.id,
          actionType: 'institutional_document_added',
          actionLabel: 'Cadastro de documento institucional',
          signedAt: new Date().toISOString(),
          commandId: 'TEST-AUD-' + document.id,
          snapshot: { document_id: document.id, expiry_date: document.expiry_date },
        });
        ok(signature);
        const signed = await request('integrations/CreateFileSignedUrl', {
          payload: { file_uri: fileUri, expires_in: 60 },
        });
        ok(signed);
        signedUrl = signed.data.signed_url;
        assert.equal(new URL(signedUrl).origin, origin);
        const download = await fetch(signedUrl);
        assert.equal(download.status, 200);
        assert.equal(download.headers.get('content-type'), 'application/pdf');
        assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfBytes);
        assert.equal((await fetch(signedUrl.replace(/ticket=.*/, 'ticket=invalid'))).status, 403);
      },
    );

    await t.test(
      'Cortex answers against the authorized persisted contracts and preserves read-only',
      async () => {
        const contract = await entity('Contract', 'create', {
          organization_id: seed.organization.id,
          unit_id: seed.unit.id,
          process_id: '[DEMO] test-process',
          supplier_id: '[DEMO] test-supplier',
          supplier_name: '[DEMO] Fornecedor de teste',
          contract_number: '[DEMO] TEST-001/2026',
          subject: '[DEMO] Contrato de teste',
          start_date: '2026-01-01',
          end_date: '2027-12-31',
          original_value: 1200,
          current_value: 1200,
          status: 'active',
          origin_mode: 'process',
        });
        ok(contract);
        const secondUnit = await entity('Unit', 'create', {
          organization_id: seed.organization.id,
          name: '[DEMO] Unidade fora do recorte',
          code: 'OTHER',
          status: 'active',
          time_zone: 'America/Sao_Paulo',
        });
        ok(secondUnit);
        const otherContract = await entity('Contract', 'create', {
          ...contract.data,
          id: undefined,
          created_date: undefined,
          updated_date: undefined,
          created_by: undefined,
          unit_id: secondUnit.data.id,
          contract_number: '[DEMO] OTHER-001',
          subject: '[DEMO] Fora do recorte',
        });
        ok(otherContract);
        const boot = await cortex('bootstrap');
        ok(boot);
        assert.equal(boot.data.mode, 'host');
        assert.equal(boot.data.synthetic, false);
        assert.equal(boot.data.unitId, seed.unit.id);
        const answer = await cortex('ask', {
          question: 'Quantos contratos temos?',
          context: {
            version: 'cortex-context-v1',
            route: '/contratos',
            module: 'contracts',
            record: null,
            filters: {},
          },
        });
        ok(answer);
        assert.equal(answer.data.scopeKey, boot.data.scopeKey);
        assert.equal(answer.data.status, 'answered');
        assert.ok(answer.data.toolIds.includes('contracts.query'));
        assert.match(
          answer.data.results
            .flatMap((result) => result.facts)
            .map((fact) => fact.text)
            .join(' '),
          /1 contrato\(s\) na unidade DEV/,
        );
        assert.ok(answer.data.sources.length > 0);
        assert.ok(answer.data.sources.some((source) => source.id === contract.data.id));
        assert.equal(
          answer.data.sources.some((source) => source.id === otherContract.data.id),
          false,
        );
        assert.ok(
          answer.data.sources.some(
            (source) =>
              source.route?.entity === 'Contract' && source.route?.id === contract.data.id,
          ),
        );
        const audits = await entity('CortexQueryAudit', 'filter', { unit_id: seed.unit.id });
        ok(audits);
        assert.ok(audits.data.some((audit) => audit.request_id === answer.data.requestId));
        assert.equal(JSON.stringify(audits.data).includes('Quantos contratos temos?'), false);
        const before = await entity('Contract', 'get', contract.data.id);
        assert.equal(
          (await cortex('delete', { reference: { entity: 'Contract', id: contract.data.id } }))
            .status,
          400,
        );
        const after = await entity('Contract', 'get', contract.data.id);
        assert.deepEqual(after.data, before.data);
        assert.equal(
          (
            await cortex('ask', {
              unitId: 'unauthorized-unit',
              question: 'Quantos contratos temos?',
            })
          ).status,
          403,
        );
      },
    );

    await t.test(
      'HTTP boundary rejects foreign origins, missing CSRF header and direct clinical access',
      async () => {
        assert.equal(
          (
            await request('entities/Unit/list', {
              payload: { args: [] },
              headers: { Origin: 'https://external.example' },
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await request('entities/Unit/list', {
              payload: { args: [] },
              headers: { 'X-ETHRA-Client': '' },
            })
          ).status,
          403,
        );
        assert.equal((await entity('Patient', 'list')).status, 403);
        assert.equal((await gateway('missingGateway', {})).status, 404);
        assert.equal((await request('auth/update', { payload: { role: 'admin' } })).status, 403);
      },
    );

    await t.test(
      'SQLite records survive server restart, while logout invalidates file tickets',
      async () => {
        await app.close();
        app = await createLocalServer({ directory, env: { CORTEX_AI_PROVIDER: 'deterministic' } });
        origin = await app.listen(0);
        const stored = await entity('InstitutionalDocument', 'get', document.id);
        ok(stored);
        assert.equal(stored.data.file_uri, fileUri);
        const signed = await request('integrations/CreateFileSignedUrl', {
          payload: { file_uri: fileUri },
        });
        ok(signed);
        ok(await request('auth/logout'));
        const repeatLogout = await request('auth/logout');
        ok(repeatLogout);
        assert.match(repeatLogout.response.headers.get('set-cookie'), /Max-Age=0/);
        assert.equal((await request('auth/me', { method: 'GET' })).status, 401);
        assert.equal((await fetch(signed.data.signed_url)).status, 401);
      },
    );
  } finally {
    if (app) await app.close();
    const resolved = resolve(directory);
    assert.ok(
      resolved.startsWith(resolve(tmpdir()) + sep) &&
        basename(resolved).startsWith('ETHRA-local-server-'),
    );
    await rm(resolved, { recursive: true, force: true });
  }
});
