import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createHostCortexTransport } from '../src/cortex/assistant/hostTransport.js';
async function moduleAt(path) {
  const result = await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}
const { createHostAdapter } = await moduleAt('base44/functions/cortexGateway/adapter.ts');
const { runQuery, assertEvidence } = await moduleAt(
  'base44/functions/cortexGateway/orchestrator.ts',
);
const { mapEthraPermissions } = await moduleAt('base44/functions/cortexGateway/policy.ts');
const { TOOLS, availableTools } = await moduleAt('base44/functions/cortexGateway/catalog.ts');
const { validateArguments } = await moduleAt('base44/functions/cortexGateway/registry.ts');
const { localPlan, validateSemanticPlan } = await moduleAt(
  'base44/functions/cortexGateway/planner.ts',
);
const { executeProposal } = await moduleAt('base44/functions/cortexGateway/features.ts');
const { hostWorkspace } = await moduleAt('base44/functions/cortexGateway/workspace.ts');
const context = (permissions = []) => ({
  permissions: ['catalog.read', ...permissions],
  rawPermissions: [],
  organizationId: 'org',
  unitId: 'u1',
  unitCode: 'U1',
  unitName: 'Teste',
  userId: 'me',
  asOf: '2026-09-23T12:00:00Z',
  scopeKey: 'me:u1:reader',
  datasetVersion: 'test-only',
  personaId: 'reader',
  label: 'Leitor',
});
const storage = (initial = {}) => {
  const calls = [];
  const db = new Proxy(
    {},
    {
      get: (_, entity) => ({
        filter: async (query, sort, limit = 250, skip = 0, fields) => {
          calls.push({ entity, query, fields });
          return (initial[entity] || [])
            .filter((row) =>
              Object.entries(query).every(([key, value]) =>
                value && typeof value === 'object' && '$in' in value
                  ? value.$in.includes(row[key])
                  : row[key] === value,
              ),
            )
            .slice(skip, skip + limit);
        },
      }),
    },
  );
  return { db, calls };
};
test('Cortex bootstrap loads no business or clinical entities', async () => {
  const s = storage();
  const a = await createHostAdapter(s.db, context(['contracts.read', 'clinical.own']));
  assert.equal(hostWorkspace(a).records.length, 0);
  assert.equal(s.calls.length, 0);
});
test('Cortex unit and organization boundaries reject foreign rows', async () => {
  const s = storage({
    Contract: [
      { id: 'good', organization_id: 'org', unit_id: 'u1' },
      { id: 'other', organization_id: 'org', unit_id: 'u2' },
      { id: 'tenant', organization_id: 'foreign', unit_id: 'u1' },
    ],
  });
  const a = await createHostAdapter(s.db, context(['contracts.read']));
  await a.prepare('contracts.expirations');
  assert.deepEqual(
    a.read('Contract').map((r) => r.id),
    ['good'],
  );
  assert.ok(s.calls.every((c) => c.query.unit_id === 'u1' && c.query.organization_id === 'org'));
});
test('Cortex denied domain does not read its records', async () => {
  const s = storage();
  const a = await createHostAdapter(s.db, context());
  const r = await runQuery(a, { question: 'Quais contratos vencem nos próximos 60 dias?' });
  assert.equal(r.status, 'restricted');
  assert.equal(s.calls.length, 0);
});
test('Cortex care permissions never expand queues into beds, regulation or surgery', () => {
  const p = mapEthraPermissions(['screen.queues']);
  assert.ok(p.includes('care.queues'));
  assert.ok(!p.includes('care.beds'));
  assert.ok(!p.includes('care.regulation'));
  const tools = availableTools(context(p));
  assert.ok(tools.some((t) => t.id === 'care.queues'));
  assert.ok(!tools.some((t) => t.id === 'care.surgery'));
});
test('Cortex clinical requires real grant and narrative stays disabled', () => {
  assert.ok(!mapEthraPermissions(['screen.clinical'], { admin: true }).includes('clinical.own'));
  assert.ok(
    !availableTools(context(['clinical.own'])).some((t) => t.id === 'clinical.visit_summary'),
  );
});
test('Cortex clinical read delegates to Clinical gateway and never reads clinical repositories', async () => {
  const s = storage();
  let call;
  const c = { ...context(['clinical.own']), clinicalGrant: { id: 'grant' } };
  const a = await createHostAdapter(s.db, c, {
    invoke: async (name, body) => {
      call = { name, body };
      return {
        complete: true,
        visits: [{ id: 'v', organization_id: 'org', unit_id: 'u1' }],
        patients: [],
        appointments: [],
      };
    },
  });
  await a.prepare('clinical.my_work');
  assert.equal(call.name, 'clinicalGateway');
  assert.equal(call.body.action, 'cortex_worklist');
  assert.equal(call.body.purpose, 'care_coordination');
  assert.equal(s.calls.length, 0);
});
test('Cortex processes use authoritative Process gateway', async () => {
  const s = storage();
  let action;
  const a = await createHostAdapter(s.db, context(['process.route']), {
    invoke: async (name, body) => {
      assert.equal(name, 'processInboxGateway');
      action = body.action;
      return { complete: true, processes: [] };
    },
  });
  await a.prepare('process.stalled');
  assert.equal(action, 'list_protocols');
  assert.equal(s.calls.length, 0);
});
test('Cortex registry rejects mutation/SQL and proposal execution', () => {
  assert.ok(TOOLS.every((t) => t.readOnly));
  assert.throws(() => validateArguments({ sql: 'SELECT *' }));
  assert.throws(() =>
    validateSemanticPlan(
      { requests: [{ tool: 'finance.pay', args: {} }] },
      context(['finance.read']),
    ),
  );
  assert.throws(() => executeProposal(), /desativadas/);
});
test('Cortex executable tools match requested operational examples', () => {
  const a = { context: context() };
  for (const [q, id] of [
    ['Quais processos estão parados e em qual setor?', 'process.backlog'],
    ['Mostre compras aguardando recebimento e impacto financeiro', 'purchasing.awaiting_receipt'],
    ['Quais obrigações vencem esta semana?', 'deadlines.week'],
    ['Como está a execução da parceria X?', 'governance.partnership'],
    ['Quais itens têm risco de ruptura e existem compras abertas?', 'inventory.risk_orders'],
    ['Quais pacientes estão na minha fila hoje?', 'clinical.my_work'],
    ['Quais produções estão pendentes de faturamento?', 'billing.issues'],
  ])
    assert.ok(
      localPlan(a, q).requests.some((r) => r.tool === id),
      q,
    );
});
test('Cortex no-hallucination fallback preserves unknown intent', async () => {
  const s = storage();
  const a = await createHostAdapter(s.db, context());
  const r = await runQuery(
    a,
    { question: 'Qual será o resultado exato de amanhã?' },
    {
      interpreter: async () => {
        throw new Error('offline');
      },
    },
  );
  assert.equal(r.planner, 'local_fallback');
  assert.equal(r.status, 'clarification');
  assert.equal(r.results[0].facts.length, 0);
  assert.equal(s.calls.length, 0);
});
test('Cortex evidence assertions reject ungrounded facts and tables', () => {
  assert.throws(() =>
    assertEvidence([{ sources: [], facts: [{ evidenceKeys: ['invented'] }], tables: [] }]),
  );
  assert.throws(() =>
    assertEvidence([{ sources: [], facts: [], tables: [{ rows: [{ evidenceKeys: [] }] }] }]),
  );
});
test('Cortex contract answers include evidence, duration, unit and authorized link', async () => {
  const s = storage({
    Contract: [
      {
        id: 'c1',
        organization_id: 'org',
        unit_id: 'u1',
        contract_number: 'C-1',
        status: 'active',
        end_date: '2026-10-15',
      },
    ],
  });
  const a = await createHostAdapter(s.db, context(['contracts.read']));
  const r = await runQuery(a, { question: 'Quais contratos vencem nos próximos 60 dias?' });
  assert.equal(r.status, 'answered');
  assert.equal(r.unitId, 'u1');
  assert.ok(r.sources.some((s) => s.entity === 'Contract' && s.id === 'c1'));
  assert.ok(r.results[0].actions.some((a) => a.reference.id === 'c1'));
  assert.ok(r.trace.some((t) => t.type === 'tool.result' && t.durationMs >= 0));
});
test('Cortex pending response is rejected after unit or persona switch', async () => {
  for (const revision of ['other-unit', 'other-persona']) {
    let host = { unitId: 'u1', sessionRevision: 'initial' };
    let finish;
    const transport = createHostCortexTransport({
      getHostContext: () => host,
      invoke: () => new Promise((resolve) => (finish = resolve)),
    });
    const pending = transport.request('ask', { question: 'teste' });
    host = { unitId: 'u1', sessionRevision: revision };
    finish({ mode: 'host', synthetic: false, unitId: 'u1', contractVersion: 'cortex-host-v1' });
    await assert.rejects(pending, /mudou/);
  }
});
test('Cortex transport preserves safe route context without selected entity', async () => {
  let request;
  const transport = createHostCortexTransport({
    getHostContext: () => ({ unitId: 'u1', sessionRevision: 's' }),
    invoke: async (r) => {
      request = r;
      return { mode: 'host', synthetic: false, unitId: 'u1', contractVersion: 'cortex-host-v1' };
    },
  });
  await transport.request('ask', {
    question: 'teste',
    context: {
      route: '/financeiro',
      module: 'financeiro',
      filters: { status: 'pending', secret: 'discard' },
    },
  });
  assert.equal(request.context.route, '/financeiro');
  assert.deepEqual(request.context.filters, { status: 'pending' });
});
test('Cortex clinical gateway requires purpose, logs and no break-glass/narrative', () => {
  const source = readFileSync('base44/functions/clinicalGateway/cortexRead.ts', 'utf8');
  assert.match(source, /body.purpose !== 'care_coordination'/);
  assert.match(source, /ClinicalAccessLog.create/);
  assert.ok(!/BreakGlassAccess|ClinicalRecord/.test(source));
});

