import { answer, fact, table, addSources, datasetEvidence, routeAction } from './answer.ts';
import { SUPPORT_KNOWLEDGE } from './generatedKnowledge.ts';
export const BACKLOG_STAGE_GROUPS = {
  quotation: ['pricing', 'quotations', 'market_research'],
  documents: ['supplier_documents', 'contract_documents'],
  delivery: ['purchase_completed', 'awaiting_delivery', 'receiving'],
  attestation: ['awaiting_attestation'],
  payment: ['finance_processing', 'finance_payment'],
  approval: ['coordinator_approval'],
};
export function processBacklog(adapter, args = {}) {
  const { context } = adapter,
    idleDays = args.idleDays || args.horizonDays || 7;
  const mode = args.backlogMode || 'stalled';
  const label =
    args.processType === 'purchase'
      ? 'compra(s)'
      : args.processType === 'contracting'
        ? 'contratação(ões)'
        : 'processo(s)';
  const result = answer(
    mode === 'stalled'
      ? 'O que está parado nas ' + (args.processType === 'purchase' ? 'compras' : 'tramitações')
      : 'Processos em andamento',
    'purchasing',
  );
  const active = adapter
    .read('Process')
    .filter(
      (row) =>
        !['completed', 'cancelled', 'rejected'].includes(row.status) &&
        !['closed', 'paid'].includes(row.current_stage) &&
        (!args.processType || row.process_type === args.processType) &&
        (!args.stageGroup || BACKLOG_STAGE_GROUPS[args.stageGroup].includes(row.current_stage)),
    );
  const departments = adapter.read('Department');
  const ages = active.map((row) => {
    const timestamp = row.last_movement_at || row.opened_at;
    const days =
      Number.isFinite(Date.parse(timestamp)) && Date.parse(timestamp) <= Date.parse(context.asOf)
        ? Math.floor((Date.parse(context.asOf) - Date.parse(timestamp)) / 86400000)
        : null;
    return {
      row,
      days,
      basis: row.last_movement_at ? 'Último movimento' : 'Abertura (sem movimento registrado)',
    };
  });
  const unknown = ages.filter((item) => item.days === null);
  const selected = ages
    .filter((item) => mode === 'open' || (item.days !== null && item.days >= idleDays))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const refs = datasetEvidence(
    result,
    adapter,
    'Processos visíveis e ativos na unidade; consulta completa',
  );
  // Every count is backed by the complete authorized snapshot; only the first 50 rows are rendered.
  const shown = selected.slice(0, 50);
  addSources(
    result,
    adapter,
    'Process',
    shown.map((item) => item.row),
  );
  const sectorIds = new Set(shown.map((item) => item.row.current_department_id));
  addSources(
    result,
    adapter,
    'Department',
    departments.filter((row) => sectorIds.has(row.id)),
    ['name'],
  );
  fact(
    result,
    mode === 'open'
      ? `Há ${active.length} ${label} em aberto no recorte consultado.`
      : selected.length
        ? `Encontrei ${selected.length} ${label} sem movimentação há pelo menos ${idleDays} dias, entre ${active.length} em aberto.`
        : `Não encontrei ${label} com data válida sem movimentação há pelo menos ${idleDays} dias. Há ${active.length} em aberto no recorte consultado.`,
    refs,
    'calculation',
  );
  if (unknown.length) {
    result.status = 'partial';
    fact(
      result,
      `${unknown.length} ${label} sem data válida de movimento ou abertura: não é possível determinar o tempo parado desses registros.`,
      refs,
    );
  }
  if (active.length) {
    const byStage = new Map();
    for (const row of active)
      byStage.set(row.current_stage, (byStage.get(row.current_stage) || 0) + 1);
    fact(
      result,
      'Etapas em aberto: ' +
        [...byStage]
          .map(
            ([stage, n]) =>
              `${n} em ${SUPPORT_KNOWLEDGE.processStages[stage] || 'etapa não identificada'}`,
          )
          .join('; ') +
        '.',
      refs,
    );
  }
  if (shown.length)
    table(
      result,
      'Mais antigos primeiro',
      [
        { key: 'protocol', label: 'Protocolo' },
        { key: 'sector', label: 'Setor' },
        { key: 'stage', label: 'Etapa' },
        { key: 'days', label: 'Dias sem movimentação' },
        { key: 'basis', label: 'Referência da contagem' },
      ],
      shown.map(({ row, days, basis }) => {
        const dept = departments.find((d) => d.id === row.current_department_id);
        return {
          protocol: row.protocol_number || row.id,
          sector: dept?.name || 'Setor não informado',
          stage: SUPPORT_KNOWLEDGE.processStages[row.current_stage] || 'Etapa não identificada',
          days: days ?? 'Indisponível',
          basis,
          evidenceKeys: [`Process:${row.id}`, ...(dept ? [`Department:${dept.id}`] : [])],
        };
      }),
    );
  shown
    .slice(0, 12)
    .forEach(({ row }) =>
      result.actions.push(
        routeAction('Abrir ' + (row.protocol_number || 'processo'), 'Process', row.id),
      ),
    );
  result.limitations.push(
    `Recorte da unidade ${context.unitCode} em ${context.asOf}. São apenas os processos que seu acesso permite ver. Ausência de movimento não comprova atraso de SLA nem identifica a causa do bloqueio.`,
  );
  if (shown.length < selected.length)
    result.limitations.push(
      `Exibidos os 50 mais antigos de ${selected.length}; a contagem considera o recorte completo.`,
    );
  if (mode === 'stalled' && selected.length)
    result.limitations.push(
      'Para verificar o impedimento, abra um dos processos e pergunte “Por que este processo não pode avançar?”.',
    );
  return result;
}
