import { deny, readAll } from './unitAccess.ts';

const queues = new Map<string, Promise<void>>();
export async function withProcessActionLock(key: string, run: () => Promise<Response>) {
  const previous = queues.get(key) || Promise.resolve();
  let release: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(key, current);
  await previous;
  try {
    return await run();
  } finally {
    release!();
    if (queues.get(key) === current) queues.delete(key);
  }
}
const same = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const matchesState = (row: any, expected: any) =>
  Object.entries(expected).every(([key, value]) => same(row[key], value));
const conflict = () =>
  deny(
    'A retomada do atesto exige conciliação: o processo ou a trilha mudou após a tentativa original. Não reenvie com outro identificador.',
    409,
  );
const stateKeys = new Set([
  'status',
  'current_stage',
  'current_department_id',
  'current_responsible_user_id',
  'coordinator_approval_status',
  'coordinator_approved_by_user_id',
  'coordinator_approved_by_name',
  'coordinator_approved_at',
  'returned_reason',
  'rejection_reason',
  'closed_at',
  'last_movement_at',
]);

export function attestationRecovery(process: any, previous: any, patch: any, hash: string) {
  const journal = previous?.result?.attestation_recovery;
  const intended =
    process.process_type === 'purchase' &&
    process.current_stage === 'awaiting_attestation' &&
    patch?.current_stage === 'finance_payment';
  if (!journal) {
    // Older failed commands have no trustworthy initial state/movement marker.
    if (intended && previous) throw conflict();
    return { process, journal: null };
  }
  if (
    journal.version !== 1 ||
    journal.organization_id !== process.organization_id ||
    journal.unit_id !== process.unit_id ||
    journal.process_id !== process.id ||
    previous.result.request_hash !== hash ||
    !journal.before ||
    !journal.after ||
    journal.before.current_stage !== 'awaiting_attestation' ||
    journal.after.current_stage !== 'finance_payment' ||
    process.process_type !== 'purchase' ||
    !Number.isFinite(Date.parse(journal.occurred_at)) ||
    Object.keys(journal.before).some((key) => !stateKeys.has(key)) ||
    Object.keys(journal.after).some((key) => !stateKeys.has(key)) ||
    (!matchesState(process, journal.before) && !matchesState(process, journal.after))
  )
    throw conflict();
  return { process: { ...process, ...journal.before }, journal };
}
export function createAttestationJournal(process: any, patch: any, occurredAt: string) {
  const after = Object.fromEntries(Object.entries(patch).filter(([key]) => stateKeys.has(key)));
  after.last_movement_at = occurredAt;
  const keys = new Set([
    ...Object.keys(after),
    'status',
    'current_stage',
    'current_department_id',
    'current_responsible_user_id',
  ]);
  const before = Object.fromEntries([...keys].map((key) => [key, process[key] ?? null]));
  // Include unchanged ownership/state fields in the expected target, too.
  return {
    version: 1,
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    occurred_at: occurredAt,
    before,
    after: { ...before, ...after },
  };
}
export async function recoverAttestationMovement(
  db: any,
  process: any,
  user: any,
  commandId: string,
  hash: string,
  journal: any,
  execution: any,
) {
  if (!execution) return null;
  const id = execution.result?.movement_id;
  const rows = (
    await readAll(
      db.ProcessMovement,
      {
        organization_id: process.organization_id,
        unit_id: process.unit_id,
        process_id: process.id,
      },
      'id',
      undefined,
      2000,
    )
  ).filter((row: any) => row.snapshot?.command_id === commandId);
  if (rows.length > 1) throw conflict();
  const movement = rows[0] || null;
  if (id && (!movement || movement.id !== id)) throw conflict();
  if (
    movement &&
    (movement.organization_id !== process.organization_id ||
      movement.unit_id !== process.unit_id ||
      movement.process_id !== process.id ||
      movement.user_id !== user.id ||
      movement.snapshot?.command_id !== commandId ||
      movement.snapshot?.request_hash !== hash ||
      movement.from_stage !== journal.before.current_stage ||
      movement.to_stage !== journal.after.current_stage ||
      movement.occurred_at !== journal.occurred_at)
  )
    throw conflict();
  return movement;
}

export async function rollbackAttestationIfOwned(db: any, process: any, journal: any) {
  const current = await db.Process.filter(
    {
      id: process.id,
      organization_id: process.organization_id,
      unit_id: process.unit_id,
    },
    'id',
    2,
  );
  if (current.length !== 1) throw conflict();
  if (matchesState(current[0], journal.before)) return;
  // Never overwrite a later movement or a different actor's state.
  if (!matchesState(current[0], journal.after)) throw conflict();
  await db.Process.update(process.id, journal.before);
}
