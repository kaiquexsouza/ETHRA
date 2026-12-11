import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import {
  filterCatalogue,
  procedureCosts,
  specialtyFits,
  cboOptions,
} from '../src/modules/billing/config/catalogueTools.js';

async function load(file) {
  const result = await build({
    entryPoints: [file],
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
const professionals = await load('base44/functions/billingGateway/modules/professionals.ts');
const production = await load('base44/functions/billingGateway/modules/production.ts');
const policy = await load('base44/functions/billingGateway/modules/policy.ts');
const parser = await load('base44/functions/susBillingGateway/modules/sigtapParser.ts');
const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some((q) => matches(row, q));
    if (key === '$and') return value.every((q) => matches(row, q));
    if (value && typeof value === 'object' && '$in' in value) return value.$in.includes(row[key]);
    return row[key] === value;
  });
function storage(initial = {}) {
  const state = copy(initial),
    writes = [],
    reads = [];
  let failAudit = false;
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}, _sort = 'id', limit = 500, skip = 0) {
            reads.push({ name, query: copy(query) });
            return copy(state[name].filter((row) => matches(row, query)).slice(skip, skip + limit));
          },
          async create(data) {
            if (name === 'AuditLedgerEvent' && failAudit)
              throw new Error('offline injected audit failure');
            const row = { ...copy(data), id: `fixture-${name}-${state[name].length}` };
            state[name].push(row);
            writes.push(name);
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((r) => r.id === id);
            if (!row) throw new Error('row absent');
            Object.assign(row, copy(data));
            writes.push(name);
            return copy(row);
          },
        };
      },
    },
  );
  return {
    db,
    state,
    writes,
    reads,
    failAudit: () => {
      failAudit = true;
    },
  };
}
const org = 'fixture-organization';
const unit = { id: 'fixture-unit', organization_id: org, cnes: '1234567', status: 'active' };
const person = {
  id: 'fixture-professional',
  organization_id: org,
  full_name: 'TEST ONLY Professional',
  cns: '123456789012345',
  council: 'CRM',
  council_number: '987654',
  council_uf: 'GO',
  rqe: 'TEST',
  user_id: '',
  status: 'active',
};
const supplier = {
  id: 'fixture-supplier',
  organization_id: org,
  legal_name: 'TEST ONLY PJ',
  cnpj: 'TEST ONLY',
  status: 'active',
};
const specialty = {
  id: 'fixture-specialty',
  organization_id: org,
  name: 'TEST ONLY Specialty',
  code: 'SPECIALTY_TEST',
  coding_system: 'SIGTAP',
  cbo_codes: ['2231A1'],
  procedure_codes: [],
  status: 'active',
};
const link = {
  id: 'fixture-engagement',
  organization_id: org,
  unit_id: unit.id,
  professional_id: person.id,
  supplier_id: supplier.id,
  specialty_id: specialty.id,
  contract_id: '',
  cbo: '2231A1',
  cbo_name: 'TEST ONLY CBO',
  starts_on: '2026-01-01',
  ends_on: '2026-12-31',
  roles: ['executor'],
  status: 'active',
};
const actor = { user: { id: 'fixture-admin', role: 'admin', status: 'active' }, admin: true };
const date = '2026-09-10T12:00:00Z';
const seed = (extra = {}) => ({
  Organization: [{ id: org, status: 'active' }],
  Unit: [unit],
  HealthProfessional: [person],
  Supplier: [supplier],
  BillingSpecialty: [specialty],
  ProfessionalEngagement: [link],
  Contract: [],
  User: [],
  ...extra,
});
const snapshot = (args = {}) =>
  professionals.engagementSnapshot(
    args.unit || unit,
    args.link || link,
    args.person || person,
    args.supplier || supplier,
    args.specialty || specialty,
    args.contract || null,
    args.date || date,
    args.role || 'executor',
  );

