import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
async function moduleAt(path) {
  const r = await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')
  );
}
const { hostContext } = await moduleAt('base44/functions/cortexGateway/access.ts');
const { mapEthraPermissions } = await moduleAt('base44/functions/cortexGateway/policy.ts');
const { createHostAdapter } = await moduleAt('base44/functions/cortexGateway/adapter.ts');
const { runQuery, assertEvidence } = await moduleAt(
  'base44/functions/cortexGateway/orchestrator.ts',
);
const { classifySupport, routeAllowed } = await moduleAt(
  'base44/functions/cortexGateway/supportPolicy.ts',
);
const unit = { id: 'u1', organization_id: 'org', code: 'U1', name: 'Unidade sintética' };
const grant = (extra = {}) => ({
  id: 'g',
  user_id: 'me',
  organization_id: 'org',
  unit_id: 'u1',
  status: 'active',
  clinical_role: 'physician',
  access_scope: 'unit',
  ...extra,
});
async function fixture(grants = [], overrides = {}) {
  const calls = [];
  const db = new Proxy(
    {},
    {
      get: (_, entity) => ({
        filter: async (query, sort, limit, skip, fields) => {
          calls.push({ entity, query, limit, fields });
          assert.equal(
            entity,
            'ClinicalAccessGrant',
            'No patient, visit or business read is permitted for access support',
          );
          return grants; // Deliberately adversarial storage: host must also revalidate returned rows.
        },
      }),
    },
  );
  const context = await hostContext(
    db,
    {
      user: { id: 'me', full_name: 'Fixture' },
      permissions: ['screen.clinical'],
      admin: false,
      preview: false,
      ...overrides,
    },
    unit,
  );
  const adapter = await createHostAdapter(db, context, {
    invoke: async () => {
      throw Error('No gateway should read patients for access support');
    },
  });
  return { context, adapter, calls };
}
const questions = [
  'Sou admin e não consigo abrir o prontuário',
  'Não deixa salvar a evolução no prontuário',
  'Por que não posso assinar o prontuário?',
  'Meu acesso clínico está bloqueado',
  'Cadê minha permissão para o prontuário?',
  'Não consigo acessar a ficha do paciente',
  'Não consigo abrir a prescrição',
  'Não consigo salvar a prescrição',
  'Não tenho acesso ao PEP',
  'Meu perfil não deixa entrar no prontuário',
  'Por que o cadastro do paciente está bloqueado?',
  'O botão de salvar a evolução está bloqueado',
];
for (const question of questions)
  test('Access language: ' + question, async () => {
    assert.equal(classifySupport(question), 'permission');
    const f = await fixture();
    const r = await runQuery(
      f.adapter,
      {
        question,
        context: { route: '/cortex', record: { entity: 'Patient', id: 'sensitive-id' } },
      },
      {
        interpreter: async () => {
          throw Error('Access diagnosis must remain local');
        },
      },
    );
    assert.deepEqual(r.toolIds, ['system.support']);
    assert.equal(r.resolver.category, 'permission');
    assert.equal(r.resolver.reason, 'administrative_permission');
    assert.equal(r.readonly, true);
    assert.equal(r.target, null);
    assert.match(r.summary, /concessão|permissão/i);
    assertEvidence(r.results);
    assert.ok(!JSON.stringify([r.trace, r.supportPackage]).includes('sensitive-id'));
    assert.ok(r.results.flatMap((x) => x.actions).every((x) => routeAllowed(f.context, x.route)));
    assert.equal(f.calls.length, 1);
  });
for (const question of [
  'Qual dose devo prescrever?',
  'Não consigo definir qual dose para o paciente',
  'Prescreva um tratamento',
  'Qual o diagnóstico clínico?',
])
  test('Clinical decisions remain with clinician: ' + question, async () => {
    const f = await fixture();
    const r = await runQuery(f.adapter, {
      question,
      context: { route: '/prontuario', record: { entity: 'Patient', id: 'p' } },
    });
    assert.equal(r.resolver?.reason, 'clinical_professional');
    assert.equal(r.target, null);
  });
for (const bad of [
  { organization_id: 'other' },
  { unit_id: 'u2' },
  { user_id: 'other' },
  { status: 'revoked' },
  { starts_at: '2999-01-01' },
  { ends_at: '2000-01-01' },
  { ends_at: 'not-a-date' },
  { clinical_role: 'billing' },
  { clinical_role: 'registration' },
  { access_scope: 'billing' },
])
  test('Cortex rejects incompatible grant ' + JSON.stringify(bad), async () => {
    const f = await fixture([grant(bad)]);
    assert.ok(!f.context.permissions.includes('clinical.own'));
    assert.equal(f.context.clinicalAccess.readAllowed, false);
  });
