export const BILLING_WORKFLOWS = {
  SIA: {
    label: 'SIA/SUS · Ambulatorial',
    shortLabel: 'Ambulatorial',
    instruments: ['BPA_I', 'BPA_C', 'APAC'],
    description:
      'Preparação da produção ambulatorial. Importação/validação final no aplicativo oficial ainda precisa de homologação.',
    limitation:
      'O editor atual registra produção vinculada ao atendimento. BPA-C consolidado sem identificação individual terá editor próprio; APAC completa permanece em homologação.',
  },
  SIH: {
    label: 'SIH/SUS · Hospitalar',
    shortLabel: 'Hospitalar',
    instruments: ['AIH'],
    description: 'Preparação de linhas hospitalares vinculadas ao atendimento e à autorização AIH.',
    limitation:
      'Estas linhas não constituem uma conta AIH completa. Admissão, alta, diagnósticos, procedimentos especiais e regras da conta serão tratados no adaptador hospitalar.',
  },
  OTHER: {
    label: 'Outros pagadores',
    shortLabel: 'Outros',
    instruments: ['TISS', 'other'],
    description: 'Produção de convênios e particular separada da preparação SUS.',
    limitation: 'A exportação TISS não está homologada nesta etapa.',
  },
};
export const INSTRUMENT_LABELS = {
  BPA_C: 'BPA-C',
  BPA_I: 'BPA-I',
  APAC: 'APAC',
  AIH: 'AIH',
  TISS: 'TISS',
  other: 'Outro',
};
export const workflowForInstrument = (type) =>
  ['BPA_C', 'BPA_I', 'APAC'].includes(type) ? 'SIA' : type === 'AIH' ? 'SIH' : 'OTHER';
export const formatBillingMoney = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function localDateTime(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
