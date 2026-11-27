// Reproducible benchmark for the sector inbox and protocol directory.
// Uses a throw-away local database with synthetic [DEMO] data; never touches .ethra-local.
// Usage: node scripts/bench-inbox.mjs [1000,4000,5000,10000]
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';
import { sessionCookie } from '../server/local/auth.mjs';

const sizes = (process.argv[2] || '1000,4000,5000,10000').split(',').map(Number);
const ACTIVE_SHARE = 0.25; // most processes of a real hospital are closed history
const STAGES = [
  ['coordinator_approval', 'pending_coordinator_approval'],
  ['department_analysis', 'in_review'],
  ['pricing', 'in_progress'],
  ['finance_processing', 'in_progress'],
  ['awaiting_delivery', 'in_progress'],
  ['awaiting_attestation', 'in_progress'],
  ['finance_payment', 'in_progress'],
];

async function scenario(total) {
  const directory = await mkdtemp(join(tmpdir(), 'ethra-bench-inbox-'));
  const app = await createLocalServer({ directory, env: { CORTEX_AI_PROVIDER: 'deterministic' } });
  try {
    const password = randomBytes(18).toString('base64url');
    const seed = await initializeLocal({
      store: app.store,
      auth: app.auth,
      password,
      directory: null,
    });
    const db = app.store.entitiesFor(null, { serviceRole: true });
    const org = seed.organization.id;
    const unit = seed.unit.id;
    const [pharmacy, purchasing] = await db.Department.bulkCreate(
      ['Farmácia', 'Compras'].map((name) => ({ organization_id: org, name, status: 'active' })),
    );
    const profile = await db.AccessProfile.create({
      organization_id: org,
      name: '[DEMO] Compras',
      status: 'active',
      permissions: ['screen.purchases', 'screen.protocols', 'process.view', 'purchase.manage'],
    });
    const buyer = await db.User.create({
      email: 'buyer@bench.invalid',
      full_name: '[DEMO] Comprador',
      role: 'user',
      status: 'active',
      organization_id: org,
      department_id: purchasing.id,
      access_profile_id: profile.id,
    });
    await db.UserUnit.create({ user_id: buyer.id, organization_id: org, unit_id: unit });
    await app.auth.setPassword(buyer.id, buyer.email, password);

    const now = Date.now();
    for (let start = 0; start < total; start += 1000) {
      const batch = [];
      for (let i = start; i < Math.min(total, start + 1000); i += 1) {
        const active = i % Math.round(1 / ACTIVE_SHARE) === 0;
        const [stage, status] = active ? STAGES[i % STAGES.length] : ['paid', 'completed'];
        const at = new Date(now - (total - i) * 60000).toISOString();
        batch.push({
          id: `P-${i}`,
          organization_id: org,
          unit_id: unit,
          process_type: 'purchase',
          year: 2026,
          sequence: i + 1,
          protocol_number: `DEV-2026-${String(i + 1).padStart(6, '0')}`,
          requester_user_id: 'someone',
          requester_name: '[DEMO] Solicitante',
          requester_department_id: pharmacy.id,
          target_department_id: purchasing.id,
          current_department_id: active ? purchasing.id : pharmacy.id,
          coordinator_approval_status: 'approved',
          subject: `[DEMO] Compra ${i}`,
          description: '[DEMO]',
          priority: 'normal',
          status,
          current_stage: stage,
          opened_at: at,
          last_movement_at: at,
        });
      }
      await db.Process.bulkCreate(batch);
      const movements = batch.flatMap((process, index) =>
        [0, 1, 2].map((n) => ({
          organization_id: org,
          unit_id: unit,
          process_id: process.id,
          movement_type: n === 0 ? 'created' : 'stage_changed',
          from_stage: n === 0 ? '' : 'coordinator_approval',
          to_stage: n === 0 ? 'coordinator_approval' : process.current_stage,
          from_department_id: pharmacy.id,
          to_department_id: process.current_department_id,
          user_id: 'someone',
          user_name: '[DEMO]',
          occurred_at: process.opened_at,
          signature_id: `S-${start + index}-${n}`,
          snapshot: {},
        })),
      );
      for (let m = 0; m < movements.length; m += 1000)
        await db.ProcessMovement.bulkCreate(movements.slice(m, m + 1000));
    }

    const results = {};
    for (const [label, user] of [
      ['admin', seed.user],
      ['compras', buyer],
    ]) {
      const { token } = await app.auth.login(user.email, password);
      const session = app.auth.authenticate(new Headers({ cookie: sessionCookie(token) }));
      const context = {
        user: await db.User.get(user.id),
        session,
        store: app.store,
        files: app.files,
        origin: 'http://127.0.0.1:4173',
        depth: 0,
      };
      await app.gateways.invoke('sessionGateway', { action: 'claim' }, context);
      for (const action of ['workspace', 'list_protocols']) {
        const started = performance.now();
        const response = await app.gateways.invoke(
          'processInboxGateway',
          { action, unitId: unit },
          context,
        );
        const elapsed = Math.round(performance.now() - started);
        const data = await response.json();
        const bytes = Buffer.byteLength(JSON.stringify(data));
        results[`${label}:${action}`] = response.ok
          ? `${elapsed} ms, ${data.processes?.length ?? 0} linhas, ${Math.round(bytes / 1024)} KB`
          : `HTTP ${response.status} em ${elapsed} ms (${data.error})`;
      }
    }
    return results;
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
}

for (const total of sizes) {
  const results = await scenario(total);
  console.log(`\n${total} processos (${Math.round(total * ACTIVE_SHARE)} ativos):`);
  for (const [key, value] of Object.entries(results)) console.log(`  ${key.padEnd(24)} ${value}`);
}
