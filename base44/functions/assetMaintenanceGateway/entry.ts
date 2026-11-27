import { createRuntimeFromRequest } from './runtime.ts';
import {
  CareError,
  text,
  scope,
  readAll,
  accessFor,
  unitsFor,
  unitFor,
  record,
  blockingOrder,
} from './common.ts';
import { execute } from './command.ts';
import { assetOperations, maintenanceOperations, ORDER_TRANSITIONS } from './operations.ts';
const actions: any = {
  create_asset: 'assets',
  transfer_asset: 'assets',
  release_asset: 'assets',
  create_order: 'maintenance',
  set_order_status: 'maintenance',
  create_plan: 'maintenance',
  generate_plan_order: 'maintenance',
};
Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') throw new CareError('Utilize POST.', 405);
    const client = createRuntimeFromRequest(req),
      user = await client.auth.me();
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new CareError('Requisição inválida.');
    const action = text(body.action),
      area = text(body.area),
      write = Boolean(actions[action]);
    if (
      (!write && !['list_units', 'workspace', 'history'].includes(action)) ||
      (write && actions[action] !== area)
    )
      throw new CareError('Ação fora da área operacional.', 403);
    const db = client.asServiceRole.entities,
      access = await accessFor(db, user, area, write);
    if (action === 'list_units')
      return Response.json({
        units: (await unitsFor(db, access)).map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
        })),
      });
    const unit = await unitFor(db, access, text(body.unitId));
    if (action === 'history') {
      const asset = await record(db, 'HospitalAsset', text(body.assetId), unit);
      return Response.json({
        events: await readAll(
          db.HospitalAssetEvent,
          { ...scope(unit), asset_id: asset.id },
          '-occurred_at',
        ),
      });
    }
    if (action === 'workspace') {
      const query = scope(unit);
      const assets = await readAll(db.HospitalAsset, query);
      const orders = await readAll(db.MaintenanceWorkOrder, query);
      const users = await readAll(db.User, { organization_id: unit.organization_id });
      const links = await readAll(db.UserUnit, { ...query, status: 'active' });
      const people = users
        .filter(
          (row) =>
            row.status !== 'inactive' &&
            (row.role === 'admin' || links.some((link) => link.user_id === row.id)),
        )
        .map((row) => ({ id: row.id, name: row.full_name || 'Usuário sem nome' }));
      const assetRows = assets.map((row) => ({
        ...row,
        available:
          row.status === 'active' &&
          !orders.some((order) => order.asset_id === row.id && blockingOrder(order)),
      }));
      const orderRows =
        area === 'maintenance'
          ? orders.map((row) => ({
              id: row.id,
              asset_id: row.asset_id,
              order_number: row.order_number,
              maintenance_type: row.maintenance_type,
              priority: row.priority,
              status: row.status,
              problem_description: row.problem_description,
              resolution: row.resolution,
              assigned_to: row.assigned_to,
              blocks_use: blockingOrder(row),
              plan_id: row.plan_id,
              requested_at: row.requested_at,
              started_at: row.started_at,
              completed_at: row.completed_at,
              available_transitions: ORDER_TRANSITIONS[row.status] || [],
            }))
          : [];
      let receiptLines: any[] = [];
      if (area === 'assets') {
        const receipts = await readAll(db.InventoryPurchaseReceipt, { ...query, status: 'posted' });
        const lines = await readAll(db.InventoryPurchaseReceiptLine, query);
        receiptLines = lines
          .filter(
            (line) =>
              line.status === 'posted' &&
              receipts.some(
                (receipt) =>
                  receipt.id === line.receipt_id &&
                  (receipt.match_status !== 'divergent' || receipt.review_status === 'accepted'),
              ),
          )
          .map((line) => ({
            id: line.id,
            product_id: line.product_id,
            quantity_received: line.quantity_received,
            receipt_id: line.receipt_id,
            label: `${receipts.find((receipt) => receipt.id === line.receipt_id)?.receipt_number || line.receipt_id} • item ${line.purchase_item_id} • ${line.quantity_received} un.`,
          }));
      }
      return Response.json({
        area,
        unit: { id: unit.id, name: unit.name, code: unit.code },
        assets: assetRows,
        orders: orderRows,
        people,
        receipt_lines: receiptLines,
        plans: area === 'maintenance' ? await readAll(db.MaintenancePlan, query) : [],
        complete: true,
      });
    }
    return Response.json(
      await execute(db, access, unit, body, () =>
        area === 'assets'
          ? assetOperations(db, access, unit, body)
          : maintenanceOperations(db, access, unit, body),
      ),
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof CareError
            ? error.message
            : 'Não foi possível concluir a operação. Confira os registros preservados antes de repetir.',
      },
      { status: error instanceof CareError ? error.status : 500 },
    );
  }
});
