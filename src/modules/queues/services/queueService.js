import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

const unwrap = (response) => response?.data ?? response ?? {};

const errorFrom = (error, fallback) =>
  new Error(error?.response?.data?.error || error?.data?.error || error?.message || fallback);

export const newQueueCommandId = (prefix = 'QUEUE') =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

async function call(payload, fallback) {
  try {
    const response = await ethraRuntime.functions.invoke('queueGateway', payload);
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw errorFrom(error, fallback);
  }
}

export async function loadQueueUnits() {
  const rows = await ethraData.Unit.filter({ status: 'active' });
  return [...rows].sort((a, b) =>
    String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'pt-BR'),
  );
}

export async function loadQueueWorkspace({
  unitId,
  queueId = '',
  priorityId = '',
  status = '',
  query = '',
}) {
  return call(
    {
      action: 'workspace',
      unitId,
      queueId,
      priorityId,
      status,
      query,
    },
    'Não foi possível carregar o Painel de Senhas.',
  );
}

export async function createQueue({ unitId, ...record }) {
  return call(
    {
      action: 'create_queue',
      unitId,
      ...record,
    },
    'Não foi possível criar a fila.',
  );
}

export async function createQueuePriority({ unitId, ...record }) {
  return call(
    {
      action: 'create_priority',
      unitId,
      ...record,
    },
    'Não foi possível criar a prioridade.',
  );
}

export async function issueQueueTicket({
  unitId,
  queueId,
  priorityId = '',
  attendanceReference = '',
  patientId = '',
  appointmentId = '',
  visitId = '',
  notes = '',
  commandId = '',
}) {
  return call(
    {
      action: 'issue_ticket',
      unitId,
      queueId,
      priorityId,
      attendanceReference,
      patientId,
      appointmentId,
      visitId,
      notes,
      commandId: commandId || newQueueCommandId('ISSUE'),
    },
    'Não foi possível emitir a senha.',
  );
}

export async function transitionQueueTicket({
  unitId,
  ticketId,
  toStatus,
  servicePoint = '',
  notes = '',
  commandId = '',
}) {
  return call(
    {
      action: 'transition',
      unitId,
      ticketId,
      toStatus,
      servicePoint,
      notes,
      commandId: commandId || newQueueCommandId('TRANSITION'),
    },
    'Não foi possível atualizar a senha.',
  );
}
