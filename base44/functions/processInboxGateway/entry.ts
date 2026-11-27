import { createRuntimeFromRequest } from './runtime.ts';
import { fail, contextFor } from './access.ts';
import { workspace, protocolDirectory } from './workspace.ts';

Deno.serve(async (req) => {
  try {
    const runtime = createRuntimeFromRequest(req);
    const user = await runtime.auth.me();
    if (!user) throw fail('Sessão não autenticada.', 401);
    const body = await req.json();
    if (!['workspace', 'acknowledge', 'list_units', 'list_protocols'].includes(body.action))
      throw fail('Ação da caixa de entrada não reconhecida.', 400);
    const db = runtime.asServiceRole.entities;
    const context = await contextFor(db, user, body);
    if (body.action === 'list_units')
      return Response.json({
        units: context.units.map((unit: any) => ({
          id: unit.id,
          organization_id: unit.organization_id,
          code: unit.code,
          name: unit.name,
          time_zone: unit.time_zone || '',
        })),
        complete: true,
      });
    if (body.action === 'list_protocols')
      return Response.json(await protocolDirectory(db, context, body));
    const result = await workspace(db, context);
    if (body.action === 'workspace') return Response.json(result);
    const row = result.processes.find(
      (process: any) =>
        process.id === body.processId &&
        process.recipient &&
        process.sector_key === body.sectorKey &&
        process.delivery_key === body.deliveryKey,
    );
    if (!row)
      throw fail(
        'O encaminhamento mudou ou você não é destinatário deste processo. Atualize a caixa de entrada.',
        409,
      );
    if (context.preview) return Response.json({ ok: true, preview: true, persisted: false });
    const unit = context.units.find((item: any) => item.id === row.unit_id);
    const query = {
      organization_id: unit.organization_id,
      unit_id: row.unit_id,
      user_id: user.id,
      process_id: row.id,
      sector_key: row.sector_key,
      delivery_key: row.delivery_key,
    };
    // Immutable receipt: delayed acknowledgement cannot overwrite another delivery.
    const existing = (await db.ProcessInboxReceipt.filter(query, 'id', 1))[0];
    if (!existing)
      await db.ProcessInboxReceipt.create({ ...query, seen_at: new Date().toISOString() });
    return Response.json({ ok: true, idempotent: Boolean(existing) });
  } catch (error) {
    const status = Number(error?.status || 500);
    return Response.json(
      {
        error:
          status >= 500
            ? 'Não foi possível atualizar a caixa de entrada. Tente novamente; os processos permanecem preservados.'
            : error.message,
      },
      { status },
    );
  }
});
