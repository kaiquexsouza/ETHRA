import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';

test('fiscal actions enforce permission, organization and complete pagination over HTTP', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ethra-fiscal-access-'));
  let app;
  try {
    app = await createLocalServer({ directory, env: {} });
    const seed = await initializeLocal({ store: app.store, auth: app.auth });
    const db = app.store.entitiesFor(null, { serviceRole: true });
    const other = await db.Organization.create({
      name: '[DEMO] Outra organização',
      status: 'active',
    });
    const profile = await db.AccessProfile.create({
      organization_id: seed.organization.id,
      name: '[DEMO] Fiscal',
      status: 'active',
      permissions: ['supplier.manage'],
    });
    const viewerProfile = await db.AccessProfile.create({
      organization_id: seed.organization.id,
      name: '[DEMO] Leitura',
      status: 'active',
      permissions: ['screen.suppliers'],
    });
    const own = await db.Supplier.bulkCreate(
      Array.from({ length: 251 }, (_, i) => ({
        organization_id: seed.organization.id,
        cnpj: 'DEMO-' + i,
        legal_name: '[DEMO] Fornecedor ' + i,
        status: 'active',
      })),
    );
    const foreign = await db.Supplier.create({
      organization_id: other.id,
      cnpj: 'DEMO-OTHER',
      legal_name: '[DEMO] Fornecedor externo',
      status: 'active',
    });
    const origin = await app.listen(0);
    async function session(name, organizationId, profileId) {
      const email = name + '@example.test',
        password = randomBytes(24).toString('base64url');
      const user = await db.User.create({
        email,
        full_name: '[DEMO] ' + name,
        role: 'user',
        status: 'active',
        organization_id: organizationId,
        access_profile_id: profileId,
      });
      await app.auth.setPassword(user.id, email, password);
      const result = await fetch(origin + '/api/local/auth/login', {
        method: 'POST',
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          'X-ETHRA-Client': 'local-runtime',
        },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(result.status, 200);
      return result.headers.get('set-cookie').split(';')[0];
    }
    const invoke = async (cookie, body) => {
      const response = await fetch(origin + '/api/local/functions/supplierComplianceGateway', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: cookie,
          'Content-Type': 'application/json',
          'X-ETHRA-Client': 'local-runtime',
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    };
    const viewer = await session('viewer', seed.organization.id, viewerProfile.id);
    assert.equal((await invoke(viewer, { action: 'daily_status' })).status, 403);
    assert.equal((await db.Supplier.get(own[0].id)).fiscal_regularity_checked_at, undefined);
    const wrongProfile = await session('wrong-profile', other.id, profile.id);
    assert.equal((await invoke(wrongProfile, { action: 'daily_status' })).status, 403);
    const manager = await session('manager', seed.organization.id, profile.id);
    assert.equal(
      (await invoke(manager, { action: 'refresh_federal', supplierId: foreign.id })).status,
      404,
    );
    assert.equal(
      (
        await invoke(manager, {
          action: 'refresh_certificate',
          certificateType: 'federal',
          supplierId: foreign.id,
        })
      ).status,
      404,
    );
    const refreshed = await invoke(manager, { action: 'daily_status' });
    assert.equal(refreshed.status, 200, JSON.stringify(refreshed.data));
    assert.equal(refreshed.data.report.suppliers, 251);
    assert.equal(refreshed.data.report.summaries, 251);
    assert.ok((await db.Supplier.get(own.at(-1).id)).fiscal_regularity_checked_at);
    assert.equal((await db.Supplier.get(foreign.id)).fiscal_regularity_checked_at, undefined);
  } finally {
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