const { cortexWorklist } = await moduleAt('base44/functions/clinicalGateway/cortexRead.ts');
test('Cortex Clinical rejects absent purpose before reading any data', async () => {
  const s = storage();
  await assert.rejects(cortexWorklist(s.db, { id: 'me' }, { unitId: 'u1' }), /Finalidade/);
  assert.equal(s.calls.length, 0);
});
test('Cortex Clinical rejects admin without an active actual grant', async () => {
  const s = storage({
    Organization: [{ id: 'org', status: 'active' }],
    Unit: [{ id: 'u1', organization_id: 'org', status: 'active' }],
  });
  await assert.rejects(
    cortexWorklist(
      s.db,
      { id: 'me', role: 'admin' },
      { unitId: 'u1', purpose: 'care_coordination' },
    ),
    /Concessão/,
  );
  assert.ok(!s.calls.some((call) => call.entity === 'Patient' || call.entity === 'ClinicalVisit'));
});
test('Cortex Clinical rejects persona simulation without impersonating a clinician', async () => {
  const s = storage({
    Organization: [{ id: 'org', status: 'active' }],
    Unit: [{ id: 'u1', organization_id: 'org', status: 'active' }],
  });
  await assert.rejects(
    cortexWorklist(
      s.db,
      { id: 'me', role: 'admin' },
      { unitId: 'u1', purpose: 'care_coordination', previewPermissions: ['screen.clinical'] },
    ),
    /personifica/,
  );
});
test('Cortex screen-only Finance and Inventory cannot read domain data', () => {
  const p = mapEthraPermissions(['screen.finance', 'screen.inventory']);
  assert.ok(!p.includes('finance.read'));
  assert.ok(!p.includes('inventory.read'));
});
test('Cortex Billing always delegates to the Billing authorization gateway', async () => {
  const s = storage();
  let called = false;
  const a = await createHostAdapter(s.db, context(['billing.read']), {
    invoke: async (name, payload) => {
      assert.equal(name, 'billingGateway');
      assert.equal(payload.action, 'cortex_projection');
      called = true;
      return { rows: [], complete: true };
    },
  });
  await a.prepare('billing.issues');
  assert.ok(called);
  assert.equal(s.calls.length, 0);
});
test('Cortex tools publish a bounded schema and reject invalid numeric windows', () => {
  assert.ok(TOOLS.every((tool) => tool.inputSchema.additionalProperties === false));
  assert.throws(() => validateArguments({ horizonDays: -1 }));
  assert.throws(() => validateArguments({ months: 999 }));
});