test('professional snapshot derives provider, CNS, CBO and CNES from registered relationships', () => {
  const s = snapshot();
  assert.equal(s.cns, person.cns);
  assert.equal(s.cbo, '2231A1');
  assert.equal(s.supplier_id, supplier.id);
  assert.equal(s.cnes, unit.cnes);
  assert.equal(s.cnes_validation, 'not_verified');
  assert.equal(s.role, 'executor');
});
test('snapshot is independent from later professional edits', () => {
  const p = copy(person),
    s = snapshot({ person: p });
  p.full_name = 'Changed later';
  assert.equal(s.professional_name, person.full_name);
});
test('requester is never inferred from an executor-only role', () =>
  assert.throws(() => snapshot({ role: 'requester' }), /atuação/));
test('explicit requester role is supported without copying patient clinical details', () => {
  const s = snapshot({ link: { ...link, roles: ['requester'] }, role: 'requester' });
  assert.equal(s.role, 'requester');
  for (const key of [
    'patient_id',
    'diagnosis',
    'clinical_summary',
    'authorization_number',
    'signed_at',
  ])
    assert.equal(key in s, false);
});
for (const [label, change] of [
  ['wrong unit', { link: { ...link, unit_id: 'different-unit' } }],
  ['other organization', { person: { ...person, organization_id: 'different-organization' } }],
  ['inactive professional', { person: { ...person, status: 'inactive' } }],
  ['inactive PJ', { supplier: { ...supplier, status: 'inactive' } }],
  ['inactive specialty', { specialty: { ...specialty, status: 'inactive' } }],
  ['future engagement', { link: { ...link, starts_on: '2027-01-01' } }],
  ['expired engagement', { link: { ...link, ends_on: '2026-08-31' } }],
  ['different supplier object', { supplier: { ...supplier, id: 'unexpected-pj' } }],
])
  test(`professional association rejects ${label}`, () => assert.throws(() => snapshot(change)));
test('linked contract must match unit and provider and cover service date', () => {
  const contract = {
    id: 'contract-test',
    organization_id: org,
    unit_id: unit.id,
    supplier_id: supplier.id,
    status: 'active',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    contract_number: 'TEST/2026',
  };
  const linked = { ...link, contract_id: contract.id };
  assert.equal(snapshot({ link: linked, contract }).contract_number, 'TEST/2026');
  assert.throws(() => snapshot({ link: linked, contract: { ...contract, supplier_id: 'other' } }));
  assert.throws(() =>
    snapshot({ link: linked, contract: { ...contract, end_date: '2026-08-31' } }),
  );
});
test('service date follows local calendar including UTC boundary', () =>
  assert.equal(professionals.serviceDay('2026-09-01T01:00:00Z'), '2026-08-31'));
