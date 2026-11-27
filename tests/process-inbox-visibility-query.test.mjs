import test from 'node:test';
import assert from 'node:assert/strict';
import { createDataStore } from '../server/local/data.mjs';
import {
  canSee,
  visibilityQuery,
  activeQuery,
  terminalQuery,
  isTerminal,
} from '../base44/functions/processInboxGateway/policy.ts';

// TEST ONLY: the inbox narrows rows in the database with visibilityQuery(). It must
// select exactly what canSee() allows — never more (leak) and never less (missing
// work) — for every profile, on the real local SQLite query engine.
const STAGES = [
  'request',
  'coordinator_approval',
  'department_analysis',
  'pricing',
  'quotations',
  'supplier_documents',
  'purchase_completed',
  'finance_processing',
  'awaiting_delivery',
  'receiving',
  'awaiting_attestation',
  'finance_payment',
  'paid',
  'market_research',
  'contract_documents',
  'draft',
  'legal_review',
  'legal_adjustment',
  'formalization',
  'signatures',
  'contract_monitoring',
  'renewal',
  'closed',
];
const STATUSES = [
  'pending_coordinator_approval',
  'in_review',
  'in_progress',
  'approved',
  'returned',
  'rejected',
  'completed',
  'cancelled',
];
const USERS = ['u1', 'u2', 'u3', 'u4'];
const DEPARTMENTS = ['d1', 'd2', 'd3', 'd4'];
let seed = 7;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const maybe = (value, chance = 0.5) => (random() < chance ? value : undefined);

const PROFILES = {
  requester: ['screen.protocols', 'process.create', 'process.view'],
  chief: ['screen.protocols', 'process.view', 'process.approve.origin'],
  purchasing: ['screen.purchases', 'purchase.manage', 'process.view'],
  finance: ['screen.finance', 'finance.manage', 'process.view'],
  warehouse: ['screen.inventory', 'inventory.manage'],
  contracts: ['screen.contracts', 'contract.manage'],
  legal: ['screen.protocols', 'legal.opinion.create'],
  none: ['screen.dashboard'],
  auditor: ['audit.view', 'screen.protocols'],
  admin: ['*'],
};

test('visibilityQuery selects exactly the processes canSee() allows', async (t) => {
  const store = createDataStore();
  t.after(() => store.close());
  const db = store.entitiesFor(null, { serviceRole: true });
  const rows = Array.from({ length: 1500 }, (_, index) => ({
    id: `P${index}`,
    organization_id: 'org',
    unit_id: 'unit',
    process_type: pick(['purchase', 'contracting']),
    year: 2026,
    sequence: index + 1,
    protocol_number: `T-${index}`,
    requester_user_id: pick(USERS),
    requester_name: 'TEST',
    requester_department_id: pick(DEPARTMENTS),
    target_department_id: maybe(pick(DEPARTMENTS), 0.8),
    current_department_id: maybe(pick(DEPARTMENTS), 0.8),
    current_responsible_user_id: maybe(pick(USERS), 0.3),
    coordinator_user_id: maybe(pick(USERS), 0.6),
    coordinator_approval_status: pick(['pending', 'approved', 'returned', 'rejected']),
    participant_user_ids: maybe([pick(USERS)], 0.4),
    participant_department_ids: maybe([pick(DEPARTMENTS), pick(DEPARTMENTS)], 0.4),
    subject: 'TEST',
    description: 'TEST',
    priority: 'normal',
    status: pick(STATUSES),
    current_stage: pick(STAGES),
    opened_at: '2026-11-13T10:00:00Z',
    last_movement_at: '2026-11-13T10:00:00Z',
  }));
  for (const row of rows)
    for (const key of Object.keys(row)) if (row[key] === undefined) delete row[key];
  for (let start = 0; start < rows.length; start += 500)
    await db.Process.bulkCreate(rows.slice(start, start + 500));

  let checked = 0;
  for (const [profile, permissions] of Object.entries(PROFILES))
    for (const userId of [...USERS, 'stranger'])
      for (const departmentId of [...DEPARTMENTS, '']) {
        const user = { id: userId, department_id: departmentId };
        const visibility = visibilityQuery(user, permissions);
        const selected = new Set(
          (await db.Process.filter(visibility ? visibility : {}, 'id', 5000, 0, ['id'])).map(
            (row) => row.id,
          ),
        );
        const expected = rows.filter((row) => canSee(row, user, permissions)).map((row) => row.id);
        const leaked = [...selected].filter((id) => !expected.includes(id));
        const missing = expected.filter((id) => !selected.has(id));
        assert.deepEqual(
          { leaked: leaked.slice(0, 5), missing: missing.slice(0, 5) },
          { leaked: [], missing: [] },
          `${profile} user=${userId} dept=${departmentId || '-'}`,
        );
        checked += 1;
      }
  assert.ok(checked >= 250);
});

test('active/terminal queries split processes exactly like isTerminal()', async (t) => {
  const store = createDataStore();
  t.after(() => store.close());
  const db = store.entitiesFor(null, { serviceRole: true });
  const rows = [];
  for (const status of STATUSES)
    for (const stage of STAGES)
      rows.push({
        id: `${status}-${stage}`,
        organization_id: 'org',
        unit_id: 'unit',
        process_type: 'purchase',
        year: 2026,
        sequence: rows.length + 1,
        protocol_number: `T-${rows.length}`,
        requester_user_id: 'u1',
        requester_name: 'TEST',
        requester_department_id: 'd1',
        subject: 'TEST',
        description: 'TEST',
        priority: 'normal',
        status,
        current_stage: stage,
        opened_at: '2026-11-13T10:00:00Z',
        last_movement_at: '2026-11-13T10:00:00Z',
      });
  await db.Process.bulkCreate(rows);
  const ids = async (query) =>
    new Set((await db.Process.filter(query, 'id', 5000, 0, ['id'])).map((row) => row.id));
  const active = await ids(activeQuery);
  const terminal = await ids(terminalQuery);
  for (const row of rows) {
    assert.equal(terminal.has(row.id), isTerminal(row), row.id);
    assert.equal(active.has(row.id), !isTerminal(row), row.id);
  }
});
