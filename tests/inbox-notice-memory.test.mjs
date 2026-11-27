import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInboxNoticeMemory,
  sectorInboxScope,
} from '../src/components/app/inboxNoticeMemory.js';
import { storage as backendStorage, seed, invoke } from './process-inbox-fixture.mjs';
const session = () => {
  let value = null;
  return {
    getItem: () => value,
    setItem: (_, next) => {
      value = next;
    },
    value: () => value,
  };
};
const context = {
  user: { id: 'actor', organization_id: 'org', role: 'user', access_profile_id: 'profile' },
  unitId: 'unit-a',
  personaCode: 'purchasing',
  permissions: ['screen.purchases', 'purchase.manage'],
};
const scopeKey = sectorInboxScope(context);
const row = {
  delivery_key: 'request:purchases:arrival1',
  unread: true,
  recipient: true,
  sector_key: 'purchases',
  arrived_at: '2026-09-24T04:00:00Z',
};
const sectors = [{ key: 'purchases', path: '/compras', unread: 1 }];
const input = (rows = [row], scope = scopeKey) => ({ scopeKey: scope, rows, sectors });
const create = (store = session()) => createInboxNoticeMemory({ storage: () => store });

test('a repeated refresh and a remounted session do not replay the same arrival', () => {
  const store = session(),
    tracker = create(store);
  assert.equal(tracker.observe(input()), '/compras');
  assert.equal(tracker.observe(input([{ ...row }])), '');
  assert.equal(create(store).observe(input()), '');
});
test('a new delivery is announced even when the unread total is unchanged', () => {
  const tracker = create();
  tracker.observe(input());
  assert.equal(
    tracker.observe(
      input([
        { ...row, delivery_key: 'request:purchases:arrival2', arrived_at: '2026-09-24T04:05:00Z' },
      ]),
    ),
    '/compras',
  );
});
test('presentation memory preserves row data and stores only scoped delivery IDs', () => {
  const store = session(),
    tracker = create(store);
  const privateRow = Object.freeze({
    ...row,
    subject: 'PRIVATE_SUBJECT',
    requester_name: 'PRIVATE_NAME',
    description: 'PRIVATE_NARRATIVE',
  });
  tracker.observe(input(Object.freeze([privateRow])));
  assert.equal(privateRow.unread, true);
  const saved = JSON.parse(store.value());
  assert.deepEqual(Object.keys(saved).sort(), ['keys', 'scope', 'version']);
  assert.deepEqual(saved.keys, [row.delivery_key]);
  assert.equal(store.value().includes('PRIVATE_'), false);
  assert.equal(store.value().includes('arrived_at'), false);
});
test('actor, organization, unit, persona, role and actual versus preview never share suppression', () => {
  for (const other of [
    { ...context, user: { ...context.user, id: 'other' } },
    { ...context, user: { ...context.user, organization_id: 'other' } },
    { ...context, user: { ...context.user, role: 'admin' } },
    { ...context, user: { ...context.user, access_profile_id: 'other' } },
    { ...context, unitId: 'unit-b' },
    { ...context, personaCode: 'other' },
    { ...context, simulation: true },
    { ...context, permissions: ['screen.protocols'] },
  ]) {
    const store = session(),
      tracker = create(store);
    tracker.observe(input());
    const otherScope = sectorInboxScope(other);
    assert.notEqual(otherScope, scopeKey);
    assert.equal(tracker.observe(input([row], otherScope)), '/compras');
    assert.equal(JSON.parse(store.value()).scope, otherScope);
    assert.equal(tracker.observe(input()), '/compras');
  }
});
test('permission ordering alone does not create a new context', () => {
  assert.equal(
    sectorInboxScope({ ...context, permissions: [...context.permissions].reverse() }),
    scopeKey,
  );
});
test('nonrecipient and already read rows do not generate or preempt a later arrival', () => {
  const tracker = create();
  assert.equal(tracker.observe(input([{ ...row, recipient: false }])), '');
  assert.equal(tracker.observe(input([{ ...row, unread: false }])), '');
  assert.equal(tracker.observe(input()), '/compras');
});
test('unavailable storage retains safe in-memory behavior without failing the workspace', () => {
  const tracker = create({
    getItem: () => {
      throw new Error('TEST ONLY unavailable');
    },
    setItem: () => {
      throw new Error('TEST ONLY full');
    },
  });
  assert.equal(tracker.observe(input()), '/compras');
  assert.equal(tracker.observe(input()), '');
});
test('malformed persisted memory is discarded without suppressing real arrivals', () => {
  for (const raw of [
    '{',
    JSON.stringify({ version: 1, scope: scopeKey, keys: [{}] }),
    JSON.stringify({ version: 2, scope: scopeKey, keys: [row.delivery_key] }),
  ]) {
    const store = session();
    store.setItem('', raw);
    assert.equal(create(store).observe(input()), '/compras');
  }
});
test('5000 isolated deliveries remain bounded and are not reannounced on refresh', () => {
  const store = session(),
    tracker = create(store);
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    ...row,
    delivery_key: `request${i}:purchases:arrival1`,
  }));
  assert.equal(tracker.observe(input(rows)), '/compras');
  assert.equal(JSON.parse(store.value()).keys.length, 5000);
  assert.equal(create(store).observe(input(rows)), '');
  tracker.observe(input([row]));
  assert.deepEqual(JSON.parse(store.value()).keys, [row.delivery_key]);
});
test('missing or external sector routes cannot open a notification destination', () => {
  const tracker = create();
  for (const path of ['https://example.invalid', '//example.invalid']) {
    assert.equal(tracker.observe({ ...input(), sectors: [{ key: 'purchases', path }] }), '');
  }
  assert.equal(tracker.observe(input()), '/compras');
});
test('notification observation does not acknowledge any gateway row or change authoritative unread counts', async () => {
  const store = backendStorage(seed());
  const before = (await invoke(store)).data;
  const tracker = create();
  assert.equal(
    tracker.observe({ scopeKey, rows: before.processes, sectors: before.sectors }),
    '/compras',
  );
  assert.equal(tracker.observe({ scopeKey, rows: before.processes, sectors: before.sectors }), '');
  const after = (await invoke(store)).data;
  assert.deepEqual(after.sectors, before.sectors);
  assert.equal(after.processes[0].unread, true);
  assert.deepEqual(store.writes, []);
});
