import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { has, permissionsFor, resolveOrgId } from './modules/common.ts';
import { handle as handleCockpitAudit } from './modules/handlers/cockpitAudit.ts';
import { handle as handleCompetence } from './modules/handlers/competence.ts';
import { handle as handleTransmissions } from './modules/handlers/transmissions.ts';
import { handle as handleSources } from './modules/handlers/sources.ts';
import { handle as handleImports } from './modules/handlers/imports.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    const body = await req.json();
    const action = String(body?.action || '');
    if (action === 'update_transmission') {
      return Response.json(
        {
          error:
            'Geração, envio e confirmação oficial bloqueados: o adaptador SIA/SIH ainda exige homologação e evidência de processamento.',
        },
        { status: 409 },
      );
    }
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    if (user.role !== 'admin' && !has(perms, 'screen.billing'))
      return Response.json(
        { error: 'Seu perfil não possui acesso ao Faturamento SUS.' },
        { status: 403 },
      );
    const mutatingActions = new Set([
      'preaudit',
      'resolve_issue',
      'evaluate_competence',
      'close_competence',
      'reopen_competence',
      'prepare_transmission',
      'update_transmission',
      'register_import',
      'save_import_profile',
      'validate_import_rows',
      'commit_import_rows',
      'sync_reference_data',
      'import_sigtap_package',
    ]);
    if (user.role !== 'admin' && mutatingActions.has(action) && !has(perms, 'billing.manage'))
      return Response.json(
        { error: 'Seu perfil possui consulta ao Faturamento SUS, mas não permissão operacional.' },
        { status: 403 },
      );
    const orgId = await resolveOrgId(db, user, String(body.organizationId || ''));
    if (!orgId)
      return Response.json(
        { error: 'Organização não configurada para a sessão.' },
        { status: 400 },
      );
    const unitId = String(body.unitId || '');
    const competence = String(body.competence || '');
    const context = { action, db, orgId, unitId, competence, user, body, perms };
    for (const handler of [
      handleCockpitAudit,
      handleCompetence,
      handleTransmissions,
      handleSources,
      handleImports,
    ]) {
      const response = await handler(context);
      if (response) return response;
    }

    return Response.json({ error: 'Ação de faturamento SUS não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('susBillingGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no cockpit de faturamento SUS.' },
      { status: 500 },
    );
  }
});
