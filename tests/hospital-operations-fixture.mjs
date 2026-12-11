import { matchesEntityFilter as matches } from './entity-filter-fixture.mjs';
import fs from 'node:fs';
import { build } from 'esbuild';
const copy = (value) => structuredClone(value);
const schemas = new Map();
function validate(name, row) {
  const path = `base44/entities/${name}.jsonc`;
  if (!schemas.has(name) && fs.existsSync(path))
    schemas.set(name, JSON.parse(fs.readFileSync(path, 'utf8')));
  const schema = schemas.get(name);
  if (!schema) return;
  for (const key of schema.required || [])
    if (row[key] === undefined || row[key] === null)
      throw new Error(`TEST schema: ${name}.${key} required`);
  for (const [key, field] of Object.entries(schema.properties || {})) {
    if (row[key] === undefined) continue;
    if (row[key] === null) throw new Error(`TEST schema: ${name}.${key} null`);
    if (field.enum && !field.enum.includes(row[key]))
      throw new Error(`TEST schema: ${name}.${key} enum ${row[key]}`);
    if (field.format && row[key] && !Number.isFinite(Date.parse(row[key])))
      throw new Error(`TEST schema: ${name}.${key} date`);
  }
}
export function storage(initial = {}) {
  const state = copy(initial),
    writes = [],
    failNext = [];
  const checkFailure = (entity, operation) => {
    const index = failNext.findIndex((x) => x.entity === entity && x.operation === operation);
    if (index >= 0) {
      failNext.splice(index, 1);
      throw new Error('TEST ONLY injected failure');
    }
  };
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0, fields) {
            let rows = state[name].filter((row) => matches(row, query));
            const desc = sort?.startsWith('-');
            const field = desc ? sort.slice(1) : sort;
            rows.sort(
              (a, b) =>
                String(a[field] || '').localeCompare(String(b[field] || '')) * (desc ? -1 : 1),
            );
            rows = rows.slice(skip, skip + limit);
            return copy(
              fields
                ? rows.map((row) =>
                    Object.fromEntries(
                      fields.filter((key) => key in row).map((key) => [key, row[key]]),
                    ),
                  )
                : rows,
            );
          },
          async create(payload) {
            checkFailure(name, 'create');
            const row = {
              ...copy(payload),
              id: `fixture-${String(name)}-${state[name].length + 1}`,
            };
            validate(name, row);
            state[name].push(row);
            writes.push({ entity: name, operation: 'create', row: copy(row) });
            return copy(row);
          },
          async update(id, patch) {
            checkFailure(name, 'update');
            const row = state[name].find((x) => x.id === id);
            if (!row) throw new Error(`Missing ${String(name)} ${id}`);
            const next = { ...row, ...copy(patch) };
            validate(name, next);
            Object.assign(row, next);
            writes.push({ entity: name, operation: 'update', row: copy(row) });
            return copy(row);
          },
          async delete() {
            throw new Error('Deletion is forbidden in this scenario.');
          },
        };
      },
    },
  );
  // Mesma garantia do banco real: falha dentro da transação desfaz tudo o que ela gravou.
  const sequences = new Map();
  const transaction = async (work) => {
    const snapshot = copy(state);
    const writeCount = writes.length;
    const sequenceSnapshot = new Map(sequences);
    try {
      return await work();
    } catch (error) {
      for (const key of Object.keys(state)) state[key].splice(0, state[key].length);
      for (const [key, rows] of Object.entries(snapshot)) (state[key] ||= []).push(...rows);
      writes.length = writeCount;
      sequences.clear();
      for (const [key, value] of sequenceSnapshot) sequences.set(key, value);
      throw error;
    }
  };
  const nextSequence = async (key, { initial } = {}) => {
    const last = sequences.has(key) ? sequences.get(key) : Number((await initial?.()) || 0);
    sequences.set(key, last + 1);
    return last + 1;
  };
  return { state, db, writes, failNext, transaction, nextSequence };
}
export const serviceRoleOf = (store) => ({
  entities: store.db,
  transaction: store.transaction,
  nextSequence: store.nextSequence,
});
const handlers = {};
for (const [name, gateway] of Object.entries({
  care: 'careOperationsGateway',
  inbox: 'processInboxGateway',
  inventoryRead: 'inventoryWorkspaceGateway',
  requests: 'inventoryRequestGateway',
  assets: 'assetMaintenanceGateway',
  billing: 'billingGateway',
  clinical: 'clinicalGateway',
  processes: 'secureProcessAction',
  finance: 'financialCoreGateway',
})) {
  const bundle = await build({
    entryPoints: [`base44/functions/${gateway}/entry.ts`],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'isolated-hospital-sdk',
        setup(builder) {
          builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
            path: 'sdk',
            namespace: 'mock-hospital',
          }));
          builder.onLoad({ filter: /.*/, namespace: 'mock-hospital' }, () => ({
            contents: 'export const createClientFromRequest=()=>globalThis.__hospitalTestClient;',
          }));
        },
      },
    ],
  });
  const previous = globalThis.Deno;
  globalThis.Deno = {
    serve(fn) {
      handlers[name] = fn;
    },
  };
  await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
  );
  globalThis.Deno = previous;
}
export const user = {
  id: 'TEST-USER',
  role: 'user',
  status: 'active',
  organization_id: 'TEST-ORG',
  access_profile_id: 'TEST-PROFILE',
  department_id: 'TEST-DEPT',
  full_name: 'TEST ONLY Operator',
  email: 'operator@test.invalid',
};
export const permissions = [
  'screen.clinical',
  'screen.scheduling',
  'scheduling.manage',
  'scheduling.override',
  'screen.attendance',
  'attendance.manage',
  'queue.manage',
  'screen.guides',
  'guides.manage',
  'screen.surgery',
  'surgery.manage',
  'screen.beds',
  'beds.manage',
  'screen.assets',
  'assets.manage',
  'screen.maintenance',
  'maintenance.manage',
  'screen.billing',
  'billing.manage',
];
export const patient = {
  id: 'TEST-PATIENT',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  medical_record_number: 'TEST-MR-001',
  full_name: 'TEST ONLY Patient',
  birth_date: '2000-01-01',
  status: 'active',
  cpf: 'DO-NOT-EXPOSE',
  cns: 'DO-NOT-EXPOSE',
};
export const visit = {
  id: 'TEST-VISIT',
  organization_id: 'TEST-ORG',
  unit_id: 'TEST-UNIT',
  patient_id: patient.id,
  visit_number: 'TEST-ATD-001',
  visit_type: 'outpatient',
  status: 'open',
  created_by_id: user.id,
  created_at: '2026-01-01T10:00:00Z',
  reason: 'PRIVATE NARRATIVE NOT FOR OPERATIONS',
  responsible_user_id: user.id,
  care_team_user_ids: [user.id],
};
export const range = { start: '2030-01-05T10:00:00Z', end: '2030-01-05T11:00:00Z' };
export function seed(extra = {}) {
  return {
    Organization: [
      { id: 'TEST-ORG', status: 'active' },
      { id: 'FOREIGN-ORG', status: 'active' },
    ],
    Unit: [
      {
        id: 'TEST-UNIT',
        organization_id: 'TEST-ORG',
        code: 'TEST',
        name: 'TEST ONLY Unit',
        status: 'active',
      },
      {
        id: 'OTHER-UNIT',
        organization_id: 'TEST-ORG',
        code: 'OTHER',
        name: 'TEST ONLY Other',
        status: 'active',
      },
      { id: 'FOREIGN-UNIT', organization_id: 'FOREIGN-ORG', status: 'active' },
    ],
    User: [user],
    Department: [
      { id: user.department_id, organization_id: user.organization_id, status: 'active' },
    ],
    AccessProfile: [
      {
        id: user.access_profile_id,
        organization_id: user.organization_id,
        status: 'active',
        permissions,
      },
    ],
    UserUnit: [
      {
        id: 'LINK',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        user_id: user.id,
        status: 'active',
      },
    ],
    ClinicalAccessGrant: [
      {
        id: 'GRANT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        user_id: user.id,
        clinical_role: 'physician',
        access_scope: 'unit',
        status: 'active',
      },
    ],
    Patient: [patient],
    ClinicalVisit: [visit],
    QueueDefinition: [
      {
        id: 'TEST-QUEUE',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        code: 'REC',
        name: 'TEST ONLY Reception',
        status: 'active',
      },
    ],
    HealthProfessional: [
      {
        id: 'TEST-PROVIDER',
        organization_id: 'TEST-ORG',
        full_name: 'TEST ONLY Professional',
        user_id: user.id,
        status: 'active',
      },
    ],
    ProfessionalEngagement: [
      {
        id: 'TEST-ENGAGEMENT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        professional_id: 'TEST-PROVIDER',
        supplier_id: 'TEST-SUPPLIER',
        specialty_id: 'TEST-SPECIALTY',
        cbo: '225125',
        starts_on: '2020-01-01',
        ends_on: '2100-01-01',
        roles: ['executor'],
        status: 'active',
      },
    ],
    ...extra,
  };
}
let serial = 0;
export async function invoke(store, gateway, body, actor = user) {
  globalThis.__hospitalTestClient = {
    auth: { me: async () => actor },
    asServiceRole: { entities: store.db },
  };
  const payload = { unitId: 'TEST-UNIT', commandId: `TEST-COMMAND-${++serial}`, ...body };
  const response = await handlers[gateway](
    new Request('https://unit-test.invalid/hospital', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
  return { status: response.status, data: await response.json() };
}
export async function offer(store, patch = {}) {
  const resource = await invoke(store, 'care', {
    area: 'scheduling',
    action: 'create_resource',
    code: 'TEST-ROOM',
    name: 'TEST ONLY Room',
    resourceType: 'consultation_room',
  });
  const slot = await invoke(store, 'care', {
    area: 'scheduling',
    action: 'create_slot',
    resourceId: resource.data.resource.id,
    engagementId: 'TEST-ENGAGEMENT',
    startsAt: range.start,
    endsAt: range.end,
    capacity: 1,
    status: 'open',
    ...patch,
  });
  return { resource: resource.data.resource, slot: slot.data.slot, result: slot };
}
