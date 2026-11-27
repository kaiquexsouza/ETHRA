import { followUpSuggestions } from './suggestions.ts';
import { conversationQuestion } from './conversation.ts';
import { CortexError, has, SAFE_UNAVAILABLE } from './policy.ts';
import { boundedText, requireReference } from './access.ts';
import { planQuery, validateSemanticPlan } from './planner.ts';
import { executeTool } from './registry.ts';
import { TOOLS, allowedTool } from './catalog.ts';
import { unknown } from './answer.ts';
import { graphSnapshot, activatedRegions } from './domainGraph.ts';
import { supportPackage, contextOnlySupport } from './supportPolicy.ts';

export function assertEvidence(results) {
  for (const result of results) {
    const sourceKeys = new Set(result.sources.map((row) => row.key));
    for (const item of result.facts)
      if (!item.evidenceKeys.length || item.evidenceKeys.some((key) => !sourceKeys.has(key)))
        throw new CortexError(
          'A resposta não possui rastreabilidade suficiente. Nenhum valor foi apresentado.',
          503,
          'evidence_failed',
        );
    for (const table of result.tables)
      for (const row of table.rows)
        if (!row.evidenceKeys?.length || row.evidenceKeys.some((key) => !sourceKeys.has(key)))
          throw new CortexError('Tabela sem evidência válida.', 503, 'evidence_failed');
  }
}