test('invalid calendar dates and malformed CBO are rejected', () => {
  assert.equal(professionals.validDay('2026-02-30'), false);
  assert.equal(professionals.validDay('2026-02-28'), true);
  assert.equal(professionals.validCbo('2231a1'), true);
  assert.equal(professionals.validCbo('22-31A1'), false);
});
test('ordinary user cannot mutate professional registry even with billing access', async () => {
  const store = storage(seed());
  await assert.rejects(
    professionals.saveProfessional(
      store.db,
      { user: { id: 'ordinary', role: 'user' } },
      { organizationId: org, record: person },
    ),
    /Superadmin/,
  );
  assert.equal(store.writes.length, 0);
});
test('CNS duplicate is detected before writes', async () => {
  const store = storage(seed());
  await assert.rejects(
    professionals.saveProfessional(store.db, actor, {
      organizationId: org,
      record: { ...person, council_number: 'new' },
    }),
    /já cadastrado/,
  );
  assert.equal(store.writes.length, 0);
});
test('same council registration in same UF is a duplicate despite changed CNS', async () => {
  const store = storage(seed());
  await assert.rejects(
    professionals.saveProfessional(store.db, actor, {
      organizationId: org,
      record: { ...person, cns: '234567890123456' },
    }),
    /já cadastrado/,
  );
});
test('saving registry does not provision login or grant clinical access', async () => {
  const store = storage(seed({ HealthProfessional: [] }));
  await professionals.saveProfessional(store.db, actor, { organizationId: org, record: person });
  // O livro grava o elo como pendente e depois o valida.
  assert.deepEqual(store.writes, ['HealthProfessional', 'AuditLedgerEvent', 'AuditLedgerEvent']);
});
test('registry write warns of saved record if subsequent audit fails', async () => {
  const store = storage(seed({ HealthProfessional: [] }));
  store.failAudit();
  await assert.rejects(
    professionals.saveProfessional(store.db, actor, { organizationId: org, record: person }),
    /salvo, mas o histórico falhou/,
  );
  assert.equal(store.state.HealthProfessional.length, 1);
});
test('overlapping identical engagement is rejected', async () => {
  const store = storage(seed());
  await assert.rejects(
    professionals.saveEngagement(store.db, actor, { organizationId: org, record: link }),
    /sobreposta/,
  );
  assert.equal(store.writes.length, 0);
});
test('unbounded engagement date remains explicit without invalid empty date format', async () => {
  const store = storage(seed({ ProfessionalEngagement: [] }));
  const r = await professionals.saveEngagement(store.db, actor, {
    organizationId: org,
    record: { ...link, ends_on: '' },
  });
  assert.equal(r.engagement.ends_on, '');
});
test('identity is not fetched when the engagement belongs to another unit', async () => {
  const store = storage(seed({ ProfessionalEngagement: [{ ...link, unit_id: 'other' }] }));
  await assert.rejects(
    professionals.resolveEngagement(store.db, unit, link.id, date),
    /outra unidade/,
  );
  assert.equal(
    store.reads.some((r) => r.name === 'HealthProfessional'),
    false,
  );
});
test('professional choices are limited to authorized unit and valid date', async () => {
  const store = storage(
    seed({
      ProfessionalEngagement: [
        link,
        { ...link, id: 'expired', ends_on: '2026-08-31' },
        { ...link, id: 'other-unit', unit_id: 'not-selected' },
      ],
    }),
  );
  const r = await professionals.professionalChoices(store.db, actor, {
    unitId: unit.id,
    organizationId: org,
    performedAt: date,
  });
  assert.equal(r.choices.length, 1);
  assert.equal(r.unavailable, 1);
  assert.equal(store.writes.length, 0);
  assert.equal(
    store.reads.some((r) => r.name === 'Patient'),
    false,
  );
});

const procedure = {
  id: 'procedure-test',
  organization_id: org,
  coding_system: 'SIGTAP',
  version: '2026-09',
  code: '0301010048',
  name: 'Consulta de teste',
  status: 'active',
  value: 0,
  compatibility_rules: {
    value_sa: 0,
    value_sh: 12,
    value_sp: 3,
    allowed_cbos: ['2231A1'],
    cbo_names: { '2231A1': 'TEST Occupation' },
    registration_names: ['AIH (Proc. Principal)'],
  },
};
test('outpatient zero does not hide nonzero hospital components', () => {
  const c = procedureCosts(procedure);
  assert.equal(c.sa, 0);
  assert.equal(c.hospital, 15);
  assert.equal(c.hospitalOnly, true);
  assert.equal(c.summaryMismatch, true);
});
test('missing monetary components remain unknown rather than zero', () => {
  const c = procedureCosts({ ...procedure, compatibility_rules: { value_sa: null } });
  assert.equal(c.incomplete, true);
  assert.equal(c.sa, null);
  assert.equal(c.allZero, false);
  assert.ok(
    Number.isNaN(policy.estimateUnitValue({ ...procedure, compatibility_rules: {} }, 'BPA_I')),
  );
});
test('explicit zero components are preserved in catalog display and billing estimate', () => {
  const p = { ...procedure, compatibility_rules: { value_sa: 0, value_sh: 0, value_sp: 0 } };
  assert.equal(procedureCosts(p).allZero, true);
  assert.equal(policy.estimateUnitValue(p, 'BPA_I'), 0);
});
test('specialty filter matches declared CBO relation, not procedure name', () => {
  assert.equal(specialtyFits(procedure, specialty), true);
  assert.equal(
    specialtyFits(
      { ...procedure, name: 'TEST ONLY Specialty', compatibility_rules: {} },
      specialty,
    ),
    false,
  );
});
test('manual specialty mapping cannot leak across organization or coding systems', () => {
  assert.equal(specialtyFits(procedure, { ...specialty, organization_id: 'other' }), false);
  assert.equal(specialtyFits(procedure, { ...specialty, coding_system: 'TUSS' }), false);
});
test('explicit procedure mapping works without CBO relation and is still labelled internal', () =>
  assert.equal(
    specialtyFits(
      { ...procedure, compatibility_rules: {} },
      { ...specialty, cbo_codes: [], procedure_codes: [procedure.code] },
    ),
    true,
  ));
