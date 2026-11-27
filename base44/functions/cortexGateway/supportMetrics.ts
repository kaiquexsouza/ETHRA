import { answer, fact, table, datasetEvidence } from './answer.ts';
export function summarizeSupport(rows) {
  const support = rows.filter((row) => row.resolver_category);
  const count = support.length,
    resolved = support.filter(
      (row) => row.resolution_report === 'resolved' && !row.escalation_reason,
    ).length;
  const escalated = support.filter((row) => row.escalation_reason).length;
  return {
    count,
    resolved,
    escalated,
    unconfirmed: support.filter(
      (row) => row.resolution_report === 'unconfirmed' || !row.resolution_report,
    ).length,
    deflectionRate: count ? resolved / count : null,
    escalationRate: count ? escalated / count : null,
    meanDurationMs: count
      ? support.reduce((n, row) => n + Number(row.duration_ms || 0), 0) / count
      : null,
    categories: [...new Set(support.map((row) => row.resolver_category))].map((category) => ({
      category,
      count: support.filter((row) => row.resolver_category === category).length,
    })),
  };
}
export function supportMetrics(adapter) {
  const result = answer('Resolução de suporte · recorte auditado', 'governance');
  const refs = datasetEvidence(result, adapter),
    metrics = summarizeSupport(adapter.read('CortexQueryAudit'));
  fact(
    result,
    metrics.count +
      ' consulta(s) de suporte na unidade ' +
      adapter.context.unitCode +
      '; ' +
      metrics.resolved +
      ' resolução(ões) confirmada(s) sem encaminhamento; ' +
      metrics.escalated +
      ' encaminhamento(s) necessário(s).',
    refs,
    'calculation',
  );
  table(
    result,
    'Métricas do recorte',
    [
      { key: 'name', label: 'Métrica' },
      { key: 'value', label: 'Resultado' },
    ],
    [
      {
        name: 'Resolução confirmada sem humano',
        value:
          metrics.deflectionRate === null
            ? 'Dado indisponível'
            : (100 * metrics.deflectionRate).toFixed(1) + '%',
        evidenceKeys: refs,
      },
      {
        name: 'Encaminhamento',
        value:
          metrics.escalationRate === null
            ? 'Dado indisponível'
            : (100 * metrics.escalationRate).toFixed(1) + '%',
        evidenceKeys: refs,
      },
      { name: 'Tempo médio da consulta (ms)', value: metrics.meanDurationMs, evidenceKeys: refs },
      { name: 'Sem confirmação do usuário', value: metrics.unconfirmed, evidenceKeys: refs },
    ],
  );
  table(
    result,
    'Categorias de suporte',
    [
      { key: 'category', label: 'Categoria' },
      { key: 'count', label: 'Consultas' },
    ],
    metrics.categories.map((row) => ({ ...row, evidenceKeys: refs })),
  );
  result.limitations.push(
    'Denominador: consultas de suporte lidas integralmente no recorte da unidade, até o limite seguro. Resposta gerada não conta como resolução. Tempo da consulta não mede tempo até a resolução; dados não confirmados permanecem visíveis. Não há envio de chamado externo automático.',
  );
  return result;
}
