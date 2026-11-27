export const BASE_REQUIRED_PROCESS_DOCUMENTS = [
  'cnd_municipal',
  'cnd_estadual',
  'cnd_trabalhista',
  'cnd_federal',
  'cartao_cnpj',
  'fgts',
  'contrato_social',
  'documento_responsavel',
  'falencia_concordata',
  'capacidade_tecnica',
];

export const PROCESS_TO_SUPPLIER_DOCUMENT = {
  cnd_municipal: 'municipal_clearance',
  cnd_estadual: 'state_clearance',
  cnd_trabalhista: 'labor_clearance',
  cnd_federal: 'federal_clearance',
  cartao_cnpj: 'cnpj_card',
  fgts: 'fgts',
  contrato_social: 'social_contract',
  documento_responsavel: 'signatory_photo_id',
  falencia_concordata: 'bankruptcy_clearance',
  capacidade_tecnica: 'technical_capacity',
  cnd_conselho: 'council_clearance',
  carteira_conselho: 'professional_council_card',
  rqe: 'rqe',
  quitacao_conselho: 'council_clearance',
};

export const PROFESSIONAL_REQUIRED_BY_KIND = {
  general: [],
  regulated_professional: ['carteira_conselho', 'quitacao_conselho'],
  medical: ['carteira_conselho', 'quitacao_conselho'],
  medical_specialist: ['carteira_conselho', 'quitacao_conselho', 'rqe'],
};

export function requiredDocuments(kind = 'general') {
  return [...BASE_REQUIRED_PROCESS_DOCUMENTS, ...(PROFESSIONAL_REQUIRED_BY_KIND[kind] || [])];
}