test('combined catalogue filters preserve scope, subtype and component checks', () => {
  const result = filterCatalogue(
    [
      procedure,
      { ...procedure, id: 'other-version', version: '2026-08' },
      { ...procedure, id: 'other-org', organization_id: 'elsewhere' },
    ],
    {
      organizationId: org,
      version: '2026-09',
      specialtyId: specialty.id,
      instrument: 'AIH',
      valueStatus: 'hospital_only',
    },
    [specialty],
  );
  assert.deepEqual(
    result.map((r) => r.id),
    [procedure.id],
  );
});
test('CBO alphanumeric code and description survive filter facets', () =>
  assert.deepEqual(cboOptions([procedure]), [{ code: '2231A1', name: 'TEST Occupation' }]));
test('missing instrument relation does not pass a positive instrument filter', () =>
  assert.equal(
    filterCatalogue([{ ...procedure, compatibility_rules: {} }], { instrument: 'AIH' }).length,
    0,
  ));
test('linked record cannot overwrite snapshot CNS/CBO by manual patch', async () => {
  const store = storage(
    seed({
      BillingEvent: [
        {
          id: 'captured',
          organization_id: org,
          unit_id: unit.id,
          competence: '2026-09',
          status: 'ready',
          batch_id: '',
          professional_engagement_id: link.id,
        },
      ],
    }),
  );
  await assert.rejects(
    production.revalidateEvent(store.db, actor, {
      eventId: 'captured',
      patch: { professional_cns: '234567890123456' },
    }),
    /derivados do vínculo/,
  );
  assert.equal(store.writes.length, 0);
});

const makeLayout = (fields) => {
  let start = 1;
  return (
    'Coluna,Tamanho,Inicio,Fim,Tipo\r\n' +
    fields
      .map(([name, size]) => {
        const row = `${name},${size},${start},${start + size - 1},VARCHAR2`;
        start += size;
        return row;
      })
      .join('\r\n')
  );
};
const fixed = (fields, values) =>
  fields
    .map(([key, size]) =>
      String(values[key] ?? '')
        .padEnd(size, ' ')
        .slice(0, size),
    )
    .join('');
