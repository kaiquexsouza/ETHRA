import { processBacklog } from './backlog.ts';
import { presenceTool } from './presence.ts';
import { systemGuide } from './systemGuide.ts';
import { resolveSupport } from './resolver.ts';
import { lowContractBalance } from './contractBalance.ts';
import { supportMetrics } from './supportMetrics.ts';
import { operationalTool } from './operationalTools.ts';
import { CortexError } from './policy.ts';
import { TOOLS, allowedTool, availableTools } from './catalog.ts';
import { inspectProcess, searchRecords, summaryTool } from './recordTools.ts';
import { stockTool, consumptionTool, recurrenceTool, replenishmentTool } from './supplyTools.ts';
import { careTool } from './careTools.ts';
import { supplyScan } from './scans.ts';
import { inspectContract, inspectFinancialTitle, clinicalVisitSummary } from './detailTools.ts';
import { hospitalOverview } from './overviewTools.ts';
import { answer, fact, table, datasetEvidence } from './answer.ts';
export function validateArguments(args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw new CortexError('Argumentos inválidos.');
  const allowed = [
    'presenceArea',
    'processType',
    'backlogMode',
    'idleDays',
    'stageGroup',
    'query',
    'processId',
    'productId',
    'entity',
    'month',
    'months',
    'horizonDays',
    'dateFrom',
    'dateTo',
    'status',
  ];
  if (Object.keys(args).some((key) => !allowed.includes(key)))
    throw new CortexError('Parâmetro fora do contrato de consulta.', 403, 'untrusted_arguments');
  if (args.presenceArea !== undefined && !['all', 'attendance', 'beds'].includes(args.presenceArea))
    throw new CortexError('Área de presença inválida.');
  if (args.processType !== undefined && !['purchase', 'contracting'].includes(args.processType))
    throw new CortexError('Tipo de processo inválido.');
  if (args.backlogMode !== undefined && !['stalled', 'open'].includes(args.backlogMode))
    throw new CortexError('Recorte de processos inválido.');
  if (
    args.stageGroup !== undefined &&
    !['quotation', 'documents', 'delivery', 'attestation', 'payment', 'approval'].includes(
      args.stageGroup,
    )
  )
    throw new CortexError('Etapa de processo inválida.');
  if (
    args.idleDays !== undefined &&
    (!Number.isSafeInteger(args.idleDays) || args.idleDays < 1 || args.idleDays > 365)
  )
    throw new CortexError('Janela de movimentação inválida.');
  for (const key of ['query', 'processId', 'productId', 'entity', 'month'])
    if (args[key] !== undefined && (typeof args[key] !== 'string' || args[key].length > 200))
      throw new CortexError('Filtro inválido.');
  for (const key of ['months', 'horizonDays'])
    if (args[key] !== undefined && !Number.isSafeInteger(args[key]))
      throw new CortexError('Janela numérica inválida.');
  if (args.months !== undefined && (args.months < 1 || args.months > 12))
    throw new CortexError('Janela mensal inválida.');
  if (args.horizonDays !== undefined && (args.horizonDays < 1 || args.horizonDays > 365))
    throw new CortexError('Prazo inválido.');
  if (args.month !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(args.month))
    throw new CortexError('Competência inválida.');
  for (const key of ['dateFrom', 'dateTo']) {
    const value = args[key];
    if (
      value !== undefined &&
      (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value)
    )
      throw new CortexError('Data inválida.');
  }
  if (
    Boolean(args.dateFrom) !== Boolean(args.dateTo) ||
    (args.dateFrom && args.dateFrom > args.dateTo)
  )
    throw new CortexError('Informe um período completo e válido.');
  if (
    args.status !== undefined &&
    !['active', 'renewal', 'draft', 'expired', 'cancelled'].includes(args.status)
  )
    throw new CortexError('Situação contratual inválida.');
  return { ...args };
}
function help(adapter) {
  const result = answer('O que o Cortex pode consultar', 'governance'),
    refs = datasetEvidence(result, adapter);
  fact(
    result,
    `Este perfil possui ${availableTools(adapter.context).length} consultas habilitadas. As respostas vêm de registros e cálculos, não de roteiros de respostas prontas.`,
    refs,
  );
  table(
    result,
    'Consultas habilitadas',
    [
      { key: 'name', label: 'Consulta' },
      { key: 'description', label: 'Escopo' },
    ],
    availableTools(adapter.context).map((tool) => ({
      name: tool.label,
      description: tool.description,
      evidenceKeys: refs,
    })),
  );
  result.limitations.push(
    'O Cortex consulta o ETHRA Governança em tempo real somente dentro da unidade, perfil e concessões da sessão atual.',
    'Nenhuma consulta realiza prescrição, diagnóstico, aprovação, pagamento, exclusão, assinatura ou comunicação externa.',
  );
  return result;
}
function executeUncheckedTool(adapter, id, input = {}, reference = null, page = {}) {
  const tool = TOOLS.find((row) => row.id === id);
  if (!tool)
    throw new CortexError('Ferramenta fora do catálogo permitido.', 403, 'tool_not_allowed');
  if (!allowedTool(adapter.context, tool))
    throw new CortexError(
      'Consulta não autorizada para este perfil. Nenhum detalhe privado foi consultado.',
      403,
      'permission_denied',
    );
  const args = validateArguments(input);
  if (
    [
      'process.stalled',
      'purchasing.awaiting_receipt',
      'governance.partnership',
      'deadlines.week',
      'inventory.risk_orders',
    ].includes(id)
  )
    return operationalTool(adapter, id, args);
  if (id === 'process.backlog') return processBacklog(adapter, args);
  if (id === 'care.presence') return presenceTool(adapter);
  if (id === 'contracts.low_balance') return lowContractBalance(adapter, args);
  if (id === 'system.support_metrics') return supportMetrics(adapter);
  if (id === 'system.support') return resolveSupport(adapter, args, reference, page);
  if (id === 'system.guide') return systemGuide(adapter, args);
  if (id === 'catalog.help') return help(adapter);
  if (id === 'hospital.overview') return hospitalOverview(adapter);
  if (id === 'process.inspect') return inspectProcess(adapter, args, reference);
  if (id === 'contracts.inspect') return inspectContract(adapter, args, reference);
  if (id === 'finance.inspect') return inspectFinancialTitle(adapter, args, reference);
  if (id === 'clinical.visit_summary') return clinicalVisitSummary(adapter, args, reference);
  if (id === 'records.search') return searchRecords(adapter, args);
  if (id === 'inventory.stock') return stockTool(adapter, args, reference);
  if (id === 'inventory.consumption') return consumptionTool(adapter, args, reference);
  if (id === 'inventory.replenishment') return replenishmentTool(adapter, args, reference);
  if (id === 'purchasing.recurrence') return recurrenceTool(adapter, args, reference);
  if (['inventory.alerts', 'purchasing.recurring_scan'].includes(id))
    return supplyScan(adapter, id, args);
  if (id === 'clinical.my_work' || id.startsWith('care.')) return careTool(adapter, id, args);
  return summaryTool(adapter, id, args);
}
export function executeTool(adapter, id, input = {}, reference = null, page = {}) {
  const result = executeUncheckedTool(adapter, id, input, reference, page);
  if (
    !result ||
    typeof result.title !== 'string' ||
    !['facts', 'tables', 'sources', 'limitations', 'actions'].every((key) =>
      Array.isArray(result[key]),
    ) ||
    !['answered', 'partial', 'insufficient', 'clarification', 'restricted', 'blocked'].includes(
      result.status,
    )
  )
    throw new CortexError('Resposta da ferramenta fora do contrato.', 503, 'tool_output_invalid');
  for (const source of result.sources)
    if (!source.key || !source.entity || !source.id || source.unitId !== adapter.context.unitId)
      throw new CortexError('Evidência fora do contrato/escopo.', 503, 'tool_output_scope');
  return result;
}
