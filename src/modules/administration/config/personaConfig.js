export const PERSONA_CODES = Object.freeze([
  'contracts_analyst',
  'purchases_analyst',
  'finance_analyst',
  'warehouse_assistant',
  'accountability_analyst',
  'physician',
  'billing_analyst',
]);

export const PERSONAS = Object.freeze({
  contracts_analyst: {
    code: 'contracts_analyst',
    label: 'Analista de Contratos',
    testProfileName: 'TEST ONLY — Analista de Contratos',
    baseProfileNames: ['Usuário Contratos'],
    defaultHome: '/dashboard',
    primaryPath: '/contratos/vigentes',
    primaryLabel: 'Abrir contratos',
    eyebrow: 'MEU TRABALHO · CONTRATOS',
    description: 'Contratações, documentos, minutas, assinaturas, vigências e aditivos.',
    permissions: [
      'screen.dashboard',
      'screen.protocols',
      'screen.contracts',
      'screen.suppliers',
      'screen.expirations',
      'process.view',
      'process.update',
      'contract.manage',
      'supplier.view',
      'document.upload',
    ],
    worklists: [
      ['Pesquisa de mercado', 'market_research'],
      ['Documentos do vencedor', 'contract_documents'],
      ['Minutas em elaboração', 'draft'],
      ['Em análise jurídica', 'legal_review'],
      ['Aguardando assinatura', 'signatures'],
    ],
  },
  purchases_analyst: {
    code: 'purchases_analyst',
    label: 'Analista de Compras',
    testProfileName: 'TEST ONLY — Analista de Compras',
    baseProfileNames: ['Usuário Compras'],
    defaultHome: '/dashboard',
    primaryPath: '/compras',
    primaryLabel: 'Abrir compras',
    eyebrow: 'MEU TRABALHO · COMPRAS',
    description: 'Solicitações liberadas, cotações, mapas, vencedor e documentação comercial.',
    permissions: [
      'screen.dashboard',
      'screen.protocols',
      'screen.purchases',
      'screen.suppliers',
      'process.view',
      'process.update',
      'purchase.manage',
      'supplier.view',
      'supplier.manage',
      'document.upload',
    ],
    worklists: [
      ['Novas solicitações', 'department_analysis'],
      ['Pesquisa de preços', 'pricing'],
      ['Documentação do vencedor', 'supplier_documents'],
      ['Compra formalizada', 'purchase_completed'],
      ['Aguardando entrega', 'awaiting_delivery'],
    ],
  },
  finance_analyst: {
    code: 'finance_analyst',
    label: 'Analista Financeiro',
    testProfileName: 'TEST ONLY — Analista Financeiro',
    baseProfileNames: ['Financeiro', 'Contratos e Financeiro — restrito'],
    defaultHome: '/dashboard',
    primaryPath: '/financeiro',
    primaryLabel: 'Abrir Financeiro',
    eyebrow: 'MEU TRABALHO · FINANCEIRO',
    description: 'Títulos, baixas, recursos, emendas, contas e exceções financeiras.',
    permissions: [
      'screen.dashboard',
      'screen.finance',
      'process.view',
      'finance.manage',
      'document.upload',
    ],
    worklists: [
      ['Prontos para tratar', 'ready'],
      ['Pagamentos parciais', 'partial'],
      ['Vencidos', 'overdue'],
      ['Contas a receber', 'receivable'],
    ],
  },
  warehouse_assistant: {
    code: 'warehouse_assistant',
    label: 'Assistente de Almoxarifado',
    testProfileName: 'TEST ONLY — Assistente de Almoxarifado',
    baseProfileNames: ['Usuário Almoxarifado'],
    defaultHome: '/dashboard',
    primaryPath: '/almoxarifado?tab=receipts',
    primaryLabel: 'Abrir recebimentos',
    eyebrow: 'MEU TRABALHO · ALMOXARIFADO',
    description: 'Recebimentos, NF, divergências, requisições, validade e movimentação.',
    permissions: [
      'screen.dashboard',
      'screen.inventory',
      'process.view',
      'inventory.view',
      'inventory.request',
      'inventory.manage',
      'document.upload',
    ],
    worklists: [
      ['Aguardando entrega', 'awaiting_delivery'],
      ['Recebimento parcial', 'receiving'],
      ['Aguardando NF', 'awaiting_invoice'],
      ['Divergências', 'divergent'],
      ['Aguardando conferência', 'awaiting_attestation'],
    ],
  },
  accountability_analyst: {
    code: 'accountability_analyst',
    label: 'Analista de Prestação de Contas',
    testProfileName: 'TEST ONLY — Analista Prestação de Contas',
    baseProfileNames: ['Prestação de Contas'],
    defaultHome: '/dashboard',
    primaryPath: '/governanca',
    primaryLabel: 'Abrir prestação de contas',
    eyebrow: 'MEU TRABALHO · PRESTAÇÃO DE CONTAS',
    description: 'Parcerias, metas, fontes, evidências e execução financeira rastreável.',
    permissions: [
      'screen.dashboard',
      'screen.governance',
      'screen.transparency',
      'screen.reports',
      'process.view',
      'accountability.manage',
      'transparency.manage',
      'report.view',
      'report.export',
      'document.upload',
    ],
    worklists: [
      ['Parcerias e planos', 'partnerships'],
      ['Metas e execução', 'goals'],
      ['Evidências pendentes', 'evidence'],
      ['Emendas e recursos', 'funding'],
    ],
  },
  physician: {
    code: 'physician',
    label: 'Médico',
    testProfileName: 'TEST ONLY — Médico',
    baseProfileNames: ['Profissional Assistencial'],
    defaultHome: '/dashboard',
    primaryPath: '/prontuario',
    primaryLabel: 'Abrir meu trabalho clínico',
    eyebrow: 'MEU TRABALHO · CLÍNICO',
    description: 'Pacientes, atendimentos, avaliação inicial, evolução e resultados.',
    permissions: ['screen.dashboard', 'screen.clinical'],
    worklists: [
      ['Meus pacientes', 'my_patients'],
      ['Atendimentos abertos', 'open_visits'],
      ['Avaliação inicial pendente', 'initial_assessment'],
      ['Resultados recentes', 'results'],
    ],
  },
  billing_analyst: {
    code: 'billing_analyst',
    label: 'Analista de Faturamento',
    testProfileName: 'TEST ONLY — Analista Faturamento',
    baseProfileNames: ['Faturamento SUS Unificado'],
    defaultHome: '/dashboard',
    primaryPath: '/faturamento',
    primaryLabel: 'Abrir Faturamento',
    eyebrow: 'MEU TRABALHO · FATURAMENTO',
    description: 'Candidatas clínicas, pendências, validação, competências e lotes.',
    permissions: [
      'screen.dashboard',
      'screen.billing',
      'screen.reports',
      'report.view',
      'billing.manage',
    ],
    worklists: [
      ['Candidatas clínicas', 'clinical_candidates'],
      ['Cadastro / vínculo', 'registration'],
      ['Pendências', 'pending'],
      ['Prontos', 'ready'],
      ['Lotes', 'batches'],
    ],
  },
});

export function personaByCode(code = '') {
  return PERSONAS[code] || null;
}

export function personaForProfile(profile) {
  const name = String(profile?.name || '');
  return (
    Object.values(PERSONAS).find(
      (persona) => persona.testProfileName === name || persona.baseProfileNames.includes(name),
    ) || null
  );
}

export function personaPermissionMatrix() {
  return Object.fromEntries(
    Object.values(PERSONAS).map((persona) => [persona.code, [...persona.permissions]]),
  );
}
