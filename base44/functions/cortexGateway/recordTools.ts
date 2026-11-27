import { requirePermission, has, normalize, SAFE_UNAVAILABLE, CortexError } from './policy.ts';
import {
  answer,
  unknown,
  fact,
  table,
  addSources,
  datasetEvidence,
  routeAction,
  DEPARTMENT_LABELS,
  STAGE_LABELS,
} from './answer.ts';
import { daysBetween, money, number, day, validMonth } from './analytics.ts';

export function inspectProcess(adapter, args, reference) {
  requirePermission(adapter.context, 'process.route');
  let id = args.processId || (reference?.entity === 'Process' ? reference.id : '');
  if (!id && args.query) {
    const q = normalize(args.query);
    const matches = adapter
      .read('Process')
      .filter((row) => normalize(row.protocol_number) === q || normalize(row.subject).includes(q));
    if (matches.length === 1) id = matches[0].id;
    else return searchRecords(adapter, { query: args.query, entity: 'Process' });
  }
  if (!id)
    return unknown(
      'Selecione o processo',
      'purchasing',
      'Abra um processo no ETHRA ou informe o número do protocolo.',
    );
  const data = adapter.processLinks(id),
    p = data.process,
    result = answer(`Processo ${p.protocol_number}`, 'purchasing', {
      entity: 'Process',
      id: p.id,
    });
  const refs = addSources(
    result,
    adapter,
    'Process',
    [p],
    ['protocol_number', 'current_stage', 'current_department_id', 'last_movement_at'],
  );
  const historyRefs = addSources(result, adapter, 'ProcessMovement', data.movements, [
    'from_department_id',
    'to_department_id',
    'occurred_at',
  ]);
  fact(
    result,
    `O protocolo é ${p.protocol_number}. O processo está em ${DEPARTMENT_LABELS[p.current_department_id] || 'setor cadastrado'}, na etapa ${STAGE_LABELS[p.current_stage] || p.current_stage}. Último andamento: ${day(p.last_movement_at)}.`,
    refs,
  );
  fact(result, `Assunto: ${p.subject}.`, refs);
  const destinations = [
    ...new Set(
      data.movements.map((row) => DEPARTMENT_LABELS[row.to_department_id] || row.to_department_id),
    ),
  ];
  if (destinations.length)
    fact(
      result,
      `Os andamentos assinados registram encaminhamento para: ${destinations.join(', ')}.`,
      historyRefs,
    );
  if (data.maySeeContracts) {
    const source = addSources(result, adapter, 'Contract', data.contracts, [
      'contract_number',
      'process_id',
      'end_date',
      'current_value',
    ]);
    if (data.contracts.length) {
      fact(
        result,
        `Localizei ${data.contracts.length} contrato(s) vinculado(s) e autorizado(s).`,
        source,
      );
      table(
        result,
        'Contratos vinculados',
        [
          { key: 'number', label: 'Contrato' },
          { key: 'end', label: 'Término' },
          { key: 'value', label: 'Valor cadastrado' },
        ],
        data.contracts.map((row) => ({
          number: row.contract_number,
          end: row.end_date,
          value: money(row.current_value),
          evidenceKeys: [`Contract:${row.id}`],
        })),
      );
    } else
      fact(result, 'Nenhum contrato vinculado foi localizado no recorte autorizado.', [
        ...refs,
        ...datasetEvidence(result, adapter),
      ]);
  } else
    result.limitations.push(
      'O perfil permite acompanhar o encaminhamento, mas não consultar cláusulas, valores, anexos ou a relação privada de contratos. Nenhum detalhe contratual foi lido para esta resposta.',
    );
  if (data.maySeeFinance && data.finance.length) {
    const source = addSources(result, adapter, 'FinancialTitle', data.finance, [
      'title_number',
      'process_id',
      'status',
    ]);
    fact(
      result,
      `Há ${data.finance.length} título(s) financeiro(s) vinculado(s) no seu recorte.`,
      source,
    );
  }
  table(
    result,
    'Tramitação visível',
    [
      { key: 'from', label: 'Origem' },
      { key: 'to', label: 'Destino' },
      { key: 'date', label: 'Data' },
    ],
    data.movements.map((row) => ({
      from: DEPARTMENT_LABELS[row.from_department_id] || row.from_department_id,
      to: DEPARTMENT_LABELS[row.to_department_id] || row.to_department_id,
      date: day(row.occurred_at),
      evidenceKeys: [`ProcessMovement:${row.id}`],
    })),
  );
  result.actions.push(routeAction('Abrir este processo', 'Process', p.id));
  return result;
}
export function searchRecords(adapter, args) {
  const c = adapter.context,
    q = normalize(args.query);
  if (!q || q.length < 2)
    return unknown(
      'Busca no recorte',
      'governance',
      'Informe ao menos dois caracteres do código ou assunto.',
    );
  const entities = args.entity
    ? [args.entity]
    : ['Process', 'Contract', 'HospitalAsset', 'Supplier'];
  const allowed = {
    Process: 'process.route',
    Contract: 'contracts.read',
    HospitalAsset: 'assets.read',
    Supplier: 'supplier.read',
    CareAppointment: has(c, 'care.operational') ? 'care.operational' : 'care.own',
  };
  let matches = [];
  for (const entity of entities) {
    if (!allowed[entity])
      throw new CortexError('Tipo não disponível na busca.', 403, 'tool_not_allowed');
    if (!has(c, allowed[entity])) continue;
    for (const row of adapter.read(entity)) {
      const hay = normalize(
        [
          row.id,
          row.protocol_number,
          row.contract_number,
          row.asset_code,
          row.name,
          row.legal_name,
          row.subject,
          row.appointment_number,
        ]
          .filter(Boolean)
          .join(' '),
      );
      if (hay.includes(q)) matches.push({ entity, row });
    }
  }
  const result = answer('Busca nos registros autorizados', 'governance');
  if (!matches.length) {
    result.status = 'insufficient';
    result.limitations.push(SAFE_UNAVAILABLE);
    return result;
  }
  matches = matches.slice(0, 20);
  for (const { entity, row } of matches) {
    const refs = addSources(result, adapter, entity, [row]);
    fact(
      result,
      `${row.protocol_number || row.contract_number || row.asset_code || row.appointment_number || row.name || row.legal_name}: ${row.subject || row.name || row.status || ''}`,
      refs,
    );
    result.actions.push(routeAction('Abrir registro', entity, row.id));
  }
  if (matches.length === 1) result.target = { entity: matches[0].entity, id: matches[0].row.id };
  result.limitations.push(
    'Busca limitada a registros e campos autorizados; nenhum contador de registros privados é exibido.',
  );
  return result;
}
const SUMMARY_CONFIG = {
  'contracts.query': {
    permission: 'contracts.read',
    entity: 'Contract',
    domain: 'contracts',
    title: 'Contratos da unidade',
    fields: ['contract_number', 'subject', 'end_date', 'status', 'current_value'],
  },
  'contracts.expirations': {
    permission: 'contracts.read',
    entity: 'Contract',
    domain: 'contracts',
    title: 'Contratos e vigências',
    fields: ['contract_number', 'subject', 'end_date', 'status', 'current_value'],
  },
  'finance.pending': {
    permission: 'finance.read',
    entity: 'FinancialTitle',
    domain: 'finance',
    title: 'Pendências financeiras',
    fields: ['title_number', 'due_date', 'status', 'open_value'],
  },
  'billing.issues': {
    permission: 'billing.read',
    entity: 'BillingEvent',
    domain: 'billing',
    title: 'Críticas de faturamento',
    fields: ['procedure_code', 'procedure_name', 'status', 'competence', 'validation_errors'],
  },
  'assets.lookup': {
    permission: 'assets.read',
    entity: 'HospitalAsset',
    domain: 'inventory',
    title: 'Patrimônio e disponibilidade',
    fields: ['asset_code', 'name', 'status', 'location'],
  },
  'maintenance.pending': {
    permission: 'maintenance.read',
    entity: 'MaintenanceWorkOrder',
    domain: 'inventory',
    title: 'Ordens de manutenção',
    fields: ['order_number', 'asset_id', 'status', 'blocks_use', 'problem_description'],
  },
  'suppliers.compliance': {
    permission: 'supplier.read',
    entity: 'SupplierComplianceCertificate',
    domain: 'suppliers',
    title: 'Documentação de fornecedores',
    fields: ['certificate_type', 'regularity_status', 'expiry_date'],
  },
  'governance.pending': {
    permission: 'governance.read',
    entity: 'AccountabilityCycle',
    domain: 'governance',
    title: 'Pendências de prestação de contas',
    fields: ['competence', 'due_date', 'status', 'submitted_at'],
  },
  'privacy.overview': {
    permission: 'privacy.read',
    entity: 'ProcessingActivity',
    domain: 'privacy',
    title: 'Privacidade e atividades de tratamento',
    fields: ['name', 'status'],
  },
  'integrations.health': {
    permission: 'integrations.read',
    entity: 'IntegrationJob',
    domain: 'integrations',
    title: 'Situação das integrações',
    fields: ['integration_type', 'status', 'last_attempt_at', 'response_summary'],
  },
};
export function summaryTool(adapter, tool, args = {}) {
  const config = SUMMARY_CONFIG[tool];
  if (args.month) validMonth(args.month, adapter.context.asOf);
  requirePermission(adapter.context, config.permission);
  const result = answer(config.title, config.domain);
  let rows = adapter.read(config.entity);
  const horizon = args.horizonDays || 30;
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 365)
    throw new CortexError('Prazo de consulta deve estar entre 1 e 365 dias.');
  if (tool === 'contracts.expirations' && !args.dateFrom && !args.month)
    rows = rows.filter(
      (row) =>
        ['active', 'renewal'].includes(row.status) &&
        row.end_date &&
        daysBetween(adapter.context.asOf, row.end_date) >= 0 &&
        daysBetween(adapter.context.asOf, row.end_date) <= horizon,
    );
  let contractPeriod = '';
  if (tool.startsWith('contracts.')) {
    const from = args.dateFrom || (args.month ? args.month + '-01' : null);
    const to =
      args.dateTo ||
      (args.month
        ? new Date(Date.UTC(Number(args.month.slice(0, 4)), Number(args.month.slice(5)), 0))
            .toISOString()
            .slice(0, 10)
        : null);
    if (from && to) {
      const missing = rows.filter((row) => !row.end_date).length;
      rows = rows.filter(
        (row) =>
          row.end_date && row.end_date.slice(0, 10) >= from && row.end_date.slice(0, 10) <= to,
      );
      contractPeriod = ' com término entre ' + from + ' e ' + to;
      if (missing)
        result.limitations.push(
          missing + ' contrato(s) sem término informado não puderam ser classificados no período.',
        );
    } else if (tool === 'contracts.expirations')
      contractPeriod = ' com término nos próximos ' + horizon + ' dias';
    if (args.status) rows = rows.filter((row) => row.status === args.status);
  }
  if (tool === 'finance.pending')
    rows = rows.filter((row) => !['paid', 'received', 'cancelled'].includes(row.status));
  if (tool === 'billing.issues')
    rows = rows.filter(
      (row) =>
        (['captured', 'validation', 'rejected', 'glosa', 'reprocessed'].includes(row.status) ||
          (Array.isArray(row.validation_errors) && row.validation_errors.length > 0)) &&
        (!args.month || row.competence === args.month),
    );
  if (tool === 'maintenance.pending')
    rows = rows.filter((row) => !['completed', 'cancelled'].includes(row.status));
  if (tool === 'suppliers.compliance')
    rows = rows.filter(
      (row) => !row.expiry_date || daysBetween(adapter.context.asOf, row.expiry_date) <= horizon,
    );
  if (args.query) {
    const q = normalize(args.query);
    rows = rows.filter((row) =>
      normalize(config.fields.map((key) => row[key]).join(' ')).includes(q),
    );
  }
  const refs = [
    ...addSources(result, adapter, config.entity, rows, config.fields),
    ...datasetEvidence(result, adapter),
  ];
  fact(
    result,
    `${rows.length} ${tool.startsWith('contracts.') ? 'contrato(s)' : 'registro(s)'} na unidade ${adapter.context.unitCode}, no seu recorte autorizado${contractPeriod}${args.status ? ', situação ' + args.status : ''}.`,
    refs,
  );
  const columns = config.fields.map((key) => ({
    key,
    label:
      {
        contract_number: 'Contrato',
        subject: 'Objeto',
        end_date: 'Término',
        current_value: 'Valor cadastrado',
        title_number: 'Título',
        due_date: 'Vencimento',
        open_value: 'Em aberto',
        status: 'Situação',
        procedure_code: 'Procedimento',
        procedure_name: 'Nome',
        competence: 'Competência',
        validation_errors: 'Críticas',
        asset_code: 'Patrimônio',
        name: 'Identificação',
        location: 'Local',
        order_number: 'OS',
        asset_id: 'Ativo',
        blocks_use: 'Impede uso',
        problem_description: 'Necessidade',
        certificate_type: 'Certidão',
        expiry_date: 'Validade',
        submitted_at: 'Enviado em',
        integration_type: 'Integração',
        response_summary: 'Retorno',
      }[key] || key,
  }));
  table(
    result,
    config.title,
    columns,
    rows.map((row) => ({
      ...Object.fromEntries(config.fields.map((key) => [key, row[key] ?? 'não informado'])),
      evidenceKeys: [`${config.entity}:${row.id}`],
    })),
  );
  for (const row of rows.slice(0, 8))
    result.actions.push(routeAction('Abrir registro', config.entity, row.id));
  if (tool === 'finance.pending') {
    if (rows.every((row) => Number.isFinite(row.open_value)))
      fact(
        result,
        `Saldo aberto cadastrado: ${money(rows.reduce((sum, row) => sum + row.open_value, 0))}.`,
        refs,
        'calculation',
      );
    else {
      result.status = 'insufficient';
      result.limitations.push(
        'Há título sem saldo válido. O total financeiro não foi calculado como se esse valor fosse zero.',
      );
    }
  }
  if (tool === 'billing.issues')
    result.limitations.push(
      'Crítica administrativa não prova glosa definitiva. Produção, validação, transmissão e pagamento são etapas distintas. Nenhum leiaute oficial foi gerado.',
    );
  if (tool === 'maintenance.pending')
    result.limitations.push(
      'Concluir OS não certifica disponibilidade; liberação do ativo é explícita e depende da conferência responsável.',
    );
  if (tool === 'suppliers.compliance')
    result.limitations.push(
      'Situação armazenada no ETHRA; não representa consulta em tempo real ao órgão emissor, salvo quando a integração correspondente registrar nova verificação.',
    );
  if (tool === 'integrations.health')
    result.limitations.push(
      'Mostra metadados de tarefas, não chaves, tokens, payloads clínicos nem garantia de integração externa.',
    );
  return result;
}
export const summaryToolIds = Object.keys(SUMMARY_CONFIG);
