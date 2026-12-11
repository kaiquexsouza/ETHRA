import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import {
  FINISHED,
  actorScope,
  canAssign,
  involved,
  planTaskAction,
  progress,
  validateNewTask,
  visibleTasks,
} from './taskRules.ts';

const nowIso = () => new Date().toISOString();
function stableJson(value: any) {
  const seen = new WeakSet();
  const n = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(n);
    return Object.keys(v)
      .sort()
      .reduce((a: any, k) => {
        if (v[k] !== undefined) a[k] = n(v[k]);
        return a;
      }, {});
  };
  return JSON.stringify(n(value));
}
async function sha256(value: any) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' })
  )[0];
  return profile?.permissions || [];
}
const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);
async function resolveOrgId(db: any, user: any, requested = '') {
  if (user.role !== 'admin') return user.organization_id || '';
  for (const candidate of [requested, user.organization_id]) {
    const normalized = String(candidate || '').trim();
    if (!/^[a-f0-9]{24}$/i.test(normalized)) continue;
    const match = (await db.Organization.filter({ id: normalized, status: 'active' }))[0];
    if (match) return match.id;
  }
  const active = await db.Organization.filter({ status: 'active' });
  return active[0]?.id || '';
}

// Privacy records are organization-wide, but ActionSignature/AuditLedgerEvent require a unit.
// Same rule as secureAudit: sign with a unit the actor is linked to and say so in the snapshot.
async function signingUnit(db: any, user: any, organizationId: string) {
  const units = await db.Unit.filter(
    { organization_id: organizationId, status: 'active' },
    'code',
    50,
  );
  const unitIds = new Set(units.map((row: any) => row.id));
  if (user.role === 'admin') return units[0]?.id || '';
  const links = await db.UserUnit.filter(
    { user_id: user.id, organization_id: organizationId, status: 'active' },
    'id',
    50,
  );
  return links.map((row: any) => row.unit_id).find((id: string) => unitIds.has(id)) || '';
}