test('Cortex answers contract count and explicit year without the 30-day default', async () => {
  const s = storage({
    Contract: [
      {
        id: 'a',
        organization_id: 'org',
        unit_id: 'u1',
        contract_number: 'A',
        end_date: '2026-02-01',
        status: 'expired',
      },
      {
        id: 'b',
        organization_id: 'org',
        unit_id: 'u1',
        contract_number: 'B',
        end_date: '2026-12-31',
        status: 'active',
      },
      {
        id: 'c',
        organization_id: 'org',
        unit_id: 'u1',
        contract_number: 'C',
        end_date: '2027-01-01',
        status: 'active',
      },
      {
        id: 'foreign',
        organization_id: 'org',
        unit_id: 'u2',
        contract_number: 'FOREIGN',
        end_date: '2026-12-31',
        status: 'active',
      },
    ],
  });
  const a = await createHostAdapter(s.db, context(['contracts.read']));
  const count = await runQuery(a, { question: 'Cemab tem quantos contratos?' });
  assert.match(count.summary, /3 contrato/);
  const year = await runQuery(
    a,
    { question: 'Quais contratos irão vencer em 2026?' },
    { interpreter: async () => ({ requests: [] }) },
  );
  assert.match(year.summary, /2 contrato/);
  assert.match(year.summary, /2026-01-01 e 2026-12-31/);
  assert.ok(!year.summary.includes('30 dias'));
  assertEvidence(year.results);
  const follow = await runQuery(a, {
    question: 'E ativos?',
    conversation: { scopeKey: a.context.scopeKey, requests: year.executedPlan },
  });
  assert.match(follow.summary, /1 contrato/);
  assert.match(follow.summary, /2026-12-31/);
  await assert.rejects(
    () =>
      runQuery(a, {
        question: 'E ativos?',
        conversation: { scopeKey: 'other', requests: year.executedPlan },
      }),
    /outro contexto/,
  );
});
test('Cortex rejects invalid calendar periods and unknown statuses', () => {
  for (const args of [
    { dateFrom: '2026-02-30', dateTo: '2026-03-01' },
    { dateFrom: '2026-01-01' },
    { dateFrom: '2027-01-01', dateTo: '2026-01-01' },
    { status: 'arbitrary' },
  ])
    assert.throws(() => validateArguments(args));
  assert.doesNotThrow(() => validateArguments({ dateFrom: '2028-02-29', dateTo: '2028-03-01' }));
});

