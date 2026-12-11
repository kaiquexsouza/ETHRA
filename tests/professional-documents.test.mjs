import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const copy = (value) => structuredClone(value);
const matches = (row, query) =>
  Object.entries(query || {}).every(([key, value]) => row[key] === value);

function storage(initial = {}) {
  const state = copy(initial);
  const db = new Proxy(
    {},
    {
      get(_target, name) {
        state[name] ||= [];
        return {
          async filter(query = {}) {
            return copy(state[name].filter((row) => matches(row, query)));
          },
          async create(data) {
            const row = {
              ...copy(data),
              id: `fixture-${String(name)}-${state[name].length + 1}`,
            };
            state[name].push(row);
            return copy(row);
          },
          async update(id, data) {
            const row = state[name].find((item) => item.id === id);
            if (!row) throw new Error(`${String(name)} missing ${id}`);
            Object.assign(row, copy(data));
            return copy(row);
          },
        };
      },
    },
  );
  return { db, state };
}

const bundle = await build({
  entryPoints: ['base44/functions/billingGateway/modules/professionals.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const mod = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
const { saveProfessionalDocument } = mod;

const access = {
  user: {
    id: 'admin-doc',
    role: 'admin',
    full_name: 'TEST ONLY Admin',
    email: 'admin@test.invalid',
  },
};
const org = { id: 'org-doc', status: 'active' };
const professional = {
  id: 'professional-doc',
  organization_id: org.id,
  full_name: 'TEST ONLY Doctor',
  council: 'CRM',
  council_number: 'TEST',
  council_uf: 'GO',
  rqe: '',
  status: 'active',
};

const seed = (overrides = {}) => ({
  Organization: [org],
  HealthProfessional: [professional],
  SupplierDocument: [],
  AuditLedgerEvent: [],
  ...overrides,
});

const record = (overrides = {}) => ({
  health_professional_id: professional.id,
  document_type: 'professional_council_card',
  document_name: 'TEST ONLY Council Card',
  file_uri: 'private://council-card.pdf',
  file_name: 'council-card.pdf',
  issue_date: '2026-09-01',
  expiry_date: '',
  notes: '',
  ...overrides,
});

test('professional council clearance requires explicit validity', async () => {
  const store = storage(seed());
  await assert.rejects(
    saveProfessionalDocument(store.db, access, {
      organizationId: org.id,
      record: record({ document_type: 'council_clearance' }),
    }),
    /validade/i,
  );
  assert.equal(store.state.SupplierDocument.length, 0);
});

test('RQE file is rejected when professional registry has no RQE number', async () => {
  const store = storage(seed());
  await assert.rejects(
    saveProfessionalDocument(store.db, access, {
      organizationId: org.id,
      record: record({ document_type: 'rqe' }),
    }),
    /Cadastre o número do RQE/i,
  );
  assert.equal(store.state.SupplierDocument.length, 0);
});

test('professional document stays private and linked to existing HealthProfessional', async () => {
  const store = storage(
    seed({
      HealthProfessional: [{ ...professional, rqe: 'RQE-TEST' }],
    }),
  );
  const result = await saveProfessionalDocument(store.db, access, {
    organizationId: org.id,
    record: record({
      document_type: 'rqe',
      document_name: 'TEST ONLY RQE',
      file_uri: 'private://rqe.pdf',
      file_name: 'rqe.pdf',
    }),
  });
  assert.equal(result.document.health_professional_id, professional.id);
  assert.equal(result.document.file_uri, 'private://rqe.pdf');
  assert.equal(result.document.document_type, 'rqe');
  assert.equal(store.state.SupplierDocument.length, 1);
  assert.equal(store.state.AuditLedgerEvent.length, 1);
});

test('new council clearance supersedes prior active clearance without deleting history', async () => {
  const store = storage(
    seed({
      SupplierDocument: [
        {
          id: 'old-clearance',
          organization_id: org.id,
          health_professional_id: professional.id,
          document_type: 'council_clearance',
          document_name: 'TEST ONLY Old Clearance',
          file_uri: 'private://old.pdf',
          file_name: 'old.pdf',
          status: 'active',
        },
      ],
    }),
  );
  await saveProfessionalDocument(store.db, access, {
    organizationId: org.id,
    record: record({
      document_type: 'council_clearance',
      expiry_date: '2027-01-31',
      file_uri: 'private://new.pdf',
      file_name: 'new.pdf',
    }),
  });
  assert.equal(
    store.state.SupplierDocument.find((row) => row.id === 'old-clearance').status,
    'superseded',
  );
  assert.equal(store.state.SupplierDocument.length, 2);
});
