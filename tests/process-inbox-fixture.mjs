import { build } from 'esbuild';

const clone = (value) => structuredClone(value);
// Same operator semantics as the local SQLite data port (server/local/data/query.mjs):
// equality on a list field means "contains"; $nin/$ne include missing values.
function equals(field, expected) {
  return Array.isArray(field) ? field.includes(expected) : (field ?? null) === expected;
}
function matches(row, query) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '$and') return value.every((part) => matches(row, part));
    if (key === '$or') return value.some((part) => matches(row, part));
    if (value && typeof value === 'object' && !Array.isArray(value))
      return Object.entries(value).every(([operator, operand]) => {
        if (operator === '$in') return operand.some((item) => equals(row[key], item));
        if (operator === '$nin') return !operand.some((item) => equals(row[key], item));
        if (operator === '$ne') return !equals(row[key], operand);
        throw new Error('Unsupported TEST filter operator: ' + operator);
      });
    return equals(row[key], value);
  });
}
export function storage(initial) {
  const state = clone(initial);
  const writes = [];
  const calls = [];
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0, fields) {
            calls.push({ entity: name, query, skip });
            const desc = sort.startsWith('-');
            const field = desc ? sort.slice(1) : sort;
            const rows = state[name]
              .filter((row) => matches(row, query))
              .sort(
                (a, b) =>
                  String(a[field] || '').localeCompare(String(b[field] || '')) * (desc ? -1 : 1),
              )
              .slice(skip, skip + limit);
            return clone(
              fields
                ? rows.map((row) =>
                    Object.fromEntries(
                      fields.filter((key) => key in row).map((key) => [key, row[key]]),
                    ),
                  )
                : rows,
            );
          },
          async create(data) {
            const row = { ...clone(data), id: `${String(name)}-${state[name].length + 1}` };
            state[name].push(row);
            writes.push({ entity: name, data: clone(row) });
            return clone(row);
          },
          async update() {
            throw new Error('Inbox must not update operational records.');
          },
          async delete() {
            throw new Error('Inbox must not delete operational records.');
          },
        };
      },
    },
  );
  return { db, state, writes, calls };
}

const bundle = await build({
  entryPoints: ['base44/functions/processInboxGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'inbox-isolated-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'inbox-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'inbox-test' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__inboxTestClient;',
        }));
      },
    },
  ],
});
let handler;
const oldDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    handler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = oldDeno;

export const user = {
  id: 'operator',
  role: 'user',
  status: 'active',
  organization_id: 'org',
  department_id: 'purchasing',
  access_profile_id: 'profile',
};
export const permissions = [
  'screen.purchases',
  'screen.protocols',
  'process.view',
  'purchase.manage',
];
export const process = {
  id: 'request-1',
  organization_id: 'org',
  unit_id: 'unit',
  process_type: 'purchase',
  year: 2026,
  protocol_number: 'TEST-2026-001',
  subject: 'TEST ONLY Notebook',
  description: 'PRIVATE_DESCRIPTION_NOT_FOR_NOTIFICATIONS',
  requester_user_id: 'requester',
  requester_name: 'TEST ONLY Requester',
  requester_department_id: 'origin',
  target_department_id: 'purchasing',
  current_department_id: 'purchasing',
  coordinator_user_id: 'coordinator',
  coordinator_approval_status: 'approved',
  current_stage: 'department_analysis',
  status: 'in_review',
  opened_at: '2026-09-22T10:00:00Z',
  last_movement_at: '2026-09-22T10:10:00Z',
};
export const arrival = {
  id: 'arrival-1',
  organization_id: 'org',
  unit_id: 'unit',
  process_id: process.id,
  from_stage: 'coordinator_approval',
  to_stage: 'department_analysis',
  from_department_id: 'origin',
  to_department_id: 'purchasing',
  movement_type: 'coordinator_approved',
  occurred_at: '2026-09-22T10:10:00Z',
  signature_id: 'signature-1',
  snapshot: { status_before: 'pending_coordinator_approval', status_after: 'in_review' },
};
export function seed(patch = {}) {
  return {
    Organization: [
      { id: 'org', status: 'active' },
      { id: 'foreign', status: 'active' },
    ],
    Unit: [
      { id: 'unit', organization_id: 'org', code: 'TEST', status: 'active' },
      { id: 'unit-other', organization_id: 'org', code: 'OTHER', status: 'active' },
      { id: 'unit-foreign', organization_id: 'foreign', code: 'FOREIGN', status: 'active' },
    ],
    AccessProfile: [{ id: 'profile', organization_id: 'org', status: 'active', permissions }],
    UserUnit: [{ user_id: user.id, organization_id: 'org', unit_id: 'unit', status: 'active' }],
    Department: [
      { id: 'origin', organization_id: 'org', name: 'TEST ONLY Origin' },
      { id: 'purchasing', organization_id: 'org', name: 'TEST ONLY Purchasing' },
    ],
    Process: [process],
    ProcessMovement: [arrival],
    ProcessInboxReceipt: [],
    ...patch,
  };
}
export async function invoke(store, actor = user, body = { action: 'workspace', unitId: 'unit' }) {
  globalThis.__inboxTestClient = {
    auth: { me: async () => actor },
    asServiceRole: { entities: store.db },
  };
  const response = await handler(
    new Request('https://test.invalid/inbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, data: await response.json() };
}
export const ackBody = (row) => ({
  action: 'acknowledge',
  unitId: row.unit_id,
  processId: row.id,
  sectorKey: row.sector_key,
  deliveryKey: row.delivery_key,
});
