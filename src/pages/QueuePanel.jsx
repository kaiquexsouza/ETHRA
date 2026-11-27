import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Clock3,
  ListChecks,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserCheck,
  UserRoundX,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  createQueue,
  createQueuePriority,
  issueQueueTicket,
  loadQueueUnits,
  loadQueueWorkspace,
  transitionQueueTicket,
} from '@/modules/queues/services/queueService';

const STATUS_LABELS = {
  waiting: 'Aguardando',
  calling: 'Em chamada',
  in_service: 'Em atendimento',
  completed: 'Concluída',
  no_response: 'Não respondeu',
  cancelled: 'Cancelada',
};

const STATUS_CLASS = {
  waiting: 'status-warning',
  calling: 'status-info',
  in_service: 'status-info',
  completed: 'status-success',
  no_response: 'status-warning',
  cancelled: 'status-neutral',
};

const emptyTicket = {
  queue_id: '',
  priority_id: '',
  attendance_reference: '',
  notes: '',
};

const emptyQueue = {
  code: '',
  name: '',
  description: '',
  servicePointLabel: '',
};

const emptyPriority = {
  code: '',
  name: '',
  weight: '100',
  targetWaitMinutes: '0',
  publicLabel: '',
};

function Metric({ icon: Icon, label, value, attention = false }) {
  return (
    <div className={`rounded-xl border p-4 ${attention ? 'status-warning' : 'bg-card'}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export default function QueuePanel() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const canManage = Boolean(effectiveIsAdmin || hasPermission('queue.manage'));

  const [units, setUnits] = useState([]);
  const [data, setData] = useState({
    queues: [],
    priorities: [],
    tickets: [],
    summary: {},
    can_manage: false,
  });
  const [filters, setFilters] = useState({
    queueId: '',
    priorityId: '',
    status: '',
    query: '',
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showTicket, setShowTicket] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showPriority, setShowPriority] = useState(false);
  const [ticketForm, setTicketForm] = useState(emptyTicket);
  const [queueForm, setQueueForm] = useState(emptyQueue);
  const [priorityForm, setPriorityForm] = useState(emptyPriority);
  const [servicePoint, setServicePoint] = useState('');

  const load = async () => {
    if (!unitId) return;
    setLoading(true);
    setError('');
    try {
      setData(await loadQueueWorkspace({ unitId, ...filters }));
    } catch (err) {
      setError(err.message || 'Não foi possível carregar o Painel de Senhas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueueUnits()
      .then((rows) => {
        setUnits(rows);
      })
      .catch((err) => setError(err.message || 'Não foi possível carregar as unidades.'));
  }, [unitId]);

  useEffect(() => {
    if (unitId) load();
  }, [unitId, filters.queueId, filters.priorityId, filters.status]);

  const visibleTickets = useMemo(() => {
    const query = filters.query.trim().toLocaleLowerCase('pt-BR');
    if (!query) return data.tickets || [];
    return (data.tickets || []).filter((row) =>
      [row.ticket_code, row.attendance_reference, row.queue?.name, row.priority?.name]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(query),
    );
  }, [data.tickets, filters.query]);

  const flash = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(''), 3500);
  };

  const run = async (fn, message) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      flash(message);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  };

  const submitTicket = (event) => {
    event.preventDefault();
    return run(async () => {
      await issueQueueTicket({
        unitId,
        queueId: ticketForm.queue_id,
        priorityId: ticketForm.priority_id,
        attendanceReference: ticketForm.attendance_reference,
        notes: ticketForm.notes,
      });
      setTicketForm(emptyTicket);
      setShowTicket(false);
    }, 'Senha emitida e incluída na fila.');
  };

  const submitQueue = (event) => {
    event.preventDefault();
    return run(async () => {
      await createQueue({
        unitId,
        code: queueForm.code,
        name: queueForm.name,
        description: queueForm.description,
        servicePointLabel: queueForm.servicePointLabel,
      });
      setQueueForm(emptyQueue);
      setShowQueue(false);
    }, 'Fila criada.');
  };

  const submitPriority = (event) => {
    event.preventDefault();
    return run(async () => {
      await createQueuePriority({
        unitId,
        code: priorityForm.code,
        name: priorityForm.name,
        weight: Number(priorityForm.weight || 100),
        targetWaitMinutes: Number(priorityForm.targetWaitMinutes || 0),
        publicLabel: priorityForm.publicLabel || priorityForm.name,
      });
      setPriorityForm(emptyPriority);
      setShowPriority(false);
    }, 'Prioridade criada.');
  };

  const transition = (ticket, toStatus) =>
    run(
      () =>
        transitionQueueTicket({
          unitId,
          ticketId: ticket.id,
          toStatus,
          servicePoint: toStatus === 'calling' ? servicePoint : ticket.service_point,
        }),
      toStatus === 'calling'
        ? 'Senha chamada.'
        : toStatus === 'in_service'
          ? 'Atendimento iniciado.'
          : toStatus === 'completed'
            ? 'Atendimento concluído.'
            : toStatus === 'no_response'
              ? 'Ausência registrada.'
              : toStatus === 'waiting'
                ? 'Senha reativada.'
                : 'Senha atualizada.',
    );

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Atendimento e filas"
        title="Painel de Senhas"
        description="Monitore as filas internas, tempo de espera, chamadas e atendimento. A fundação atual não publica dados em painel público."
        action={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setShowQueue(true)}>
                <ListChecks className="mr-2 h-4 w-4" />
                Nova fila
              </Button>
              <Button onClick={() => setShowTicket(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Emitir senha
              </Button>
            </div>
          ) : null
        }
      />

      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <div className="mb-5 flex flex-col gap-3 rounded-xl border bg-card p-3 lg:flex-row lg:items-center">
        <ActiveUnitSummary units={units} />
        <select
          value={filters.queueId}
          onChange={(event) => setFilters({ ...filters, queueId: event.target.value })}
          className="h-10 rounded-lg border bg-background px-3 text-sm"
        >
          <option value="">Todas as filas</option>
          {(data.queues || []).map((queue) => (
            <option key={queue.id} value={queue.id}>
              {queue.name}
            </option>
          ))}
        </select>
        <select
          value={filters.priorityId}
          onChange={(event) => setFilters({ ...filters, priorityId: event.target.value })}
          className="h-10 rounded-lg border bg-background px-3 text-sm"
        >
          <option value="">Todas as prioridades</option>
          {(data.priorities || []).map((priority) => (
            <option key={priority.id} value={priority.id}>
              {priority.name}
            </option>
          ))}
        </select>
        <select
          value={filters.status}
          onChange={(event) => setFilters({ ...filters, status: event.target.value })}
          className="h-10 rounded-lg border bg-background px-3 text-sm"
        >
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={filters.query}
            onChange={(event) => setFilters({ ...filters, query: event.target.value })}
            placeholder="Pesquisar senha, referência ou fila"
            className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <Button variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric icon={Clock3} label="Aguardando" value={data.summary?.waiting || 0} />
        <Metric icon={BellRing} label="Em chamada" value={data.summary?.calling || 0} />
        <Metric icon={UserCheck} label="Em atendimento" value={data.summary?.in_service || 0} />
        <Metric icon={ListChecks} label="Ativas" value={data.summary?.active || 0} />
        <Metric
          icon={Clock3}
          label="Acima do tempo configurado"
          value={data.summary?.over_target || 0}
          attention={Number(data.summary?.over_target || 0) > 0}
        />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-heading text-lg font-semibold">Senhas em andamento</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Janela operacional de até 48 horas. A ordem considera prioridade configurada e entrada
              na fila.
            </p>
          </div>
          {canManage && (
            <Button variant="outline" size="sm" onClick={() => setShowPriority(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Prioridade
            </Button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-muted/45 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Senha</th>
                <th className="px-5 py-3">Fila</th>
                <th className="px-5 py-3">Prioridade</th>
                <th className="px-5 py-3">Situação</th>
                <th className="px-5 py-3">Emissão</th>
                <th className="px-5 py-3">Espera</th>
                <th className="px-5 py-3">Ponto</th>
                <th className="px-5 py-3">Ação</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">
                    Atualizando filas...
                  </td>
                </tr>
              ) : visibleTickets.length ? (
                visibleTickets.map((ticket) => (
                  <tr key={ticket.id} className="border-t align-top">
                    <td className="px-5 py-3">
                      <p className="font-semibold">{ticket.ticket_code}</p>
                      {ticket.attendance_reference && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {ticket.attendance_reference}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3">{ticket.queue?.name || '—'}</td>
                    <td className="px-5 py-3">{ticket.priority?.name || 'Normal'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge className={STATUS_CLASS[ticket.status]}>
                        {STATUS_LABELS[ticket.status] || ticket.status}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {ticket.issued_at
                        ? new Date(ticket.issued_at).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={
                          ticket.priority?.target_wait_minutes > 0 &&
                          ticket.wait_minutes > ticket.priority.target_wait_minutes
                            ? 'font-semibold text-destructive'
                            : ''
                        }
                      >
                        {ticket.wait_minutes} min
                      </span>
                    </td>
                    <td className="px-5 py-3">{ticket.service_point || '—'}</td>
                    <td className="px-5 py-3">
                      {canManage ? (
                        <div className="flex flex-wrap gap-2">
                          {ticket.status === 'waiting' && (
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => transition(ticket, 'calling')}
                            >
                              Chamar
                            </Button>
                          )}
                          {ticket.status === 'calling' && (
                            <>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => transition(ticket, 'in_service')}
                              >
                                Atender
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => transition(ticket, 'no_response')}
                              >
                                <UserRoundX className="mr-1.5 h-3.5 w-3.5" />
                                Não respondeu
                              </Button>
                            </>
                          )}
                          {ticket.status === 'in_service' && (
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => transition(ticket, 'completed')}
                            >
                              Concluir
                            </Button>
                          )}
                          {ticket.status === 'no_response' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => transition(ticket, 'waiting')}
                            >
                              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                              Reativar
                            </Button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Somente leitura</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">
                    Nenhuma senha encontrada neste recorte.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TaskDrawer
        open={showTicket}
        onOpenChange={setShowTicket}
        title="Emitir senha"
        description="A senha entra na fila selecionada. A referência de atendimento é opcional e não é exibida em painel público."
        busy={busy}
      >
        <form onSubmit={submitTicket} className="space-y-4">
          <label className="block text-sm font-medium">
            Fila
            <select
              required
              value={ticketForm.queue_id}
              onChange={(event) => setTicketForm({ ...ticketForm, queue_id: event.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            >
              <option value="">Selecione</option>
              {(data.queues || []).map((queue) => (
                <option key={queue.id} value={queue.id}>
                  {queue.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Prioridade
            <select
              value={ticketForm.priority_id}
              onChange={(event) =>
                setTicketForm({ ...ticketForm, priority_id: event.target.value })
              }
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            >
              <option value="">Normal / não informada</option>
              {(data.priorities || []).map((priority) => (
                <option key={priority.id} value={priority.id}>
                  {priority.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Referência do atendimento
            <input
              value={ticketForm.attendance_reference}
              onChange={(event) =>
                setTicketForm({ ...ticketForm, attendance_reference: event.target.value })
              }
              placeholder="Ex.: atendimento, protocolo ou referência interna"
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <label className="block text-sm font-medium">
            Observação
            <textarea
              rows={3}
              value={ticketForm.notes}
              onChange={(event) => setTicketForm({ ...ticketForm, notes: event.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <label className="block text-sm font-medium">
            Ponto para próxima chamada
            <input
              value={servicePoint}
              onChange={(event) => setServicePoint(event.target.value)}
              placeholder="Ex.: Guichê 02"
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <Button disabled={busy || !ticketForm.queue_id} className="w-full">
            {busy ? 'Emitindo...' : 'Emitir senha'}
          </Button>
        </form>
      </TaskDrawer>

      <TaskDrawer
        open={showQueue}
        onOpenChange={setShowQueue}
        title="Nova fila"
        description="Cadastre somente filas institucionais aprovadas. Esta ação não configura classificação clínica."
        busy={busy}
      >
        <form onSubmit={submitQueue} className="space-y-4">
          <input
            required
            value={queueForm.code}
            onChange={(event) => setQueueForm({ ...queueForm, code: event.target.value })}
            placeholder="Código, ex.: REC"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <input
            required
            value={queueForm.name}
            onChange={(event) => setQueueForm({ ...queueForm, name: event.target.value })}
            placeholder="Nome da fila"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <input
            value={queueForm.servicePointLabel}
            onChange={(event) =>
              setQueueForm({ ...queueForm, servicePointLabel: event.target.value })
            }
            placeholder="Rótulo do ponto, ex.: Guichê"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <textarea
            rows={3}
            value={queueForm.description}
            onChange={(event) => setQueueForm({ ...queueForm, description: event.target.value })}
            placeholder="Descrição"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <Button disabled={busy} className="w-full">
            Criar fila
          </Button>
        </form>
      </TaskDrawer>

      <TaskDrawer
        open={showPriority}
        onOpenChange={setShowPriority}
        title="Nova prioridade"
        description="A prioridade organiza a fila. Não implementar protocolo clínico sem validação institucional."
        busy={busy}
      >
        <form onSubmit={submitPriority} className="space-y-4">
          <input
            required
            value={priorityForm.code}
            onChange={(event) => setPriorityForm({ ...priorityForm, code: event.target.value })}
            placeholder="Código"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <input
            required
            value={priorityForm.name}
            onChange={(event) => setPriorityForm({ ...priorityForm, name: event.target.value })}
            placeholder="Nome"
            className="w-full rounded-lg border bg-background px-3 py-2.5"
          />
          <label className="block text-sm font-medium">
            Peso de ordenação
            <input
              type="number"
              min="1"
              value={priorityForm.weight}
              onChange={(event) => setPriorityForm({ ...priorityForm, weight: event.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <label className="block text-sm font-medium">
            Tempo alvo de espera (min)
            <input
              type="number"
              min="0"
              value={priorityForm.targetWaitMinutes}
              onChange={(event) =>
                setPriorityForm({
                  ...priorityForm,
                  targetWaitMinutes: event.target.value,
                })
              }
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            />
          </label>
          <Button disabled={busy} className="w-full">
            Criar prioridade
          </Button>
        </form>
      </TaskDrawer>
    </div>
  );
}
