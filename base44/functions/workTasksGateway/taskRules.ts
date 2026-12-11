// Demands and tasks (Monday-style work management) — pure rules.
// The gateway loads people, departments and tasks; this module decides who may do what.

export const OPEN = new Set(['todo', 'in_progress', 'blocked', 'review']);
export const FINISHED = new Set(['completed', 'cancelled']);
const text = (value: any) => String(value ?? '').trim();

/** Departments under `rootId`, including itself, following parent_department_id. */
export function departmentTree(departments: any[], rootId: string) {
  const children = new Map<string, string[]>();
  for (const d of departments) {
    const parent = String(d.parent_department_id || '');
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(d.id);
  }
  const out = new Set<string>();
  const walk = (id: string) => {
    if (!id || out.has(id)) return;
    out.add(id);
    for (const c of children.get(id) || []) walk(c);
  };
  walk(rootId);
  return out;
}

/**
 * What an actor may do: organization-wide (permission or top position), head of an area
 * (may assign within the department tree) or operator (may only split work for themselves).
 */
export function actorScope({ user, perms, position, departments }: any) {
  const orgWide =
    user.role === 'admin' ||
    perms.includes('*') ||
    perms.includes('tasks.manage') ||
    position?.approval_scope === 'organization';
  const head = orgWide || Boolean(position?.can_approve_requests);
  const team = orgWide ? null : departmentTree(departments, String(user.department_id || ''));
  return { orgWide, head, team };
}

export function canAssign(scope: any, actor: any, target: any) {
  if (!target || target.status !== 'active') return false;
  if (target.id === actor.id) return true;
  if (scope.orgWide) return true;
  if (!scope.head) return false;
  return scope.team.has(String(target.department_id || ''));
}

/** Tasks visible to the actor inside a demand: owner sees all; others see their branches. */
export function visibleTasks(demand: any, tasks: any[], actorId: string, orgViewer = false) {
  if (orgViewer || demand.owner_user_id === actorId) return tasks;
  const byParent = new Map<string, any[]>();
  for (const t of tasks) {
    const p = String(t.parent_task_id || '');
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(t);
  }
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const keep = new Set<string>();
  const down = (t: any) => {
    if (keep.has(t.id)) return;
    keep.add(t.id);
    for (const c of byParent.get(t.id) || []) down(c);
  };
  for (const t of tasks)
    if (t.assignee_user_id === actorId || t.assigned_by_id === actorId) {
      down(t);
      // Ancestors give context (title and status) for a delegated piece of work.
      let p = byId.get(t.parent_task_id);
      while (p && !keep.has(p.id)) {
        keep.add(p.id);
        p = byId.get(p.parent_task_id);
      }
    }
  return tasks.filter((t) => keep.has(t.id));
}

export function involved(demand: any, tasks: any[], actorId: string) {
  return (
    demand.owner_user_id === actorId ||
    tasks.some((t) => t.assignee_user_id === actorId || t.assigned_by_id === actorId)
  );
}

/** Progress of a list of tasks (cancelled ones do not count). */
export function progress(tasks: any[], today: string) {
  const live = tasks.filter((t) => t.status !== 'cancelled');
  const done = live.filter((t) => t.status === 'completed').length;
  return {
    total: live.length,
    done,
    percent: live.length ? Math.round((done / live.length) * 100) : 0,
    review: live.filter((t) => t.status === 'review').length,
    blocked: live.filter((t) => t.status === 'blocked').length,
    overdue: live.filter((t) => OPEN.has(t.status) && t.due_date && t.due_date < today).length,
  };
}

/**
 * Validates a status action and returns the patch and the event to record.
 * Assignee: start, block, unblock, submit. Whoever assigned (or the demand owner): approve,
 * return, unblock, cancel. Submitting requires a delivery note or a file and no open subtasks.
 */