export async function runQuery(adapter, body, { interpreter = null, replayPlan = null } = {}) {
  const context = adapter.context;
  const started = performance.now();
  if (body.conversation) validateSemanticPlan({ requests: body.conversation.requests }, context);
  const text = conversationQuestion(
    boundedText(body.question),
    body.conversation,
    context.scopeKey,
    context.asOf,
  );
  const requestedReference = requireReference(
    body.context?.record || body.previousReference || null,
  );
  // Access/navigation support needs the session, not a patient's record. Never fetch the
  // selected record just to explain why the user cannot open it.
  const contextOnly = replayPlan
    ? replayPlan.length > 0 &&
      replayPlan.every(
        (r) => r.tool === 'system.support' && contextOnlySupport(r.args?.query || ''),
      )
    : contextOnlySupport(text);
  const reference = contextOnly ? null : requestedReference;
  if (!text) throw new CortexError('Digite sua pergunta.');
  if (
    body.context &&
    Object.keys(body.context).some(
      (key) => !['record', 'module', 'route', 'version', 'filters'].includes(key),
    )
  )
    throw new CortexError(
      'O contexto da página deve conter somente referências, não conteúdo privado.',
    );

  const filters = body.context?.filters || {};
  if (
    Object.keys(filters).some(
      (key) =>
        !['status', 'dateFrom', 'dateTo', 'month', 'origin', 'titleType', 'page'].includes(key),
    ) ||
    Object.values(filters).some((value) => typeof value !== 'string' || value.length > 80)
  )
    throw new CortexError('Filtros de contexto inválidos.');
  const trace = [];
  const emit = (type, domain, message, extra = {}) =>
    trace.push({
      id: crypto.randomUUID(),
      type,
      domain,
      message,
      timestamp: new Date().toISOString(),
      ...extra,
    });

  emit('request.received', 'core', 'Pergunta recebida pelo ETHRA Cortex');
  emit(
    'context.loaded',
    'core',
    `Unidade ${context.unitCode}; acesso revalidado para ${context.label}`,
  );

  if (reference) {
    await adapter.prepareReference(reference);
    let visible = false;
    if (
      reference.entity === 'InventoryProduct' &&
      (has(context, 'inventory.read') || has(context, 'purchase.read'))
    )
      visible = adapter.catalog().some((row) => row.id === reference.id);
    else if (reference.entity !== 'Patient' && adapter.get(reference.entity, reference.id))
      visible = true;
    if (!visible) throw new CortexError(SAFE_UNAVAILABLE, 404, 'not_visible');
  }

  const plan = replayPlan
    ? {
        ...validateSemanticPlan({ requests: replayPlan }, context),
        planner: 'revalidated_report',
        providerNotice:
          'Relatório recalculado com acesso, unidade e fontes revalidados no momento da exportação.',
      }
    : await planQuery(
        adapter,
        text,
        reference,
        /^\/(prontuario|faturamento|regulacao|agendamento|atendimentos|leitos|centro-cirurgico)(\/|$)/.test(
          String(body.context?.route || ''),
        )
          ? null
          : interpreter,
      );

  emit(
    'query.planned',
    'core',
    plan.planner === 'semantic'
      ? 'Pergunta interpretada; consultas revalidadas pelo servidor'
      : 'Consulta delimitada às ferramentas autorizadas',
  );

  const results = [];

  if (!plan.requests.length) {
    const result = unknown(
      plan.blocked ? 'Limite desta operação' : 'Esclareça a consulta',
      'governance',
      plan.message,
    );
    result.status = plan.blocked ? 'blocked' : 'clarification';
    results.push(result);
  }

  await Promise.all(
    plan.requests.map(async (request) => {
      const tool = TOOLS.find((row) => row.id === request.tool);
      const domain = tool?.domain || 'governance';
      emit('tool.started', domain, `Consulta: ${tool?.label || 'consulta não reconhecida'}`, {
        toolId: request.tool,
      });
      try {
        if (!allowedTool(context, tool))
          throw new CortexError(
            request.tool === 'care.presence'
              ? 'Para consultar presença registrada, seu perfil precisa de acesso efetivo a Atendimento ou Leitos. Não consultei registros assistenciais.'
              : 'Consulta fora do perfil.',
            403,
          );
        const toolStart = performance.now();
        await adapter.prepare(request.tool, request.args, reference);
        const readsBefore = adapter.readLog.length;
        const result = executeTool(
          adapter,
          request.tool,
          request.args,
          reference,
          body.context || {},
        );
        if (result.sources.length && !['restricted', 'blocked'].includes(result.status))
          emit('domain.connected', domain, 'Evidências autorizadas consultadas', {
            from: 'core',
            to: domain,
          });
        const domains = {
          Process: 'purchasing',
          Contract: 'contracts',
          FinancialTitle: 'finance',
          BillingEvent: 'billing',
          ClinicalVisit: 'clinical',
          CareAppointment: 'clinical',
          InventoryProduct: 'inventory',
          InventoryBalance: 'inventory',
          InventoryBatch: 'inventory',
          InventoryMovement: 'inventory',
          MaintenanceWorkOrder: 'inventory',
          HospitalAsset: 'inventory',
          AccountabilityCycle: 'governance',
          Partnership: 'governance',
          GovernanceAllocation: 'governance',
          InstitutionalDocument: 'governance',
          ProcessingActivity: 'privacy',
          IntegrationJob: 'integrations',
          SupplierComplianceCertificate: 'suppliers',
          RegulationRequest: 'regulation',
        };
        for (const consulted of new Set(
          adapter.readLog
            .slice(readsBefore)
            .map((entity) => domains[entity])
            .filter(Boolean),
        ))
          if (consulted !== domain)
            emit('tool.result', consulted, 'Domínio consultado pela ferramenta autorizada', {
              toolId: request.tool,
              status: result.status,
              durationMs: Math.round(performance.now() - toolStart),
            });
        results.push(result);
        emit(
          'tool.result',
          domain,
          `${result.sources.length} fonte(s) autorizada(s) vinculada(s)`,
          {
            toolId: request.tool,
            status: result.status,
            durationMs: Math.round(performance.now() - toolStart),
            evidenceCount: result.sources.length,
            regions: activatedRegions([
              ...result.sources.map((row) => row.entity),
              ...adapter.readLog.slice(readsBefore),
            ]),
          },
        );
      } catch (error) {
        if (!(error instanceof CortexError)) throw error;
        const result = unknown('Consulta indisponível', domain, error.message);
        result.status =
          error.status === 403
            ? 'restricted'
            : error.status === 404
              ? 'insufficient'
              : 'clarification';
        results.push(result);
        emit(
          'tool.denied',
          domain,
          'Consulta não executada ou registro fora do escopo autorizado',
          { toolId: request.tool, status: result.status },
        );
      }
    }),
  );

  if (Object.keys(filters).length)
    for (const result of results)
      result.limitations.push(
        'Filtros da página recebidos como contexto: ' +
          JSON.stringify(filters) +
          '. Esta consulta usa somente os filtros declarados na ferramenta; confirme o período na resposta.',
      );
  assertEvidence(results);
  const sourceMap = new Map(
    results.flatMap((result) => result.sources).map((source) => [source.key, source]),
  );
  const denied = results.some((row) => row.status === 'restricted' || row.status === 'blocked');
  const status = results.every((row) => row.status === 'answered')
    ? 'answered'
    : results.some((row) => row.facts.length)
      ? 'partial'
      : denied
        ? 'restricted'
        : results.some((row) => row.status === 'insufficient')
          ? 'insufficient'
          : 'clarification';
  const summary =
    results.flatMap((result) => result.facts.slice(0, 3).map((fact) => fact.text)).join('\n\n') ||
    results.flatMap((result) => result.limitations).join('\n');

  emit('response.completed', 'core', 'Consulta concluída com fontes, escopo e limites explícitos');

  const response = {
    contractVersion: 'cortex-host-v1',
    requestId: crypto.randomUUID(),
    mode: 'host',
    synthetic: false,
    hostConnected: true,
    scopeKey: context.scopeKey,
    datasetVersion: context.datasetVersion,
    asOf: context.asOf,
    generatedAt: new Date().toISOString(),
    unitId: context.unitId,
    unitLabel: `${context.unitCode} — ${context.unitName}`,
    personaId: context.personaId,
    personaLabel: context.label,
    scenario: 'live',
    status,
    planner: plan.planner,
    providerFailureCode: plan.providerFailureCode || '',
    providerNotice:
      plan.providerNotice ||
      'Fatos e cálculos vieram do ETHRA. A IA foi usada somente para interpretar a intenção quando habilitada.',
    limitedPlan: Boolean(plan.limited),
    summary,
    suggestions: followUpSuggestions(context, plan.requests, status),
    results,
    sources: [...sourceMap.values()],
    trace,
    target: results.find((row) => row.target)?.target || reference || null,
    toolIds: plan.requests.map((row) => row.tool),
    executedPlan: plan.requests,
    durationMs: Math.round(performance.now() - started),
    audit: { persisted: false, reason: 'pending' },
    readonly: true,
    domainGraph: graphSnapshot(
      [...sourceMap.values()],
      adapter.graphLinks?.([...sourceMap.values()]) || [],
    ),
    resolver: results.find((row) => row.resolver)?.resolver || null,
    pageContext: {
      route: String(body.context?.route || ''),
      module: String(body.context?.module || ''),
      filters,
    },
  };
  if (response.resolver?.outcome === 'requires_human')
    response.supportPackage = supportPackage(context, response, response.resolver.reason);
  return response;
}