async function appendAudit(
  db: any,
  user: any,
  organizationId: string,
  unitId: string,
  entityId: string,
  actionType: string,
  actionLabel: string,
  snapshot: any,
  commandId: string,
) {
  const unitScope = unitId ? 'unit' : 'organization';
  if (!unitId) unitId = await signingUnit(db, user, organizationId);
  if (!unitId)
    throw new Error(
      'Nenhuma unidade ativa vinculada ao usuário nesta organização para registrar a auditoria.',
    );
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const signatureSnapshot = {
    entity_type: 'work_task',
    entity_id: entityId,
    action_type: actionType,
    action_label: actionLabel,
    signed_at: signedAt,
    actor,
    unit_scope: unitScope,
    data: snapshot,
  };
  const payloadHash = await sha256(signatureSnapshot);
  const signature = await db.ActionSignature.create({
    organization_id: organizationId,
    unit_id: unitId || '',
    entity_type: 'work_task',
    entity_id: entityId,
    process_id: '',
    movement_id: '',
    action_type: actionType,
    action_label: actionLabel,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    assurance_level: 'session',
    signature_standard: '',
    certificate_subject: '',
    certificate_issuer: '',
    certificate_serial: '',
    certificate_chain_status: 'not_checked',
    revocation_status: 'not_checked',
    timestamp_status: 'not_checked',
    validation_status: 'not_applicable',
    external_signature_reference: '',
    paperless_eligible: false,
    statement: `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: signatureSnapshot,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: organizationId,
    unit_id: unitId || '',
    event_type: actionType,
    entity_type: 'work_task',
    entity_id: entityId,
    process_id: '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: actionLabel,
    snapshot: signatureSnapshot,
  };
  await appendLedgerEvent(db, ledgerPayload);
  return signature;
}

async function beginCommand(
  db: any,
  user: any,
  organizationId: string,
  commandId: string,
  commandType: string,
) {
  const existing =
    (await db.CommandExecution.filter({ command_id: commandId }, '-created_at', 1))[0] || null;
  if (existing?.status === 'completed')
    return {
      execution: existing,
      done: true,
      result: existing.result || { ok: true, idempotent: true },
    };
  if (existing?.status === 'processing') throw new Error('Esta operação já está em processamento.');
  if (existing) {
    await db.CommandExecution.update(existing.id, { status: 'processing', error_message: '' });
    return { execution: existing, done: false };
  }
  const created = await db.CommandExecution.create({
    organization_id: organizationId,
    command_id: commandId,
    command_type: commandType,
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    entity_type: 'work_task',
    entity_id: '',
    status: 'processing',
    created_at: nowIso(),
    result: {},
  });
  return { execution: created, done: false };
}
async function finishCommand(db: any, execution: any, result: any) {
  await db.CommandExecution.update(execution.id, {
    status: 'completed',
    result,
    completed_at: nowIso(),
  });
  return result;
}
async function failCommand(db: any, execution: any, error: any) {
  if (execution?.id)
    await db.CommandExecution.update(execution.id, {
      status: 'failed',
      error_message: error?.message || 'Falha na operação de tarefas.',
      completed_at: nowIso(),
    }).catch(() => {});
}

// Demands and tasks: a coordinator (or the superintendence) opens a demand, splits it into
// tasks for other areas, and each assignee may split their task again for their own team.
const text = (value: any) => String(value ?? '').trim();
const today = () => nowIso().slice(0, 10);
const PRIORITY = ['low', 'normal', 'high', 'urgent'];
const KIND = ['public_call', 'project', 'routine', 'audit', 'other'];
const ACTION_LABEL: Record<string, string> = {
  started: 'Tarefa iniciada',
  blocked: 'Tarefa bloqueada',
  unblocked: 'Tarefa desbloqueada',
  submitted: 'Entrega enviada para revisão',
  completed: 'Tarefa concluída',
  approved: 'Entrega aprovada',
  returned: 'Entrega devolvida para ajuste',
  cancelled: 'Tarefa cancelada',
};
const person = (u: any) => ({
  id: u.id,
  name: u.full_name || u.email,
  department_id: u.department_id || '',
  job_title: u.job_title || '',
});

async function context(db: any, user: any, orgId: string, perms: string[]) {
  const [departments, positions, users] = await Promise.all([
    db.Department.filter({ organization_id: orgId }),
    user.position_id
      ? db.OrganizationalPosition.filter({ id: user.position_id })
      : Promise.resolve([]),
    db.User.filter({ organization_id: orgId, status: 'active' }),
  ]);
  const scope = actorScope({ user, perms, position: positions[0], departments });
  const deptName = new Map(departments.map((d: any) => [d.id, d.name]));
  const assignable = users
    .filter((u: any) => canAssign(scope, user, u))
    .map((u: any) => ({ ...person(u), department: deptName.get(u.department_id) || '' }))
    .sort((a: any, b: any) => a.name.localeCompare(b.name));
  return { scope, departments, deptName, users, assignable };
}
async function logEvent(
  db: any,
  user: any,
  orgId: string,
  demandId: string,
  taskId: string,
  ev: any,
) {
  await db.WorkTaskEvent.create({
    organization_id: orgId,
    demand_id: demandId,
    task_id: taskId || '',
    event_type: ev.event_type,
    from_status: ev.from_status || '',
    to_status: ev.to_status || '',
    note: ev.note || '',
    file_name: ev.file_name || '',
    actor_id: user.id,
    actor_name: user.full_name || user.email,
    occurred_at: nowIso(),
  });
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let execution: any = null;
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const action = String(body?.action || '');
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    const orgId = await resolveOrgId(db, user, String(body.organizationId || ''));
    if (!orgId)
      return Response.json(
        { error: 'Organização não configurada para a sessão.' },
        { status: 400 },
      );
    const p = body.payload || {};
    const ctx = await context(db, user, orgId, perms);
    const orgViewer = user.role === 'admin' || perms.includes('*');

    if (action === 'overview') {
      const [demands, tasks] = await Promise.all([
        db.WorkDemand.filter({ organization_id: orgId }, '-created_at', 200),
        db.WorkTask.filter({ organization_id: orgId }, 'sequence', 2000),
      ]);
      const byDemand = new Map<string, any[]>();
      for (const t of tasks) {
        if (!byDemand.has(t.demand_id)) byDemand.set(t.demand_id, []);
        byDemand.get(t.demand_id)!.push(t);
      }
      const visible = demands.filter(
        (d: any) => orgViewer || involved(d, byDemand.get(d.id) || [], user.id),
      );
      const titles = new Map(demands.map((d: any) => [d.id, d]));
      const mine = tasks
        .filter((t: any) => t.assignee_user_id === user.id && !FINISHED.has(t.status))
        .map((t: any) => ({
          ...t,
          demand_code: titles.get(t.demand_id)?.code || '',
          demand_title: titles.get(t.demand_id)?.title || '',
        }));
      const toReview = tasks
        .filter(
          (t: any) =>
            t.status === 'review' &&
            (t.assigned_by_id === user.id || titles.get(t.demand_id)?.owner_user_id === user.id) &&
            t.assignee_user_id !== user.id,
        )
        .map((t: any) => ({
          ...t,
          demand_code: titles.get(t.demand_id)?.code || '',
          demand_title: titles.get(t.demand_id)?.title || '',
        }));
      return Response.json({
        me: { ...person(user), can_create: ctx.scope.head, org_wide: ctx.scope.orgWide },
        demands: visible.map((d: any) => ({
          ...d,
          progress: progress(
            (byDemand.get(d.id) || []).filter((t: any) => !t.parent_task_id),
            today(),
          ),
          mine: (byDemand.get(d.id) || []).filter(
            (t: any) => t.assignee_user_id === user.id && !FINISHED.has(t.status),
          ).length,
        })),
        my_tasks: mine,
        to_review: toReview,
        assignable: ctx.assignable,
      });
    }

    if (action === 'demand') {
      const demand = (await db.WorkDemand.filter({ organization_id: orgId, id: text(p.id) }))[0];
      if (!demand) return Response.json({ error: 'Demanda não localizada.' }, { status: 404 });
      const all = await db.WorkTask.filter({ demand_id: demand.id }, 'sequence', 2000);
      if (!orgViewer && !involved(demand, all, user.id))
        return Response.json({ error: 'Você não participa desta demanda.' }, { status: 403 });
      const tasks = visibleTasks(demand, all, user.id, orgViewer);
      const ids = new Set(tasks.map((t: any) => t.id));
      const events = (
        await db.WorkTaskEvent.filter({ demand_id: demand.id }, '-occurred_at', 500)
      ).filter((e: any) => !e.task_id || ids.has(e.task_id));
      const withProgress = tasks.map((t: any) => ({
        ...t,
        assignee_department: ctx.deptName.get(t.assignee_department_id) || '',
        subtasks: progress(
          all.filter((s: any) => s.parent_task_id === t.id),
          today(),
        ),
      }));
      return Response.json({
        demand: { ...demand, owner_department: ctx.deptName.get(demand.owner_department_id) || '' },
        tasks: withProgress,
        events,
        progress: progress(
          all.filter((t: any) => !t.parent_task_id),
          today(),
        ),
        assignable: ctx.assignable,
        me: { ...person(user), can_create: ctx.scope.head, org_wide: ctx.scope.orgWide },
      });
    }

    const commandId = text(body.commandId);
    if (!commandId)
      return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });
    const start = await beginCommand(db, user, orgId, commandId, `work_tasks_${action}`);
    execution = start.execution;
    if (start.done) return Response.json(start.result);

    if (action === 'create_demand') {
      if (!ctx.scope.head)
        return Response.json(
          { error: 'Abrir demandas é atribuição de chefias e da superintendência.' },
          { status: 403 },
        );
      const title = text(p.title);
      if (title.length < 3) throw new Error('Informe o título da demanda.');
      const due = text(p.due_date);
      if (due && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < today()))
        throw new Error('Prazo da demanda inválido.');
      const count = (await db.WorkDemand.filter({ organization_id: orgId }, 'id', 5000)).length;
      const demand = await db.WorkDemand.create({
        organization_id: orgId,
        unit_id: text(p.unit_id),
        code: `DEM-${today().slice(0, 4)}-${String(count + 1).padStart(4, '0')}`,
        title,
        description: text(p.description),
        kind: KIND.includes(p.kind) ? p.kind : 'project',
        scope: ctx.scope.orgWide ? 'organization' : 'department',
        due_date: due || undefined,
        priority: PRIORITY.includes(p.priority) ? p.priority : 'normal',
        status: 'active',
        owner_user_id: user.id,
        owner_name: user.full_name || user.email,
        owner_department_id: user.department_id || '',
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      await logEvent(db, user, orgId, demand.id, '', {
        event_type: 'demand_created',
        to_status: 'active',
        note: title,
      });
      await appendAudit(
        db,
        user,
        orgId,
        demand.unit_id || '',
        demand.id,
        'work_demand_created',
        'Demanda aberta',
        { code: demand.code, title, due_date: demand.due_date || '', scope: demand.scope },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, demand }));
    }

    if (action === 'create_task') {
      const demand = (
        await db.WorkDemand.filter({ organization_id: orgId, id: text(p.demand_id) })
      )[0];
      if (!demand) throw new Error('Demanda não localizada.');
      const parent = p.parent_task_id
        ? (await db.WorkTask.filter({ demand_id: demand.id, id: text(p.parent_task_id) }))[0]
        : null;
      if (p.parent_task_id && !parent) throw new Error('Tarefa-mãe não localizada.');
      const assignee = ctx.users.find((u: any) => u.id === text(p.assignee_user_id));
      if (!assignee) throw new Error('Responsável não localizado ou inativo.');
      const fields = validateNewTask({
        demand,
        parent,
        actorId: user.id,
        scope: ctx.scope,
        actor: user,
        assignee,
        payload: p,
        today: today(),
      });
      const siblings = await db.WorkTask.filter({ demand_id: demand.id }, 'id', 2000);
      const task = await db.WorkTask.create({
        organization_id: orgId,
        demand_id: demand.id,
        parent_task_id: parent?.id || '',
        sequence: siblings.length + 1,
        ...fields,
        due_date: fields.due_date || undefined,
        assignee_user_id: assignee.id,
        assignee_name: assignee.full_name || assignee.email,
        assignee_department_id: assignee.department_id || '',
        assigned_by_id: user.id,
        assigned_by_name: user.full_name || user.email,
        priority: PRIORITY.includes(p.priority) ? p.priority : 'normal',
        status: 'todo',
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      await logEvent(db, user, orgId, demand.id, task.id, {
        event_type: 'created',
        to_status: 'todo',
        note: `Atribuída a ${task.assignee_name}`,
      });
      await appendAudit(
        db,
        user,
        orgId,
        demand.unit_id || '',
        task.id,
        'work_task_assigned',
        'Tarefa atribuída',
        {
          demand: demand.code,
          title: task.title,
          assignee: task.assignee_name,
          due_date: task.due_date || '',
          parent_task_id: task.parent_task_id,
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, task }));
    }

    if (action === 'task_action') {
      const task = (await db.WorkTask.filter({ organization_id: orgId, id: text(p.id) }))[0];
      if (!task) throw new Error('Tarefa não localizada.');
      const demand = (await db.WorkDemand.filter({ id: task.demand_id }))[0];
      const subtasks = await db.WorkTask.filter({ parent_task_id: task.id }, 'id', 500);
      const plan = planTaskAction({
        task,
        demand,
        actorId: user.id,
        action: text(p.action),
        note: p.note,
        file: p.file_uri ? { file_uri: text(p.file_uri), file_name: text(p.file_name) } : null,
        subtasks,
        now: nowIso(),
      });
      await db.WorkTask.update(task.id, { ...plan.patch, updated_at: nowIso() });
      await logEvent(db, user, orgId, demand.id, task.id, plan.event);
      await appendAudit(
        db,
        user,
        orgId,
        demand.unit_id || '',
        task.id,
        `work_task_${plan.event.event_type}`,
        ACTION_LABEL[plan.event.event_type] || 'Tarefa atualizada',
        {
          demand: demand.code,
          title: task.title,
          from_status: plan.event.from_status,
          to_status: plan.event.to_status,
          note: plan.event.note,
          file_name: plan.event.file_name || '',
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, { ok: true, status: plan.patch.status }),
      );
    }

    if (action === 'comment') {
      const task = (await db.WorkTask.filter({ organization_id: orgId, id: text(p.task_id) }))[0];
      if (!task) throw new Error('Tarefa não localizada.');
      const demand = (await db.WorkDemand.filter({ id: task.demand_id }))[0];
      const all = await db.WorkTask.filter({ demand_id: demand.id }, 'sequence', 2000);
      if (!orgViewer && !visibleTasks(demand, all, user.id).some((t: any) => t.id === task.id))
        return Response.json({ error: 'Você não participa desta tarefa.' }, { status: 403 });
      const note = text(p.note);
      if (note.length < 2) throw new Error('Escreva o comentário.');
      await logEvent(db, user, orgId, demand.id, task.id, { event_type: 'comment', note });
      return Response.json(await finishCommand(db, execution, { ok: true }));
    }

    if (action === 'close_demand') {
      const demand = (await db.WorkDemand.filter({ organization_id: orgId, id: text(p.id) }))[0];
      if (!demand) throw new Error('Demanda não localizada.');
      if (demand.owner_user_id !== user.id && !orgViewer)
        throw new Error('Só o dono encerra a demanda.');
      if (demand.status !== 'active') throw new Error('A demanda já foi encerrada.');
      const open = (await db.WorkTask.filter({ demand_id: demand.id }, 'id', 2000)).filter(
        (t: any) => !FINISHED.has(t.status),
      );
      if (open.length) throw new Error(`Ainda há ${open.length} tarefa(s) em aberto.`);
      await db.WorkDemand.update(demand.id, {
        status: 'completed',
        closed_at: nowIso(),
        closed_by_id: user.id,
        closing_note: text(p.note),
        updated_at: nowIso(),
      });
      await logEvent(db, user, orgId, demand.id, '', {
        event_type: 'demand_closed',
        from_status: 'active',
        to_status: 'completed',
        note: text(p.note),
      });
      await appendAudit(
        db,
        user,
        orgId,
        demand.unit_id || '',
        demand.id,
        'work_demand_closed',
        'Demanda concluída',
        { code: demand.code, title: demand.title, note: text(p.note) },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true }));
    }

    throw new Error('Ação de tarefas não suportada.');
  } catch (error) {
    console.error('workTasksGateway', error);
    try {
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      { error: error?.message || 'Falha no gateway de tarefas.' },
      { status: 500 },
    );
  }
});
