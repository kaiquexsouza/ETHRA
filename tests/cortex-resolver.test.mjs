import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runSafeRemediation } from '../src/cortex/assistant/supportActions.js';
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
const { TOOLS } = await moduleAt('base44/functions/cortexGateway/catalog.ts');
const { classifySupport, routeDefinition, routeAllowed, escalationGate, supportPackage } =
  await moduleAt('base44/functions/cortexGateway/supportPolicy.ts');
const { auditEvidence, auditReference, minimalToolTrace } = await moduleAt(
  'base44/functions/cortexGateway/auditMetadata.ts',
);
const { providerConfig, publicProviderConfig } = await moduleAt(
  'base44/functions/cortexGateway/providerConfig.ts',
);
const { resilientProvider } = await moduleAt(
  'base44/functions/cortexGateway/providerResilience.ts',
);
const { NativeCortexAIProvider } = await moduleAt(
  'base44/functions/cortexGateway/semanticProvider.ts',
);
const { OpenAICortexAIProvider } = await moduleAt(
  'base44/functions/cortexGateway/openAIProvider.ts',
);
const { summarizeSupport } = await moduleAt('base44/functions/cortexGateway/supportMetrics.ts');
const { CORTEX_DOMAIN_GRAPH, activatedRegions } = await moduleAt(
  'base44/functions/cortexGateway/domainGraph.ts',
);
const { sameScope, canRoute } = await moduleAt('base44/functions/cortexGateway/access.ts');
const context = (extra = {}) => ({
  permissions: ['catalog.read'],
  rawPermissions: [],
  organizationId: 'org',
  unitId: 'u1',
  unitCode: 'U1',
  unitName: 'Fixture',
  userId: 'me',
  personaId: 'reader',
  scopeKey: 'org:u1:me:reader',
  datasetVersion: 'test',
  asOf: '2026-09-23T12:00:00Z',
  label: 'Leitor',
  ...extra,
});
const scoped = (row) => ({ organization_id: 'org', unit_id: 'u1', ...row });
function storage(initial = {}) {
  const calls = [];
  const db = new Proxy(
    {},
    {
      get: (_, entity) => ({
        filter: async (query, sort, limit = 250, skip = 0) => {
          calls.push({ entity, query });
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
}
async function adapter(extra = {}, initial = {}, processes = []) {
  const s = storage(initial);
  const a = await createHostAdapter(s.db, context(extra), {
    invoke: async (name) => {
      assert.equal(name, 'processInboxGateway');
      return { complete: true, processes };
    },
  });
  return { a, s };
}
test('Resolver navigation uses actual route permission without business reads', async () => {
  const { a, s } = await adapter({ rawPermissions: ['process.create'] });
  const result = await runQuery(a, { question: 'Onde eu faço uma solicitação de compra?' });
  assert.equal(result.resolver.category, 'navigation');
  assert.equal(result.results[0].actions[0].route, '/protocolos/novo');
  assert.equal(s.calls.length, 0);
  assertEvidence(result.results);
});
test('Resolver denied navigation produces administrative escalation, never grants permission', async () => {
  const { a, s } = await adapter();
  const r = await runQuery(a, { question: 'Onde eu faço uma solicitação de compra?' });
  assert.equal(r.resolver.reason, 'administrative_permission');
  assert.equal(r.results[0].actions.length, 0);
  assert.equal(s.calls.length, 0);
  assert.ok(r.supportPackage);
});
test('Resolver unit diagnostic validates current scope without claiming repair', async () => {
  const { a } = await adapter();
  const r = await runQuery(a, {
    question: 'Este erro de unidade pode ser resolvido sem abrir chamado?',
  });
  assert.equal(r.resolver.category, 'unit');
  assert.equal(r.resolver.outcome, 'guided');
  assert.match(r.summary, /U1/);
  assert.equal(r.supportPackage, undefined);
});
test('Resolver missing selected record asks for context instead of inventing blocker', async () => {
  const { a } = await adapter();
  const r = await runQuery(a, { question: 'Por que este processo não pode avançar?' });
  assert.equal(r.resolver.outcome, 'needs_context');
  assert.equal(r.results[0].facts.length, 0);
});
test('Resolver process document diagnosis is scoped and never invents supplier identity', async () => {
  const p = scoped({
    id: 'p',
    process_type: 'purchase',
    current_stage: 'supplier_documents',
    status: 'in_progress',
  });
  const { a, s } = await adapter(
    { permissions: ['catalog.read', 'process.route', 'purchase.read'] },
    {
      ProcessDocument: [
        scoped({
          id: 'doc',
          process_id: 'p',
          category: 'purchase_supplier_document',
          document_type: 'cartao_cnpj',
          status: 'valid',
        }),
        scoped({
          id: 'foreign',
          unit_id: 'u2',
          process_id: 'p',
          category: 'purchase_supplier_document',
          document_type: 'cnd_federal',
          status: 'valid',
        }),
      ],
    },
    [p],
  );
  const r = await runQuery(a, {
    question: 'Por que este processo não pode avançar?',
    context: { record: { entity: 'Process', id: 'p' }, route: '/protocolos/p' },
  });
  assert.match(r.summary, /CND Federal/);
  assert.ok(!r.summary.includes('fornecedor vencedor é'));
  const reads = s.calls.filter((row) => row.entity === 'ProcessDocument');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].query.unit_id, 'u1');
  assert.equal(reads[0].query.process_id, 'p');
  assertEvidence(r.results);
});
test('Resolver financial destination blocker matches existing financial gateway rule', async () => {
  const { a } = await adapter(
    { permissions: ['catalog.read', 'finance.read'] },
    {
      FinancialTitle: [
        scoped({
          id: 'f',
          status: 'pending',
          open_value: 100,
          amendment_id: 'e',
          funding_destination_confirmed: false,
        }),
      ],
    },
  );
  const r = await runQuery(a, {
    question: 'Por que este pagamento está bloqueado?',
    context: { record: { entity: 'FinancialTitle', id: 'f' }, route: '/financeiro' },
  });
  assert.match(r.summary, /destinação/);
  assert.equal(r.resolver.reason, 'human_approval');
});
test('Resolver fiscal divergence requires authorized human review', async () => {
  const p = scoped({ id: 'p', process_type: 'purchase', current_stage: 'awaiting_attestation' });
  const { a } = await adapter(
    { permissions: ['catalog.read', 'process.route', 'purchase.read'] },
    {
      InventoryPurchaseReceipt: [
        scoped({
          id: 'r',
          purchase_process_id: 'p',
          status: 'posted',
          match_status: 'divergent',
          review_status: 'pending',
        }),
      ],
    },
    [p],
  );
  const r = await runQuery(a, {
    question: 'Por que este processo não pode avançar?',
    context: { record: { entity: 'Process', id: 'p' } },
  });
  assert.equal(r.resolver.reason, 'human_approval');
  assert.match(r.summary, /divergência fiscal/);
});
test('Resolver route permission is contextual and external URLs never become internal links', () => {
  assert.equal(routeDefinition('//evil.example'), null);
  assert.equal(routeDefinition('/financeiro?secret=x'), null);
  assert.equal(routeAllowed(context({ rawPermissions: ['screen.finance'] }), '/financeiro'), true);
  assert.equal(
    routeAllowed(context({ admin: true, preview: true, rawPermissions: [] }), '/admin/usuarios'),
    false,
  );
});
test('Resolver intent classification preserves operational reads', () => {
  assert.equal(classifySupport('Quantos instrumentos contratuais estão cadastrados?'), null);
  assert.equal(classifySupport('Quais fornecedores têm documentos vencidos?'), null);
  assert.equal(classifySupport('Onde faço uma compra?'), 'navigation');
});
test('Clinical requests never become clinical decisions', async () => {
  const { a, s } = await adapter();
  const r = await runQuery(a, { question: 'Qual dose devo prescrever ao paciente?' });
  assert.equal(r.resolver.reason, 'clinical_professional');
  assert.equal(s.calls.length, 0);
  assert.ok(!JSON.stringify(r.supportPackage).includes('dose'));
});
test('Escalation gate requires evidence and a prior safe attempt for reproducible errors', () => {
  assert.equal(escalationGate('reproducible_error', true, 0), false);
  assert.equal(escalationGate('reproducible_error', true, 1), true);
  assert.equal(escalationGate('arbitrary', true, 9), false);
  assert.equal(escalationGate('external_integration', false), false);
});
test('Safe remediation requires flag, allowlist and unchanged scope', async () => {
  let calls = 0;
  const options = {
    enabled: true,
    scopeKey: 's',
    currentScope: () => 's',
    handlers: { clear_context: async () => calls++ },
  };
  await assert.rejects(runSafeRemediation('clear_context', { ...options, enabled: false }));
  await assert.rejects(runSafeRemediation('pay_invoice', options));
  await assert.rejects(
    runSafeRemediation('clear_context', { ...options, currentScope: () => 'other' }),
  );
  await runSafeRemediation('clear_context', options);
  assert.equal(calls, 1);
});
test('Audit and escalation omit health IDs, question, error narrative and reasoning', () => {
  const sensitive = [
    'Patient',
    'ClinicalVisit',
    'ClinicalRecord',
    'BillingEvent',
    'CareAppointment',
    'CareAuthorization',
    'SurgicalCase',
    'RegulationRequest',
    'QueueTicket',
  ];
  for (const entity of sensitive) {
    assert.deepEqual(auditReference({ entity, id: 'private' }), { entity: '', id: '' });
    assert.deepEqual(auditEvidence([{ entity, id: 'private' }]), []);
  }
  const trace = [
    {
      type: 'tool.result',
      toolId: 'clinical.my_work',
      domain: 'clinical',
      status: 'answered',
      durationMs: 3,
      message: 'private clinical narrative',
      reasoning: 'secret',
    },
  ];
  assert.ok(!JSON.stringify(minimalToolTrace(trace)).includes('private'));
  const packet = supportPackage(
    context(),
    {
      requestId: 'q',
      generatedAt: 'now',
      pageContext: { route: '/prontuario/patient-secret' },
      resolver: { category: 'clinical' },
      trace,
      question: 'private narrative',
    },
    'clinical_professional',
  );
  assert.ok(!JSON.stringify(packet).includes('patient-secret'));
  assert.ok(!JSON.stringify(packet).includes('narrative'));
});
test('Support metrics count only explicit resolution and expose unconfirmed/unresolved', () => {
  const result = summarizeSupport([
    { resolver_category: 'navigation', resolution_report: 'resolved', duration_ms: 100 },
    { resolver_category: 'unit', resolution_report: 'unconfirmed', duration_ms: 300 },
    {
      resolver_category: 'permission',
      resolution_report: 'resolved',
      escalation_reason: 'administrative_permission',
      duration_ms: 200,
    },
    { resolver_category: 'unit', resolution_report: 'unresolved', duration_ms: 200 },
  ]);
  assert.equal(result.count, 4);
  assert.equal(result.resolved, 1);
  assert.equal(result.deflectionRate, 0.25);
  assert.equal(result.unconfirmed, 1);
  assert.equal(result.escalated, 1);
  assert.equal(summarizeSupport([]).deflectionRate, null);
});
test('Contract low balance uses monthly ceiling and existing calculation; excludes absent models', async () => {
  const { a } = await adapter(
    { permissions: ['catalog.read', 'contracts.read'] },
    {
      Contract: [
        scoped({
          id: 'c',
          contract_number: 'C',
          status: 'active',
          financial_model: 'monthly_ceiling',
          monthly_ceiling: 1000,
        }),
        scoped({
          id: 'other',
          contract_number: 'NO-CEILING',
          status: 'active',
          current_value: 1000,
        }),
      ],
      ContractPayment: [
        scoped({
          id: 'p',
          contract_id: 'c',
          competence: '2026-09',
          invoice_value: 900,
          status: 'pending',
        }),
        scoped({
          id: 'old',
          contract_id: 'c',
          competence: '2026-08',
          invoice_value: 400,
          status: 'paid',
        }),
      ],
    },
  );
  const r = await runQuery(a, { question: 'Quais contratos têm saldo baixo?' });
  assert.equal(r.toolIds[0], 'contracts.low_balance');
  assert.equal(r.results[0].tables[0].rows[0].balance, 100);
  assertEvidence(r.results);
});
test('Multi-tool orchestration runs independent authorized domains with evidence', async () => {
  const { a } = await adapter(
    { permissions: ['catalog.read', 'finance.read', 'maintenance.read'] },
    {
      FinancialTitle: [
        scoped({ id: 'f', status: 'pending', open_value: 10, due_date: '2026-09-01' }),
      ],
      MaintenanceWorkOrder: [scoped({ id: 'm', status: 'open', order_number: 'OS' })],
    },
  );
  const r = await runQuery(a, { question: 'Financeiro e manutenção' });
  assert.equal(r.toolIds.length, 2);
  assertEvidence(r.results);
  assert.ok(
    r.trace
      .filter((row) => row.type === 'tool.result')
      .every((row) => typeof row.durationMs === 'number'),
  );
});
test('Registry exposes read-only schema, sensitivity and internal routes for every tool', () => {
  for (const tool of TOOLS) {
    assert.equal(tool.readOnly, true);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.ok(tool.outputSchema.required.includes('sources'));
    assert.ok(tool.sensitivity);
    assert.ok(tool.internalRoute.startsWith('/'));
  }
});
test('Graph activation includes only actual consulted subdomains', () => {
  assert.deepEqual(
    activatedRegions(['Contract']).map((row) => row.id),
    ['contract.lifecycle'],
  );
  for (const [entity, field, target] of CORTEX_DOMAIN_GRAPH.relations) {
    const schema = JSON.parse(readFileSync('base44/entities/' + entity + '.jsonc', 'utf8'));
    assert.ok(schema.properties[field], entity + '.' + field);
    assert.ok(readFileSync('base44/entities/' + target + '.jsonc'));
  }
});
test('Missing unit does not count as a scoped clinical/administrative record; preview cannot bypass', () => {
  assert.equal(sameScope(context(), { organization_id: 'org' }), false);
  assert.equal(sameScope(context(), { organization_id: 'org' }, true), true);
  assert.equal(
    canRoute(
      context({ admin: true, preview: true, permissions: ['process.route'] }),
      scoped({ id: 'p' }),
    ),
    false,
  );
});
test('Clinical projection is minimized and foreign unit rows are discarded defensively', async () => {
  const s = storage();
  const a = await createHostAdapter(
    s.db,
    context({ permissions: ['catalog.read', 'clinical.own'], clinicalGrant: { id: 'g' } }),
    {
      invoke: async () => ({
        complete: true,
        visits: [
          scoped({ id: 'v', patient_id: 'p', content: 'private' }),
          scoped({ id: 'foreign', unit_id: 'u2', patient_id: 'other' }),
        ],
        patients: [
          { id: 'p', organization_id: 'org', full_name: 'Fixture', clinical_story: 'private' },
          { id: 'other', organization_id: 'org', full_name: 'Other' },
        ],
        appointments: [],
      }),
    },
  );
  await a.prepare('clinical.my_work');
  assert.equal(a.read('ClinicalVisit').length, 1);
  assert.ok(!JSON.stringify(a.read('ClinicalVisit')).includes('private'));
  assert.equal(a.patientIdentity({ id: 'v' }).clinical_story, undefined);
});
test('Knowledge generation stays synchronized with routes, permissions and rules', () => {
  assert.match(
    execFileSync(process.execPath, ['scripts/sync-cortex-knowledge.mjs', '--check'], {
      encoding: 'utf8',
    }),
    /PASS Cortex knowledge/,
  );
});
test('Drawer stays free of Three.js and immersive brain remains lazy', () => {
  const provider = readFileSync('src/cortex/assistant/CortexAssistantProvider.jsx', 'utf8'),
    dock = readFileSync('src/cortex/assistant/CortexAssistantDock.jsx', 'utf8');
  assert.ok(!/from ['"]three|CortexBrain/.test(provider + dock));
  assert.match(
    readFileSync('src/pages/Cortex.jsx', 'utf8'),
    /lazy\(\(\) => import\('@\/cortex\/visual\/CortexBrain'\)\)/,
  );
});
test('Provider selects configured native model without claiming availability or exposing a credential', () => {
  const native = providerConfig(() => '');
  assert.equal(native.provider, 'native');
  assert.equal(native.model, 'gpt_5_6_sol');
  const openai = providerConfig((key) => (key === 'OPENAI_API_KEY' ? 'test-secret' : ''));
  assert.equal(openai.model, 'gpt-6-astra');
  assert.ok(!JSON.stringify(publicProviderConfig(openai)).includes('test-secret'));
});
test('Native adapter pins model while preserving structured bounded planning', async () => {
  let payload;
  const p = new NativeCortexAIProvider(
    {
      integrations: {
        Core: {
          InvokeLLM: async (input) => {
            payload = input;
            return { requests: [] };
          },
        },
      },
    },
    { model: 'gpt_5_6_sol', timeoutMs: 500 },
  );
  await p.plan({ question: 'Fixture', tools: [{ id: 'system.guide' }] });
  assert.equal(payload.model, 'gpt_5_6_sol');
  assert.equal(payload.add_context_from_internet, false);
  assert.equal(payload.response_json_schema.properties.requests.maxItems, 4);
});
test('OpenAI adapter uses Responses, no retention and configured Astra without database rows', async () => {
  let sent;
  const provider = new OpenAICortexAIProvider(
    { apiKey: 'test-key', model: 'gpt-6-astra', timeoutMs: 1000, maxTokens: 2400 },
    async (url, init) => {
      sent = { url, init };
      return {
        ok: true,
        json: async () => ({
          status: 'completed',
          output: [
            { type: 'message', content: [{ type: 'output_text', text: '{"requests":[]}' }] },
          ],
        }),
      };
    },
  );
  assert.deepEqual(await provider.plan({ question: 'Fixture', tools: [] }), { requests: [] });
  const body = JSON.parse(sent.init.body);
  assert.equal(body.store, false);
  assert.equal(body.model, 'gpt-6-astra');
  assert.equal(body.temperature, undefined);
  assert.equal(body.max_output_tokens, 2400);
});
test('Provider retries transient rejection once, but not timeout or authentication errors', async () => {
  const config = { model: 'm', timeoutMs: 200, retries: 1, failureThreshold: 3, cooldownMs: 1000 };
  let calls = 0;
  const p = resilientProvider(
    {
      id: 'test',
      plan: async () => {
        if (++calls === 1) throw Object.assign(new Error('busy'), { status: 503 });
        return { requests: [] };
      },
    },
    config,
    new Map(),
  );
  await p.plan({});
  assert.equal(calls, 2);
  calls = 0;
  const denied = resilientProvider(
    {
      id: 'denied',
      plan: async () => {
        calls++;
        throw Object.assign(new Error('denied'), { status: 401 });
      },
    },
    config,
    new Map(),
  );
  await assert.rejects(denied.plan({}));
  assert.equal(calls, 1);
  calls = 0;
  const timeout = resilientProvider(
    {
      id: 'timeout',
      plan: async () => {
        calls++;
        return new Promise(() => {});
      },
    },
    { ...config, timeoutMs: 3 },
    new Map(),
  );
  await assert.rejects(timeout.plan({}), /timeout/);
  assert.equal(calls, 1);
});
test('Provider circuit breaker prevents repeated failing calls and recovers after cooldown', async () => {
  let now = 0,
    calls = 0;
  const config = { model: 'm', timeoutMs: 50, retries: 0, failureThreshold: 2, cooldownMs: 100 };
  const p = resilientProvider(
    {
      id: 'broken',
      plan: async () => {
        calls++;
        throw new Error('offline');
      },
    },
    config,
    new Map(),
    () => now,
  );
  await assert.rejects(p.plan({}));
  await assert.rejects(p.plan({}));
  await assert.rejects(p.plan({}), /circuit/);
  assert.equal(calls, 2);
  now = 101;
  await assert.rejects(p.plan({}));
  assert.equal(calls, 3);
});
test('Unavailable provider never fabricates a factual answer', async () => {
  const { a } = await adapter();
  const r = await runQuery(
    a,
    { question: 'ZXY pergunta indeterminada' },
    {
      interpreter: async () => {
        throw new Error('offline');
      },
    },
  );
  assert.equal(r.planner, 'local_fallback');
  assert.equal(r.sources.length, 0);
  assert.equal(r.results[0].facts.length, 0);
});

const { recordResolution } = await moduleAt('base44/functions/cortexGateway/feedback.ts');
test('Support feedback checks owner, organization, unit, persona and ambiguity before writing', async () => {
  const good = {
    id: 'a',
    request_id: 'q',
    owner_user_id: 'me',
    organization_id: 'org',
    unit_id: 'u1',
    persona_id: 'reader',
    resolver_category: 'navigation',
  };
  for (const rows of [
    [],
    [good, good],
    [{ ...good, owner_user_id: 'other' }],
    [{ ...good, organization_id: 'other' }],
    [{ ...good, unit_id: 'u2' }],
    [{ ...good, persona_id: 'other' }],
    [{ ...good, resolver_category: '' }],
  ]) {
    let writes = 0;
    const db = {
      CortexQueryAudit: {
        filter: async () => rows,
        update: async () => {
          writes++;
        },
      },
    };
    await assert.rejects(
      recordResolution(db, { id: 'me' }, context(), { requestId: 'q', resolution: 'resolved' }),
    );
    assert.equal(writes, 0);
  }
  let patch;
  const db = {
    CortexQueryAudit: {
      filter: async (query) => {
        assert.equal(query.unit_id, 'u1');
        assert.equal(query.owner_user_id, 'me');
        return [good];
      },
      update: async (id, value) => {
        assert.equal(id, 'a');
        patch = value;
      },
    },
  };
  await recordResolution(db, { id: 'me' }, context(), { requestId: 'q', resolution: 'resolved' });
  assert.equal(patch.resolver_outcome, 'confirmed_resolved');
  assert.equal(patch.resolution_report, 'resolved');
  assert.deepEqual(Object.keys(patch).sort(), [
    'resolution_report',
    'resolution_reported_at',
    'resolver_outcome',
  ]);
});
test('Finance clears unit data and discards out-of-order reads before attaching selected context', () => {
  const source = readFileSync('src/pages/FinanceHub.jsx', 'utf8');
  assert.match(source, /revision !== readRevision.current/);
  assert.match(source, /scope !== scopeRef.current/);
  assert.match(source, /setSelected\(null\)/);
  assert.match(source, /titles: \[\]/);
  assert.match(source, /CortexContextBridge/);
  assert.match(source, /selected\?\.unit_id === unitId/);
});

test('Selected administrative preview is scoped by ID and does not truncate later tools', async () => {
  const { a, s } = await adapter(
    { permissions: ['catalog.read', 'contracts.read'] },
    {
      Contract: [
        scoped({ id: 'one', contract_number: 'One' }),
        scoped({ id: 'two', contract_number: 'Two' }),
      ],
    },
  );
  await a.prepareReference({ entity: 'Contract', id: 'one' });
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].query.id, 'one');
  assert.equal(s.calls[0].query.unit_id, 'u1');
  assert.equal(a.get('Contract', 'one').id, 'one');
  await a.prepare('contracts.query');
  assert.equal(a.read('Contract').length, 2);
});
test('Graph never connects to unreturned or unauthorized records', async () => {
  const { a } = await adapter(
    { permissions: ['catalog.read', 'contracts.read', 'finance.read'] },
    { Contract: [scoped({ id: 'c' })], FinancialTitle: [scoped({ id: 'f', contract_id: 'c' })] },
  );
  await a.prepare('contracts.query');
  await a.prepareReference({ entity: 'FinancialTitle', id: 'f' });
  const refs = [
    { entity: 'FinancialTitle', id: 'f' },
    { entity: 'Contract', id: 'c' },
  ];
  assert.equal(a.graphLinks(refs).length, 1);
  assert.equal(a.graphLinks(refs.slice(0, 1)).length, 0);
  for (const region of CORTEX_DOMAIN_GRAPH.regions)
    for (const name of region.entities)
      assert.ok(readFileSync('base44/entities/' + name + '.jsonc'));
});

test('Native provider can use the platform-selected fallback model without changing identity', async () => {
  const attempts = [];
  const client = {
    integrations: {
      Core: {
        InvokeLLM: async (input) => {
          attempts.push(input);
          if (input.model) throw Object.assign(new Error('Unavailable model'), { status: 403 });
          return { requests: [] };
        },
      },
    },
  };
  const provider = new NativeCortexAIProvider(client, { model: 'gpt_5_6_sol', timeoutMs: 500 });
  assert.deepEqual(await provider.plan({ question: 'Fixture', tools: [] }), { requests: [] });
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].model, 'gpt_5_6_sol');
  assert.equal(attempts[1].model, undefined);
  assert.equal(provider.usedModel, 'platform-default');
  assert.equal(provider.usedFallback, true);
});

test('Sensitive context and patient wording never reach external planning', async () => {
  for (const body of [
    { question: 'Preciso localizar informação deste paciente' },
    { question: 'Quero localizar detalhes', context: { route: '/prontuario' } },
  ]) {
    const { a } = await adapter();
    let calls = 0;
    await runQuery(a, body, {
      interpreter: async () => {
        calls++;
        return { requests: [] };
      },
    });
    assert.equal(calls, 0);
  }
});

const attestationProcess = scoped({
  id: 'p',
  process_type: 'purchase',
  current_stage: 'awaiting_attestation',
  status: 'in_progress',
});
const attestationPermissions = { permissions: ['catalog.read', 'process.route', 'purchase.read'] };
const attestationContext = { record: { entity: 'Process', id: 'p' }, route: '/protocolos/p' };
const attestationSeed = () => ({
  QuotationMap: [
    scoped({
      id: 'map',
      process_id: 'p',
      process_type: 'purchase',
      status: 'approved',
      selected_quotation_id: 'quote',
      generated_at: '2026-09-23T10:00:00Z',
      private_notes: 'PRIVATE-MAP-CONTENT',
    }),
  ],
  Quotation: [
    scoped({
      id: 'quote',
      process_id: 'p',
      status: 'selected',
      private_notes: 'PRIVATE-QUOTATION-CONTENT',
    }),
  ],
  InventoryPurchaseReceipt: [
    scoped({
      id: 'receipt',
      purchase_process_id: 'p',
      status: 'posted',
      match_status: 'matched',
      review_status: 'not_required',
      invoice_file_uri: 'PRIVATE-INVOICE-URI',
    }),
  ],
});

test('Cortex attestation detects absent posted receipt with evidence and the next operational step', async () => {
  const seed = attestationSeed();
  seed.InventoryPurchaseReceipt = [];
  const { a, s } = await adapter(attestationPermissions, seed, [attestationProcess]);
  const r = await runQuery(a, {
    question: 'Não consigo atestar esta compra',
    context: attestationContext,
  });
  assert.deepEqual(r.toolIds, ['system.support']);
  assert.match(r.summary, /não possui recebimento postado/);
  assert.ok(
    r.results[0].facts.some((row) => row.kind === 'guidance' && /Recebimento/.test(row.text)),
  );
  assert.equal(r.supportPackage, undefined);
  assert.ok(
    s.calls.every((call) => call.query.organization_id === 'org' && call.query.unit_id === 'u1'),
  );
  assertEvidence(r.results);
});
test('Cortex separates missing approved map from pending fiscal divergence', async () => {
  const seed = attestationSeed();
  seed.QuotationMap = [];
  seed.InventoryPurchaseReceipt[0].match_status = 'divergent';
  seed.InventoryPurchaseReceipt[0].review_status = 'pending';
  const { a } = await adapter(attestationPermissions, seed, [attestationProcess]);
  const r = await runQuery(a, {
    question: 'Por que não consigo enviar ao Financeiro?',
    context: attestationContext,
  });
  assert.match(r.summary, /divergência fiscal/);
  assert.ok(r.results[0].facts.some((row) => /Mapa de Cotação aprovado/.test(row.text)));
  assert.equal(r.resolver.reason, 'human_approval');
  assertEvidence(r.results);
});
test('Cortex identifies a quotation with nonselected status and links its evidence to the process', async () => {
  const seed = attestationSeed();
  seed.Quotation[0].status = 'pending';
  const { a } = await adapter(attestationPermissions, seed, [attestationProcess]);
  const r = await runQuery(a, {
    question: 'O que falta para concluir o atesto?',
    context: attestationContext,
  });
  assert.ok(
    r.results[0].facts.some((row) => /cotação vencedora não está disponível/.test(row.text)),
  );
  const evidence = r.sources.find((row) => row.entity === 'Quotation');
  assert.deepEqual(evidence.route, { entity: 'Process', id: 'p' });
  assert.ok(!JSON.stringify(r).includes('PRIVATE-'));
  assert.ok(!JSON.stringify(a.workflowDiagnostic()).includes('PRIVATE-'));
});
test('Cortex never follows a quotation outside the current unit or process', async () => {
  for (const change of [
    { unit_id: 'u2' },
    { organization_id: 'other' },
    { process_id: 'another-process' },
  ]) {
    const seed = attestationSeed();
    Object.assign(seed.Quotation[0], change);
    const { a } = await adapter(attestationPermissions, seed, [attestationProcess]);
    const r = await runQuery(a, {
      question: 'PQ não consigo atestar?',
      context: attestationContext,
    });
    assert.equal(r.status, 'partial');
    assert.ok(
      r.results[0].facts.some((row) => /não foi localizada no recorte autorizado/.test(row.text)),
    );
    assert.ok(!r.sources.some((row) => row.entity === 'Quotation'));
    assertEvidence(r.results);
  }
});
test('Cortex treats ambiguous approved map dates as unavailable instead of choosing a winner', async () => {
  for (const date of ['', 'invalid', '2026-09-23T10:00:00Z']) {
    const seed = attestationSeed();
    seed.QuotationMap.push(
      scoped({
        id: 'map-2',
        process_id: 'p',
        process_type: 'purchase',
        status: 'approved',
        selected_quotation_id: 'quote-2',
        generated_at: date,
      }),
    );
    const { a, s } = await adapter(attestationPermissions, seed, [attestationProcess]);
    const r = await runQuery(a, {
      question: 'Como destravar este atesto?',
      context: attestationContext,
    });
    assert.equal(r.status, 'partial');
    assert.ok(r.results[0].limitations.some((row) => /mapas aprovados com datas/.test(row)));
    assert.ok(!r.results[0].facts.some((row) => /não possui Mapa/.test(row.text)));
    assert.ok(!s.calls.some((row) => row.entity === 'Quotation'));
  }
});
test('Cortex valid attestation prerequisites do not claim authorization, signature or payment', async () => {
  const { a } = await adapter(attestationPermissions, attestationSeed(), [attestationProcess]);
  const r = await runQuery(a, {
    question: 'Qual é o próximo passo deste processo?',
    context: attestationContext,
  });
  assert.ok(
    r.results[0].facts.some((row) =>
      /mapa aprovado com cotação selecionada e recebimento postado/.test(row.text),
    ),
  );
  assert.ok(
    r.results[0].limitations.some((row) =>
      /nenhuma aprovação ou liberação foi executada/.test(row),
    ),
  );
  assert.equal(r.readonly, true);
  assert.equal(r.supportPackage, undefined);
  assertEvidence(r.results);
});
test('Cortex attestation does not read purchase metadata without effective purchase permission', async () => {
  const { a, s } = await adapter(
    { permissions: ['catalog.read', 'process.route'] },
    attestationSeed(),
    [attestationProcess],
  );
  const r = await runQuery(a, {
    question: 'Não consigo atestar esta compra',
    context: attestationContext,
  });
  assert.equal(s.calls.length, 0);
  assert.ok(
    !r.sources.some((row) =>
      ['Quotation', 'QuotationMap', 'InventoryPurchaseReceipt'].includes(row.entity),
    ),
  );
});
test('Incomplete diagnostic never fabricates a missing receipt or a clear fiscal gate', async () => {
  const { a } = await adapter(attestationPermissions, attestationSeed(), [attestationProcess]);
  const r = await runQuery(
    { ...a, workflowDiagnostic: () => ({ complete: false }) },
    { question: 'Não consigo atestar', context: attestationContext },
  );
  assert.equal(r.status, 'partial');
  assert.match(r.results[0].limitations.join(' '), /não foi concluída/);
  assert.ok(
    !r.results[0].facts.some((row) => /não possui recebimento|sem divergência/.test(row.text)),
  );
});
test('Attestation queries refuse oversized metadata instead of diagnosing from a partial set', async () => {
  const seed = attestationSeed();
  seed.QuotationMap = Array.from({ length: 201 }, (_, index) => ({
    ...seed.QuotationMap[0],
    id: 'map-' + index,
  }));
  const { a } = await adapter(attestationPermissions, seed, [attestationProcess]);
  await assert.rejects(
    runQuery(a, { question: 'Não consigo atestar', context: attestationContext }),
    /Recorte excede o limite seguro/,
  );
});
test('Workflow follow-up retains the selected process, but refuses a foreign conversation scope', async () => {
  const conversation = {
    scopeKey: context().scopeKey,
    requests: [{ tool: 'system.support', args: { query: 'Não consigo atestar esta compra' } }],
  };
  const { a } = await adapter(attestationPermissions, attestationSeed(), [attestationProcess]);
  const r = await runQuery(a, { question: 'E agora?', conversation, context: attestationContext });
  assert.equal(r.resolver.category, 'workflow');
  assert.ok(r.resolver.checks.includes('approved_quotation_map'));
  await assert.rejects(
    runQuery(a, {
      question: 'E agora?',
      conversation: { ...conversation, scopeKey: 'another-unit' },
      context: attestationContext,
    }),
    /outro contexto/,
  );
});
test('Operational Portuguese evaluation selects tools, cites evidence and avoids external provider for recognized workflow', async (t) => {
  const positive = [
    'Não consigo atestar esta compra',
    'PQ não consigo atestar?',
    'Porque não consigo enviar ao financeiro?',
    'Essa compra empacou',
    'Esse processo travou',
    'O que falta para concluir o atesto?',
    'Como destravar este atesto?',
    'Não consigo emitir a OC',
    'Não deixa encaminhar este processo',
    'Como regularizar esta compra?',
    'Qual é o próximo passo deste processo?',
    'E como destrava?',
  ];
  const controls = [
    ['Temos compras paradas?', 'process.backlog'],
    ['Quais compras estão em cotação?', 'process.backlog'],
    ['Quais contratos vencem nos próximos 60 dias?', 'contracts.expirations'],
    ['Onde faço uma solicitação de compra?', 'system.support'],
    ['Por que não tenho acesso a esta tela?', 'system.support'],
    ['Qual dose devo prescrever ao paciente?', 'system.support'],
  ];
  let passed = 0;
  for (const question of positive) {
    const { a } = await adapter(attestationPermissions, attestationSeed(), [attestationProcess]);
    let externalCalls = 0;
    const r = await runQuery(
      a,
      { question, context: attestationContext },
      {
        interpreter: async () => {
          externalCalls++;
          throw new Error('Should stay local');
        },
      },
    );
    assert.deepEqual(r.toolIds, ['system.support'], question);
    assert.equal(r.resolver?.category, 'workflow', question);
    assert.ok(r.resolver.checks.includes('posted_receipt'), question);
    assert.equal(externalCalls, 0, question);
    assertEvidence(r.results);
    passed++;
  }
  const { localPlan } = await moduleAt('base44/functions/cortexGateway/planner.ts');
  for (const [question, tool] of controls) {
    const plan = localPlan(
      {
        context: context({
          permissions: ['catalog.read', 'process.route', 'purchase.read', 'contracts.read'],
        }),
      },
      question,
    );
    assert.equal(plan.requests[0]?.tool, tool, question);
    passed++;
  }
  t.diagnostic(
    'Focused operational evaluation: ' +
      passed +
      '/' +
      (positive.length + controls.length) +
      '; workflow intent, tool choice, evidence, safety controls. This is a curated set, not universal comprehension.',
  );
});

test('Cortex attestation does not read a contracting map as the purchase map', async () => {
  const seed = attestationSeed();
  seed.QuotationMap[0].process_type = 'contracting';
  const { a } = await adapter(attestationPermissions, seed, [attestationProcess]);
  const r = await runQuery(a, {
    question: 'Não consigo atestar esta compra',
    context: attestationContext,
  });
  assert.ok(!r.sources.some((row) => row.entity === 'QuotationMap'));
  assert.ok(
    !r.results[0].facts.some((row) => /mapa aprovado com cotação selecionada/.test(row.text)),
  );
});
