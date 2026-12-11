import { ethraRuntime } from '@/platform/runtime';

const commandId = () =>
  `TASK-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

async function call(action, payload = {}, organizationId = '') {
  const response = await ethraRuntime.functions.invoke('workTasksGateway', {
    action,
    organizationId,
    commandId: commandId(),
    payload,
  });
  const data = response?.data || response || {};
  if (data.error) throw new Error(data.error);
  return data;
}

/** Demands visible to the user, their open tasks and deliveries waiting for their review. */
export const loadTasksOverview = (orgId) => call('overview', {}, orgId);
/** One demand with the tasks the user may see, timeline and assignable people. */
export const loadDemand = (id, orgId) => call('demand', { id }, orgId);
export const createDemand = (data, orgId) => call('create_demand', data, orgId);
export const createTask = (data, orgId) => call('create_task', data, orgId);
export const runTaskAction = (id, action, extra = {}, orgId) =>
  call('task_action', { id, action, ...extra }, orgId);
export const commentTask = (taskId, note, orgId) =>
  call('comment', { task_id: taskId, note }, orgId);
export const closeDemand = (id, note, orgId) => call('close_demand', { id, note }, orgId);

export const TASK_STATUS = {
  todo: {
    label: 'A fazer',
    tone: 'bg-slate-100 text-slate-700 border-slate-200 dark:border-slate-500/30 dark:bg-slate-500/15 dark:text-slate-300',
  },
  in_progress: {
    label: 'Em andamento',
    tone: 'bg-amber-100 text-amber-800 border-amber-200 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  blocked: {
    label: 'Bloqueada',
    tone: 'bg-rose-100 text-rose-700 border-rose-200 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  },
  review: {
    label: 'Em revisão',
    tone: 'bg-violet-100 text-violet-700 border-violet-200 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300',
  },
  completed: {
    label: 'Concluída',
    tone: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  cancelled: { label: 'Cancelada', tone: 'bg-muted text-muted-foreground border-border' },
};
export const BOARD_COLUMNS = ['todo', 'in_progress', 'blocked', 'review', 'completed'];
export const PRIORITY = {
  low: 'Baixa',
  normal: 'Normal',
  high: 'Alta',
  urgent: 'Urgente',
};
export const KIND = {
  public_call: 'Chamamento público',
  project: 'Projeto',
  routine: 'Rotina',
  audit: 'Auditoria',
  other: 'Outro',
};
export const EVENT_LABEL = {
  demand_created: 'abriu a demanda',
  demand_closed: 'concluiu a demanda',
  created: 'atribuiu a tarefa',
  started: 'iniciou',
  blocked: 'registrou bloqueio',
  unblocked: 'desbloqueou',
  submitted: 'enviou a entrega para revisão',
  approved: 'aprovou a entrega',
  returned: 'devolveu para ajuste',
  completed: 'concluiu',
  cancelled: 'cancelou',
  comment: 'comentou',
};
