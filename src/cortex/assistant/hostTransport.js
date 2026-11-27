// Narrow contract between the ETHRA host shell and the authenticated Cortex gateway.
const ACTIONS = new Set(['bootstrap', 'preview', 'ask', 'report', 'feedback']);
const permittedRecord = (record) =>
  record && typeof record.id === 'string' && typeof record.entity === 'string'
    ? { id: record.id, entity: record.entity }
    : null;
export function createHostCortexTransport({ invoke, getHostContext }) {
  if (typeof invoke !== 'function' || typeof getHostContext !== 'function')
    throw new Error('O host deve fornecer seu gateway autenticado e o contexto ativo.');
  return Object.freeze({
    mode: 'host',
    async request(action, payload = {}) {
      if (!ACTIONS.has(action)) throw new Error('Ação fora do contrato do assistente.');
      const context = getHostContext();
      if (!context?.unitId || !context?.sessionRevision)
        throw new Error('Contexto institucional não resolvido pelo host.');
      const startingRevision = context.sessionRevision;
      // No lab persona, role, tenant, arbitrary entity filter, credential or dataset crosses into the host.
      const request = {
        action,
        contractVersion: 'cortex-host-v1',
        unitId: context.unitId,
        question: payload.question,
        requestId: action === 'feedback' ? payload.requestId : undefined,
        resolution: action === 'feedback' ? payload.resolution : undefined,
        conversation: payload.conversation,
        useAI: payload.useAI === true,
        previewPermissions: Array.isArray(context.previewPermissions)
          ? context.previewPermissions
          : undefined,
        reference: permittedRecord(payload.reference),
        plan: Array.isArray(payload.plan) ? payload.plan.slice(0, 4) : undefined,
        context: payload.context
          ? {
              version: 'cortex-context-v1',
              record: permittedRecord(payload.context.record),
              module: String(payload.context.module || '').slice(0, 80),
              route: String(payload.context.route || '')
                .split('?')[0]
                .slice(0, 160),
              filters: Object.fromEntries(
                Object.entries(payload.context.filters || {}).filter(
                  ([key, value]) =>
                    [
                      'status',
                      'dateFrom',
                      'dateTo',
                      'month',
                      'origin',
                      'titleType',
                      'page',
                    ].includes(key) &&
                    typeof value === 'string' &&
                    value.length <= 80,
                ),
              ),
            }
          : undefined,
      };
      const result = await invoke(request);
      if (getHostContext()?.sessionRevision !== startingRevision)
        throw new Error('Sessão ou unidade mudou durante a consulta; resposta descartada.');
      if (
        result?.mode !== 'host' ||
        result.synthetic !== false ||
        result.contractVersion !== 'cortex-host-v1' ||
        result.unitId !== context.unitId
      )
        throw new Error(
          'A resposta não atende ao contrato institucional esperado. O resultado foi descartado.',
        );
      return result;
    },
  });
}
