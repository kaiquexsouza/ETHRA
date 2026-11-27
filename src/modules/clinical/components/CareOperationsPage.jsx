import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useRef, useState } from 'react';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { Link } from 'react-router-dom';
import { RefreshCw, History, ArrowRight } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import OperationalFields from '@/components/common/OperationalFields';
import PageNavigation from '@/components/common/PageNavigation';
import usePagination from '@/hooks/usePagination';
import { Button } from '@/components/ui/button';
import CarePatientPicker from './CarePatientPicker';
import useCareOperations from '../hooks/useCareOperations';
import { careOperation } from '../services/careOperationsService';
import {
  CARE_AREAS,
  CARE_STATUS,
  CARE_TYPES,
  careDateTime,
  carePatientLabel,
  careLink,
  careFields,
} from '../config/careOperationsConfig';

export default function CareOperationsPage({ area }) {
  const activeUnit = useActiveUnit();
  // A new context gets fresh drafts and reads before the next paint.
  const key = JSON.stringify([activeUnit.scopeKey, activeUnit.unitId, area]);
  return <ScopedCareOperationsPage key={key} area={area} scopeReady={activeUnit.hasScope} />;
}

function ScopedCareOperationsPage({ area, scopeReady }) {
  const { hasPermission, isExperienceSimulation } = useAuth();
  const { units, unitId, workspace, loading, error, setError, load } = useCareOperations(area);
  const config = CARE_AREAS[area];
  const canManage = hasPermission(config.permission);
  const [dialog, setDialog] = useState(/** @type {any} */ (null));
  const [form, setForm] = useState(/** @type {any} */ ({}));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState(null);
  const [tab, setTab] = useState('main');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const lifetime = useRef({ active: true, saving: false, historyRequest: 0 });
  useEffect(() => {
    const current = lifetime.current;
    current.active = true;
    return () => {
      current.active = false;
      current.historyRequest++;
    };
  }, []);
  const contextReady = Boolean(
    scopeReady &&
      unitId &&
      !loading &&
      workspace?.complete === true &&
      workspace.unit?.id === unitId &&
      workspace.area === area,
  );
  const canSubmit = contextReady && canManage && !isExperienceSimulation && !busy;
  const w = contextReady ? workspace : {};
  const collection =
    area === 'guides'
      ? 'authorizations'
      : area === 'beds'
        ? 'beds'
        : area === 'surgery'
          ? 'surgeries'
          : tab === 'slots'
            ? 'slots'
            : tab === 'resources'
              ? 'resources'
              : 'appointments';
  const rows = (w[collection] || []).filter((row) => {
    const time = row.scheduled_start || row.starts_at || row.scheduled_at || '';
    const day = time ? new Date(time).toLocaleDateString('en-CA') : '';
    return (
      (!search ||
        `${row.patient?.full_name || ''} ${row.patient?.medical_record_number || ''} ${row.procedure_name || ''} ${row.code || ''} ${row.name || ''}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!from || !day || day >= from) &&
      (!to || !day || day <= to)
    );
  });
  const page = usePagination(rows, `${area}:${unitId}:${tab}:${search}:${from}:${to}`, 12);
  const open = (action, title, values = {}, row = null) => {
    if (!canSubmit || !lifetime.current.active || lifetime.current.saving) return;
    setError('');
    setForm(values);
    setDialog({ action, title, row });
  };
  const fields = dialog ? careFields(dialog.action, w, form) : [];
  const needsPatient =
    dialog &&
    ['create_appointment', 'create_authorization', 'create_surgical_case'].includes(dialog.action);
  const setField = (key, value) =>
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === 'patientId' ? { visitId: '', regulationRequestId: '' } : {}),
    }));
  const save = async (event) => {
    event.preventDefault();
    if (!dialog || !canSubmit || !lifetime.current.active || lifetime.current.saving) return;
    if (needsPatient && !form.patientId) return setError('Selecione o paciente cadastrado.');
    lifetime.current.saving = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { ...form, area, unitId };
      for (const field of fields)
        if (field.type === 'datetime-local' && payload[field.key])
          payload[field.key] = new Date(payload[field.key]).toISOString();
      const result = await careOperation(dialog.action, payload);
      if (!lifetime.current.active) return;
      const message =
        dialog.action === 'check_in'
          ? `${result.idempotent ? 'Episódio existente reutilizado' : 'Chegada registrada'}: ${result.visit?.visit_number || ''}${result.ticket ? ` • senha ${result.ticket.ticket_code}` : ''}.`
          : dialog.action === 'release_bed'
            ? 'Saída registrada. O leito aguarda higienização; o episódio clínico não foi encerrado.'
            : 'Operação registrada com referência e histórico preservados.';
      setDialog(null);
      setForm({});
      await load(unitId);
      if (lifetime.current.active) setNotice(message);
    } catch (err) {
      if (lifetime.current.active)
        setError(err.message || 'Não foi possível salvar. Os campos foram mantidos para revisão.');
    } finally {
      lifetime.current.saving = false;
      if (lifetime.current.active) setBusy(false);
    }
  };
  const showHistory = async (entityType, row) => {
    if (!contextReady || !lifetime.current.active || busy) return;
    const request = ++lifetime.current.historyRequest;
    setError('');
    try {
      const result = await careOperation('history', { area, unitId, entityType, entityId: row.id });
      if (lifetime.current.active && request === lifetime.current.historyRequest)
        setHistory(result.events || []);
    } catch (err) {
      if (lifetime.current.active && request === lifetime.current.historyRequest)
        setError(err.message);
    }
  };
  const actionButton = (label, action, values, row = null) => (
    <Button
      key={`${action}-${label}`}
      type="button"
      variant="outline"
      size="sm"
      disabled={!canSubmit}
      onClick={() => open(action, label, values, row)}
    >
      {label}
    </Button>
  );
  const identity = (row) => (
    <p className="mt-1 text-xs text-muted-foreground">{carePatientLabel(row)}</p>
  );
  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow="Operação hospitalar • Preparação local"
        title={config.title}
        description={config.description}
        action={
          <div className="flex flex-wrap gap-2">
            <ActiveUnitSummary units={units} />
            <Button
              variant="outline"
              onClick={() => load(unitId)}
              disabled={loading || busy || Boolean(dialog)}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'motion-safe:animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        }
      />
      <div className="status-warning mb-4 rounded-xl border p-3 text-sm">
        Preparação local: validação institucional, homologação externa e liberação para produção
        ainda não foram comprovadas. Decisões e atos assistenciais permanecem com a equipe
        responsável.
      </div>
      <nav aria-label="Jornadas relacionadas" className="mb-4 flex flex-wrap gap-2">
        {Object.entries(CARE_AREAS)
          .filter(([key]) => key !== area && hasPermission(`screen.${key}`))
          .map(([key, item]) => (
            <Button key={key} size="sm" variant="ghost" asChild>
              <Link to={item.path}>
                {item.title}
                <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          ))}
      </nav>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"
        >
          {notice}
        </p>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {area === 'scheduling' && (
          <>
            {['main', 'slots', 'resources'].map((key) => (
              <Button
                key={key}
                variant={tab === key ? 'default' : 'outline'}
                onClick={() => setTab(key)}
              >
                {key === 'main' ? 'Marcações' : key === 'slots' ? 'Oferta de horários' : 'Recursos'}
              </Button>
            ))}
            {canManage && (
              <>
                {actionButton('Novo agendamento', 'create_appointment', {
                  appointmentType: 'consultation',
                })}
                {actionButton('Nova oferta', 'create_slot', { status: 'open' })}
                {actionButton('Novo recurso', 'create_resource', {
                  resourceType: 'consultation_room',
                })}
              </>
            )}
          </>
        )}
        {area === 'guides' &&
          canManage &&
          actionButton('Nova guia', 'create_authorization', {
            authorizationType: 'procedure',
            payerType: 'SUS',
            instrument: 'other',
          })}
        {area === 'beds' && canManage && actionButton('Novo leito', 'create_bed', {})}
        {area === 'surgery' && canManage && (
          <>
            {actionButton('Novo caso cirúrgico', 'create_surgical_case', {})}
            {actionButton('Cadastrar sala', 'create_resource', { resourceType: 'operating_room' })}
          </>
        )}
      </div>
      <div className="mb-4 grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <label className="text-sm">
          Buscar
          <input
            className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Paciente, prontuário, procedimento ou recurso"
          />
        </label>
        <label className="text-sm">
          A partir de
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
          />
        </label>
        <label className="text-sm">
          Até
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
          />
        </label>
      </div>
      {loading ? (
        <p role="status" className="p-6 text-sm text-muted-foreground">
          Carregando registros autorizados...
        </p>
      ) : !contextReady ? (
        <p className="p-6 text-sm text-muted-foreground">
          Registros indisponíveis. Confira o acesso à unidade e tente atualizar.
        </p>
      ) : (
        <section className="space-y-3" aria-label="Registros da operação">
          {page.rows.map((row) => (
            <article key={row.id} className="min-w-0 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold">
                    {collection === 'resources' || collection === 'beds'
                      ? `${row.code} • ${row.name}`
                      : collection === 'slots'
                        ? `${careDateTime(row.starts_at)} → ${careDateTime(row.ends_at)}`
                        : `${row.procedure_name || row.specialty || 'Atendimento'}${row.appointment_number ? ` • ${row.appointment_number}` : row.case_number ? ` • ${row.case_number}` : ''}`}
                  </h2>
                  {row.patient_id && identity(row)}
                  {collection === 'appointments' && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {careDateTime(row.scheduled_start)} •{' '}
                      {CARE_TYPES[row.appointment_type] || row.appointment_type}
                      {row.visit_id ? ' • Episódio vinculado' : ''}
                    </p>
                  )}
                  {collection === 'slots' && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {(w.resources || []).find((r) => r.id === row.resource_id)?.name || 'Recurso'}{' '}
                      • Cota {row.capacity} • {row.booked} marcação(ões) • {row.remaining} vaga(s)
                    </p>
                  )}
                  {collection === 'authorizations' && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {row.procedure_code} • {row.instrument} • Autorizada:{' '}
                      {row.authorized_quantity || 0} • Vinculada: {row.used_quantity || 0} • Saldo:{' '}
                      {row.remaining_quantity || 0}
                      <br />
                      {row.authorization_number || 'Sem decisão documentada'} •{' '}
                      {row.valid_from || '—'} a {row.valid_to || '—'}
                      {row.validity_expired ? ' • Vigência encerrada' : ''}
                    </p>
                  )}
                  {collection === 'surgeries' && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {row.room_name} • {careDateTime(row.scheduled_at)} →{' '}
                      {careDateTime(row.scheduled_end)}
                    </p>
                  )}
                </div>
                <StatusBadge>
                  {CARE_STATUS[row.availability_status || row.status] || row.status}
                </StatusBadge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {collection === 'appointments' &&
                  area === 'scheduling' &&
                  canManage &&
                  (row.available_transitions || []).map((status) =>
                    actionButton(
                      CARE_STATUS[status],
                      'set_appointment_status',
                      { appointmentId: row.id, status },
                      row,
                    ),
                  )}
                {collection === 'appointments' &&
                  area === 'attendance' &&
                  canManage &&
                  !['cancelled', 'no_show', 'completed'].includes(row.status) &&
                  actionButton(
                    row.visit_id ? 'Rever recepção / senha' : 'Recepcionar e abrir atendimento',
                    'check_in',
                    { appointmentId: row.id },
                    row,
                  )}
                {row.visit_id && hasPermission('screen.clinical') && (
                  <Button size="sm" variant="outline" asChild>
                    <Link to={careLink(row)}>Abrir episódio no PEP</Link>
                  </Button>
                )}
                {collection === 'slots' &&
                  canManage &&
                  actionButton(
                    'Alterar oferta / bloqueio',
                    'set_slot_status',
                    { slotId: row.id, status: row.status },
                    row,
                  )}
                {collection === 'resources' &&
                  canManage &&
                  actionButton(
                    'Disponibilidade',
                    'set_resource_status',
                    { resourceId: row.id, status: row.status },
                    row,
                  )}
                {collection === 'authorizations' &&
                  canManage &&
                  ['pending', 'authorized'].includes(row.status) &&
                  actionButton(
                    'Registrar decisão recebida',
                    'set_authorization_status',
                    {
                      authorizationId: row.id,
                      status: row.status === 'authorized' ? 'cancelled' : 'authorized',
                    },
                    row,
                  )}
                {collection === 'surgeries' &&
                  canManage &&
                  (row.available_transitions || []).map((status) =>
                    actionButton(
                      CARE_STATUS[status],
                      'set_surgical_status',
                      { caseId: row.id, status },
                      row,
                    ),
                  )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!contextReady || busy}
                  onClick={() =>
                    showHistory(
                      {
                        appointments: 'CareAppointment',
                        slots: 'CareScheduleSlot',
                        resources: 'CareResource',
                        authorizations: 'CareAuthorization',
                        surgeries: 'SurgicalCase',
                        beds: 'BedResource',
                      }[collection],
                      row,
                    )
                  }
                >
                  <History className="mr-1 h-4 w-4" />
                  Histórico
                </Button>
              </div>
              {collection === 'beds' && (
                <div className="mt-3 rounded-lg bg-muted/20 p-3">
                  {(w.occupancies || [])
                    .filter((item) => item.bed_id === row.id && item.status === 'active')
                    .map((occupancy) => (
                      <div key={occupancy.id}>
                        <p className="text-sm">{carePatientLabel(occupancy)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Episódio{' '}
                          {(w.visits || []).find((visit) => visit.id === occupancy.visit_id)
                            ?.visit_number || occupancy.visit_id}
                        </p>
                        {canManage && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {actionButton(
                              'Registrar saída → higienização',
                              'release_bed',
                              { occupancyId: occupancy.id },
                              occupancy,
                            )}
                            {actionButton(
                              'Transferir para outro leito',
                              'transfer_bed',
                              { occupancyId: occupancy.id },
                              occupancy,
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  {canManage && ['available', 'reserved'].includes(row.availability_status) && (
                    <div className="flex flex-wrap gap-2">
                      {actionButton(
                        'Ocupar leito',
                        'occupy_bed',
                        { bedId: row.id, visitId: row.reserved_visit_id || '' },
                        row,
                      )}
                      {row.availability_status === 'available' &&
                        actionButton('Reservar', 'reserve_bed', { bedId: row.id }, row)}
                    </div>
                  )}
                  {canManage && row.availability_status !== 'occupied' && (
                    <div className="mt-2">
                      {actionButton(
                        row.availability_status === 'cleaning'
                          ? 'Conferir limpeza e liberar'
                          : 'Disponibilidade / cancelar reserva',
                        'set_bed_availability',
                        {
                          bedId: row.id,
                          status: row.availability_status === 'cleaning' ? 'available' : 'blocked',
                        },
                        row,
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
          {!page.rows.length && (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Nenhum registro neste recorte. Cadastros e vínculos precisam corresponder à unidade
              selecionada.
            </p>
          )}
          <PageNavigation {...page} />
        </section>
      )}
      <TaskDrawer
        open={Boolean(dialog) && contextReady}
        onOpenChange={(value) => {
          if (!value && !busy) setDialog(null);
        }}
        title={dialog?.title || 'Operação'}
        busy={busy}
      >
        {dialog && (
          <form onSubmit={save} className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Unidade: {w.unit?.code || w.unit?.name || 'Unidade selecionada'}. A operação não
              altera permissões nem substitui decisão clínica.
            </p>
            {dialog.row?.patient_id && (
              <div className="rounded-lg border bg-muted/20 p-3">{identity(dialog.row)}</div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {needsPatient && (
              <CarePatientPicker
                area={area}
                unitId={unitId}
                value={form.patientId || ''}
                onChange={(value) => setField('patientId', value)}
              />
            )}
            <OperationalFields fields={fields} values={form} onChange={setField} />
            {dialog.action === 'set_surgical_status' && (
              <p className="text-xs text-muted-foreground">
                Registre a conferência realizada pela equipe. O sistema verifica vínculos e
                disponibilidade, não aptidão clínica.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Cancelar
              </Button>
              <Button disabled={!canSubmit}>
                {busy ? 'Registrando...' : 'Confirmar registro'}
              </Button>
            </div>
          </form>
        )}
      </TaskDrawer>
      <TaskDrawer
        open={history !== null && contextReady}
        onOpenChange={(value) => {
          if (!value) setHistory(null);
        }}
        title="Histórico operacional"
        description="Consulta dos eventos autorizados da operação selecionada."
      >
        {(history || []).map((entry) => (
          <div key={entry.id} className="mb-3 rounded-lg border p-3 text-sm">
            <p className="font-medium">{entry.action}</p>
            <p>
              {careDateTime(entry.occurred_at)} • {entry.actor_name || entry.actor_user_id}
            </p>
            <p className="mt-1 text-muted-foreground">
              {CARE_STATUS[entry.from_status] || entry.from_status || '—'} →{' '}
              {CARE_STATUS[entry.to_status] || entry.to_status || '—'}
            </p>
            {entry.summary && <p className="mt-1">{entry.summary}</p>}
          </div>
        ))}
        {history?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhum evento registrado nesta etapa. Histórico anterior não foi fabricado.
          </p>
        )}
      </TaskDrawer>
    </div>
  );
}
