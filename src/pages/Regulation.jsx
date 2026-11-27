import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Clock3,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import PageNavigation from '@/components/common/PageNavigation';
import PageHeader from '@/components/common/PageHeader';
import usePagination from '@/hooks/usePagination';
import { matchesSearch } from '@/lib/workspaceUX';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { searchPatients } from '@/modules/clinical/services/clinicalService';
import {
  createRegulationRequest,
  loadRegulationUnits,
  loadRegulationWorkspace,
  transitionRegulationRequest,
} from '@/modules/regulation/services/regulationService';
import {
  MIRA_STATUS_LABELS as MIRA_LABELS,
  REGULATION_PRIORITY_LABELS as PRIORITY_LABELS,
  REGULATION_REQUEST_LABELS as REQUEST_LABELS,
  REGULATION_STATUS_LABELS as STATUS_LABELS,
  REGULATION_WORKLISTS,
} from '@/modules/regulation/config/regulationConfig';

const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const dt = (value) => (value ? new Date(value).toLocaleString('pt-BR') : '—');

const priorityClass = (priority) => {
  if (priority === 'emergency') return 'status-danger';
  if (priority === 'urgent') return 'status-warning';
  if (priority === 'priority') return 'status-info';
  return 'status-neutral';
};

function RegulationMetric({ label, value, icon: Icon, attention = false }) {
  return (
    <div
      className={`rounded-xl border p-4 ${attention && Number(value) > 0 ? 'status-warning' : 'bg-card'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="mt-2 text-2xl font-semibold">{value || 0}</p>
    </div>
  );
}

export default function Regulation() {
  const { user } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const [showNew, setShowNew] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [pending, setPending] = useState(null);
  const [queueSearch, setQueueSearch] = useState('');
  const [queuePriority, setQueuePriority] = useState('');
  const [worklist, setWorklist] = useState('active');
  const [units, setUnits] = useState([]);
  const [workspace, setWorkspace] = useState({
    requests: [],
    summary: {},
    load_error: false,
  });
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [patient, setPatient] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    request_type: 'consultation',
    specialty: '',
    procedure_code: '',
    priority: 'elective',
    clinical_summary: '',
    destination_unit_id: '',
    notes: '',
  });

  const selectedUnit = useMemo(() => units.find((u) => u.id === unitId), [units, unitId]);
  const requests = workspace.requests || [];
  const currentWorklist =
    REGULATION_WORKLISTS.find((item) => item.key === worklist) || REGULATION_WORKLISTS[0];
  const filteredRequests = requests.filter((row) => {
    const patientName = row.patient?.social_name || row.patient?.full_name || '';
    return (
      currentWorklist.statuses.includes(row.status) &&
      matchesSearch(
        `${row.request_number} ${row.specialty} ${row.procedure_code} ${patientName} ${row.patient?.medical_record_number || ''}`,
        queueSearch,
      ) &&
      (!queuePriority || row.priority === queuePriority)
    );
  });
  const queuePage = usePagination(
    filteredRequests,
    `${unitId}:${worklist}:${queueSearch}:${queuePriority}`,
    10,
  );

  const load = async (keepSelectedId = '') => {
    if (!unitId) {
      setWorkspace({ requests: [], summary: {}, load_error: false });
      return null;
    }
    setLoading(true);
    try {
      const result = await loadRegulationWorkspace({ unitId });
      setWorkspace(result);
      setError((current) =>
        current?.startsWith('Não foi possível carregar a Central de Regulação') ||
        current?.startsWith('Request failed with status code')
          ? ''
          : current,
      );
      if (keepSelectedId) {
        setSelectedRequest(
          (result.requests || []).find((row) => row.id === keepSelectedId) || null,
        );
      }
      return result;
    } catch (err) {
      setWorkspace({ requests: [], summary: {}, load_error: true });
      const message = err.message || '';
      setError(
        /status code/i.test(message)
          ? 'Não foi possível carregar a Central de Regulação desta unidade. Atualize a tela ou confirme seu acesso regulatório.'
          : message || 'Não foi possível carregar a Central de Regulação desta unidade.',
      );
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegulationUnits()
      .then((rows) => {
        setUnits(rows);
      })
      .catch(() => setError('Não foi possível carregar as unidades.'));
  }, [unitId]);

  useEffect(() => {
    load();
  }, [unitId]);

  const run = async (fn, success = '') => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fn();
      if (success) setNotice(success);
      return result;
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a ação.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const doSearch = async () => {
    const result = await run(() =>
      searchPatients({
        query,
        unitId,
        organizationId: selectedUnit?.organization_id || user?.organization_id || '',
      }),
    );
    if (result) {
      setPatients(result.patients || []);
      if (result.message) setNotice(result.message);
    }
  };

  const create = async (event) => {
    event.preventDefault();
    if (!patient) return;
    const result = await run(
      () =>
        createRegulationRequest({
          patientId: patient.id,
          requestType: form.request_type,
          specialty: form.specialty,
          procedureCode: form.procedure_code,
          priority: form.priority,
          clinicalSummary: form.clinical_summary,
          destinationUnitId: form.destination_unit_id,
          notes: form.notes,
        }),
      'Solicitação regulatória criada e incluída na fila.',
    );
    if (!result) return;
    setShowNew(false);
    setPatient(null);
    setPatients([]);
    setQuery('');
    setForm({
      request_type: 'consultation',
      specialty: '',
      procedure_code: '',
      priority: 'elective',
      clinical_summary: '',
      destination_unit_id: '',
      notes: '',
    });
    setWorklist('new');
    await load();
  };

  // Transitions that need data or confirmation open an in-page form (no browser prompts).
  const request = (row, status) => {
    const needsInput =
      status === 'cancelled' ||
      status === 'returned' ||
      (status === 'authorized' && !row.authorization_number) ||
      (status === 'scheduled' && !row.scheduled_at);
    if (!needsInput) return move(row, status);
    setPending({
      rowId: row.id,
      status,
      authorizationNumber: '',
      scheduledAt: '',
      returnReason: '',
    });
  };
  const confirmPending = async (row) => {
    const values = pending;
    const ok = await move(row, values.status, values);
    if (ok) setPending(null);
  };

  const move = async (row, status, values = {}) => {
    const authorizationNumber = row.authorization_number || values.authorizationNumber || '';
    const scheduledAt = row.scheduled_at || values.scheduledAt || '';
    const returnReason =
      status === 'returned' ? values.returnReason || '' : row.return_reason || '';
    const result = await run(() =>
      transitionRegulationRequest({
        requestId: row.id,
        status,
        authorizationNumber,
        scheduledAt,
        returnReason,
        note: `Alteração de status para ${STATUS_LABELS[status] || status}.`,
      }),
    );
    if (result) await load(row.id);
    return Boolean(result);
  };

  const pendingForm = (row) => {
    if (!pending || pending.rowId !== row.id) return null;
    const set = (key) => (e) => setPending((p) => ({ ...p, [key]: e.target.value }));
    const { status } = pending;
    const blocked =
      busy ||
      (status === 'scheduled' && !pending.scheduledAt) ||
      (status === 'returned' && pending.returnReason.trim().length < 5);
    return (
      <form
        className="mt-4 space-y-3 rounded-lg border bg-muted/30 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blocked) confirmPending(row);
        }}
      >
        <p className="text-sm font-semibold">
          {
            {
              authorized: 'Autorizar solicitação',
              scheduled: 'Agendar atendimento',
              returned: 'Devolver para correção',
              cancelled: 'Cancelar solicitação',
            }[status]
          }
        </p>
        {status === 'authorized' && (
          <label className="block text-sm">
            Número da autorização (se aplicável)
            <Input
              className="mt-1"
              autoFocus
              value={pending.authorizationNumber}
              onChange={set('authorizationNumber')}
            />
          </label>
        )}
        {status === 'scheduled' && (
          <label className="block text-sm">
            Data e hora do atendimento
            <Input
              className="mt-1"
              type="datetime-local"
              autoFocus
              required
              value={pending.scheduledAt}
              onChange={set('scheduledAt')}
            />
          </label>
        )}
        {status === 'returned' && (
          <label className="block text-sm">
            Motivo da devolução
            <textarea
              className="mt-1 min-h-20 w-full rounded-md border bg-background p-2 text-sm"
              autoFocus
              required
              value={pending.returnReason}
              onChange={set('returnReason')}
            />
          </label>
        )}
        {status === 'cancelled' && (
          <p className="text-sm text-muted-foreground">
            A solicitação sai da fila ativa. O histórico é preservado.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            size="sm"
            variant={status === 'cancelled' ? 'destructive' : 'default'}
            disabled={blocked}
          >
            {status === 'cancelled' ? 'Confirmar cancelamento' : 'Confirmar'}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPending(null)}>
            Voltar
          </Button>
        </div>
      </form>
    );
  };

  const setMira = async (row, miraStatus) => {
    const result = await run(() =>
      transitionRegulationRequest({
        requestId: row.id,
        status: row.status,
        authorizationNumber: row.authorization_number || '',
        scheduledAt: row.scheduled_at || '',
        attendedAt: row.attended_at || '',
        returnReason: row.return_reason || '',
        miraStatus,
        riraReference: row.rira_reference || '',
        externalSystem: row.external_system || '',
        externalId: row.external_id || '',
        note: `Preparação de integração alterada para ${MIRA_LABELS[miraStatus] || miraStatus}.`,
      }),
    );
    if (result) await load(row.id);
  };

  const actionButtons = (row) => (
    <>
      {row.status === 'requested' && (
        <>
          <Button
            disabled={busy}
            size="sm"
            variant="outline"
            onClick={() => request(row, 'triage')}
          >
            Triagem
          </Button>
          <Button disabled={busy} size="sm" onClick={() => request(row, 'waiting')}>
            Encaminhar à fila
          </Button>
        </>
      )}
      {['triage', 'waiting'].includes(row.status) && (
        <>
          <Button disabled={busy} size="sm" onClick={() => request(row, 'authorized')}>
            Autorizar
          </Button>
          <Button
            disabled={busy}
            size="sm"
            variant="outline"
            onClick={() => request(row, 'returned')}
          >
            Devolver
          </Button>
        </>
      )}
      {row.status === 'authorized' && (
        <Button disabled={busy} size="sm" onClick={() => request(row, 'scheduled')}>
          <CalendarClock className="mr-1 h-3.5 w-3.5" />
          Agendar
        </Button>
      )}
      {row.status === 'scheduled' && (
        <Button disabled={busy} size="sm" onClick={() => request(row, 'attended')}>
          Marcar como atendido <ArrowRight className="ml-1 h-3.5 w-3.5" />
        </Button>
      )}
      {row.status === 'returned' && (
        <Button disabled={busy} size="sm" onClick={() => request(row, 'triage')}>
          Reabrir triagem
        </Button>
      )}
      {!['attended', 'cancelled'].includes(row.status) && (
        <Button disabled={busy} size="sm" variant="ghost" onClick={() => request(row, 'cancelled')}>
          Cancelar
        </Button>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Assistência • Homologação"
        title="Central de Regulação"
        description="Veja quem está parado, por quê e qual é a próxima ação."
        action={
          <Button disabled={busy || !unitId} onClick={() => setShowNew(true)}>
            Nova solicitação
          </Button>
        }
      />

      <div className="status-warning mb-5 rounded-xl border p-4 text-sm">
        <strong>Integração externa ainda não ativada.</strong> MIRA/RIRA permanecem controles
        internos de preparação e rastreabilidade. O ETHRA não marca transmissão ou confirmação
        externa sem conector oficial homologado.
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && <div className="status-success mb-4 rounded-xl border p-3 text-sm">{notice}</div>}

      <section className="surface-card mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[1.1fr_1.4fr_1fr]">
          <label className="text-xs font-medium">
            Unidade
            <ActiveUnitSummary units={units} />
          </label>
          <label className="text-xs font-medium">
            Paciente, protocolo, especialidade ou procedimento
            <input
              className={field}
              value={queueSearch}
              onChange={(event) => setQueueSearch(event.target.value)}
              placeholder="Pesquisar na fila"
            />
          </label>
          <label className="text-xs font-medium">
            Prioridade
            <select
              className={field}
              value={queuePriority}
              onChange={(event) => setQueuePriority(event.target.value)}
            >
              <option value="">Todas</option>
              {Object.entries(PRIORITY_LABELS).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {!workspace.load_error && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <RegulationMetric
            label="Solicitações ativas"
            value={workspace.summary?.active}
            icon={Stethoscope}
          />
          <RegulationMetric
            label="Urgentes / emergência"
            value={workspace.summary?.urgent}
            icon={AlertTriangle}
            attention
          />
          <RegulationMetric
            label="Agendamentos vencidos"
            value={workspace.summary?.scheduled_overdue}
            icon={Clock3}
            attention
          />
          <RegulationMetric
            label="Devolvidas"
            value={workspace.summary?.returned}
            icon={ArrowRight}
            attention
          />
        </div>
      )}

      {!workspace.load_error && (
        <div
          className="mb-4 flex gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label="Filas regulatórias"
        >
          {REGULATION_WORKLISTS.map((item) => {
            const count = requests.filter((row) => item.statuses.includes(row.status)).length;
            return (
              <button
                type="button"
                key={item.key}
                aria-pressed={worklist === item.key}
                onClick={() => setWorklist(item.key)}
                className={`workspace-tab gap-2 border ${worklist === item.key ? 'border-primary/30' : 'border-transparent'}`}
              >
                {item.label}
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {workspace.load_error ? (
        <section className="surface-card p-6">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
            Worklist
          </p>
          <h2 className="mt-1 font-heading text-lg font-semibold">Fila indisponível</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            A Regulação não foi carregada. Isso não significa que a unidade possui zero
            solicitações.
          </p>
          <Button className="mt-4" variant="outline" onClick={() => load()}>
            Tentar novamente
          </Button>
        </section>
      ) : (
        <section className="surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                Worklist
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">{currentWorklist.label}</h2>
            </div>
            <span className="rounded-full border bg-muted/30 px-3 py-1 text-xs font-semibold">
              {filteredRequests.length} registro(s)
            </span>
          </div>

          <div className="mt-5 space-y-2">
            {loading ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                Atualizando fila regulatória...
              </div>
            ) : queuePage.rows.length ? (
              queuePage.rows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  onClick={() => setSelectedRequest(row)}
                  className="grid w-full gap-4 rounded-xl border p-4 text-left transition hover:bg-muted/35 focus-visible:bg-muted lg:grid-cols-[1.2fr_1fr_180px]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="truncate">
                        {row.patient?.social_name || row.patient?.full_name || 'Paciente'}
                      </strong>
                      <StatusBadge>{STATUS_LABELS[row.status] || row.status}</StatusBadge>
                      <StatusBadge className={priorityClass(row.priority)}>
                        {PRIORITY_LABELS[row.priority] || row.priority}
                      </StatusBadge>
                    </div>
                    <p className="mt-2 text-sm font-medium">
                      {row.request_number} • {REQUEST_LABELS[row.request_type] || row.request_type}
                      {row.specialty ? ` • ${row.specialty}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Prontuário {row.patient?.medical_record_number || '—'} • solicitado{' '}
                      {dt(row.requested_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Próxima ação
                    </p>
                    <p className="mt-1 text-sm font-medium">{row.next_action}</p>
                    {row.return_reason && (
                      <p className="status-warning mt-2 rounded-md border px-2 py-1 text-xs">
                        Pendência: {row.return_reason}
                      </p>
                    )}
                  </div>
                  <div className="text-left lg:text-right">
                    <p className="text-xs text-muted-foreground">Tempo na Regulação</p>
                    <p className="mt-1 text-lg font-semibold">{row.waiting_days || 0} dia(s)</p>
                    {row.scheduled_overdue && (
                      <p className="mt-1 text-xs font-semibold text-destructive">
                        Agendamento vencido
                      </p>
                    )}
                  </div>
                </button>
              ))
            ) : (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                Nenhuma solicitação nesta worklist.
              </div>
            )}
          </div>
          <PageNavigation {...queuePage} label="solicitações regulatórias" />
        </section>
      )}

      <TaskDrawer
        open={Boolean(selectedRequest)}
        onOpenChange={(open) => !open && setSelectedRequest(null)}
        title={selectedRequest ? `Regulação ${selectedRequest.request_number}` : 'Regulação'}
        description="Contexto, pendências, histórico e próxima ação da solicitação."
        busy={busy}
        // Each saved transition changes the status; an open in-page form keeps the guard.
        resetKey={selectedRequest ? `${selectedRequest.status}-${selectedRequest.updated_at}` : ''}
        wide
      >
        {selectedRequest && (
          <div className="space-y-5">
            <section className="surface-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Paciente</p>
                  <h3 className="mt-1 text-lg font-semibold">
                    {selectedRequest.patient?.social_name ||
                      selectedRequest.patient?.full_name ||
                      'Paciente'}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Prontuário {selectedRequest.patient?.medical_record_number || '—'} • CNS{' '}
                    {selectedRequest.patient?.cns || '—'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge>
                    {STATUS_LABELS[selectedRequest.status] || selectedRequest.status}
                  </StatusBadge>
                  <StatusBadge className={priorityClass(selectedRequest.priority)}>
                    {PRIORITY_LABELS[selectedRequest.priority] || selectedRequest.priority}
                  </StatusBadge>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Detail label="Tipo" value={REQUEST_LABELS[selectedRequest.request_type]} />
                <Detail label="Especialidade" value={selectedRequest.specialty || '—'} />
                <Detail label="Procedimento" value={selectedRequest.procedure_code || '—'} />
                <Detail label="Autorização" value={selectedRequest.authorization_number || '—'} />
                <Detail label="Agendamento" value={dt(selectedRequest.scheduled_at)} />
                <Detail
                  label="Tempo na Regulação"
                  value={`${selectedRequest.waiting_days || 0} dia(s)`}
                />
              </div>
            </section>

            <section className="surface-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Próxima ação
              </p>
              <p className="mt-2 text-sm font-semibold">{selectedRequest.next_action}</p>
              {pendingForm(selectedRequest) || (
                <div className="mt-4 flex flex-wrap gap-2">{actionButtons(selectedRequest)}</div>
              )}
            </section>

            <section className="surface-card p-4">
              <h3 className="font-heading text-base font-semibold">Contexto regulatório</h3>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6">
                {selectedRequest.clinical_summary || 'Sem resumo clínico registrado.'}
              </p>
              {selectedRequest.return_reason && (
                <div className="status-warning mt-4 rounded-lg border p-3 text-sm">
                  <strong>Pendência/devolução:</strong> {selectedRequest.return_reason}
                </div>
              )}
            </section>

            <section className="surface-card p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-heading text-base font-semibold">Integração externa</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Preparação interna; não representa transmissão oficial.
                  </p>
                </div>
                <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              </div>
              <select
                className="mt-3 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={selectedRequest.mira_status || 'pending'}
                disabled={['sent', 'confirmed'].includes(selectedRequest.mira_status)}
                onChange={(event) => setMira(selectedRequest, event.target.value)}
              >
                {['sent', 'confirmed'].includes(selectedRequest.mira_status) && (
                  <option value={selectedRequest.mira_status}>
                    {MIRA_LABELS[selectedRequest.mira_status]}
                  </option>
                )}
                <option value="pending">Pendente</option>
                <option value="ready">Pronto para integração</option>
                <option value="failed">Falha de preparação</option>
              </select>
            </section>

            <section className="surface-card p-4">
              <h3 className="font-heading text-base font-semibold">Histórico da solicitação</h3>
              <div className="mt-3 space-y-2">
                {(selectedRequest.events || []).length ? (
                  selectedRequest.events.map((event) => (
                    <div key={event.id} className="rounded-lg border p-3">
                      <p className="text-sm font-medium">
                        {STATUS_LABELS[event.from_status] || event.from_status || 'Início'}
                        {' → '}
                        {STATUS_LABELS[event.to_status] || event.to_status || 'Atualização'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {dt(event.occurred_at)} • {event.user_name || 'Usuário'}
                      </p>
                      {event.note && <p className="mt-2 text-xs leading-5">{event.note}</p>}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Sem eventos carregados.</p>
                )}
              </div>
            </section>
          </div>
        )}
      </TaskDrawer>

      <TaskDrawer
        open={showNew}
        onOpenChange={setShowNew}
        title="Nova solicitação regulatória"
        busy={busy}
      >
        {error && (
          <p className="mb-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <section className="surface-card p-5">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-primary" />
            <h2 className="font-heading text-lg font-semibold">Nova solicitação</h2>
          </div>

          <div className="mt-3 flex gap-2">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Localizar paciente"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  doSearch();
                }
              }}
            />
            <Button type="button" variant="outline" disabled={busy || !unitId} onClick={doSearch}>
              <Search className="h-4 w-4" />
            </Button>
          </div>

          {patients.length > 0 && !patient && (
            <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border">
              {patients.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setPatient(item)}
                  className="block w-full border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/40"
                >
                  <strong>{item.social_name || item.full_name}</strong>
                  <span className="block text-xs text-muted-foreground">
                    {item.medical_record_number} • CNS {item.cns || '—'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {patient && (
            <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
              <div className="flex items-center gap-2">
                <UserRound className="h-4 w-4 text-primary" />
                <p className="font-semibold">{patient.social_name || patient.full_name}</p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{patient.medical_record_number}</p>
              <button
                type="button"
                className="mt-2 text-xs font-semibold text-primary"
                onClick={() => setPatient(null)}
              >
                Trocar paciente
              </button>
            </div>
          )}

          <form onSubmit={create} className="mt-4 grid gap-3">
            <select
              className={field}
              value={form.request_type}
              onChange={(event) => setForm({ ...form, request_type: event.target.value })}
            >
              {Object.entries(REQUEST_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <Input
              placeholder="Especialidade"
              value={form.specialty}
              onChange={(event) => setForm({ ...form, specialty: event.target.value })}
            />
            <Input
              placeholder="Código do procedimento / SIGTAP"
              value={form.procedure_code}
              onChange={(event) => setForm({ ...form, procedure_code: event.target.value })}
            />
            <select
              className={field}
              value={form.priority}
              onChange={(event) => setForm({ ...form, priority: event.target.value })}
            >
              {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <textarea
              required
              rows={4}
              className="rounded-md border bg-background p-3 text-sm"
              placeholder="Resumo clínico e justificativa regulatória"
              value={form.clinical_summary}
              onChange={(event) => setForm({ ...form, clinical_summary: event.target.value })}
            />
            <select
              className={field}
              value={form.destination_unit_id}
              onChange={(event) => setForm({ ...form, destination_unit_id: event.target.value })}
            >
              <option value="">Destino ainda não definido</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.code} — {unit.name}
                </option>
              ))}
            </select>
            <Button disabled={busy || !patient}>Criar solicitação</Button>
          </form>
        </section>
      </TaskDrawer>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div className="rounded-lg border bg-muted/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium">{value || '—'}</p>
    </div>
  );
}
