import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  HeartPulse,
  RefreshCw,
  ArrowRight,
  Users,
  Clock,
  ClipboardCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import PageNavigation from '@/components/common/PageNavigation';
import usePagination from '@/hooks/usePagination';
import { clinicalGreeting, clinicianDisplayName, validTimeZone } from '../config/clinicalGreeting';

const buckets = [
  ['my_open_visits', 'Em aberto'],
  ['waiting_visits', 'Aguardando você'],
  ['in_progress_visits', 'Em atendimento'],
  ['today_appointments', 'Agenda de hoje'],
  ['completed_visits', 'Concluídos'],
];
const labels = {
  waiting: 'Recepcionado • aguardando',
  in_progress: 'Em atendimento',
  other_open: 'Episódio aberto',
  completed: 'Encerrado',
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  arrived: 'Recepcionado',
  in_service: 'Em atendimento',
  cancelled: 'Cancelado',
  no_show: 'Não compareceu',
};
function Metric({ label, value, icon: Icon }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <p className="text-xs font-medium">{label}</p>
        <Icon className="h-4 w-4" />
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        {Number.isFinite(value) ? value : '—'}
      </p>
    </div>
  );
}
export default function PersonalClinicalHome({
  data,
  loading = false,
  error = '',
  onRefresh,
  onSelectPatient = null,
  onPeriodChange = null,
  period = null,
}) {
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState('my_open_visits');
  const zone = validTimeZone(data?.time_zone);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const rows = data?.worklists?.[tab] || [];
  const page = usePagination(
    rows,
    `${data?.unit?.id}:${data?.identity?.professional_id}:${tab}:${data?.date_from}:${data?.date_to}`,
    10,
  );
  const identity = data?.identity;
  const preview = identity?.status === 'preview';
  const linked = identity?.status === 'linked';
  const name = clinicianDisplayName(identity);
  const summary = data?.summary;
  const time = (value) =>
    value && Number.isFinite(Date.parse(value))
      ? new Date(value).toLocaleString('pt-BR', {
          timeZone: zone,
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : 'Horário não informado';
  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <section className="rounded-2xl border bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:flex">
              <HeartPulse className="h-6 w-6" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-muted-foreground">
                {preview
                  ? 'Prévia do perfil médico'
                  : linked
                    ? 'Meu trabalho • Médico'
                    : 'Minha jornada clínica'}
              </p>
              <h1 className="mt-2 font-heading text-2xl font-semibold sm:text-3xl">
                {name ? `${clinicalGreeting(now, zone)}, ${name}.` : 'Sua jornada clínica'}
              </h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {preview
                  ? 'Esta é uma simulação visual, não o acesso de um médico específico.'
                  : linked
                    ? `Seus pacientes e atendimentos na unidade ${data.unit?.code || 'selecionada'}.`
                    : 'Consulte os atendimentos vinculados ao seu contexto assistencial.'}
              </p>
              {summary && linked && (
                <p className="mt-2 text-sm font-medium">
                  Você tem {summary.waiting_visits} atendimento(s) aguardando e{' '}
                  {summary.in_progress_visits} em andamento.
                </p>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                {now.toLocaleDateString('pt-BR', {
                  timeZone: zone,
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}{' '}
                • {data?.unit?.name || 'Selecione a unidade'} • {zone}
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'motion-safe:animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </section>
      {loading ? (
        <div
          role="status"
          className="grid gap-3 sm:grid-cols-4"
          aria-label="Carregando atendimentos"
        >
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="h-24 animate-pulse rounded-xl border bg-muted/30" />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive"
        >
          {error}
          <p className="mt-2">
            A consulta não foi concluída; isso não significa ausência de pacientes.
          </p>
        </div>
      ) : !data ? (
        <p className="rounded-xl border p-5 text-sm">
          Selecione uma unidade no topo para carregar seu trabalho clínico.
        </p>
      ) : !summary ? (
        <div role="status" className="rounded-xl border bg-muted/10 p-5">
          <p className="font-medium">
            {preview
              ? 'Nenhuma identidade médica foi assumida'
              : 'Vínculo profissional precisa de atenção'}
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{data.message}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Meus episódios abertos"
              value={summary.my_open_visits}
              icon={HeartPulse}
            />
            <Metric
              label="Pacientes únicos em meus episódios"
              value={summary.my_unique_patients}
              icon={Users}
            />
            <Metric
              label="Aguardando meu atendimento"
              value={summary.waiting_visits}
              icon={Clock}
            />
            <Metric
              label="Episódios sem registro assinado"
              value={summary.without_signed_record}
              icon={ClipboardCheck}
            />
          </div>
          {summary.open_visits !== null && (
            <p className="text-xs text-muted-foreground">
              Visão autorizada da unidade: {summary.open_visits} episódio(s) aberto(s). Esse total é
              separado dos seus atendimentos.
            </p>
          )}
          {data.complete !== true && (
            <p role="status" className="status-warning rounded-lg border p-3 text-sm">
              Este recorte é parcial. Os números não representam necessariamente toda a unidade.
            </p>
          )}
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-4">
              <h2 className="font-heading text-lg font-semibold">
                {linked ? 'Seus pacientes e atendimentos' : 'Atendimentos vinculados à sua sessão'}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Cada linha representa um episódio ou uma marcação. Abrir o prontuário não cria nem
                inicia outro atendimento.
              </p>
              <div
                className="mt-3 flex flex-wrap gap-2"
                role="group"
                aria-label="Filtrar meus atendimentos"
              >
                {buckets.map(([key, label]) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={tab === key ? 'default' : 'ghost'}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                  >
                    {label}
                    <span className="ml-2 text-xs">{data.worklists?.[key]?.length ?? '—'}</span>
                  </Button>
                ))}
              </div>
              {tab === 'completed_visits' && onPeriodChange && (
                <div className="mt-3 flex flex-wrap gap-3">
                  <label className="text-xs">
                    De
                    <input
                      aria-label="Concluídos desde"
                      type="date"
                      value={period?.from || data.date_from}
                      className="ml-2 rounded-md border bg-background p-2"
                      onChange={(e) =>
                        onPeriodChange({ from: e.target.value, to: period?.to || data.date_to })
                      }
                    />
                  </label>
                  <label className="text-xs">
                    Até
                    <input
                      aria-label="Concluídos até"
                      type="date"
                      value={period?.to || data.date_to}
                      className="ml-2 rounded-md border bg-background p-2"
                      onChange={(e) =>
                        onPeriodChange({ from: period?.from || data.date_from, to: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}
            </div>
            <div className="divide-y">
              {page.rows.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-semibold">
                      {row.patient?.social_name ||
                        row.patient?.full_name ||
                        'Paciente não localizado'}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Prontuário {row.patient?.medical_record_number || 'não informado'} •
                      nascimento{' '}
                      {row.patient?.birth_date
                        ? new Date(`${row.patient.birth_date}T12:00:00Z`).toLocaleDateString(
                            'pt-BR',
                            { timeZone: 'UTC' },
                          )
                        : 'não informado'}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {row.visit_number || 'Agendamento'} •{' '}
                      {time(row.scheduled_start || row.started_at)}
                      {row.specialty ? ` • ${row.specialty}` : ''}
                    </p>
                    <p className="mt-2 inline-block rounded-full bg-muted px-2 py-1 text-xs">
                      {labels[row.work_status || row.status] || row.status}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {row.href ? (
                      onSelectPatient ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onSelectPatient(row.patient, row.visit_id || row.id)}
                        >
                          Abrir episódio
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" asChild>
                          <Link to={row.href}>
                            Abrir episódio
                            <ArrowRight className="ml-2 h-4 w-4" />
                          </Link>
                        </Button>
                      )
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        <CalendarClock className="mb-1 h-4 w-4" />
                        Aguardando vínculo do episódio pela recepção
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {!page.rows.length && (
                <div className="p-8 text-center">
                  <p className="font-medium">Nenhum atendimento atribuído a você neste recorte.</p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Novos vínculos aparecerão após o registro na agenda ou no episódio e a
                    atualização da consulta.
                  </p>
                </div>
              )}
            </div>
            <div className="p-4">
              <PageNavigation {...page} />
            </div>
          </section>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Assistência em preparação local. A lista organiza o trabalho; não define prioridade ou
        decisão clínica.
      </p>
    </div>
  );
}