function fixtureFiles(overrides = {}) {
  const tables = {
    tb_procedimento: [
      ['CO_PROCEDIMENTO', 10],
      ['NO_PROCEDIMENTO', 20],
      ['VL_SA', 6],
      ['VL_SH', 6],
      ['VL_SP', 6],
      ['CO_FINANCIAMENTO', 2],
      ['DT_COMPETENCIA', 6],
    ],
    tb_registro: [
      ['CO_REGISTRO', 2],
      ['NO_REGISTRO', 25],
    ],
    rl_procedimento_registro: [
      ['CO_PROCEDIMENTO', 10],
      ['CO_REGISTRO', 2],
      ['DT_COMPETENCIA', 6],
    ],
    rl_procedimento_detalhe: [
      ['CO_PROCEDIMENTO', 10],
      ['CO_DETALHE', 3],
      ['DT_COMPETENCIA', 6],
    ],
    tb_ocupacao: [
      ['CO_OCUPACAO', 6],
      ['NO_OCUPACAO', 20],
    ],
    rl_procedimento_ocupacao: [
      ['CO_PROCEDIMENTO', 10],
      ['CO_OCUPACAO', 6],
      ['DT_COMPETENCIA', 6],
    ],
    tb_financiamento: [
      ['CO_FINANCIAMENTO', 2],
      ['NO_FINANCIAMENTO', 10],
    ],
    tb_grupo: [
      ['CO_GRUPO', 2],
      ['NO_GRUPO', 10],
    ],
    tb_sub_grupo: [
      ['CO_GRUPO', 2],
      ['CO_SUB_GRUPO', 2],
      ['NO_SUB_GRUPO', 10],
    ],
  };
  const values = {
    CO_PROCEDIMENTO: '0301010048',
    NO_PROCEDIMENTO: 'TEST ONLY',
    VL_SA: '000630',
    VL_SH: '000000',
    VL_SP: '000000',
    CO_FINANCIAMENTO: '06',
    DT_COMPETENCIA: '202609',
    CO_REGISTRO: '02',
    NO_REGISTRO: 'BPA (Individualizado)',
    CO_DETALHE: '036',
    CO_OCUPACAO: '2231A1',
    NO_OCUPACAO: 'TEST Occupation',
    NO_FINANCIAMENTO: 'TEST MAC',
    CO_GRUPO: '03',
    NO_GRUPO: 'TEST Group',
    CO_SUB_GRUPO: '01',
    NO_SUB_GRUPO: 'TEST Sub',
    ...overrides,
  };
  return Object.fromEntries(
    Object.entries(tables).flatMap(([name, fields]) => [
      [`${name}_layout.txt`, makeLayout(fields)],
      [`${name}.txt`, fixed(fields, values)],
    ]),
  );
}
test('parser follows package layouts rather than fixed historical monetary positions', () => {
  const rows = parser.parseSigtapPackage(fixtureFiles(), org, '2026-09');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 6.3);
  assert.equal(rows[0].compatibility_rules.value_sh, 0);
  assert.deepEqual(rows[0].compatibility_rules.allowed_cbos, ['2231A1']);
  assert.equal(rows[0].compatibility_rules.official_provenance_verified, false);
});
test('parser refuses missing components instead of creating zero prices', () =>
  assert.throws(
    () => parser.parseSigtapPackage(fixtureFiles({ VL_SA: '' }), org, '2026-09'),
    /monetário/,
  ));
test('parser preserves real zero components', () =>
  assert.equal(
    parser.parseSigtapPackage(fixtureFiles({ VL_SA: '000000' }), org, '2026-09')[0]
      .compatibility_rules.value_sa,
    0,
  ));
test('parser rejects competence drift inside the selected package', () =>
  assert.throws(
    () => parser.parseSigtapPackage(fixtureFiles({ DT_COMPETENCIA: '202608' }), org, '2026-09'),
    /competências/,
  ));
test('parser refuses packages without professional relationship file', () => {
  const files = fixtureFiles();
  delete files['rl_procedimento_ocupacao.txt'];
  assert.throws(() => parser.parseSigtapPackage(files, org, '2026-09'), /incompleto/);
});
test('parser rejects duplicate procedure codes before any persistence', () => {
  const files = fixtureFiles();
  files['tb_procedimento.txt'] += '\n' + files['tb_procedimento.txt'];
  assert.throws(() => parser.parseSigtapPackage(files, org, '2026-09'), /duplicado/);
});
test('parser rejects truncated rows', () =>
  assert.throws(() => parser.parseFixedTable(makeLayout([['CODE', 6]]), 'ABC', ['CODE']), /menor/));
