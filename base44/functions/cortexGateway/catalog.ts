import { has } from './policy.ts';
import { CORTEX_FLAGS } from './features.ts';
export interface CortexToolDefinition {
  id: string;
  domain: string;
  permission: string | string[];
  label: string;
  description: string;
  readOnly: true;
  sensitivity: string;
  internalRoute: string;
  outputSchema: Record<string, unknown>;
  inputSchema: { type: string; additionalProperties: boolean; properties: Record<string, unknown> };
}
export const TOOL_ARGUMENT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  properties: {
    presenceArea: { type: 'string', enum: ['all', 'attendance', 'beds'] },
    processType: { type: 'string', enum: ['purchase', 'contracting'] },
    backlogMode: { type: 'string', enum: ['stalled', 'open'] },
    idleDays: { type: 'integer', minimum: 1, maximum: 365 },
    stageGroup: {
      type: 'string',
      enum: ['quotation', 'documents', 'delivery', 'attestation', 'payment', 'approval'],
    },
    dateFrom: { type: 'string', format: 'date' },
    dateTo: { type: 'string', format: 'date' },
    status: { type: 'string', enum: ['active', 'renewal', 'draft', 'expired', 'cancelled'] },
    query: { type: 'string', maxLength: 200 },
    productId: { type: 'string', maxLength: 200 },
    processId: { type: 'string', maxLength: 200 },
    entity: { type: 'string', maxLength: 200 },
    month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
    months: { type: 'integer', minimum: 1, maximum: 12 },
    horizonDays: { type: 'integer', minimum: 1, maximum: 365 },
  },
});
export const TOOL_OUTPUT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'domain', 'status', 'facts', 'tables', 'sources', 'limitations', 'actions'],
  properties: {
    title: { type: 'string' },
    domain: { type: 'string' },
    target: { type: ['object', 'null'] },
    status: {
      enum: ['answered', 'partial', 'insufficient', 'clarification', 'restricted', 'blocked'],
    },
    facts: { type: 'array', items: { type: 'object', required: ['text', 'kind', 'evidenceKeys'] } },
    tables: { type: 'array', items: { type: 'object', required: ['columns', 'rows'] } },
    sources: {
      type: 'array',
      items: { type: 'object', required: ['key', 'entity', 'id', 'unitId', 'origin'] },
    },
    limitations: { type: 'array', items: { type: 'string' } },
    actions: { type: 'array' },
    resolver: { type: 'object' },
  },
});
const DOMAIN_ROUTES = {
  purchasing: '/protocolos',
  contracts: '/contratos/vigentes',
  finance: '/financeiro',
  suppliers: '/fornecedores',
  inventory: '/almoxarifado',
  clinical: '/prontuario',
  billing: '/faturamento',
  regulation: '/regulacao',
  governance: '/governanca',
  privacy: '/lgpd',
  integrations: '/admin/integracoes',
};
const def = (id, domain, permission, label, description): CortexToolDefinition => ({
  id,
  domain,
  permission,
  label,
  description,
  readOnly: true,
  sensitivity: ['clinical', 'billing', 'regulation'].includes(domain)
    ? 'restricted_health_metadata'
    : domain === 'privacy'
      ? 'restricted_metadata'
      : 'institutional',
  internalRoute: DOMAIN_ROUTES[domain],
  outputSchema: TOOL_OUTPUT_SCHEMA,
  inputSchema: TOOL_ARGUMENT_SCHEMA,
});
export const TOOLS = [
  def(
    'process.backlog',
    'purchasing',
    'process.route',
    'Processos e compras em andamento',
    'Recorte autorizado de compras/contratações por etapa e tempo sem movimentação; setores e evidências. Sem atribuir causa ou SLA.',
  ),
  {
    ...def(
      'care.presence',
      'clinical',
      'care.presence',
      'Presença operacional agregada',
      'Registros atualmente abertos em Atendimento/Leitos, sem identidade de pacientes. Não é censo físico nem pacientes únicos.',
    ),
    internalRoute: '/atendimentos',
  },
  def(
    'contracts.low_balance',
    'contracts',
    'contracts.read',
    'Saldo do teto mensal',
    'Contratos ativos com teto mensal e saldo de até 20% na competência informada; não presume saldo de contratos sem teto.',
  ),
  def(
    'system.support_metrics',
    'governance',
    'support.metrics',
    'Métricas do Resolver',
    'Resoluções confirmadas, não confirmadas e encaminhamentos no recorte auditado da unidade; somente gestão autorizada.',
  ),
  def(
    'system.support',
    'governance',
    'catalog.read',
    'Cortex Resolver',
    'Diagnostica navegação, acesso, unidade e requisitos documentados; query descreve a dúvida, sem narrativa clínica.',
  ),
  def(
    'system.guide',
    'governance',
    'catalog.read',
    'Guia do ETHRA',
    'Explica capacidades, módulos e vínculos conhecidos do sistema; não retorna fatos hospitalares.',
  ),
  def(
    'contracts.query',
    'contracts',
    'contracts.read',
    'Consultar contratos',
    'Contar e listar contratos do recorte autorizado. Sem datas inclui todos; dateFrom/dateTo filtram término da vigência; status é opcional.',
  ),
  def(
    'process.stalled',
    'purchasing',
    'process.route',
    'Processos parados',
    'Processos sem movimentação no período; sinal administrativo.',
  ),
  def(
    'purchasing.awaiting_receipt',
    'purchasing',
    'purchase.read',
    'Compras aguardando recebimento',
    'Pedidos em recebimento e títulos vinculados quando autorizados.',
  ),
  def(
    'governance.partnership',
    'governance',
    'governance.read',
    'Execução de parceria',
    'Instrumento e alocações por ID; não presume pagamento.',
  ),
  def(
    'deadlines.week',
    'governance',
    ['finance.read', 'governance.read', 'expirations.read'],
    'Obrigações da semana',
    'Vencimentos desta semana nos domínios permitidos.',
  ),
  def(
    'inventory.risk_orders',
    'inventory',
    'inventory.read',
    'Ruptura e compras',
    'Estoque versus parâmetros e compras comprovadamente vinculadas.',
  ),
  def(
    'hospital.overview',
    'governance',
    'catalog.read',
    'Visão integrada da unidade',
    'Resume sinais operacionais dos domínios que o usuário já pode consultar, sem ampliar permissões.',
  ),
  def(
    'process.inspect',
    'purchasing',
    'process.route',
    'Protocolo e vínculos',
    'Protocolo, setor, andamentos e vínculos permitidos do processo aberto.',
  ),
  def(
    'records.search',
    'governance',
    'catalog.read',
    'Busca unificada',
    'Códigos e assuntos somente nos registros permitidos.',
  ),
  def(
    'inventory.stock',
    'inventory',
    'inventory.read',
    'Saldo e lotes',
    'Saldo físico, disponível, bloqueados, vencidos e lotes de uma apresentação exata.',
  ),
  def(
    'inventory.consumption',
    'inventory',
    'inventory.read',
    'Consumo e histórico',
    'Saídas finais mensais, média, variação e cobertura dos dados. Transferência não é consumo.',
  ),
  def(
    'inventory.replenishment',
    'inventory',
    'inventory.read',
    'Cobertura e reposição',
    'Saldo utilizável, consumo, prazo observado e pedidos em aberto para projeção administrativa.',
  ),
  def(
    'inventory.alerts',
    'inventory',
    'inventory.read',
    'Atenção no estoque',
    'Cobertura curta e lotes vencidos/bloqueados.',
  ),
  def(
    'purchasing.recurrence',
    'purchasing',
    'purchase.read',
    'Rotina de compra',
    'Compras formalizadas nos meses anteriores e neste mês para um produto; processos existentes.',
  ),
  def(
    'purchasing.recurring_scan',
    'purchasing',
    'purchase.read',
    'Rotina mensal pendente',
    'Produtos habitualmente comprados ainda sem pedido formalizado no mês.',
  ),
  def(
    'contracts.inspect',
    'contracts',
    'contracts.read',
    'Contrato em contexto',
    'Situação, vigência, valores estruturados e vínculos autorizados de um contrato específico.',
  ),
  def(
    'contracts.expirations',
    'contracts',
    'contracts.read',
    'Vigência contratual',
    'Contratos vencidos ou a vencer e valores cadastrais autorizados.',
  ),
  def(
    'finance.inspect',
    'finance',
    'finance.read',
    'Título financeiro em contexto',
    'Situação, vencimento, saldo e origem autorizada de um título financeiro específico.',
  ),
  def(
    'finance.pending',
    'finance',
    'finance.read',
    'Pendências financeiras',
    'Títulos não liquidados e saldo aberto.',
  ),
  def(
    'billing.issues',
    'billing',
    'billing.read',
    'Críticas de faturamento',
    'Produções que precisam de conferência sem narrativa clínica.',
  ),
  def(
    'clinical.visit_summary',
    'clinical',
    'clinical.own',
    'Resumo documentado do atendimento',
    'Resume fatos clínicos já registrados e assinados de um episódio autorizado, sem criar diagnóstico ou conduta.',
  ),
  def(
    'clinical.my_work',
    'clinical',
    'clinical.own',
    'Meus atendimentos',
    'Episódios da própria equipe autorizada. Não inclui prontuários integrais.',
  ),
  def(
    'care.agenda',
    'clinical',
    ['care.agenda', 'care.own'],
    'Agenda do dia',
    'Marcações, comparecimento e identificação mínima permitida.',
  ),
  def(
    'care.beds',
    'clinical',
    'care.beds',
    'Leitos',
    'Disponibilidade e higienização dos leitos cadastrados.',
  ),
  def(
    'care.surgery',
    'clinical',
    'care.surgery',
    'Cirurgia',
    'Etapas e recursos da programação cirúrgica, não avaliação clínica.',
  ),
  def(
    'care.regulation',
    'regulation',
    'care.regulation',
    'Regulação',
    'Estados internos de origem e encaminhamento.',
  ),
  def(
    'care.guides',
    'billing',
    ['care.guides', 'billing.read'],
    'Guias',
    'Situação administrativa e quantidades autorizadas.',
  ),
  def(
    'care.queues',
    'clinical',
    'care.queues',
    'Filas',
    'Senhas e estados de espera, sem prioridade clínica inferida.',
  ),
  def(
    'assets.lookup',
    'inventory',
    'assets.read',
    'Patrimônio',
    'Bens e localização/status físico.',
  ),
  def(
    'maintenance.pending',
    'inventory',
    'maintenance.read',
    'Manutenção',
    'OS em aberto, peças e bloqueios de uso.',
  ),
  def(
    'suppliers.compliance',
    'suppliers',
    'supplier.read',
    'Regularidade cadastral',
    'Validades armazenadas de documentos, sem consultas externas.',
  ),
  def(
    'governance.pending',
    'governance',
    'governance.read',
    'Prestação de contas',
    'Ciclos, prazos e pendências administrativas.',
  ),
  def(
    'privacy.overview',
    'privacy',
    'privacy.read',
    'Privacidade',
    'Metadados de atividades, não dados pessoais de incidentes.',
  ),
  def(
    'integrations.health',
    'integrations',
    'integrations.read',
    'Integrações',
    'Status de tarefas sem credenciais ou payloads sensíveis.',
  ),
  def(
    'catalog.help',
    'governance',
    'catalog.read',
    'Capacidades e limites',
    'Consultas habilitadas e dependências de integração ao ETHRA.',
  ),
];
export const allowedTool = (context, tool) =>
  Boolean(
    tool &&
      tool.readOnly === true &&
      (tool.id !== 'clinical.visit_summary' || CORTEX_FLAGS.clinicalNarrative) &&
      (Array.isArray(tool.permission)
        ? tool.permission.some((code) => has(context, code))
        : has(context, tool.permission)),
  );
export const availableTools = (context) => TOOLS.filter((tool) => allowedTool(context, tool));
