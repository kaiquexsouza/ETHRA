export const REGULATION_TRANSITIONS = {
  requested: ['triage', 'waiting', 'cancelled'],
  triage: ['waiting', 'authorized', 'returned', 'cancelled'],
  waiting: ['authorized', 'returned', 'cancelled'],
  authorized: ['scheduled', 'returned', 'cancelled'],
  scheduled: ['attended', 'returned', 'cancelled'],
  returned: ['triage', 'waiting', 'cancelled'],
  attended: [],
  cancelled: [],
};

export const REGULATION_NEXT_ACTION = {
  requested: 'Realizar triagem ou encaminhar para fila',
  triage: 'Concluir análise e autorizar, devolver ou colocar em espera',
  waiting: 'Aguardar disponibilidade ou concluir autorização',
  authorized: 'Definir data e hora do atendimento',
  scheduled: 'Confirmar realização do atendimento',
  attended: 'Fluxo regulatório concluído',
  returned: 'Corrigir pendência antes de reenviar',
  cancelled: 'Solicitação encerrada',
};

export function regulationTransitionAllowed(fromStatus, toStatus) {
  if (!fromStatus || !toStatus) return false;
  if (fromStatus === toStatus) return true;
  return (REGULATION_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

export function regulationNextAction(status) {
  return REGULATION_NEXT_ACTION[status] || 'Revisar solicitação';
}
