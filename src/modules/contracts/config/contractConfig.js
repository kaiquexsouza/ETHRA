// Central source of truth for contract labels and mandatory documentation.
// UI components should import from here instead of redefining business rules.

export const CONTRACT_STATUS_LABELS = {
  active: 'Vigente',
  expired: 'Encerrado',
  terminated: 'Rescindido',
  suspended: 'Suspenso',
  renewal: 'Em renovação',
};

export const ADDENDUM_TYPE_LABELS = {
  term: 'Prazo',
  value: 'Valor',
  term_and_value: 'Prazo e valor',
  object: 'Objeto',
  other: 'Outro',
};

export const PAYMENT_STATUS_LABELS = {
  pending: 'Pendente',
  liquidated: 'Liquidado',
  partial: 'Parcial',
  paid: 'Pago',
  cancelled: 'Cancelado',
};

export const CONTRACT_FINANCIAL_MODEL_LABELS = {
  production_no_ceiling: 'Produção sem teto mensal',
  monthly_ceiling: 'Produção com teto mensal',
};

export function suggestedFinancialModel(unitCode = '') {
  const code = String(unitCode || '')
    .trim()
    .toUpperCase();
  if (code === 'HMIAB') return 'monthly_ceiling';
  if (code === 'CEMAB') return 'production_no_ceiling';
  return 'production_no_ceiling';
}

const addendumOrdinal = (value = '') => {
  const text = String(value || '').trim();
  if (!text) return null;
  const explicit = text.match(/(\d+)\s*[º°ªo]?\s*(?:termo\s+aditivo|aditivo|t\.?\s*a\.?)/i);
  if (explicit) return Number(explicit[1]) || null;
  const shortTa = text.match(/(?:termo\s+aditivo|aditivo|t\.?\s*a\.?)\s*(?:n[º°]?\.?\s*)?(\d+)/i);
  return shortTa ? Number(shortTa[1]) || null : null;
};

export function contractActiveInstrumentLabel(contract = {}, addenda = []) {
  const source = String(contract?.source_last_instrument || '').trim();
  const sourceOrdinal = addendumOrdinal(source);
  if (sourceOrdinal) return `${sourceOrdinal}º aditivo`;

  if (
    source &&
    /(?:contrato|minuta|acordo|instrumento)\b/i.test(source) &&
    !/(?:aditivo|termo\s+aditivo|t\.?\s*a\.?)/i.test(source)
  )
    return 'Contrato-base';

  const ordinals = (addenda || [])
    .filter((row) => row?.status !== 'cancelled')
    .map((row) => addendumOrdinal(row?.addendum_number))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (ordinals.length) return `${Math.max(...ordinals)}º aditivo`;

  const informedCount = Number(contract?.source_addenda_count || 0);
  if (informedCount > 0) return `${informedCount}º aditivo`;

  return 'Contrato-base';
}

export const PAYMENT_FREQUENCY_LABELS = {
  monthly: 'Mensal',
  bimonthly: 'Bimestral',
  quarterly: 'Trimestral',
  annual: 'Anual',
  on_demand: 'Sob demanda',
  other: 'Outro',
};

export const CONTRACT_REQUIRED_DOCUMENTS = [
  { code: 'cnd_municipal', label: 'CND Municipal', helper: 'Cidade sede da empresa' },
  { code: 'cnd_estadual', label: 'CND Estadual', helper: 'Estado sede da empresa' },
  { code: 'cnd_trabalhista', label: 'CND Trabalhista' },
  { code: 'cnd_federal', label: 'CND Federal' },
  { code: 'cartao_cnpj', label: 'Cartão CNPJ' },
  { code: 'fgts', label: 'Extrato / Certificado do FGTS' },
  {
    code: 'contrato_social',
    label: 'Contrato Social',
    helper: 'Última alteração consolidada ou vigente',
  },
  { code: 'documento_responsavel', label: 'Documento com foto do responsável pela empresa' },
  { code: 'falencia_concordata', label: 'Certidão de Falência e Concordata' },
  {
    code: 'cnd_conselho',
    label: 'CND do Conselho Profissional',
    helper: 'Documento legado/equivalente quando aplicável ao conselho de classe',
    optional: true,
  },
  {
    code: 'carteira_conselho',
    label: 'Carteira profissional do conselho',
    helper: 'Obrigatória para profissional regulamentado quando aplicável',
    optional: true,
    professionalOnly: true,
  },
  {
    code: 'quitacao_conselho',
    label: 'Certidão de Quitação / Regularidade do Conselho',
    helper: 'Obrigatória para profissional regulamentado quando aplicável',
    optional: true,
    professionalOnly: true,
  },
  {
    code: 'rqe',
    label: 'RQE da especialidade',
    helper: 'Obrigatório quando o médico atuar como especialista',
    optional: true,
    professionalOnly: true,
    specialistOnly: true,
  },
  {
    code: 'capacidade_tecnica',
    label: 'Atestado de Capacidade Técnica',
    helper: 'Serviços análogos já prestados anteriormente',
  },
  {
    code: 'contrato_assinado',
    label: 'Contrato assinado',
    helper: 'Documento final assinado entre as partes',
    finalOnly: true,
  },
];

export const CONTRACT_MANDATORY_DOCUMENT_CODES = CONTRACT_REQUIRED_DOCUMENTS.filter(
  (document) => !document.finalOnly && !document.optional,
).map((document) => document.code);

export const CONTRACT_SERVICE_KIND_LABELS = {
  general: 'Contratação geral',
  regulated_professional: 'Profissional regulamentado',
  medical: 'Serviço médico',
  medical_specialist: 'Serviço médico especializado',
};

export function requiredContractDocumentCodes(serviceKind = 'general') {
  const base = CONTRACT_REQUIRED_DOCUMENTS.filter(
    (document) => !document.finalOnly && !document.optional,
  ).map((document) => document.code);
  if (serviceKind === 'regulated_professional')
    return [...base, 'carteira_conselho', 'quitacao_conselho'];
  if (serviceKind === 'medical') return [...base, 'carteira_conselho', 'quitacao_conselho'];
  if (serviceKind === 'medical_specialist')
    return [...base, 'carteira_conselho', 'quitacao_conselho', 'rqe'];
  return base;
}
