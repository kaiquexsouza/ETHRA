// Central source of truth for process labels and stage order.
// Do not duplicate these maps inside pages/components. A workflow change must start here.

export const PROCESS_STATUS_LABELS = {
  pending_coordinator_approval: 'Aguardando liberação',
  requested: 'Solicitado',
  in_review: 'Em análise',
  approved: 'Aprovado',
  rejected: 'Reprovado',
  returned: 'Devolvido',
  in_progress: 'Em andamento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

export const PROCESS_TYPE_LABELS = {
  purchase: 'Compra',
  contracting: 'Contratação',
};

export const PROCESS_STAGE_LABELS = {
  request: 'Solicitação',
  coordinator_approval: 'Em autorização / liberação',
  department_analysis: 'Liberada • análise do setor responsável',

  // Compras — textos familiares para equipes acostumadas ao fluxo Wareline.
  // Os estados internos do ETHRA permanecem inalterados.
  pricing: 'Em cotação / pesquisa de preços',
  quotations: 'Cotações',
  supplier_documents: 'Cotação encerrada • documentação do vencedor',
  purchase_completed: 'Pedido formalizado',
  finance_processing: 'Pedido em autorização financeira',
  awaiting_delivery: 'Encomendado • aguardando entrega',
  receiving: 'Recebido parcial / em recebimento',
  awaiting_attestation: 'Recebido • aguardando conferência',
  finance_payment: 'Recebido total • Financeiro',
  paid: 'Concluído / pago',

  // Contratos
  market_research: 'Pesquisa de mercado',
  contract_documents: 'Documentação contratual',
  draft: 'Minuta',
  legal_review: 'Jurídico',
  legal_adjustment: 'Ajustes jurídicos',
  formalization: 'Formalização',
  signatures: 'Assinaturas',
  active_contract: 'Contrato vigente',
  contract_monitoring: 'Acompanhamento',
  renewal: 'Renovação',
  closed: 'Encerrado',
};

export const PURCHASE_PROCESS_FLOW = [
  'coordinator_approval',
  'department_analysis',
  'pricing',
  'supplier_documents',
  'purchase_completed',
  'finance_processing',
  'awaiting_delivery',
  'receiving',
  'awaiting_attestation',
  'finance_payment',
  'paid',
];

export const CONTRACT_PROCESS_FLOW = [
  'coordinator_approval',
  'department_analysis',
  'market_research',
  'contract_documents',
  'draft',
  'legal_review',
  'formalization',
  'signatures',
  'contract_monitoring',
  'renewal',
  'closed',
];

// "Who acts now, and what happens next" for each stage. Used by the process header so
// every participant sees the same answer the backend applies (secureProcessAction).
export const PROCESS_NEXT_ACTION = {
  coordinator_approval: {
    actor: 'Chefia do setor solicitante',
    action: 'Liberar, devolver com motivo ou reprovar a solicitação.',
    next: 'department_analysis',
  },
  department_analysis: {
    actor: 'Setor de destino',
    action: 'Analisar e aprovar, devolver ou reprovar.',
    next: 'pricing',
  },
  pricing: {
    actor: 'Compras',
    action: 'Registrar propostas, gerar o mapa comparativo e aprovar o vencedor.',
    next: 'supplier_documents',
  },
  quotations: {
    actor: 'Compras',
    action: 'Registrar propostas, gerar o mapa comparativo e aprovar o vencedor.',
    next: 'supplier_documents',
  },
  supplier_documents: {
    actor: 'Compras',
    action: 'Conferir a documentação do fornecedor vencedor e formalizar o pedido.',
    next: 'purchase_completed',
  },
  purchase_completed: {
    actor: 'Compras',
    action: 'Encaminhar o pedido ao Financeiro para autorização prévia.',
    next: 'finance_processing',
  },
  finance_processing: {
    actor: 'Financeiro',
    action: 'Autorizar o compromisso (sem pagamento) ou devolver a Compras com motivo.',
    next: 'awaiting_delivery',
  },
  awaiting_delivery: {
    actor: 'Almoxarifado',
    action: 'Receber a entrega, registrar a Nota Fiscal e conferir itens.',
    next: 'awaiting_attestation',
  },
  receiving: {
    actor: 'Almoxarifado',
    action: 'Concluir o recebimento das quantidades pendentes.',
    next: 'awaiting_attestation',
  },
  awaiting_attestation: {
    actor: 'Solicitante',
    action: 'Atestar o recebimento. Divergência fiscal exige liberação justificada antes.',
    next: 'finance_payment',
  },
  finance_payment: {
    actor: 'Financeiro',
    action: 'Pagar as obrigações geradas pelas Notas Fiscais (baixa parcial ou integral).',
    next: 'paid',
  },
  paid: { actor: '', action: 'Compra concluída: recebida, atestada e paga.', next: '' },
  market_research: {
    actor: 'Contratos',
    action: 'Pesquisa de mercado e seleção da proposta.',
    next: 'contract_documents',
  },
  contract_documents: {
    actor: 'Contratos',
    action: 'Conferir a documentação obrigatória do fornecedor.',
    next: 'draft',
  },
  draft: {
    actor: 'Contratos',
    action: 'Elaborar a minuta e enviar ao Jurídico.',
    next: 'legal_review',
  },
  legal_review: { actor: 'Jurídico', action: 'Emitir parecer.', next: 'formalization' },
  legal_adjustment: {
    actor: 'Contratos',
    action: 'Ajustar a minuta conforme o parecer.',
    next: 'legal_review',
  },
  formalization: { actor: 'Contratos', action: 'Finalizar o instrumento.', next: 'signatures' },
  signatures: {
    actor: 'Contratos',
    action: 'Registrar assinaturas e formalizar o contrato.',
    next: 'contract_monitoring',
  },
  contract_monitoring: {
    actor: 'Contratos',
    action: 'Acompanhar a execução do contrato.',
    next: '',
  },
};

export function getProcessNextAction(process) {
  if (!process) return null;
  if (process.status === 'rejected')
    return {
      tone: 'closed',
      actor: '',
      action: 'Solicitação reprovada. O histórico permanece disponível.',
    };
  if (process.status === 'cancelled')
    return { tone: 'closed', actor: '', action: 'Processo cancelado.' };
  if (process.status === 'returned')
    return {
      tone: 'returned',
      actor: process.requester_name || 'Solicitante',
      action: 'Corrigir a solicitação conforme o motivo e reenviar para nova liberação.',
      next: 'coordinator_approval',
    };
  const entry = PROCESS_NEXT_ACTION[process.current_stage];
  if (!entry) return null;
  const actor =
    process.current_stage === 'coordinator_approval'
      ? process.coordinator_name || entry.actor
      : process.current_stage === 'awaiting_attestation'
        ? process.requester_name || entry.actor
        : entry.actor;
  return { tone: process.current_stage === 'paid' ? 'done' : 'active', ...entry, actor };
}

export function getProcessFlow(processType) {
  return processType === 'purchase' ? PURCHASE_PROCESS_FLOW : CONTRACT_PROCESS_FLOW;
}

export function getProcessDisplayStage(stage) {
  if (stage === 'quotations') return 'pricing';
  if (stage === 'legal_adjustment') return 'legal_review';
  if (stage === 'active_contract') return 'contract_monitoring';
  return stage;
}
