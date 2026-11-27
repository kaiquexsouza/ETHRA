import { CortexError } from './policy.ts';
export async function recordResolution(db, user, context, body) {
  if (
    !['resolved', 'unresolved'].includes(body.resolution) ||
    typeof body.requestId !== 'string' ||
    !body.requestId ||
    body.requestId.length > 80
  )
    throw new CortexError('Feedback inválido.');
  const rows = await db.CortexQueryAudit.filter(
    {
      request_id: body.requestId,
      owner_user_id: user.id,
      organization_id: context.organizationId,
      unit_id: context.unitId,
    },
    'id',
    2,
  );
  const row = rows.length === 1 ? rows[0] : null;
  if (
    !row ||
    row.owner_user_id !== user.id ||
    row.organization_id !== context.organizationId ||
    row.unit_id !== context.unitId ||
    row.persona_id !== context.personaId ||
    !row.resolver_category
  )
    throw new CortexError('Consulta de suporte indisponível neste contexto.', 404);
  await db.CortexQueryAudit.update(row.id, {
    resolution_report: body.resolution,
    resolver_outcome:
      body.resolution === 'resolved'
        ? 'confirmed_resolved'
        : row.escalation_reason
          ? 'requires_human'
          : 'unresolved',
    resolution_reported_at: new Date().toISOString(),
  });
}
