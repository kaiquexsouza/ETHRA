import { createHash } from 'node:crypto';
import { createDataStore } from '../server/local/data.mjs';
import { loadGateways } from '../server/local/gateways.mjs';

// Gateways reais sobre o armazenamento real (SQLite em memória), sem simular o SDK.
// Serve para testar o que o banco de mentira dos outros testes não alcança:
// pedidos paralelos, transação e numeração. Mesmo contrato para PostgreSQL depois.
export const ORG = 'org-1';
export const UNIT = 'unit-1';
export const ADMIN = {
  id: 'user-admin',
  email: 'admin@example.test',
  full_name: '[DEMO] Administrador',
  role: 'admin',
  status: 'active',
  organization_id: ORG,
};
const BEARER = 'test-bearer';

// O SQLite local responde sem ceder o controle: entre duas esperas reais, um pedido roda
// inteiro sem ser interrompido e esconde as corridas. Num banco de rede (PostgreSQL) cada
// consulta cede o controle. Aqui cada operação de repositório cede uma vez, como se
// houvesse ida e volta de rede, para que o teste reproduza o que o PostgreSQL fará.
const roundTrip = () => new Promise((resolve) => setImmediate(resolve));
function withNetworkLatency(store) {
  return {
    ...store,
    entitiesFor: (...args) =>
      Object.fromEntries(
        Object.entries(store.entitiesFor(...args)).map(([entity, repository]) => [
          entity,
          Object.fromEntries(
            Object.entries(repository).map(([method, operation]) => [
              method,
              async (...params) => {
                await roundTrip();
                return operation(...params);
              },
            ]),
          ),
        ]),
      ),
  };
}

export async function createGatewayHarness(t) {
  const sqlite = createDataStore();
  const store = withNetworkLatency(sqlite);
  const gateways = await loadGateways({ env: {} });
  t.after(() => {
    gateways.close();
    sqlite.close();
  });
  const db = sqlite.entitiesFor(null, { serviceRole: true });
  await db.Organization.create({ id: ORG, name: '[DEMO] Organização', status: 'active' });
  await db.Unit.create({
    id: UNIT,
    organization_id: ORG,
    code: 'U1',
    name: '[DEMO] Unidade',
    status: 'active',
  });
  await db.User.create(ADMIN);
  await db.UserSession.create({
    user_id: ADMIN.id,
    session_hash: createHash('sha256').update(`bearer:${BEARER}`).digest('hex'),
    session_ref: 'test-session',
    status: 'active',
    claim_source: 'login',
    claimed_at: new Date().toISOString(),
  });
  const context = {
    user: ADMIN,
    session: { bearer: BEARER, user_id: ADMIN.id },
    store,
    files: {},
    origin: 'http://127.0.0.1:1',
    depth: 0,
  };
  let counter = 0;
  async function call(gateway, body) {
    const response = await gateways.invoke(
      gateway,
      { commandId: `cmd-${(counter += 1)}`, unitId: UNIT, ...body },
      context,
    );
    return { status: response.status, body: await response.json() };
  }
  return { store, db, gateways, call };
}

export async function seedStock(db, { locations = ['loc-a'], quantity = 0 } = {}) {
  for (const id of locations)
    await db.InventoryLocation.create({
      id,
      organization_id: ORG,
      unit_id: UNIT,
      code: id,
      name: `[DEMO] ${id}`,
      location_type: 'central',
      status: 'active',
      allow_negative: false,
    });
  await db.InventoryProduct.create({
    id: 'prod-1',
    organization_id: ORG,
    code: 'P1',
    description: '[DEMO] Produto',
    unit: 'UN',
    status: 'active',
  });
  // `quantity` abre saldo só no primeiro estoque.
  if (quantity)
    await db.InventoryBalance.create({
      organization_id: ORG,
      unit_id: UNIT,
      location_id: locations[0],
      product_id: 'prod-1',
      quantity,
      average_cost: 2,
    });
}
