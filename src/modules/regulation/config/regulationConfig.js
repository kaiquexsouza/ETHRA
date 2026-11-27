export const REGULATION_REQUEST_LABELS = {
  consultation: 'Consulta',
  exam: 'Exame',
  procedure: 'Procedimento',
  admission: 'Internação',
  transfer: 'Transferência',
  surgery: 'Cirurgia',
  other: 'Outro',
};
export const REGULATION_PRIORITY_LABELS = {
  elective: 'Eletivo',
  priority: 'Prioritário',
  urgent: 'Urgente',
  emergency: 'Emergência',
};
export const REGULATION_STATUS_LABELS = {
  requested: 'Solicitado',
  triage: 'Triagem',
  waiting: 'Em espera',
  authorized: 'Autorizado',
  scheduled: 'Agendado',
  attended: 'Atendido',
  returned: 'Devolvido',
  cancelled: 'Cancelado',
};
export const MIRA_STATUS_LABELS = {
  pending: 'Pendente',
  ready: 'Pronto para integração',
  sent: 'Enviado (histórico)',
  confirmed: 'Confirmado (histórico)',
  failed: 'Falhou',
};

export const REGULATION_WORKLISTS = [
  {
    key: 'active',
    label: 'Ativas',
    statuses: ['requested', 'triage', 'waiting', 'authorized', 'scheduled', 'returned'],
  },
  { key: 'new', label: 'Novas', statuses: ['requested'] },
  { key: 'analysis', label: 'Triagem / fila', statuses: ['triage', 'waiting'] },
  { key: 'authorized', label: 'Autorizadas', statuses: ['authorized'] },
  { key: 'scheduled', label: 'Agendadas', statuses: ['scheduled'] },
  { key: 'returned', label: 'Devolvidas', statuses: ['returned'] },
  { key: 'closed', label: 'Concluídas', statuses: ['attended', 'cancelled'] },
];

export const REGULATION_NEXT_ACTION_LABELS = {
  requested: 'Realizar triagem ou encaminhar para fila',
  triage: 'Concluir análise e definir encaminhamento',
  waiting: 'Acompanhar disponibilidade ou autorizar',
  authorized: 'Definir data e hora do atendimento',
  scheduled: 'Confirmar realização do atendimento',
  attended: 'Fluxo regulatório concluído',
  returned: 'Corrigir pendência antes de reenviar',
  cancelled: 'Solicitação encerrada',
};