export function planTaskAction({ task, demand, actorId, action, note, file, subtasks, now }: any) {
  const isAssignee = task.assignee_user_id === actorId;
  const isAssigner = task.assigned_by_id === actorId || demand.owner_user_id === actorId;
  const status = task.status;
  const n = text(note);
  if (demand.status !== 'active') throw new Error('A demanda está encerrada.');
  if (FINISHED.has(status)) throw new Error('Tarefa já finalizada.');
  const openSubtasks = (subtasks || []).filter((s: any) => OPEN.has(s.status)).length;
  const ev = (event_type: string, to: string, extra = {}) => ({
    event_type,
    from_status: status,
    to_status: to,
    note: n,
    ...extra,
  });

  if (action === 'start') {
    if (!isAssignee) throw new Error('Só o responsável inicia a tarefa.');
    if (status !== 'todo') throw new Error('A tarefa não está aguardando início.');
    return {
      patch: { status: 'in_progress', started_at: now },
      event: ev('started', 'in_progress'),
    };
  }
  if (action === 'block') {
    if (!isAssignee) throw new Error('Só o responsável registra bloqueio.');
    if (!['todo', 'in_progress'].includes(status))
      throw new Error('Esta tarefa não pode ser bloqueada agora.');
    if (n.length < 5) throw new Error('Informe o motivo do bloqueio.');
    return { patch: { status: 'blocked', blocked_reason: n }, event: ev('blocked', 'blocked') };
  }
  if (action === 'unblock') {
    if (!isAssignee && !isAssigner) throw new Error('Sem permissão para desbloquear.');
    if (status !== 'blocked') throw new Error('A tarefa não está bloqueada.');
    return {
      patch: { status: 'in_progress', blocked_reason: '' },
      event: ev('unblocked', 'in_progress'),
    };
  }
  if (action === 'submit') {
    if (!isAssignee) throw new Error('Só o responsável envia a entrega.');
    if (!['todo', 'in_progress'].includes(status))
      throw new Error('A tarefa não está em andamento.');
    if (openSubtasks)
      throw new Error(`Conclua as ${openSubtasks} subtarefa(s) abertas antes de entregar.`);
    if (n.length < 5 && !file?.file_uri)
      throw new Error('Descreva a entrega ou anexe o documento.');
    const files = file?.file_uri
      ? { file_uri: file.file_uri, file_name: text(file.file_name) }
      : {};
    // Work assigned to oneself needs no review.
    if (task.assigned_by_id === task.assignee_user_id)
      return {
        patch: {
          status: 'completed',
          delivery_note: n,
          submitted_at: now,
          completed_at: now,
          completed_by_id: actorId,
          ...files,
        },
        event: ev('completed', 'completed', { file_name: files.file_name || '' }),
      };
    return {
      patch: { status: 'review', delivery_note: n, submitted_at: now, ...files },
      event: ev('submitted', 'review', { file_name: files.file_name || '' }),
    };
  }
  if (action === 'approve') {
    if (!isAssigner) throw new Error('Só quem atribuiu a tarefa aprova a entrega.');
    if (status !== 'review') throw new Error('A tarefa não está em revisão.');
    return {
      patch: { status: 'completed', completed_at: now, completed_by_id: actorId },
      event: ev('approved', 'completed'),
    };
  }
  if (action === 'return') {
    if (!isAssigner) throw new Error('Só quem atribuiu a tarefa devolve a entrega.');
    if (status !== 'review') throw new Error('A tarefa não está em revisão.');
    if (n.length < 5) throw new Error('Informe o que precisa ser ajustado.');
    return { patch: { status: 'in_progress' }, event: ev('returned', 'in_progress') };
  }
  if (action === 'cancel') {
    if (!isAssigner) throw new Error('Só quem atribuiu a tarefa pode cancelá-la.');
    if (n.length < 5) throw new Error('Informe o motivo do cancelamento.');
    if (openSubtasks) throw new Error('Cancele ou conclua as subtarefas antes.');
    return {
      patch: { status: 'cancelled', completed_at: now, completed_by_id: actorId },
      event: ev('cancelled', 'cancelled'),
    };
  }
  throw new Error('Ação de tarefa desconhecida.');
}

export function validateNewTask({
  demand,
  parent,
  actorId,
  scope,
  actor,
  assignee,
  payload,
  today,
}: any) {
  if (demand.status !== 'active') throw new Error('A demanda está encerrada.');
  const title = text(payload.title);
  if (title.length < 3) throw new Error('Informe o título da tarefa.');
  if (parent) {
    if (parent.demand_id !== demand.id) throw new Error('Tarefa-mãe de outra demanda.');
    if (FINISHED.has(parent.status)) throw new Error('A tarefa-mãe já foi finalizada.');
    if (parent.assignee_user_id !== actorId && demand.owner_user_id !== actorId)
      throw new Error('Só o responsável pela tarefa pode desdobrá-la em subtarefas.');
  } else if (demand.owner_user_id !== actorId) {
    throw new Error('Só o dono da demanda cria tarefas de primeiro nível.');
  }
  if (!canAssign(scope, actor, assignee))
    throw new Error(
      scope.head
        ? 'Você só pode atribuir tarefas a pessoas do seu setor e dos setores subordinados.'
        : 'Você pode desdobrar a tarefa apenas para si mesmo; peça à sua chefia para envolver outras pessoas.',
    );
  const due = text(payload.due_date);
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Prazo inválido.');
  if (due && due < today) throw new Error('O prazo não pode estar no passado.');
  const limit = parent?.due_date || demand.due_date;
  if (due && limit && due > limit)
    throw new Error(
      `O prazo não pode passar de ${limit.split('-').reverse().join('/')} (prazo ${parent ? 'da tarefa-mãe' : 'da demanda'}).`,
    );
  return { title, description: text(payload.description), due_date: due || limit || '' };
}
