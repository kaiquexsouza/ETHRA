import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { analyzeSupplyPlanning } from './planning.ts';

const MAX_MOVEMENTS = 5000;

async function readAll(entity, query, sort = 'id', maximum = 10000) {
  const rows = [];
  const size = 500;
  for (let skip = 0; skip < maximum; skip += size) {
    const page = await entity.filter(query, sort, size, skip);
    if (!Array.isArray(page)) throw new Error('Resposta de dados inválida.');
    rows.push(...page);
    if (page.length < size) return { rows, limitReached: false };
  }
  return { rows, limitReached: true };
}

async function permissionsFor(db, user) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      status: 'active',
      organization_id: user.organization_id,
    })
  )[0];
  return profile?.permissions || [];
}

const has = (permissions, code) => permissions.includes('*') || permissions.includes(code);

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user?.id) return Response.json({ error: 'Sessão necessária.' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Utilize POST.' }, { status: 405 });

    const body = await req.json();
    if (body?.action !== 'planning')
      return Response.json({ error: 'Ação de planejamento não suportada.' }, { status: 400 });

    const db = base44.asServiceRole.entities;
    const permissions = await permissionsFor(db, user);
    if (
      user.role !== 'admin' &&
      !has(permissions, 'inventory.view') &&
      !has(permissions, 'inventory.manage') &&
      !has(permissions, 'inventory.approve')
    )
      return Response.json(
        { error: 'Seu perfil não possui acesso ao planejamento de suprimentos.' },
        { status: 403 },
      );

    const unitId = String(body.unitId || '');
    const unit = (await db.Unit.filter({ id: unitId, status: 'active' }))[0];
    if (!unit) return Response.json({ error: 'Unidade não localizada.' }, { status: 404 });
    if (
      user.role !== 'admin' &&
      user.organization_id &&
      user.organization_id !== unit.organization_id
    )
      return Response.json({ error: 'Unidade fora da sua organização.' }, { status: 403 });

    let allowedUnits = [];
    if (user.role === 'admin') {
      allowedUnits = await db.Unit.filter({
        organization_id: unit.organization_id,
        status: 'active',
      });
    } else {
      const links = await db.UserUnit.filter({
        user_id: user.id,
        organization_id: unit.organization_id,
        status: 'active',
      });
      if (!links.some((link) => link.unit_id === unit.id))
        return Response.json({ error: 'Unidade fora do seu acesso.' }, { status: 403 });
      const allowedIds = new Set(links.map((link) => link.unit_id));
      allowedUnits = (
        await db.Unit.filter({
          organization_id: unit.organization_id,
          status: 'active',
        })
      ).filter((row) => allowedIds.has(row.id));
    }
    const allowedUnitIds = new Set(allowedUnits.map((row) => row.id));

    const [
      productsResult,
      locationsResult,
      allLocationsResult,
      balancesResult,
      allBalancesResult,
      movementsResult,
      requestsResult,
      requestItemsResult,
      processesResult,
      purchaseItemsResult,
      receiptLinesResult,
      receiptsResult,
      aliasesResult,
    ] = await Promise.all([
      readAll(db.InventoryProduct, {
        organization_id: unit.organization_id,
        status: 'active',
      }),
      readAll(db.InventoryLocation, { unit_id: unit.id, status: 'active' }),
      readAll(db.InventoryLocation, {
        organization_id: unit.organization_id,
        status: 'active',
      }),
      readAll(db.InventoryBalance, { unit_id: unit.id }),
      readAll(db.InventoryBalance, { organization_id: unit.organization_id }),
      readAll(db.InventoryMovement, { unit_id: unit.id }, '-occurred_at', MAX_MOVEMENTS),
      readAll(db.InventoryRequest, { unit_id: unit.id }, '-requested_at', 3000),
      readAll(db.InventoryRequestItem, { unit_id: unit.id }, 'id', 10000),
      readAll(db.Process, { unit_id: unit.id, process_type: 'purchase' }, '-opened_at', 3000),
      readAll(db.PurchaseItem, { unit_id: unit.id }, 'id', 10000),
      readAll(db.InventoryPurchaseReceiptLine, { unit_id: unit.id }, 'id', 10000),
      readAll(
        db.InventoryPurchaseReceipt,
        { unit_id: unit.id, status: 'posted' },
        '-received_at',
        5000,
      ),
      readAll(db.InventoryProductAlias, {
        organization_id: unit.organization_id,
        status: 'active',
      }),
    ]);

    const allLocations = allLocationsResult.rows.filter((row) => allowedUnitIds.has(row.unit_id));
    const allBalances = allBalancesResult.rows.filter((row) => allowedUnitIds.has(row.unit_id));

    return Response.json(
      analyzeSupplyPlanning({
        now: new Date().toISOString(),
        unit,
        units: allowedUnits,
        products: productsResult.rows,
        locations: locationsResult.rows,
        allLocations,
        balances: balancesResult.rows,
        allBalances,
        movements: movementsResult.rows,
        requests: requestsResult.rows,
        requestItems: requestItemsResult.rows,
        processes: processesResult.rows,
        purchaseItems: purchaseItemsResult.rows,
        receiptLines: receiptLinesResult.rows,
        receipts: receiptsResult.rows,
        aliases: aliasesResult.rows,
        movementReadLimitReached: movementsResult.limitReached,
      }),
    );
  } catch (error) {
    console.error('inventoryPlanningGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no planejamento de suprimentos.' },
      { status: 500 },
    );
  }
});