const { contractDateArgs } = await moduleAt('base44/functions/cortexGateway/conversation.ts');
test('Cortex calendar parsing preserves month, leap year and Brazilian interval', () => {
  const date = '2026-09-23T12:00:00Z';
  assert.deepEqual(contractDateArgs('em 02/2028', date), {
    dateFrom: '2028-02-01',
    dateTo: '2028-02-29',
  });
  assert.deepEqual(contractDateArgs('entre 01/02/2026 e 30/04/2026', date), {
    dateFrom: '2026-02-01',
    dateTo: '2026-04-30',
  });
  assert.deepEqual(contractDateArgs('ano que vem', date), {
    dateFrom: '2027-01-01',
    dateTo: '2027-12-31',
  });
  assert.deepEqual(contractDateArgs('vencidos', date), {
    dateFrom: '1900-01-01',
    dateTo: '2026-09-22',
  });
});
test('Cortex guide explains system capabilities without reading hospital rows', async () => {
  const s = storage();
  const a = await createHostAdapter(s.db, context());
  const r = await runQuery(a, { question: 'Como funciona o ETHRA?' });
  assert.equal(r.status, 'answered');
  assert.equal(s.calls.length, 0);
  assert.ok(r.sources.some((source) => source.entity === 'SystemDocumentation'));
  assertEvidence(r.results);
});
test('Cortex native planning can resolve a paraphrase and falls back safely on provider failure', async () => {
  const a = await createHostAdapter(storage().db, context(['contracts.read']));
  const r = await runQuery(
    a,
    { question: 'Quantos instrumentos contratuais estão cadastrados?' },
    { interpreter: async () => ({ requests: [{ tool: 'contracts.query', args: {} }] }) },
  );
  assert.equal(r.planner, 'semantic');
  assert.match(r.summary, /0 contrato/);
  const failed = await runQuery(
    a,
    { question: 'Pergunta sem correspondência XYZ' },
    {
      interpreter: async () => {
        throw new Error('unavailable');
      },
    },
  );
  assert.equal(failed.planner, 'local_fallback');
  assert.equal(failed.sources.length, 0);
});

test('Cortex preserves exact dates and the current calendar month', () => {
  const asOf = '2026-09-23T12:00:00Z';
  assert.deepEqual(contractDateArgs('em 01/02/2026', asOf), {
    dateFrom: '2026-02-01',
    dateTo: '2026-02-01',
  });
  assert.deepEqual(contractDateArgs('neste mês', asOf), {
    dateFrom: '2026-09-01',
    dateTo: '2026-09-30',
  });
});
