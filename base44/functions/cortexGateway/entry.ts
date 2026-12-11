import { createCarePresencePort } from './presencePort.ts';
import { createRuntimeFromRequest as createCortexRuntime } from './runtime.ts';
import { semanticInterpreter } from './semanticProvider.ts';
import { CORTEX_FLAGS } from './features.ts';
import { CortexError, has } from './policy.ts';
import { hostContext } from './access.ts';
import { sessionAccess, requireUnit } from './unitAccess.ts';
import { createHostAdapter } from './adapter.ts';
import { hostWorkspace, previewRecord } from './workspace.ts';
import { runQuery } from './orchestrator.ts';
import { auditEvidence, auditReference, minimalToolTrace } from './auditMetadata.ts';
import { providerConfig, publicProviderConfig } from './providerConfig.ts';
import { routeDefinition } from './supportPolicy.ts';
import { recordResolution } from './feedback.ts';

const CONTRACT_VERSION = 'cortex-host-v1';
const localBudget = new Map();

function permitModel(userId) {
  const now = Date.now();
  const recent = (localBudget.get(userId) || []).filter((time) => now - time < 60000);
  if (recent.length >= 8) return false;
  recent.push(now);
  localBudget.set(userId, recent);
  if (localBudget.size > 500)
    for (const [id, times] of localBudget)
      if (!times.some((time) => now - time < 60000)) localBudget.delete(id);
  return true;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(String(value || '')),
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function persistQueryAudit(db, user, context, response, body) {
  try {
    const reference = auditReference(body.context?.record || body.previousReference || null);
    const row = await db.CortexQueryAudit.create({
      organization_id: context.organizationId,
      unit_id: context.unitId,
      owner_user_id: user.id,
      request_id: response.requestId,
      query_fingerprint: await sha256(`${user.id}:${body.question}`),
      mode: 'host',
      persona_id: context.personaId,
      planner: response.planner || '',
      tool_ids: response.toolIds || [],
      result_status: response.status,
      evidence_count: response.sources?.length || 0,
      evidence_refs: auditEvidence(response.sources),
      tool_trace: minimalToolTrace(response.trace),
      resolver_category: response.resolver?.category || '',
      resolver_outcome: response.resolver?.outcome || 'not_support',
      escalation_reason: response.resolver?.reason || '',
      provider_id: response.aiProvider?.provider || 'deterministic',
      provider_model: response.planner === 'semantic' ? response.aiProvider?.model || '' : '',
      resolution_report: 'unconfirmed',
      duration_ms: response.durationMs || 0,
      page_module: routeDefinition(body.context?.route)?.path || '',
      reference_entity: String(reference?.entity || ''),
      reference_id: String(reference?.id || ''),
      occurred_at: response.generatedAt,
    });
    return { persisted: true, id: row.id };
  } catch {
    throw new CortexError(
      'A auditoria da consulta não pôde ser confirmada. Por segurança, a resposta não foi liberada.',
      503,
      'audit_unavailable',
    );
  }
}

async function auditClinicalReads(
  db,
  user,
  context,
  adapter,
  response,
  accessType = 'view_patient',
) {
  const rows = adapter.clinicalAuditRows(response?.sources || []);
  for (const row of rows) {
    await db.ClinicalAccessLog.create({
      organization_id: context.organizationId,
      unit_id: context.unitId,
      patient_id: row.patient_id,
      visit_id: row.visit_id || '',
      user_id: user.id,
      user_name: user.full_name || user.email || 'Usuário',
      access_type: accessType,
      entity_type: 'cortex_query',
      entity_id: response.requestId,
      purpose: 'Consulta contextual autorizada pelo ETHRA Cortex',
      occurred_at: response.generatedAt,
      break_glass_id: '',
      ip_hint: '',
      user_agent_hint: '',
    });
  }
}

async function auditClinicalPreview(db, user, context, adapter, reference) {
  if (!reference || !['ClinicalVisit', 'CareAppointment'].includes(reference.entity)) return;
  let row;
  try {
    row = adapter.get(reference.entity, reference.id);
  } catch {
    return;
  }
  if (!row?.patient_id) return;
  await db.ClinicalAccessLog.create({
    organization_id: context.organizationId,
    unit_id: context.unitId,
    patient_id: row.patient_id,
    visit_id: row.visit_id || (reference.entity === 'ClinicalVisit' ? row.id : ''),
    user_id: user.id,
    user_name: user.full_name || user.email || 'Usuário',
    access_type: 'view_patient',
    entity_type: reference.entity === 'ClinicalVisit' ? 'clinical_visit' : 'care_appointment',
    entity_id: reference.id,
    purpose: 'Contexto de página autorizado pelo ETHRA Cortex',
    occurred_at: new Date().toISOString(),
    break_glass_id: '',
    ip_hint: '',
    user_agent_hint: '',
  });
}

export async function handleCortexRequest(req, runtimeFactory = createCortexRuntime) {
  try {
    if (!CORTEX_FLAGS.enabled) throw new CortexError('Cortex temporariamente indisponível.', 503);
    if (req.method !== 'POST') throw new CortexError('Utilize POST.', 405);
    const raw = await req.text();
    if (raw.length > 12000) throw new CortexError('Requisição muito longa.', 413);

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new CortexError('JSON inválido.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new CortexError('Requisição inválida.');
    if (!['bootstrap', 'preview', 'ask', 'report', 'feedback'].includes(body.action))
      throw new CortexError('Ação não suportada.');
    if (body.contractVersion !== CONTRACT_VERSION)
      throw new CortexError(
        'Contrato de integração do Cortex incompatível. Atualize a interface.',
        409,
        'contract_mismatch',
      );

    const client = runtimeFactory(req);
    const user = await client.auth.me();
    if (!user?.id) throw new CortexError('Sessão necessária.', 401, 'auth_required');
    if (user.status === 'inactive' || user.disabled === true)
      throw new CortexError('Usuário inativo.', 403, 'inactive_user');

    const db = client.asServiceRole.entities;
    const access = await sessionAccess(db, user, body.previewPermissions);
    const unit = requireUnit(access, String(body.unitId || ''));
    const context = await hostContext(db, access, unit);
    if (body.action === 'feedback') {
      await recordResolution(db, user, context, body);
      return Response.json({
        contractVersion: CONTRACT_VERSION,
        mode: 'host',
        synthetic: false,
        unitId: context.unitId,
        resolution: body.resolution,
      });
    }
    const carePresence = createCarePresencePort(db, user, context.unitId, body.previewPermissions);
    const adapter = await createHostAdapter(db, context, {
      invoke: (name, payload) =>
        name === 'careOperationsGateway' && payload.action === 'cortex_census'
          ? carePresence(payload)
          : client.functions.invoke(name, {
              ...payload,
              unitId: context.unitId,
              previewPermissions: body.previewPermissions,
            }),
    });

    if (body.action === 'bootstrap') return Response.json(hostWorkspace(adapter));

    if (body.action === 'preview') {
      await adapter.prepareReference(body.reference);
      const response = previewRecord(adapter, body.reference);
      await auditClinicalPreview(db, user, context, adapter, response.reference);
      return Response.json(response);
    }

    if (body.action === 'report' && !has(context, 'report.export'))
      throw new CortexError('Exportação não autorizada para este perfil.', 403, 'export_denied');

    const config = providerConfig();
    const aiRequested =
      CORTEX_FLAGS.semanticPlanner && config.provider !== 'deterministic' && body.useAI === true;
    const mayUseModel = aiRequested && permitModel(user.id);
    const interpreter = mayUseModel ? semanticInterpreter(client, config) : null;
    const response = await runQuery(adapter, body, {
      interpreter,
      replayPlan:
        body.action === 'report' && Array.isArray(body.plan) && body.plan.length ? body.plan : null,
    });

    if (aiRequested && !mayUseModel)
      response.providerNotice =
        'Limite de uso semântico atingido nesta sessão. A consulta foi interpretada localmente e os fatos continuam vindo do ETHRA.';

    response.aiProvider = { ...publicProviderConfig(config), ...(interpreter?.metadata() || {}) };
    if (response.planner === 'semantic' && response.aiProvider.modelFallback)
      response.providerNotice +=
        ' Foi usado o modelo padrão disponibilizado pelo Base44; o identificador final não é divulgado pela integração.';
    if (response.providerFailureCode)
      response.providerNotice += ' Código técnico: ' + response.providerFailureCode + '.';
    response.audit = await persistQueryAudit(db, user, context, response, body);
    await auditClinicalReads(
      db,
      user,
      context,
      adapter,
      response,
      body.action === 'report' ? 'export' : 'view_patient',
    );

    if (body.action === 'report')
      response.report = {
        title: 'Relatório de consulta · ETHRA Cortex',
        reportId: crypto.randomUUID(),
        generatedAt: response.generatedAt,
        scopeKey: context.scopeKey,
        watermark: 'ETHRA · CONSULTA INSTITUCIONAL AUDITADA',
        verifiedAtExport: true,
        authorizationRechecked: true,
        mode: 'host',
      };

    return Response.json(response);
  } catch (error) {
    const known = error instanceof CortexError || Number.isInteger(error?.status);
    return Response.json(
      {
        error: known
          ? error.message
          : 'Não foi possível concluir a consulta. Nenhuma resposta foi presumida.',
        code: error?.code || 'query_failed',
        contractVersion: CONTRACT_VERSION,
        mode: 'host',
        synthetic: false,
        hostConnected: true,
      },
      { status: known ? Number(error.status || 500) : 500 },
    );
  }
}

Deno.serve((req) => handleCortexRequest(req));
