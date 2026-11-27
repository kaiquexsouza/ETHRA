// Generated from secureAudit/auditLedger.ts by scripts/sync-audit-ledger.mjs; do not edit.
// sha256: a251c0e8e3d79782081e8a61c8f3b46d9bf604c53e11eec6eb09f15e4239aa26
// Canonical audit ledger append. Base44 packages each gateway on its own, so this file is copied
// verbatim to every gateway that writes the ledger by scripts/sync-audit-ledger.mjs
// (auditLedger.generated.ts); `npm run check` fails if a copy drifts.
//
// The store offers no unique constraint and no compare-and-set, so a plain "read head, write
// head + 1" forks the chain when two signatures happen together. Protocol:
//   1. link to the newest VALID event and create the new one as "pending";
//   2. re-read that sequence: alone → mark "valid"; anyone else there → mark itself "void" and
//      retry after a random pause.
// Of two concurrent writers the later one always sees the earlier, so both can never become
// valid. Only valid events are linked to, and a valid event is never voided, so no event can end
// up chained to a discarded one. chain_status/void_reason/appended_at are outside the hash.

export function ledgerStableJson(value: any) {
  const seen = new WeakSet();
  const n = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(n);
    return Object.keys(v)
      .sort()
      .reduce((a: any, k) => {
        if (v[k] !== undefined) a[k] = n(v[k]);
        return a;
      }, {});
  };
  return JSON.stringify(n(value));
}

export async function ledgerSha256(value: any) {
  const b = new TextEncoder().encode(typeof value === 'string' ? value : ledgerStableJson(value));
  const d = await crypto.subtle.digest('SHA-256', b);
  return Array.from(new Uint8Array(d))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

// Fields covered by event_hash (everything the writer supplies plus the chain link).
export const LEDGER_HASHED_KEYS = [
  'organization_id',
  'unit_id',
  'sequence',
  'event_type',
  'entity_type',
  'entity_id',
  'process_id',
  'command_id',
  'actor_user_id',
  'actor_name',
  'actor_email',
  'occurred_at',
  'previous_hash',
  'payload_hash',
  'summary',
  'snapshot',
];

/** Recomputes the hash of a stored event from its hashed fields only. */
export const ledgerEventHash = (event: any) =>
  ledgerSha256(Object.fromEntries(LEDGER_HASHED_KEYS.map((key) => [key, event[key]])));

const PENDING_STALE_MS = 30_000; // an abandoned pending event stops blocking after this
const MAX_APPEND_MS = 10_000; // a writer slower than this voids itself instead of validating
const MAX_ATTEMPTS = 14;

// Events written before this protocol carry no chain_status and count as valid.
export const ledgerEventIsValid = (row: any) => !row?.chain_status || row.chain_status === 'valid';
const isStalePending = (row: any, now: number) =>
  row.chain_status === 'pending' &&
  now - Date.parse(row.appended_at || row.occurred_at || '') > PENDING_STALE_MS;

export class LedgerBusyError extends Error {
  status = 409;
  constructor() {
    super('Livro de auditoria ocupado por gravações simultâneas. Tente novamente.');
  }
}

// Filters run in the store: discarded attempts pile up at a contested position and would
// otherwise crowd the real head or a live rival out of a limited page. `null` in $in also
// matches events written before the protocol (no chain_status), unlike $nin.
const VALID_OR_LEGACY = { $in: ['valid', null] };
const NOT_VOID = { $in: ['pending', 'valid', null] };

async function validHead(db: any, organizationId: string) {
  const rows = await db.AuditLedgerEvent.filter(
    { organization_id: organizationId, chain_status: VALID_OR_LEGACY },
    '-sequence',
    20,
  );
  return (
    rows
      .filter(ledgerEventIsValid)
      .sort((a: any, b: any) => Number(b.sequence) - Number(a.sequence))[0] || null
  );
}

// Randomized exponential backoff (as in Ethernet collisions): colliding writers spread out
// instead of colliding again in lockstep. The slot is the measured duration of the attempt,
// so the spread adapts to store latency; each wait is capped at 2 s.
const pause = (attempt: number, slotMs: number) =>
  new Promise((resolve) =>
    setTimeout(resolve, Math.random() * Math.min(2000, Math.max(20, slotMs) * 2 ** attempt)),
  );

/**
 * Appends one event. `event` holds every hashed field except `sequence` and `previous_hash`,
 * which the protocol assigns. Returns the stored, valid event.
 */
export async function appendLedgerEvent(
  db: any,
  event: any,
  { maxAttempts = MAX_ATTEMPTS }: { maxAttempts?: number } = {},
) {
  const organizationId = event.organization_id;
  if (!organizationId) throw new Error('Evento de auditoria sem organização.');
  // Every stored field must be covered by event_hash: reject anything outside the hashed set.
  const unknown = Object.keys(event).filter(
    (key) => !LEDGER_HASHED_KEYS.includes(key) || key === 'sequence' || key === 'previous_hash',
  );
  if (unknown.length)
    throw new Error(`Campo fora do hash do livro de auditoria: ${unknown.join(', ')}`);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptStarted = Date.now();
    const head = await validHead(db, organizationId);
    const sequence = head ? Number(head.sequence) + 1 : 1;
    const previousHash = head?.event_hash || 'GENESIS';
    const hashed = { ...event, sequence, previous_hash: previousHash };
    const eventHash = await ledgerEventHash(hashed);
    const started = Date.now();
    const row = await db.AuditLedgerEvent.create({
      ...hashed,
      event_hash: eventHash,
      chain_status: 'pending',
      appended_at: new Date(started).toISOString(),
    });
    const now = Date.now();
    const rivals = (
      await db.AuditLedgerEvent.filter(
        { organization_id: organizationId, sequence, chain_status: NOT_VOID },
        'id',
        50,
      )
    ).filter((other: any) => other.id !== row.id && !isStalePending(other, now));
    if (!rivals.length && now - started < MAX_APPEND_MS) {
      await db.AuditLedgerEvent.update(row.id, { chain_status: 'valid' });
      return { ...row, chain_status: 'valid' };
    }
    await db.AuditLedgerEvent.update(row.id, {
      chain_status: 'void',
      void_reason: rivals.length ? 'sequence_collision' : 'slow_append',
    });
    await pause(attempt, Date.now() - attemptStarted);
  }
  throw new LedgerBusyError();
}
