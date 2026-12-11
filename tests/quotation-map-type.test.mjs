import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createDataStore } from '../server/local/data.mjs';

// TEST ONLY: QuotationMap holds both purchase and contracting maps. The real
// services and the finance gateway run over the real local data store, so the
// schema validation and the query filters are the ones the app uses.
const stubs = {
  '@/platform/data':
    'export const ethraData = new Proxy({}, { get: (_, name) => globalThis.__mapTypeData[name] });',
  '@/platform/runtime': 'export const ethraRuntime = {};',
  '@/lib/signedActions':
    'export const signRelatedAction = async () => {}; export const signedProcessMovement = async () => {};',
  '@/lib/privateFiles': 'export const uploadPrivatePdf = async () => ({});',
  '@/modules/suppliers/services/supplierService':
    "export const ensureSupplierFromWinner = async () => ({ id: 'SUPPLIER' }); export const isValidCnpj = () => true;",
  'npm:@base44/sdk': 'export const createClientFromRequest = () => globalThis.__mapTypeClient;',
};
const stubPlugin = {
  name: 'stubs',
  setup(builder) {
    builder.onResolve({ filter: /^(@\/|npm:)/ }, (args) => ({ path: args.path, namespace: 's' }));
    builder.onLoad({ filter: /.*/, namespace: 's' }, (args) => ({ contents: stubs[args.path] }));
  },
};
async function load(options) {
  const result = await build({
    ...options,
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [stubPlugin],
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}

const services = await load({
  stdin: {
    contents: [
      "export * from './src/modules/purchases/services/purchaseService.js';",
      "export * from './src/modules/contracts/services/contractProcessService.js';",
      "export * from './src/modules/inventory/services/inventoryQueryService.js';",
      "export * from './src/modules/purchases/services/purchasePostAwardService.js';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
});

let financeHandler;
const previousDeno = globalThis.Deno;
globalThis.Deno = { serve: (fn) => (financeHandler = fn) };
await load({ entryPoints: ['base44/functions/purchaseFinanceGateway/entry.ts'] });
globalThis.Deno = previousDeno;

const scope = { organization_id: 'ORG', unit_id: 'UNIT' };
const user = { id: 'USER', role: 'admin', full_name: 'TEST ONLY Admin' };
const processOf = (id, type, stage) => ({
  ...scope,
  id,
  process_type: type,
  current_stage: stage,
  protocol_number: `TEST-${id}`,
  subject: `TEST ONLY ${type}`,
  year: 2026,
  sequence: 1,
  requester_user_id: user.id,
  requester_name: user.full_name,
  requester_department_id: 'DEPARTMENT',
  description: 'TEST ONLY',
  priority: 'normal',
  status: 'in_progress',
  opened_at: '2026-11-01T00:00:00.000Z',
  last_movement_at: '2026-11-01T00:00:00.000Z',
});
const quotesFor = async (db, entity, processId) =>
  Promise.all(
    [100, 200, 300].map((total, index) =>
      db[entity].create({
        ...scope,
        id: `${processId}-Q${index}`,
        process_id: processId,
        supplier_name: `TEST ONLY Supplier ${index}`,
        supplier_cnpj: '00000000000100',
        quote_date: '2026-11-01',
        total_value: total,
        status: 'received',
      }),
    ),
  );

// One approved map of each kind in the same unit, written by the real services.
async function setup(t) {
  const store = createDataStore();
  t.after(() => store.close());
  const db = store.entitiesFor(null, { serviceRole: true });
  globalThis.__mapTypeData = db;
  await db.Organization.create({ id: 'ORG', name: '[DEMO] Organização' });
  await db.Unit.create({ id: 'UNIT', organization_id: 'ORG', code: 'U', name: '[DEMO] Unidade' });

  const purchase = processOf('PURCHASE', 'purchase', 'finance_processing');
  const contracting = processOf('CONTRACTING', 'contracting', 'market_research');

  const purchaseQuotes = await quotesFor(db, 'Quotation', purchase.id);
  const purchaseMap = await services.generatePurchaseQuotationMap({
    process: purchase,
    user,
    items: [],
    quotes: purchaseQuotes,
    quoteItems: [],
    maps: [],
    recommended: purchaseQuotes[0],
  });
  await services.approvePurchaseQuotationWinner({
    process: purchase,
    user,
    map: purchaseMap,
    selected: purchaseQuotes[0],
    quotes: purchaseQuotes,
  });

  const contractQuotes = await quotesFor(db, 'ContractQuotation', contracting.id);
  const contractMap = await services.generateContractQuotationMap({
    process: contracting,
    user,
    quotes: contractQuotes,
    maps: [],
    recommended: contractQuotes[0],
  });
  await services.approveContractQuotation({
    process: contracting,
    user,
    map: contractMap,
    selected: contractQuotes[0],
    quotes: contractQuotes,
  });

  return { db, purchase, contracting, purchaseMap, contractMap };
}
const ids = (rows) => rows.map((row) => row.id);

test('each writer records its process type and the shared criterion', async (t) => {
  const { db, purchaseMap, contractMap } = await setup(t);
  const purchase = await db.QuotationMap.get(purchaseMap.id);
  const contract = await db.QuotationMap.get(contractMap.id);
  assert.equal(purchase.process_type, 'purchase');
  assert.equal(contract.process_type, 'contracting');
  assert.equal(purchase.criterion, 'lowest_global_price');
  assert.equal(contract.criterion, 'lowest_global_price');

  const { id: _id, process_type: _type, ...untyped } = purchase;
  await assert.rejects(
    () => db.QuotationMap.create(untyped),
    /Campo obrigatório: QuotationMap.process_type/,
  );
  await assert.rejects(
    () => db.QuotationMap.create({ ...untyped, process_type: 'financial' }),
    /Opção inválida/,
  );
});

test('purchase screens do not see contracting maps', async (t) => {
  const { purchase, contracting, purchaseMap } = await setup(t);
  const warehouse = await services.loadPurchaseReceiptWorkspace({
    unitId: 'UNIT',
    organizationId: 'ORG',
  });
  assert.deepEqual(ids(warehouse.maps), [purchaseMap.id]);

  for (const load of [services.loadPurchaseItemsContext, services.loadPurchaseQuotationContext]) {
    assert.deepEqual(ids((await load(purchase.id)).maps), [purchaseMap.id]);
    assert.deepEqual((await load(contracting.id)).maps, []);
  }
  assert.equal((await services.loadPurchaseAwardSummary(purchase.id)).map.id, purchaseMap.id);
  assert.equal((await services.loadPurchaseAwardSummary(contracting.id)).map, null);
});

test('contracting screens do not see purchase maps', async (t) => {
  const { purchase, contracting, contractMap } = await setup(t);
  assert.deepEqual(ids((await services.loadContractQuotationContext(contracting.id)).maps), [
    contractMap.id,
  ]);
  assert.deepEqual((await services.loadContractQuotationContext(purchase.id)).maps, []);
  assert.deepEqual(ids((await services.loadContractProcessContext(contracting)).maps), [
    contractMap.id,
  ]);
  assert.deepEqual((await services.loadContractProcessContext(purchase)).maps, []);
});

test('purchase finance dashboard and payment use only purchase maps', async (t) => {
  const { db, purchase, purchaseMap, contractMap } = await setup(t);
  await db.Process.create(purchase);
  // Worst case: a newer approved contracting map pointing at the purchase process.
  const { id: _id, ...stray } = await db.QuotationMap.get(contractMap.id);
  await db.QuotationMap.create({
    ...stray,
    process_id: purchase.id,
    generated_at: '2099-01-01T00:00:00.000Z',
  });
  globalThis.__mapTypeClient = {
    auth: { me: async () => user },
    asServiceRole: { entities: db },
  };
  const call = (payload) =>
    financeHandler(
      new Request('https://unit-test.invalid/purchase-finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
  const dashboard = await call({ action: 'dashboard', unitId: 'UNIT' });
  assert.equal(dashboard.status, 200);
  assert.deepEqual(ids((await dashboard.json()).quotation_maps), [purchaseMap.id]);

  // Without the purchase map, the contracting one is not a substitute.
  await db.QuotationMap.delete(purchaseMap.id);
  await db.Process.update(purchase.id, { current_stage: 'finance_payment' });
  t.mock.method(console, 'error', () => {});
  const payment = await call({ action: 'pay', processId: purchase.id });
  assert.match((await payment.json()).error, /Mapa de cotação aprovado sem fornecedor vencedor/);
  assert.deepEqual(await db.PurchasePayment.list(), []);
});
