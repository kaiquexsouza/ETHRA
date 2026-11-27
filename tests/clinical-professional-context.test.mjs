import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['base44/functions/clinicalGateway/professionalContext.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const moduleUrl =
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64');
const { professionalChoicesForUser, resolveProfessionalChoice } = await import(moduleUrl);

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => row[key] === value);

function dbFor(seed) {
  const state = copy(seed);
  return new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}) {
            return copy(state[name].filter((row) => matches(row, query)));
          },
        };
      },
    },
  );
}

const user = {
  id: 'user-clinical',
  organization_id: 'org',
  status: 'active',
};
const professional = {
  id: 'professional-1',
  organization_id: 'org',
  user_id: user.id,
  full_name: 'TEST ONLY Professional',
  cns: '123456789012345',
  council: 'CRM',
  council_number: 'TEST',
  council_uf: 'GO',
  status: 'active',
};
const engagement = {
  id: 'engagement-1',
  organization_id: 'org',
  unit_id: 'unit-a',
  professional_id: professional.id,
  supplier_id: 'supplier-1',
  contract_id: 'contract-1',
  specialty_id: 'specialty-1',
  cbo: '225125',
  cbo_name: 'TEST ONLY CBO',
  starts_on: '2026-01-01',
  ends_on: '2026-12-31',
  roles: ['executor'],
  status: 'active',
};
const seed = (overrides = {}) => ({
  HealthProfessional: [professional],
  ProfessionalEngagement: [engagement],
  Supplier: [
    {
      id: 'supplier-1',
      organization_id: 'org',
      legal_name: 'TEST ONLY Medical PJ',
      status: 'active',
    },
  ],
  Contract: [
    {
      id: 'contract-1',
      organization_id: 'org',
      unit_id: 'unit-a',
      supplier_id: 'supplier-1',
      contract_number: 'TEST-001',
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      status: 'active',
    },
  ],
  BillingSpecialty: [
    {
      id: 'specialty-1',
      organization_id: 'org',
      name: 'TEST ONLY Specialty',
      status: 'active',
    },
  ],
  ...overrides,
});

test('clinical professional context returns no choice when user has no professional registry', async () => {
  const db = dbFor(seed({ HealthProfessional: [] }));
  const choices = await professionalChoicesForUser(
    db,
    user,
    'org',
    'unit-a',
    '2026-09-21T12:00:00.000Z',
  );
  assert.deepEqual(choices, []);
});

test('expired professional engagement is not valid for clinical execution', async () => {
  const db = dbFor(
    seed({
      ProfessionalEngagement: [{ ...engagement, ends_on: '2026-08-31' }],
    }),
  );
  const choices = await professionalChoicesForUser(
    db,
    user,
    'org',
    'unit-a',
    '2026-09-21T12:00:00.000Z',
  );
  assert.deepEqual(choices, []);
});

test('expired provider contract invalidates the professional execution context', async () => {
  const db = dbFor(
    seed({
      Contract: [
        {
          ...seed().Contract[0],
          end_date: '2026-08-31',
        },
      ],
    }),
  );
  const choices = await professionalChoicesForUser(
    db,
    user,
    'org',
    'unit-a',
    '2026-09-21T12:00:00.000Z',
  );
  assert.deepEqual(choices, []);
});

test('valid clinical execution context preserves professional PJ contract specialty and CBO', async () => {
  const db = dbFor(seed());
  const choices = await professionalChoicesForUser(
    db,
    user,
    'org',
    'unit-a',
    '2026-09-21T12:00:00.000Z',
  );
  assert.equal(choices.length, 1);
  assert.equal(choices[0].professional_id, professional.id);
  assert.equal(choices[0].engagement_id, engagement.id);
  assert.equal(choices[0].supplier_name, 'TEST ONLY Medical PJ');
  assert.equal(choices[0].contract_number, 'TEST-001');
  assert.equal(choices[0].specialty_name, 'TEST ONLY Specialty');
  assert.equal(choices[0].cbo, '225125');

  const selected = await resolveProfessionalChoice(
    db,
    user,
    'org',
    'unit-a',
    '2026-09-21T12:00:00.000Z',
    engagement.id,
  );
  assert.equal(selected.engagement_id, engagement.id);
});
