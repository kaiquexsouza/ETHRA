import { nowIso, text } from '../common.ts';

export async function handle(ctx: any) {
  const { action, db, orgId, unitId, competence, user, body, perms } = ctx;

  if (action === 'create_source_system') {
    if (user.role !== 'admin')
      return Response.json(
        { error: 'Somente o Superadmin pode cadastrar sistemas externos.' },
        { status: 403 },
      );
    const code = text(body.code)
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_|_$/g, '');
    const name = text(body.name);
    const authorityName = text(body.authority_name);
    if (!code || !name || !authorityName)
      return Response.json(
        { error: 'Informe código, nome do sistema e órgão/fornecedor responsável.' },
        { status: 400 },
      );
    const duplicate = (await db.BillingSourceSystem.filter({ organization_id: orgId, code }))[0];
    if (duplicate)
      return Response.json(
        { error: 'Já existe um sistema externo com este código interno.' },
        { status: 409 },
      );
    const allowedAuthority = ['municipal', 'state', 'federal', 'private', 'internal'];
    const allowedRoles = [
      'regulation',
      'reference',
      'billing',
      'processing',
      'interoperability',
      'mixed',
    ];
    const allowedModes = ['api', 'webservice', 'file_exchange', 'manual', 'hybrid', 'unknown'];
    const allowedStatuses = [
      'mapping',
      'planned',
      'homologation',
      'connected',
      'production',
      'inactive',
    ];
    const authorityLevel = allowedAuthority.includes(body.authority_level)
      ? body.authority_level
      : 'private';
    const systemRole = allowedRoles.includes(body.system_role) ? body.system_role : 'mixed';
    const integrationMode = allowedModes.includes(body.integration_mode)
      ? body.integration_mode
      : 'unknown';
    const status = allowedStatuses.includes(body.status) ? body.status : 'mapping';
    const created = await db.BillingSourceSystem.create({
      organization_id: orgId,
      unit_id: unitId,
      code,
      name,
      authority_level: authorityLevel,
      authority_name: authorityName,
      system_role: systemRole,
      integration_mode: integrationMode,
      supported_flows: Array.isArray(body.supported_flows)
        ? body.supported_flows.map(text).filter(Boolean)
        : [],
      external_url: text(body.external_url),
      documentation_url: text(body.documentation_url),
      status,
      last_sync_at: ['connected', 'production'].includes(status) ? nowIso() : undefined,
      notes: text(body.notes),
      created_by_id: user.id,
      created_at: nowIso(),
    });
    return Response.json({ source: created });
  }

  if (action === 'update_source_system') {
    if (user.role !== 'admin')
      return Response.json(
        { error: 'Somente o Superadmin pode alterar a configuração de sistemas externos.' },
        { status: 403 },
      );
    const source = (
      await db.BillingSourceSystem.filter({ id: body.sourceSystemId, organization_id: orgId })
    )[0];
    if (!source)
      return Response.json({ error: 'Sistema externo não localizado.' }, { status: 404 });
    const allowed: any = {};
    for (const key of [
      'name',
      'integration_mode',
      'external_url',
      'documentation_url',
      'status',
      'notes',
      'supported_flows',
    ])
      if (body.patch?.[key] !== undefined) allowed[key] = body.patch[key];
    if (['connected', 'production'].includes(allowed.status))
      allowed.last_sync_at = source.last_sync_at || nowIso();
    await db.BillingSourceSystem.update(source.id, allowed);
    return Response.json({ source: { ...source, ...allowed } });
  }

  return null;
}
