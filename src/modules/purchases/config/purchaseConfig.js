export const PURCHASE_REQUIRED_DOCUMENTS = [
  { code: 'cnd_municipal', label: 'CND Municipal' },
  { code: 'cnd_estadual', label: 'CND Estadual' },
  { code: 'cnd_trabalhista', label: 'CND Trabalhista' },
  { code: 'cnd_federal', label: 'CND Federal' },
  { code: 'cartao_cnpj', label: 'Cartão CNPJ' },
  { code: 'fgts', label: 'Regularidade / Extrato FGTS' },
];

export const PURCHASE_POST_AWARD_STAGES = [
  'supplier_documents',
  'purchase_completed',
  'finance_processing',
  'awaiting_delivery',
  'receiving',
  'awaiting_attestation',
  'finance_payment',
  'paid',
];
