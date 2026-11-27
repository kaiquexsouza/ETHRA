import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ledger = await import('../base44/functions/secureAudit/auditLedger.ts');
const { appendLedgerEvent, ledgerEventHash, ledgerEventIsValid, LedgerBusyError } = ledger;

const org = 'org-ledger';
const baseEvent = (i) => ({
  organization_id: org,
  unit_id: 'unit-1',
  event_type: 'test_event',
  entity_type: 'test',
  entity_id: `entity-${i}`,
  process_id: '',
  command_id: `cmd-${i}`,
  actor_user_id: 'user-1',
  actor_name: 'TEST ONLY',
  actor_email: 'test@test.invalid',
  occurred_at: new Date().toISOString(),
  payload_hash: `payload-${i}`,
  summary: `TEST ONLY ${i}`,
  snapshot: { i },
});

// Linearizable in-memory store: each call waits a random latency, takes effect atomically, then
// waits again before returning — the interleaving that forks a naive "read head, write head + 1".
function store({ latency = 6, seed = 1 } = {}) {
  let rnd = seed;
  const random = () => ((rnd = (rnd * 16807) % 2147483647) - 1) / 2147483646;
  const wait = () => new Promise((r) => setTimeout(r, Math.floor(random() * latency)));
  const rows = [];
  let id = 0;
  const matches = (row, query) =>
    Object.entries(query).every(([key, value]) =>
      value && typeof value === 'object' && Array.isArray(value.$in)
        ? value.$in.includes(row[key] ?? null)
        : String(row[key]) === String(value),
    );
  const api = {
    async filter(query = {}, sort = 'id', limit = 50) {
      await wait();
      let out = rows.filter((row) => matches(row, query));
      if (sort === '-sequence') out = [...out].sort((a, b) => b.sequence - a.sequence);
      out = structuredClone(out.slice(0, limit));
      await wait();
      return out;
    },
    async create(data) {
      await wait();
      const row = { ...structuredClone(data), id: `ev-${String(++id).padStart(4, '0')}` };
      rows.push(row);
      await wait();
      return structuredClone(row);
    },
    async update(rowId, data) {
      await wait();
      Object.assign(
        rows.find((row) => row.id === rowId),
        structuredClone(data),
      );
      await wait();
    },
  };
  return { db: { AuditLedgerEvent: api }, rows };
}

async function assertChain(rows, expected) {
  const valid = rows.filter(ledgerEventIsValid).sort((a, b) => a.sequence - b.sequence);
  assert.equal(valid.length, expected, 'every append yields exactly one valid event');
  assert.deepEqual(
    valid.map((row) => row.sequence),
    Array.from({ length: expected }, (_, i) => i + 1),
    'valid sequences are unique and gapless',
  );
  for (const [index, row] of valid.entries()) {
    assert.equal(await ledgerEventHash(row), row.event_hash, `hash of #${row.sequence}`);
    assert.equal(
      row.previous_hash,
      index ? valid[index - 1].event_hash : 'GENESIS',
      `link of #${row.sequence}`,
    );
  }
  assert.equal(
    rows.filter((row) => row.chain_status === 'pending').length,
    0,
    'no event is left pending',
  );
}

test('sequential appends build one valid chain', async () => {
  const { db, rows } = store({ latency: 1 });
  for (let i = 0; i < 5; i++) await appendLedgerEvent(db, baseEvent(i));
  await assertChain(rows, 5);
  assert.equal(rows.length, 5, 'no retries without concurrency');
});

test('20 concurrent appends never fork the chain', async () => {
  for (const seed of [7]) {
    const { db, rows } = store({ latency: 4, seed });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => appendLedgerEvent(db, baseEvent(i))),
    );
    await assertChain(rows, 20);
    assert.equal(new Set(results.map((row) => row.id)).size, 20);
    assert.ok(
      rows.filter((row) => row.chain_status === 'void').every((row) => row.void_reason),
      'discarded attempts say why',
    );
  }
});

test('contrast: the previous read-then-write append forks under the same load', async () => {
  const { db, rows } = store({ latency: 8, seed: 7 });
  await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const previous = (
        await db.AuditLedgerEvent.filter({ organization_id: org }, '-sequence', 1)
      )[0];
      await db.AuditLedgerEvent.create({
        ...baseEvent(i),
        sequence: (previous?.sequence || 0) + 1,
      });
    }),
  );
  const sequences = rows.map((row) => row.sequence);
  assert.ok(new Set(sequences).size < sequences.length, 'duplicate sequences = forked chain');
});

test('events written before the protocol count as valid links', async () => {
  const { db, rows } = store({ latency: 1 });
  const legacy = { ...baseEvent('legacy'), sequence: 1, previous_hash: 'GENESIS' };
  legacy.event_hash = await ledgerEventHash(legacy);
  rows.push({ ...legacy, id: 'legacy-1' });
  const row = await appendLedgerEvent(db, baseEvent(1));
  assert.equal(row.sequence, 2);
  assert.equal(row.previous_hash, legacy.event_hash);
});

test('an abandoned pending event does not block the ledger forever', async () => {
  const { db, rows } = store({ latency: 1 });
  await appendLedgerEvent(db, baseEvent(0));
  rows.push({
    ...baseEvent('crashed'),
    id: 'crashed-1',
    sequence: 2,
    previous_hash: rows[0].event_hash,
    event_hash: 'x',
    chain_status: 'pending',
    appended_at: new Date(Date.now() - 60_000).toISOString(),
  });
  const row = await appendLedgerEvent(db, baseEvent(1));
  assert.equal(row.sequence, 2);
  assert.equal(row.chain_status, 'valid');
});

test('a live rival keeps the writer retrying and finally reports busy', async () => {
  const { db, rows } = store({ latency: 1 });
  rows.push({
    ...baseEvent('rival'),
    id: 'rival-1',
    sequence: 1,
    previous_hash: 'GENESIS',
    event_hash: 'y',
    chain_status: 'pending',
    appended_at: new Date(Date.now() + 3_600_000).toISOString(), // never stale during the test
  });
  await assert.rejects(appendLedgerEvent(db, baseEvent(1), { maxAttempts: 3 }), LedgerBusyError);
  assert.ok(rows.filter((row) => row.chain_status === 'void').length >= 1);
  assert.equal(rows.filter((row) => row.chain_status === 'valid').length, 0);
});

test('fields outside the hash are refused', async () => {
  const { db } = store({ latency: 1 });
  await assert.rejects(appendLedgerEvent(db, { ...baseEvent(1), sequence: 9 }), /fora do hash/);
  await assert.rejects(appendLedgerEvent(db, { ...baseEvent(1), extra_note: 'x' }), /fora do hash/);
});

test('every ledger writer goes through the protocol (no direct create)', () => {
  const root = 'base44/functions/';
  const offenders = [];
  for (const gateway of fs.readdirSync(root)) {
    for (const file of fs.readdirSync(root + gateway, { recursive: true })) {
      const name = String(file);
      if (!name.endsWith('.ts') || name.endsWith('auditLedger.ts')) continue;
      if (name.endsWith('auditLedger.generated.ts')) continue;
      if (/AuditLedgerEvent\.create\(/.test(fs.readFileSync(`${root}${gateway}/${name}`, 'utf8')))
        offenders.push(`${gateway}/${name}`);
    }
  }
  assert.deepEqual(offenders, []);
});
