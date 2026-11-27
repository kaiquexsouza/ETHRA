import { createRuntimeFromRequest } from './runtime.ts';
import { sessionAccess, requireUnit, has, readAll, deny } from './unitAccess.ts';
const fields = (rows: any[], keys: string[]) =>
  rows.map((row) =>
    Object.fromEntries(
      ['id', 'organization_id', 'unit_id', ...keys]
        .filter((key) => row[key] !== undefined)
        .map((key) => [key, row[key]]),
    ),
  );
Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') throw deny('Utilize POST.', 405);
    const runtime = createRuntimeFromRequest(req),
      user = await runtime.auth.me(),
      body = await req.json();
    const db = runtime.asServiceRole.entities;
    const access = await sessionAccess(db, user, body.previewPermissions);
    if (body.action !== 'workspace' || !has(access.permissions, 'screen.inventory'))
      throw deny('Sem acesso ao Almoxarifado.');
    const unit = requireUnit(access, body.unitId);
    const full = [
      'inventory.view',
      'inventory.manage',
      'inventory.approve',
      'inventory.count',
    ].some((code) => has(access.permissions, code));
    const operator = ['inventory.manage', 'inventory.approve'].some((code) =>
      has(access.permissions, code),
    );
    if (!full && !has(access.permissions, 'inventory.request'))
      throw deny('Sem permissão de consulta ou requisição.');
    const query = { organization_id: unit.organization_id, unit_id: unit.id };
    const org = { organization_id: unit.organization_id };
    const result: any = {
      units: [unit],
      unit_id: unit.id,
      organization_id: unit.organization_id,
      scope: full ? 'inventory' : 'own_requests',
      complete: true,
      departments: [],
      locations: [],
      products: [],
      materialTypes: [],
      groups: [],
      subgroups: [],
      uoms: [],
      balances: [],
      batches: [],
      movements: [],
      requests: [],
      requestItems: [],
      counts: [],
      countItems: [],
      suppliers: [],
    };
    result.locations = fields(await readAll(db.InventoryLocation, { ...query, status: 'active' }), [
      'name',
      'code',
      'location_type',
      'department_id',
      'status',
    ]);
    result.products = fields(await readAll(db.InventoryProduct, org), [
      'code',
      'description',
      'specification',
      'unit',
      'status',
      'material_type_id',
      'group_id',
      'subgroup_id',
      'minimum_stock',
      'maximum_stock',
      'reorder_point',
      'lot_control',
      'expiration_control',
      'classification_status',
      'category',
      'manufacturer',
      'barcode',
    ]);
    result.uoms = await readAll(db.UnitOfMeasure, { ...org, status: 'active' });
    result.departments = fields(
      await readAll(db.Department, {
        ...org,
        status: 'active',
        ...(!full && user.department_id ? { id: user.department_id } : {}),
      }),
      ['name', 'status'],
    );
    result.requests = await readAll(
      db.InventoryRequest,
      { ...query, ...(!operator ? { requester_user_id: user.id } : {}) },
      '-requested_at',
    );
    if (result.requests.length)
      result.requestItems = fields(
        await readAll(db.InventoryRequestItem, {
          ...query,
          request_id: { $in: result.requests.map((row: any) => row.id) },
        }),
        [
          'request_id',
          'product_id',
          'quantity_requested',
          'quantity_approved',
          'quantity_delivered',
          'notes',
          'status',
        ],
      );
    if (full) {
      for (const [key, entity] of [
        ['materialTypes', 'InventoryMaterialType'],
        ['groups', 'InventoryProductGroup'],
        ['subgroups', 'InventoryProductSubgroup'],
        ['suppliers', 'Supplier'],
      ])
        result[key] = await readAll(db[entity], org);
      for (const [key, entity, sort] of [
        ['balances', 'InventoryBalance', 'id'],
        ['batches', 'InventoryBatch', 'id'],
        ['movements', 'InventoryMovement', '-occurred_at'],
        ['counts', 'InventoryCount', '-opened_at'],
      ])
        result[key] = await readAll(db[entity], query, sort);
      if (result.counts.length)
        result.countItems = await readAll(db.InventoryCountItem, {
          ...query,
          count_id: { $in: result.counts.map((row: any) => row.id) },
        });
    }
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        error: error?.status
          ? error.message
          : 'Não foi possível carregar o Almoxarifado. Os dados não foram considerados vazios.',
      },
      { status: Number(error?.status || 500) },
    );
  }
});
