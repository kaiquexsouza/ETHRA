import { CORTEX_FLAGS } from './features.ts';
import { has, SAFE_UNAVAILABLE, CortexError } from './policy.ts';
import { availableTools } from './catalog.ts';
import { FIELDS } from './adapter.ts';
import { requireReference } from './access.ts';
import { publicProviderConfig } from './providerConfig.ts';
import { SUPPORT_KNOWLEDGE } from './generatedKnowledge.ts';
import { routeAllowed } from './supportPolicy.ts';

export function hostWorkspace(adapter) {
  const context = adapter.context;
  const records = [];

  return {
    contractVersion: 'cortex-host-v1',
    mode: 'host',
    synthetic: false,
    hostConnected: true,
    asOf: context.asOf,
    datasetVersion: context.datasetVersion,
    scopeKey: context.scopeKey,
    persona: {
      id: context.personaId,
      label: context.label,
      name: context.userName,
    },
    unit: {
      id: context.unitId,
      code: context.unitCode,
      name: context.unitName,
    },
    unitId: context.unitId,
    records,
    tools: availableTools(context).map(({ id, label, description, domain }) => ({
      id,
      label,
      description,
      domain,
    })),
    canExport: has(context, 'report.export'),
    features: {
      enabled: CORTEX_FLAGS.enabled,
      immersive3d: CORTEX_FLAGS.immersive3d,
      safeRemediation: CORTEX_FLAGS.safeRemediation,
      businessActions: false,
      clinicalActions: false,
    },
    aiProvider: publicProviderConfig(),
    supportRoutes: SUPPORT_KNOWLEDGE.routes
      .map((row) => row.path.replace(/\/\*$/, ''))
      .filter((path) => !path.includes(':') && !path.includes('*') && routeAllowed(context, path)),
    semantic: {
      authenticated: true,
      available: CORTEX_FLAGS.semanticPlanner,
      status:
        'A IA interpreta a pergunta e seleciona consultas autorizadas; fatos e cálculos são obtidos diretamente do ETHRA.',
    },
    notice:
      'O Cortex consulta dados reais apenas dentro da unidade e das permissões da sessão atual. Dados clínicos exigem concessão assistencial válida e seguem o princípio do menor privilégio.',
  };
}

export function previewRecord(adapter, reference) {
  const ref = requireReference(reference);
  if (!ref) throw new CortexError('Selecione um registro.');
  if (ref.entity === 'Patient')
    throw new CortexError(
      'Paciente não pode ser aberto diretamente pelo Cortex sem contexto assistencial autorizado.',
      403,
      'clinical_context_required',
    );
  let row;
  if (
    ref.entity === 'InventoryProduct' &&
    (has(adapter.context, 'inventory.read') || has(adapter.context, 'purchase.read'))
  )
    row = adapter.catalog().find((item) => item.id === ref.id);
  else if (FIELDS[ref.entity]) row = adapter.get(ref.entity, ref.id);
  if (!row) throw new CortexError(SAFE_UNAVAILABLE, 404, 'not_visible');
  return {
    contractVersion: 'cortex-host-v1',
    reference: ref,
    fields: row,
    asOf: adapter.context.asOf,
    scopeKey: adapter.context.scopeKey,
    mode: 'host',
    synthetic: false,
    unitId: adapter.context.unitId,
    readonly: true,
  };
}
