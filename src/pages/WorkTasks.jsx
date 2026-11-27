import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleDot,
  ClipboardList,
  Columns3,
  CornerDownRight,
  FileText,
  Inbox,
  ListTree,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Undo2,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { appPrompt } from '@/components/common/AppDialog';
import { openPrivateFile, uploadPrivateDocument } from '@/lib/privateFiles';
import {
  BOARD_COLUMNS,
  EVENT_LABEL,
  KIND,
  PRIORITY,
  TASK_STATUS,
  closeDemand,
  commentTask,
  createDemand,
  createTask,
  loadDemand,
  loadTasksOverview,
  runTaskAction,
} from '@/modules/processes/services/workTasksService';

const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const area = 'min-h-[84px] w-full rounded-md border bg-background px-3 py-2 text-sm';
const todayIso = () => new Date().toISOString().slice(0, 10);
const dateBr = (v) => (v ? v.split('-').reverse().join('/') : '—');
const when = (v) =>
  v
    ? new Date(v).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
const OPEN = new Set(['todo', 'in_progress', 'blocked', 'review']);
const overdue = (t) => OPEN.has(t.status) && t.due_date && t.due_date < todayIso();
const initials = (name = '') =>
  name
    .replace(/^\[DEMO\]\s*/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

function useEscape(onClose) {
  useEffect(() => {
    const handler = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);
}

function Modal({ open, onClose, children }) {
  useEscape(onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border bg-background p-6 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function Drawer({ onClose, children }) {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 bg-black/30" onMouseDown={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        className="absolute inset-y-0 right-0 w-full overflow-y-auto border-l bg-background p-6 shadow-2xl sm:max-w-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="h-5 w-5" />
        </button>
        {children}
      </aside>
    </div>
  );
}

function StatusPill({ status }) {
  const s = TASK_STATUS[status] || TASK_STATUS.todo;
  return (
    <span
      className={`inline-flex min-w-[112px] justify-center whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold ${s.tone}`}
    >
      {s.label}
    </span>
  );
}

function Avatar({ name }) {
  return (
    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
      {initials(name) || '?'}
    </span>
  );
}

function ProgressBar({ progress, big = false }) {
  const p = progress || { percent: 0, done: 0, total: 0 };
  return (
    <div className="min-w-0">
      <div className={`overflow-hidden rounded-full bg-muted ${big ? 'h-3' : 'h-2'}`}>
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${p.percent}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {p.done}/{p.total} concluídas · {p.percent}%
      </p>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, tone = 'text-primary' }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <Icon className={`h-5 w-5 shrink-0 ${tone}`} />
      <div className="min-w-0">
        <p className="text-2xl font-semibold leading-none">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function TaskRow({ task, onOpen, review = false }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(task)}
      className="flex w-full items-center gap-3 rounded-lg border bg-card px-4 py-3 text-left hover:border-primary/40 hover:bg-muted/30"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{task.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {task.demand_code} · {task.demand_title} ·{' '}
          {review ? `entregue por ${task.assignee_name}` : `de ${task.assigned_by_name}`}
        </p>
      </div>
      <span
        className={`text-xs ${overdue(task) ? 'font-semibold text-rose-600' : 'text-muted-foreground'}`}
      >
        {dateBr(task.due_date)}
      </span>
      <StatusPill status={task.status} />
    </button>
  );
}

export default function WorkTasks() {
  const { user } = useAuth();
  const orgId = user?.organization_id || '';
  const [params, setParams] = useSearchParams();
  const demandId = params.get('demanda') || '';
  const [tab, setTab] = useState('demands');
  const [view, setView] = useState('table');
  const [overview, setOverview] = useState(null);
  const [detail, setDetail] = useState(null);
  const [openTaskId, setOpenTaskId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [demandForm, setDemandForm] = useState(null);
  const [taskForm, setTaskForm] = useState(null);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const ov = await loadTasksOverview(orgId);
      setOverview(ov);
      if (demandId) setDetail(await loadDemand(demandId, orgId));
      else setDetail(null);
    } catch (e) {
      setError(e.message || 'Não foi possível carregar as demandas.');
    }
  }, [orgId, demandId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (fn, okMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      if (okMessage) setNotice(okMessage);
      await refresh();
      return true;
    } catch (e) {
      setError(e.message || 'Operação não concluída.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openDemand = (id) => {
    setOpenTaskId('');
    setParams(id ? { demanda: id } : {});
  };
  const openTask = async (task) => {
    if (task.demand_id !== demandId) openDemand(task.demand_id);
    setOpenTaskId(task.id);
  };

  const me = overview?.me || {};
  const demands = overview?.demands || [];
  const tasks = detail?.tasks || [];
  const openTaskRow = tasks.find((t) => t.id === openTaskId) || null;
  const lateCount = demands.reduce((n, d) => n + (d.progress?.overdue || 0), 0);

  // Top-level tasks with their subtasks right below them (Monday-style group rows).
  const tree = useMemo(() => {
    const ids = new Set(tasks.map((t) => t.id));
    /** @type {Map<string, any[]>} */
    const children = new Map();
    for (const t of tasks) {
      const parent = ids.has(t.parent_task_id) ? t.parent_task_id : '';
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(t);
    }
    /** @type {{ task: any, depth: number }[]} */
    const out = [];
    const walk = (parent, depth) => {
      for (const t of children.get(parent) || []) {
        out.push({ task: t, depth });
        walk(t.id, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }, [tasks]);

  const submitDemand = async (e) => {
    e.preventDefault();
    /** @type {any} */
    let created = null;
    const ok = await run(async () => {
      created = (await createDemand(demandForm, orgId)).demand;
    }, 'Demanda aberta. Agora distribua as tarefas.');
    if (ok) {
      setDemandForm(null);
      if (created) openDemand(created.id);
    }
  };
  const submitTask = async (e) => {
    e.preventDefault();
    const ok = await run(
      () => createTask({ ...taskForm, demand_id: detail.demand.id }, orgId),
      'Tarefa atribuída e assinada.',
    );
    if (ok) setTaskForm(null);
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Processos · gestão de demandas"
        title="Demandas e tarefas"
        description="A chefia abre a demanda, distribui tarefas aos setores e acompanha cada entrega até a conclusão. Cada coordenação pode desdobrar a sua parte para a própria equipe."
        action={
          <>
            <Button variant="outline" onClick={refresh} disabled={busy}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Atualizar
            </Button>
            {me.can_create && (
              <Button
                onClick={() =>
                  setDemandForm({
                    title: '',
                    kind: 'project',
                    priority: 'normal',
                    due_date: '',
                    description: '',
                  })
                }
              >
                <Plus className="mr-2 h-4 w-4" />
                Nova demanda
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {!detail && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              icon={ClipboardList}
              label="Demandas ativas"
              value={demands.filter((d) => d.status === 'active').length}
            />
            <Kpi
              icon={CircleDot}
              label="Minhas tarefas abertas"
              value={overview?.my_tasks?.length ?? 0}
              tone="text-amber-600"
            />
            <Kpi
              icon={ShieldCheck}
              label="Entregas para eu revisar"
              value={overview?.to_review?.length ?? 0}
              tone="text-violet-600"
            />
            <Kpi
              icon={AlertTriangle}
              label="Tarefas atrasadas"
              value={lateCount}
              tone="text-rose-600"
            />
          </div>

          <div className="mb-4 flex flex-wrap gap-1 rounded-lg border bg-muted/30 p-1 text-sm">
            {[
              ['demands', 'Demandas', demands.length],
              ['mine', 'Minhas tarefas', overview?.my_tasks?.length ?? 0],
              ['review', 'Para revisar', overview?.to_review?.length ?? 0],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-md px-3 py-1.5 font-medium ${tab === key ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
              >
                {label} <span className="ml-1 text-xs text-muted-foreground">{count}</span>
              </button>
            ))}
          </div>

          {tab === 'demands' && (
            <div className="grid gap-3">
              {!demands.length && (
                <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
                  Nenhuma demanda envolvendo você.
                  {me.can_create && ' Use “Nova demanda” para começar.'}
                </div>
              )}
              {demands.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => openDemand(d.id)}
                  className="grid gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary/40 md:grid-cols-[1fr_260px] md:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">{d.code}</span>
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
                        {KIND[d.kind] || 'Demanda'}
                      </span>
                      {d.status !== 'active' && (
                        <span className="rounded bg-emerald-100 dark:bg-emerald-500/15 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                          Concluída
                        </span>
                      )}
                      {d.mine > 0 && (
                        <span className="rounded bg-amber-100 dark:bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-800 dark:text-amber-300">
                          {d.mine} comigo
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate font-heading text-base font-semibold">{d.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {d.owner_name} · prazo {dateBr(d.due_date)}
                      {d.progress?.review ? ` · ${d.progress.review} em revisão` : ''}
                      {d.progress?.blocked ? ` · ${d.progress.blocked} bloqueada(s)` : ''}
                      {d.progress?.overdue ? ` · ${d.progress.overdue} atrasada(s)` : ''}
                    </p>
                  </div>
                  <ProgressBar progress={d.progress} />
                </button>
              ))}
            </div>
          )}
          {tab === 'mine' && (
            <div className="grid gap-2">
              {!overview?.my_tasks?.length && (
                <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Nenhuma tarefa aberta com você.
                </p>
              )}
              {overview?.my_tasks?.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={openTask} />
              ))}
            </div>
          )}
          {tab === 'review' && (
            <div className="grid gap-2">
              {!overview?.to_review?.length && (
                <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Nenhuma entrega aguardando sua revisão.
                </p>
              )}
              {overview?.to_review?.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={openTask} review />
              ))}
            </div>
          )}
        </>
      )}

      {detail && (
        <DemandBoard
          detail={detail}
          me={me}
          tree={tree}
          view={view}
          setView={setView}
          busy={busy}
          onBack={() => openDemand('')}
          onOpenTask={(t) => setOpenTaskId(t.id)}
          onNewTask={() =>
            setTaskForm({
              title: '',
              assignee_user_id: '',
              due_date: '',
              priority: 'normal',
              description: '',
            })
          }
          onClose={async () => {
            const note = await appPrompt('Registro de encerramento (opcional):', '', {
              title: 'Concluir demanda',
            });
            if (note === null) return;
            await run(() => closeDemand(detail.demand.id, note, orgId), 'Demanda concluída.');
          }}
        />
      )}

      <TaskDrawer
        task={openTaskRow}
        detail={detail}
        me={me}
        busy={busy}
        orgId={orgId}
        run={run}
        onClose={() => setOpenTaskId('')}
        onOpenTask={(t) => setOpenTaskId(t.id)}
        onDelegate={(t) =>
          setTaskForm({
            title: '',
            assignee_user_id: '',
            due_date: '',
            priority: t.priority || 'normal',
            description: '',
            parent_task_id: t.id,
            parent_title: t.title,
            max_date: t.due_date,
          })
        }
      />

      <Modal open={Boolean(demandForm)} onClose={() => setDemandForm(null)}>
        <div className="mb-4">
          <h2 className="font-heading text-lg font-semibold">Nova demanda</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {me.org_wide
              ? 'Você pode distribuir tarefas para qualquer setor da organização.'
              : 'Você pode distribuir tarefas para o seu setor e os setores subordinados.'}
          </p>
        </div>
        {demandForm && (
          <form id="demand-form" onSubmit={submitDemand} className="grid gap-3">
            <input
              required
              minLength={3}
              className={field}
              placeholder="Título (ex.: Chamamento público — Hospital Regional)"
              value={demandForm.title}
              onChange={(e) => setDemandForm({ ...demandForm, title: e.target.value })}
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                className={field}
                value={demandForm.kind}
                onChange={(e) => setDemandForm({ ...demandForm, kind: e.target.value })}
              >
                {Object.entries(KIND).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className={field}
                value={demandForm.priority}
                onChange={(e) => setDemandForm({ ...demandForm, priority: e.target.value })}
              >
                {Object.entries(PRIORITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="date"
                min={todayIso()}
                className={field}
                aria-label="Prazo final"
                value={demandForm.due_date}
                onChange={(e) => setDemandForm({ ...demandForm, due_date: e.target.value })}
              />
            </div>
            <textarea
              className={area}
              placeholder="Objetivo e contexto da demanda"
              value={demandForm.description}
              onChange={(e) => setDemandForm({ ...demandForm, description: e.target.value })}
            />
          </form>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDemandForm(null)}>
            Cancelar
          </Button>
          <Button type="submit" form="demand-form" disabled={busy}>
            Abrir demanda
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(taskForm)} onClose={() => setTaskForm(null)}>
        <div className="mb-4">
          <h2 className="font-heading text-lg font-semibold">
            {taskForm?.parent_task_id ? 'Delegar subtarefa' : 'Nova tarefa'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {taskForm?.parent_title
              ? `Parte de: ${taskForm.parent_title}`
              : 'Atribua uma entrega a um responsável. A tarefa aparece em “Minhas tarefas” do responsável.'}
          </p>
        </div>
        {taskForm && (
          <form id="task-form" onSubmit={submitTask} className="grid gap-3">
            <input
              required
              minLength={3}
              className={field}
              placeholder="O que precisa ser entregue"
              value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
            />
            <select
              required
              className={field}
              value={taskForm.assignee_user_id}
              onChange={(e) => setTaskForm({ ...taskForm, assignee_user_id: e.target.value })}
            >
              <option value="">Responsável</option>
              {(detail?.assignable || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.department ? ` — ${p.department}` : ''}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                className={field}
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
              >
                {Object.entries(PRIORITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    Prioridade {v.toLowerCase()}
                  </option>
                ))}
              </select>
              <input
                type="date"
                min={todayIso()}
                max={taskForm.max_date || detail?.demand?.due_date || undefined}
                className={field}
                aria-label="Prazo"
                value={taskForm.due_date}
                onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
              />
            </div>
            <textarea
              className={area}
              placeholder="Orientações para o responsável"
              value={taskForm.description}
              onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
            />
          </form>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setTaskForm(null)}>
            Cancelar
          </Button>
          <Button type="submit" form="task-form" disabled={busy}>
            Atribuir
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function DemandBoard({
  detail,
  me,
  tree,
  view,
  setView,
  busy,
  onBack,
  onOpenTask,
  onNewTask,
  onClose,
}) {
  const { demand, progress, events } = detail;
  const isOwner = demand.owner_user_id === me.id;
  const active = demand.status === 'active';
  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Todas as demandas
      </button>
      <div className="mb-4 grid gap-4 rounded-xl border bg-card p-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{demand.code}</span>
            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
              {KIND[demand.kind]}
            </span>
            <span>Prioridade {PRIORITY[demand.priority]?.toLowerCase()}</span>
            {!active && (
              <span className="rounded bg-emerald-100 dark:bg-emerald-500/15 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                Concluída
              </span>
            )}
          </div>
          <h2 className="mt-1 font-heading text-xl font-semibold">{demand.title}</h2>
          {demand.description && (
            <p className="mt-1 text-sm text-muted-foreground">{demand.description}</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Responsável: <b>{demand.owner_name}</b>
            {demand.owner_department ? ` (${demand.owner_department})` : ''} · prazo final{' '}
            {dateBr(demand.due_date)}
          </p>
        </div>
        <div className="grid content-center gap-3">
          <ProgressBar progress={progress} big />
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="text-violet-700 dark:text-violet-300">
              {progress.review} em revisão
            </span>
            <span className="text-rose-700 dark:text-rose-300">
              {progress.blocked} bloqueada(s)
            </span>
            <span className="text-rose-700 dark:text-rose-300">{progress.overdue} atrasada(s)</span>
          </div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg border bg-muted/30 p-1 text-sm">
          <button
            type="button"
            onClick={() => setView('table')}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${view === 'table' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
          >
            <ListTree className="h-4 w-4" /> Tabela
          </button>
          <button
            type="button"
            onClick={() => setView('board')}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${view === 'board' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
          >
            <Columns3 className="h-4 w-4" /> Quadro
          </button>
        </div>
        <div className="flex gap-2">
          {isOwner && active && progress.total > 0 && progress.done === progress.total && (
            <Button variant="outline" onClick={onClose} disabled={busy}>
              <CheckCircle2 className="mr-2 h-4 w-4" /> Concluir demanda
            </Button>
          )}
          {isOwner && active && (
            <Button onClick={onNewTask} disabled={busy}>
              <Plus className="mr-2 h-4 w-4" /> Nova tarefa
            </Button>
          )}
        </div>
      </div>

      {view === 'table' ? (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Tarefa</th>
                <th className="px-3 py-2.5 font-medium">Responsável</th>
                <th className="px-3 py-2.5 font-medium">Setor</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Prazo</th>
                <th className="px-3 py-2.5 font-medium">Subtarefas</th>
              </tr>
            </thead>
            <tbody>
              {!tree.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhuma tarefa ainda.
                    {isOwner && ' Use “Nova tarefa” para distribuir o trabalho.'}
                  </td>
                </tr>
              )}
              {tree.map(({ task: t, depth }) => (
                <tr
                  key={t.id}
                  onClick={() => onOpenTask(t)}
                  className={`cursor-pointer border-b last:border-0 hover:bg-muted/30 ${depth ? 'bg-muted/10' : ''}`}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2" style={{ paddingLeft: depth * 22 }}>
                      {depth > 0 && (
                        <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className={depth ? '' : 'font-medium'}>{t.title}</span>
                      {t.file_name && <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar name={t.assignee_name} />
                      <span className="truncate">{t.assignee_name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {t.assignee_department || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill status={t.status} />
                  </td>
                  <td
                    className={`px-3 py-2.5 whitespace-nowrap ${overdue(t) ? 'font-semibold text-rose-600' : ''}`}
                  >
                    {dateBr(t.due_date)}
                    {overdue(t) && ' · atrasada'}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">
                    {t.subtasks?.total ? `${t.subtasks.done}/${t.subtasks.total}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {BOARD_COLUMNS.map((col) => {
            const items = tree.filter(({ task }) => task.status === col);
            return (
              <div key={col} className="w-[250px] shrink-0 rounded-xl border bg-muted/20 p-2">
                <div className="mb-2 flex items-center justify-between px-1">
                  <StatusPill status={col} />
                  <span className="text-xs text-muted-foreground">{items.length}</span>
                </div>
                <div className="grid gap-2">
                  {items.map(({ task: t, depth }) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onOpenTask(t)}
                      className="w-full min-w-0 overflow-hidden rounded-lg border bg-card p-3 text-left text-sm shadow-sm hover:border-primary/40"
                    >
                      {depth > 0 && (
                        <p className="mb-1 text-[11px] text-muted-foreground">Subtarefa</p>
                      )}
                      <p className="font-medium leading-snug">{t.title}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          <Avatar name={t.assignee_name} />
                          <span className="truncate">
                            {t.assignee_department || t.assignee_name}
                          </span>
                        </span>
                        <span
                          className={`text-xs ${overdue(t) ? 'font-semibold text-rose-600' : 'text-muted-foreground'}`}
                        >
                          {dateBr(t.due_date)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-5 rounded-xl border bg-card p-4">
        <h3 className="mb-3 font-heading text-sm font-semibold">Linha do tempo</h3>
        <ol className="grid gap-2">
          {events.slice(0, 15).map((e) => {
            const task = detail.tasks.find((t) => t.id === e.task_id);
            return (
              <li key={e.id} className="flex gap-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">
                  {when(e.occurred_at)}
                </span>
                <span className="min-w-0">
                  <b>{e.actor_name}</b> {EVENT_LABEL[e.event_type] || e.event_type}
                  {task ? (
                    <>
                      {' '}
                      · <span className="text-muted-foreground">{task.title}</span>
                    </>
                  ) : (
                    ''
                  )}
                  {e.note && e.event_type !== 'demand_created' && e.event_type !== 'created' && (
                    <span className="block text-xs text-muted-foreground">“{e.note}”</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function TaskDrawer({ task, detail, me, busy, orgId, run, onClose, onOpenTask, onDelegate }) {
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [comment, setComment] = useState('');
  useEffect(() => {
    setNote('');
    setFile(null);
    setComment('');
  }, [task?.id]);
  if (!task || !detail) return null;
  const demand = detail.demand;
  const isAssignee = task.assignee_user_id === me.id;
  const isAssigner = task.assigned_by_id === me.id || demand.owner_user_id === me.id;
  const active = demand.status === 'active' && OPEN.has(task.status);
  const subtasks = detail.tasks.filter((t) => t.parent_task_id === task.id);
  const parent = detail.tasks.find((t) => t.id === task.parent_task_id);
  const history = detail.events.filter((e) => e.task_id === task.id);
  const act = (action, extra, msg) => run(() => runTaskAction(task.id, action, extra, orgId), msg);
  const withReason = async (action, label, msg) => {
    const reason = await appPrompt(label, '', { title: task.title });
    if (reason !== null) await act(action, { note: reason }, msg);
  };
  const deliver = async () => {
    await run(
      async () => {
        const upload = file ? await uploadPrivateDocument(file) : null;
        await runTaskAction(
          task.id,
          'submit',
          { note, file_uri: upload?.file_uri || '', file_name: upload?.file_name || '' },
          orgId,
        );
      },
      task.assigned_by_id === task.assignee_user_id
        ? 'Tarefa concluída.'
        : 'Entrega enviada para revisão.',
    );
  };

  return (
    <Drawer onClose={onClose}>
      <div className="pr-8">
        <div className="flex items-center gap-2">
          <StatusPill status={task.status} />
          {overdue(task) && <span className="text-xs font-semibold text-rose-600">Atrasada</span>}
        </div>
        <h2 className="mt-2 font-heading text-lg font-semibold">{task.title}</h2>
        <p className="text-sm text-muted-foreground">
          {demand.code} · {demand.title}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Responsável</dt>
          <dd className="mt-0.5 flex items-center gap-2">
            <Avatar name={task.assignee_name} />
            {task.assignee_name}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Atribuída por</dt>
          <dd className="mt-0.5">{task.assigned_by_name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Setor</dt>
          <dd className="mt-0.5">{task.assignee_department || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Prazo · prioridade</dt>
          <dd className="mt-0.5">
            {dateBr(task.due_date)} · {PRIORITY[task.priority]}
          </dd>
        </div>
      </dl>
      {parent && (
        <button
          type="button"
          onClick={() => onOpenTask(parent)}
          className="mt-3 text-xs text-primary hover:underline"
        >
          ↑ Parte de: {parent.title}
        </button>
      )}
      {task.description && (
        <p className="mt-3 rounded-lg bg-muted/40 p-3 text-sm">{task.description}</p>
      )}
      {task.status === 'blocked' && task.blocked_reason && (
        <p className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 p-3 text-sm text-rose-700 dark:text-rose-300">
          <b>Bloqueio:</b> {task.blocked_reason}
        </p>
      )}
      {(task.delivery_note || task.file_name) && (
        <div className="mt-3 rounded-lg border border-violet-200 dark:border-violet-500/30 bg-violet-50/60 dark:bg-violet-500/15 p-3 text-sm">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">Entrega</p>
          {task.delivery_note && <p className="mt-1">{task.delivery_note}</p>}
          {task.file_uri && (
            <button
              type="button"
              onClick={() => openPrivateFile(task.file_uri)}
              className="mt-2 inline-flex items-center gap-1 text-primary hover:underline"
            >
              <FileText className="h-4 w-4" /> {task.file_name || 'Documento'}
            </button>
          )}
        </div>
      )}

      {active && (
        <div className="mt-4 grid gap-2">
          {isAssignee && task.status === 'todo' && (
            <Button onClick={() => act('start', {}, 'Tarefa iniciada.')} disabled={busy}>
              Iniciar tarefa
            </Button>
          )}
          {isAssignee && ['todo', 'in_progress'].includes(task.status) && (
            <div className="rounded-lg border p-3">
              <p className="mb-2 text-sm font-medium">Enviar entrega</p>
              <textarea
                className={area}
                placeholder="Descreva o que foi entregue"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-2 text-xs hover:bg-muted/40">
                  <Paperclip className="h-3.5 w-3.5" />
                  {file ? file.name : 'Anexar PDF'}
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <Button
                  size="sm"
                  onClick={deliver}
                  disabled={busy || (note.trim().length < 5 && !file)}
                >
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {task.assigned_by_id === task.assignee_user_id
                    ? 'Concluir'
                    : 'Enviar para revisão'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    withReason('block', 'Qual é o impedimento?', 'Bloqueio registrado.')
                  }
                  disabled={busy}
                >
                  Registrar bloqueio
                </Button>
              </div>
            </div>
          )}
          {(isAssignee || isAssigner) && task.status === 'blocked' && (
            <Button
              variant="outline"
              onClick={() => act('unblock', {}, 'Tarefa desbloqueada.')}
              disabled={busy}
            >
              Desbloquear
            </Button>
          )}
          {isAssigner && task.status === 'review' && (
            <div className="flex gap-2">
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-700"
                onClick={() => act('approve', {}, 'Entrega aprovada.')}
                disabled={busy}
              >
                <CheckCircle2 className="mr-2 h-4 w-4" /> Aprovar entrega
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() =>
                  withReason('return', 'O que precisa ser ajustado?', 'Devolvida para ajuste.')
                }
                disabled={busy}
              >
                <Undo2 className="mr-2 h-4 w-4" /> Devolver
              </Button>
            </div>
          )}
          {isAssignee && task.status !== 'review' && (
            <Button variant="outline" onClick={() => onDelegate(task)} disabled={busy}>
              <CornerDownRight className="mr-2 h-4 w-4" /> Desdobrar em subtarefa
            </Button>
          )}
          {isAssigner && !isAssignee && task.status !== 'review' && (
            <button
              type="button"
              className="text-left text-xs text-muted-foreground hover:text-rose-600"
              onClick={() => withReason('cancel', 'Motivo do cancelamento:', 'Tarefa cancelada.')}
              disabled={busy}
            >
              Cancelar tarefa
            </button>
          )}
        </div>
      )}

      {subtasks.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 text-sm font-semibold">Subtarefas</h4>
          <div className="grid gap-1.5">
            {subtasks.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenTask(s)}
                className="flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted/30"
              >
                <Avatar name={s.assignee_name} />
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                <StatusPill status={s.status} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5">
        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <MessageSquare className="h-4 w-4" /> Histórico e comentários
        </h4>
        <div className="flex gap-2">
          <input
            className={field}
            placeholder="Escrever comentário"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={busy || comment.trim().length < 2}
            onClick={async () => {
              if (await run(() => commentTask(task.id, comment, orgId))) setComment('');
            }}
          >
            Enviar
          </Button>
        </div>
        <ol className="mt-3 grid gap-2 border-l pl-4">
          {history.map((e) => (
            <li key={e.id} className="text-sm">
              <span className="text-xs text-muted-foreground">{when(e.occurred_at)}</span>{' '}
              <b>{e.actor_name}</b> {EVENT_LABEL[e.event_type] || e.event_type}
              {e.file_name && (
                <span className="text-xs text-muted-foreground"> · {e.file_name}</span>
              )}
              {e.note && <span className="block text-xs text-muted-foreground">“{e.note}”</span>}
            </li>
          ))}
          {!history.length && <li className="text-xs text-muted-foreground">Sem registros.</li>}
        </ol>
        <p className="mt-3 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Inbox className="h-3 w-3" /> Cada ação fica assinada e registrada na trilha de auditoria.
        </p>
      </div>
    </Drawer>
  );
}