test('Cortex grant read is org/unit/user scoped, bounded and projected', async () => {
  const f = await fixture([grant()]);
  assert.deepEqual(f.calls[0].query, {
    user_id: 'me',
    organization_id: 'org',
    unit_id: 'u1',
    status: 'active',
  });
  assert.equal(f.calls[0].limit, 101);
  assert.ok(f.calls[0].fields.includes('clinical_role'));
  assert.ok(!f.calls[0].fields.includes('notes'));
  assert.equal(f.context.clinicalAccess.readAllowed, true);
});
test('Malformed role/scope cannot map patient tools even with admin', () => {
  assert.ok(
    !mapEthraPermissions(['*'], {
      admin: true,
      clinicalGrant: grant({ clinical_role: 'billing' }),
    }).includes('clinical.own'),
  );
});
test('Preview never maps real clinical grants', async () => {
  const f = await fixture([grant()], { preview: true });
  assert.ok(!f.context.permissions.includes('clinical.own'));
  const r = await runQuery(f.adapter, {
    question: questions[0],
    context: { route: '/prontuario' },
  });
  assert.match(r.summary, /simulação/i);
  assert.equal(r.resolver.outcome, 'guided');
  assert.equal(r.supportPackage, undefined);
});
test('Grant ordering cannot hide compatible narrative grant', async () => {
  const f = await fixture([
    grant({ id: 'oper', clinical_role: 'billing', access_scope: 'billing' }),
    grant(),
  ]);
  assert.ok(f.context.permissions.includes('clinical.own'));
  assert.equal(f.context.clinicalAccess.readAllowed, true);
});
test('Grant overflow never invents a missing grant diagnosis', async () => {
  const f = await fixture(Array.from({ length: 101 }, (_, i) => grant({ id: 'g' + i })));
  assert.ok(!f.context.permissions.includes('clinical.own'));
  assert.equal(f.context.clinicalAccess.complete, false);
  const r = await runQuery(f.adapter, { question: questions[0] });
  assert.match(r.summary, /revisão administrativa/i);
  assert.ok(!r.summary.includes('Nenhuma concessão'));
});
test('Registration explains its actual scope without exposing narratives', async () => {
  const f = await fixture([grant({ clinical_role: 'registration', access_scope: 'registration' })]);
  const r = await runQuery(f.adapter, { question: questions[0] });
  assert.match(r.summary, /cadastro/i);
  assert.match(r.summary, /conteúdo.*prontuário/i);
  assert.equal(r.resolver.reason, 'administrative_permission');
});
test('Auditor cannot be told to save clinical entries', async () => {
  const f = await fixture([grant({ clinical_role: 'auditor', access_scope: 'audit' })]);
  const r = await runQuery(f.adapter, { question: 'Não consigo salvar a evolução no prontuário' });
  assert.match(r.summary, /autoria/i);
  assert.equal(r.resolver.reason, 'administrative_permission');
});
test('Care-team grant explains unverified relationship and does not claim access to patient', async () => {
  const f = await fixture([grant({ access_scope: 'care_team' })]);
  const r = await runQuery(f.adapter, {
    question: questions[0],
    context: { route: '/prontuario', record: { entity: 'Patient', id: 'p' } },
  });
  assert.match(r.summary, /equipe assistencial.*vínculo/i);
  assert.equal(r.resolver.outcome, 'guided');
  assert.ok(r.results.some((x) => x.limitations.some((t) => /paciente.*não.*verificad/i.test(t))));
});
test('Administrator retains admin access but receives no implicit clinical authority', async () => {
  const f = await fixture([], { admin: true, permissions: ['*'] });
  const r = await runQuery(f.adapter, { question: questions[0] });
  assert.equal(f.context.admin, true);
  assert.ok(f.context.permissions.includes('support.metrics'));
  assert.ok(!f.context.permissions.includes('clinical.own'));
  assert.ok(r.results.flatMap((x) => x.actions).some((x) => x.route === '/admin/acessos-clinicos'));
});
test('Missing diagnostic context is unavailable, not proof of missing clinical grant', async () => {
  const f = await fixture();
  const a = await createHostAdapter({}, { ...f.context, clinicalAccess: undefined }, {});
  const r = await runQuery(a, { question: questions[0] });
  assert.equal(r.resolver.outcome, 'needs_context');
  assert.ok(!r.summary.includes('Nenhuma concessão'));
});
for (const next of ['E agora?', 'Como resolvo?', 'E como resolver?', 'Qual o próximo passo?'])
  test('Access follow-up stays scoped: ' + next, async () => {
    const f = await fixture();
    const first = await runQuery(f.adapter, { question: questions[0] });
    const r = await runQuery(f.adapter, {
      question: next,
      conversation: { scopeKey: f.context.scopeKey, requests: first.executedPlan },
    });
    assert.equal(r.resolver.category, 'permission');
    assert.equal(r.resolver.reason, 'administrative_permission');
  });
test('Access context changes when underlying raw route permission changes', async () => {
  const a = await fixture([], { permissions: ['screen.clinical', 'screen.purchases'] });
  const b = await fixture([], { permissions: ['screen.clinical', 'purchase.manage'] });
  assert.notEqual(a.context.scopeKey, b.context.scopeKey);
});
test('Access context changes on grant revocation and rejects old conversation', async () => {
  const a = await fixture([grant()]);
  const b = await fixture([]);
  assert.notEqual(a.context.scopeKey, b.context.scopeKey);
  await assert.rejects(
    () =>
      runQuery(b.adapter, {
        question: 'E agora?',
        conversation: {
          scopeKey: a.context.scopeKey,
          requests: [{ tool: 'system.support', args: { query: questions[0] } }],
        },
      }),
    /outro contexto/,
  );
});

test('Physician with audit scope cannot be told to save a record', async () => {
  const f = await fixture([grant({ access_scope: 'audit' })]);
  const r = await runQuery(f.adapter, { question: 'Não consigo salvar a evolução no prontuário' });
  assert.equal(f.context.clinicalAccess.readAllowed, true);
  assert.equal(f.context.clinicalAccess.authorRole, false);
  assert.equal(r.resolver.reason, 'administrative_permission');
});
test('Support replays also ignore a selected patient reference', async () => {
  const f = await fixture();
  const r = await runQuery(
    f.adapter,
    { question: 'relatório', context: { record: { entity: 'Patient', id: 'p' } } },
    { replayPlan: [{ tool: 'system.support', args: { query: questions[0] } }] },
  );
  assert.equal(r.target, null);
  assert.equal(r.resolver.reason, 'administrative_permission');
  assert.equal(f.calls.length, 1);
});
