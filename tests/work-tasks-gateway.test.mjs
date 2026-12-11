import { matchesEntityFilter as matches } from './entity-filter-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
function storage(initial = {}) {
  const state = copy(initial);
  const writes = [];
  const reads = [];
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, sort = 'id', limit = 500, skip = 0) {
            reads.push({ name, query: copy(query), limit, skip });
            let rows = state[name].filter((row) => matches(row, query));
            if (sort) {
              const desc = String(sort).startsWith('-');
              const field = desc ? String(sort).slice(1) : String(sort);
              rows = [...rows].sort((a, b) => {
                const result = String(a[field] || '').localeCompare(String(b[field] || ''));
                return desc ? -result : result;
              });
            }
            return copy(rows.slice(skip, skip + limit));
          },
          async create(data) {
            const row = {
              ...copy(data),
              id: 'fixture-' + String(name) + '-' + (state[name].length + 1),
            };
            state[name].push(row);
            writes.push({ name, type: 'create', id: row.id });
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(String(name) + ' row absent: ' + id);
            Object.assign(row, copy(data));
            writes.push({ name, type: 'update', id });
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state, writes, reads };
}

const bundle = await build({
  entryPoints: ['base44/functions/workTasksGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'clinical-gateway-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'clinical-gateway-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'clinical-gateway-test' }, () => ({
          contents:
            'export const createClientFromRequest=()=>globalThis.__clinicalGatewayTestClient;',
        }));
      },
    },
  ],
});

let handler;
const previousDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    handler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = previousDeno;