test('parser refuses required field missing from layout', () =>
  assert.throws(
    () => parser.parseFixedTable(makeLayout([['CODE', 6]]), 'ABCDEF', ['VALUE']),
    /obrigatórios/,
  ));

test('parser rejects overlapping layout columns', () =>
  assert.throws(
    () =>
      parser.parseFixedTable(
        'Coluna,Tamanho,Inicio,Fim,Tipo\nA,2,1,2,VARCHAR2\nB,2,2,3,VARCHAR2',
        'ABC',
        ['A', 'B'],
      ),
    /sobrepostas/,
  ));
test('parser rejects duplicated layout names', () =>
  assert.throws(
    () =>
      parser.parseFixedTable(
        'Coluna,Tamanho,Inicio,Fim,Tipo\nA,2,1,2,VARCHAR2\nA,2,3,4,VARCHAR2',
        'ABCD',
        ['A'],
      ),
    /duplicada/,
  ));

const gatewayBundle = await build({
  entryPoints: ['base44/functions/billingGateway/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'registry-test-sdk',
      setup(builder) {
        builder.onResolve({ filter: /^npm:@base44\/sdk$/ }, () => ({
          path: 'sdk',
          namespace: 'registry-test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'registry-test' }, () => ({
          contents: 'export const createClientFromRequest=()=>globalThis.__professionalTestClient;',
        }));
      },
    },
  ],
});
let gatewayHandler;
const previousDeno = globalThis.Deno;
globalThis.Deno = {
  serve(fn) {
    gatewayHandler = fn;
  },
};
await import(
  'data:text/javascript;base64,' + Buffer.from(gatewayBundle.outputFiles[0].text).toString('base64')
);
globalThis.Deno = previousDeno;
const request = (body) =>
  new Request('https://unit-test.invalid/billing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
for (const [label, user, code] of [
  ['anonymous', null, 401],
  ['inactive administrator', { id: 'inactive', role: 'admin', status: 'inactive' }, 403],
]) {
  test(`professional gateway rejects ${label} before privileged access`, async () => {
    globalThis.__professionalTestClient = {
      auth: { me: async () => user },
      get asServiceRole() {
        throw new Error('Must not read privileged data');
      },
    };
    const result = await gatewayHandler(
      request({ action: 'professional_workspace', organizationId: org }),
    );
    assert.equal(result.status, code);
  });
}
test('new professional choice action is dispatched with mocked authenticated storage', async () => {
  const store = storage(seed());
  globalThis.__professionalTestClient = {
    auth: { me: async () => actor.user },
    asServiceRole: { entities: store.db },
  };
  const result = await gatewayHandler(
    request({
      action: 'professional_choices',
      unitId: unit.id,
      organizationId: org,
      performedAt: date,
    }),
  );
  assert.equal(result.status, 200);
  assert.equal((await result.json()).choices[0].cns, person.cns);
  assert.equal(store.writes.length, 0);
});
test('registry action denies ordinary billing operator even with billing.manage', async () => {
  const user = {
    id: 'billing-user',
    role: 'user',
    status: 'active',
    organization_id: org,
    access_profile_id: 'billing-profile',
  };
  const store = storage(
    seed({
      AccessProfile: [
        {
          id: 'billing-profile',
          organization_id: org,
          status: 'active',
          permissions: ['screen.billing', 'billing.manage'],
        },
      ],
    }),
  );
  globalThis.__professionalTestClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: store.db },
  };
  const result = await gatewayHandler(
    request({ action: 'save_professional', organizationId: org, record: person }),
  );
  assert.equal(result.status, 403);
  assert.equal(store.writes.length, 0);
});