const request = (body) =>
  new Request('https://unit-test.invalid/clinical', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// --- Demands and tasks: hierarchy, delegation, review and visibility ---

const { assertDirectOperation } = await import('../server/local/policy.mjs');
const org = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const mk = (id, dept, position = '', profile = 'p-base') => ({
  id,
  role: 'user',
  status: 'active',
  organization_id: org,
  department_id: dept,
  position_id: position,
  access_profile_id: profile,
  full_name: `TEST ONLY ${id}`,
  email: `${id}@test.invalid`,
});
const sup = mk('sup', 'd-sup', 'pos-sup', 'p-dir');
const coord = mk('coord', 'd-prest', 'pos-coord');
const oper = mk('oper', 'd-prest');
const jur = mk('jur', 'd-jur', 'pos-jur');
const jurOper = mk('jur-oper', 'd-jur');
const seed = () => ({
  Organization: [{ id: org, status: 'active' }],
  AccessProfile: [
    { id: 'p-dir', status: 'active', permissions: ['screen.dashboard', 'tasks.manage'] },
    { id: 'p-base', status: 'active', permissions: ['screen.dashboard'] },
  ],
  Department: [
    { id: 'd-sup', organization_id: org, name: 'Superintendência', parent_department_id: '' },
    {
      id: 'd-adm',
      organization_id: org,
      name: 'Coordenação Administrativa',
      parent_department_id: 'd-sup',
    },
    {
      id: 'd-prest',
      organization_id: org,
      name: 'Prestação de Contas',
      parent_department_id: 'd-adm',
    },
    { id: 'd-jur', organization_id: org, name: 'Jurídico', parent_department_id: 'd-sup' },
  ],
  OrganizationalPosition: [
    { id: 'pos-sup', approval_scope: 'organization', can_approve_requests: true },
    { id: 'pos-coord', approval_scope: 'department_tree', can_approve_requests: true },
    { id: 'pos-jur', approval_scope: 'department_tree', can_approve_requests: true },
  ],
  User: [sup, coord, oper, jur, jurOper],
  Unit: [{ id: 'unit-a', organization_id: org, status: 'active', code: 'A' }],
  UserUnit: [sup, coord, oper, jur, jurOper].map((u, i) => ({
    id: 'uu' + i,
    user_id: u.id,
    organization_id: org,
    unit_id: 'unit-a',
    status: 'active',
  })),
  WorkDemand: [],
  WorkTask: [],
  WorkTaskEvent: [],
  CommandExecution: [],
  ActionSignature: [],
  AuditLedgerEvent: [],
});
const as = (store, who) => {
  globalThis.__clinicalGatewayTestClient = {
    auth: { me: async () => who },
    asServiceRole: { entities: store.db },
  };
};
let command = 0;
const call = async (action, payload) => {
  const response = await handler(request({ action, commandId: 'cmd-' + ++command, payload }));
  return { status: response.status, body: await response.json() };
};
const future = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const setup = async () => {
  const store = storage(seed());
  as(store, sup);
  const demand = (
    await call('create_demand', {
      title: 'TEST ONLY Chamamento público',
      kind: 'public_call',
      due_date: future(30),
    })
  ).body.demand;
  const t1 = (
    await call('create_task', {
      demand_id: demand.id,
      title: 'TEST ONLY Plano de trabalho',
      assignee_user_id: coord.id,
      due_date: future(20),
    })
  ).body.task;
  const t2 = (
    await call('create_task', {
      demand_id: demand.id,
      title: 'TEST ONLY Certidões',
      assignee_user_id: jur.id,
      due_date: future(15),
    })
  ).body.task;
  return { store, demand, t1, t2 };
};

test('superintendence opens a demand and assigns tasks to any area; signed and audited', async () => {
  const { store, demand, t1, t2 } = await setup();
  assert.match(demand.code, /^DEM-\d{4}-0001$/);
  assert.equal(demand.scope, 'organization');
  assert.equal(t1.assigned_by_id, sup.id);
  assert.equal(t2.assignee_department_id, 'd-jur');
  assert.equal(store.state.WorkTaskEvent.filter((e) => e.event_type === 'created').length, 2);
  assert.ok(store.state.AuditLedgerEvent.some((e) => e.event_type === 'work_demand_created'));
  assert.equal(
    store.state.ActionSignature.filter((s) => s.action_type === 'work_task_assigned').length,
    2,
  );
  assert.ok(store.state.ActionSignature.every((s) => s.entity_type === 'work_task'));
});

test('delegation follows the org chart: coordinator to own team, operator only to self', async () => {
  const { store, demand, t1 } = await setup();
  as(store, coord);
  assert.notEqual(
    (
      await call('create_task', {
        demand_id: demand.id,
        title: 'TEST ONLY topo',
        assignee_user_id: oper.id,
      })
    ).status,
    200,
    "top level is the owner's",
  );
  assert.notEqual(
    (
      await call('create_task', {
        demand_id: demand.id,
        parent_task_id: t1.id,
        title: 'TEST ONLY fora',
        assignee_user_id: jurOper.id,
      })
    ).status,
    200,
    'other area',
  );
  const sub = await call('create_task', {
    demand_id: demand.id,
    parent_task_id: t1.id,
    title: 'TEST ONLY metas',
    assignee_user_id: oper.id,
    due_date: future(10),
  });
  assert.equal(sub.status, 200);
  assert.notEqual(
    (
      await call('create_task', {
        demand_id: demand.id,
        parent_task_id: t1.id,
        title: 'TEST ONLY prazo',
        assignee_user_id: oper.id,
        due_date: future(25),
      })
    ).status,
    200,
    'cannot exceed parent due date',
  );
  as(store, oper);
  const own = await call('create_task', {
    demand_id: demand.id,
    parent_task_id: sub.body.task.id,
    title: 'TEST ONLY checklist',
    assignee_user_id: oper.id,
  });
  assert.equal(own.status, 200, 'operator splits own work');
  const peer = mk('peer', 'd-prest');
  store.state.User.push(peer);
  assert.notEqual(
    (
      await call('create_task', {
        demand_id: demand.id,
        parent_task_id: sub.body.task.id,
        title: 'TEST ONLY colega',
        assignee_user_id: peer.id,
      })
    ).status,
    200,
    'operator cannot assign colleagues',
  );
});

test('review cycle: submit, approve, return; parent waits for subtasks; demand closes at the end', async () => {
  const { store, demand, t1, t2 } = await setup();
  as(store, coord);
  const sub = (
    await call('create_task', {
      demand_id: demand.id,
      parent_task_id: t1.id,
      title: 'TEST ONLY metas',
      assignee_user_id: oper.id,
    })
  ).body.task;
  await call('task_action', { id: t1.id, action: 'start' });
  assert.match(
    (await call('task_action', { id: t1.id, action: 'submit', note: 'TEST ONLY pronto' })).body
      .error,
    /subtarefa/,
  );

  as(store, oper);
  assert.notEqual(
    (await call('task_action', { id: sub.id, action: 'block', note: '' })).status,
    200,
    'reason needed',
  );
  await call('task_action', { id: sub.id, action: 'start' });
  assert.notEqual(
    (await call('task_action', { id: sub.id, action: 'submit', note: '' })).status,
    200,
    'note or file',
  );
  assert.equal(
    (
      await call('task_action', {
        id: sub.id,
        action: 'submit',
        note: 'TEST ONLY metas redigidas',
        file_uri: 'private://x',
        file_name: 'metas.pdf',
      })
    ).body.status,
    'review',
  );
  assert.notEqual(
    (await call('task_action', { id: sub.id, action: 'approve' })).status,
    200,
    'assignee cannot approve',
  );

  as(store, coord);
  assert.equal(
    (await call('task_action', { id: sub.id, action: 'approve' })).body.status,
    'completed',
  );
  assert.equal(
    (
      await call('task_action', {
        id: t1.id,
        action: 'submit',
        note: 'TEST ONLY plano consolidado',
      })
    ).body.status,
    'review',
  );

  as(store, sup);
  assert.notEqual(
    (await call('task_action', { id: t1.id, action: 'return', note: '' })).status,
    200,
  );
  assert.equal(
    (
      await call('task_action', {
        id: t1.id,
        action: 'return',
        note: 'TEST ONLY incluir metas de qualidade',
      })
    ).body.status,
    'in_progress',
  );
  as(store, coord);
  await call('task_action', { id: t1.id, action: 'submit', note: 'TEST ONLY ajustado' });
  as(store, sup);
  await call('task_action', { id: t1.id, action: 'approve' });
  assert.match((await call('close_demand', { id: demand.id })).body.error, /1 tarefa/);
  as(store, jur);
  await call('task_action', { id: t2.id, action: 'submit', note: 'TEST ONLY certidões anexadas' });
  as(store, sup);
  await call('task_action', { id: t2.id, action: 'approve' });
  assert.equal(
    (await call('close_demand', { id: demand.id, note: 'TEST ONLY proposta enviada' })).status,
    200,
  );
  assert.equal(store.state.WorkDemand[0].status, 'completed');
  const types = store.state.WorkTaskEvent.map((e) => e.event_type);
  for (const t of ['started', 'submitted', 'approved', 'returned', 'demand_closed'])
    assert.ok(types.includes(t), t);
});

test('visibility: owner sees all, each area its own branch, outsiders nothing', async () => {
  const { store, demand, t1 } = await setup();
  as(store, coord);
  await call('create_task', {
    demand_id: demand.id,
    parent_task_id: t1.id,
    title: 'TEST ONLY metas',
    assignee_user_id: oper.id,
  });
  const view = async (who) => {
    as(store, who);
    return call('demand', { id: demand.id });
  };
  assert.equal((await view(sup)).body.tasks.length, 3);
  assert.deepEqual(
    (await view(jur)).body.tasks.map((t) => t.title),
    ['TEST ONLY Certidões'],
  );
  const operView = (await view(oper)).body.tasks.map((t) => t.title).sort();
  assert.deepEqual(
    operView,
    ['TEST ONLY Plano de trabalho', 'TEST ONLY metas'],
    'own task plus parent for context',
  );
  assert.equal((await view(jurOper)).status, 403);
  as(store, jurOper);
  assert.equal((await call('overview', {})).body.demands.length, 0);
  as(store, oper);
  const ov = (await call('overview', {})).body;
  assert.equal(ov.my_tasks.length, 1);
  assert.equal(ov.me.can_create, false);
  as(store, coord);
  assert.equal((await call('overview', {})).body.me.can_create, true, 'heads open sector demands');
});

test('operators cannot open demands; task entities are gateway-only', async () => {
  const store = storage(seed());
  as(store, oper);
  assert.equal((await call('create_demand', { title: 'TEST ONLY demanda' })).status, 403);
  for (const op of ['read', 'create', 'update'])
    assert.throws(() => assertDirectOperation('WorkTask', op, oper, {}, false), /gateway/);
});
