import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { advanceSecurityIncident } from '@/modules/privacy/services/privacyService';

const fieldClass = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const dt = (value) => (value ? new Date(value).toLocaleString('pt-BR') : '—');
const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
const STATUS = {
  open: 'Aberto',
  contained: 'Contido',
  investigation: 'Em investigação',
  notification: 'Em comunicação',
  remediation: 'Em remediação',
  closed: 'Encerrado',
};
const RISK = { low: 'Baixo', medium: 'Médio', high: 'Alto', critical: 'Crítico' };
const STEPS = [
  ['open', 'Registrado'],
  ['contained', 'Contido'],
  ['assessed', 'Avaliado'],
  ['notified', 'Comunicado'],
  ['closed', 'Encerrado'],
];
const ORDER = {
  open: 0,
  contained: 1,
  investigation: 1,
  notification: 2,
  remediation: 3,
  closed: 4,
};

function DeadlineChip({ label, info }) {
  if (!info) return null;
  const tone = {
    overdue: 'status-danger',
    pending: 'status-warning',
    done: info.late ? 'status-warning' : 'status-success',
  }[info.state];
  const text = {
    undetermined: 'definida na avaliação de risco',
    not_required: 'não exigida pela avaliação',
    pending: `prazo até ${dt(info.due_at)} (${info.business_days_left} dia(s) útil(eis) restante(s))`,
    overdue: `PRAZO VENCIDO em ${dt(info.due_at)}`,
    done: `comunicada em ${dt(info.done_at)}${info.late ? ' — fora do prazo, com justificativa' : ''}`,
  }[info.state];
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs ${tone || 'text-muted-foreground'}`}>
      <strong>{label}:</strong> {text}
    </span>
  );
}

function Stepper({ status }) {
  const reached = ORDER[status] ?? 0;
  return (
    <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Etapas da resposta">
      {STEPS.map(([key, label], index) => {
        const done = index <= reached;
        const Icon = done ? CheckCircle2 : Circle;
        return (
          <li
            key={key}
            className={`flex items-center gap-1 ${done ? 'font-medium' : 'text-muted-foreground'}`}
          >
            <Icon className={`h-3.5 w-3.5 ${done ? 'text-emerald-600' : ''}`} />
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function Field({ label, children }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Check({ checked, onChange, children }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** The next response step for one incident, as an inline form. */
function NextStep({ incident, busy, onSubmit }) {
  const d = incident.deadlines || {};
  const [form, setForm] = useState(() => ({
    containment_actions: incident.containment_actions || '',
    risk_level: incident.risk_level || 'medium',
    affected_subjects_estimate: String(incident.affected_subjects_estimate ?? 0),
    contains_personal_data: Boolean(incident.contains_personal_data),
    contains_sensitive_data: Boolean(incident.contains_sensitive_data),
    anpd_notification_required: Boolean(incident.anpd_notification_required),
    data_subject_notification_required: Boolean(incident.data_subject_notification_required),
    assessment_rationale: '',
    channel: d.anpd?.state === 'pending' || d.anpd?.state === 'overdue' ? 'anpd' : 'data_subjects',
    notified_at: localNow(),
    reference: '',
    late_justification: '',
    root_cause: incident.root_cause || '',
    corrective_actions: incident.corrective_actions || '',
  }));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const submit = (step, fields) => (e) => {
    e.preventDefault();
    onSubmit(step, fields);
  };

  if (incident.status === 'open')
    return (
      <form
        className="space-y-3"
        onSubmit={submit('contain', { containment_actions: form.containment_actions })}
      >
        <Field label="Ações de contenção executadas">
          <textarea
            required
            className={`${fieldClass} min-h-20 py-2`}
            value={form.containment_actions}
            onChange={(e) => set({ containment_actions: e.target.value })}
          />
        </Field>
        <Button size="sm" disabled={busy}>
          Registrar contenção
        </Button>
      </form>
    );

  if (incident.status === 'contained' || incident.status === 'investigation')
    return (
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={submit('assess', {
          ...form,
          affected_subjects_estimate: Number(form.affected_subjects_estimate || 0),
        })}
      >
        <Field label="Nível de risco">
          <select
            className={fieldClass}
            value={form.risk_level}
            onChange={(e) => set({ risk_level: e.target.value })}
          >
            {Object.entries(RISK).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Titulares afetados (estimativa)">
          <Input
            type="number"
            min="0"
            value={form.affected_subjects_estimate}
            onChange={(e) => set({ affected_subjects_estimate: e.target.value })}
          />
        </Field>
        <div className="space-y-2 sm:col-span-2">
          <Check
            checked={form.contains_personal_data}
            onChange={(v) => set({ contains_personal_data: v })}
          >
            Envolve dados pessoais
          </Check>
          <Check
            checked={form.contains_sensitive_data}
            onChange={(v) => set({ contains_sensitive_data: v })}
          >
            Envolve dados pessoais sensíveis (ex.: saúde)
          </Check>
          <Check
            checked={form.anpd_notification_required}
            onChange={(v) => set({ anpd_notification_required: v })}
          >
            Risco ou dano relevante: comunicar à ANPD
          </Check>
          <Check
            checked={form.data_subject_notification_required}
            onChange={(v) => set({ data_subject_notification_required: v })}
          >
            Comunicar aos titulares afetados
          </Check>
        </div>
        <div className="sm:col-span-2">
          <Field label="Fundamentação da avaliação de risco e dano">
            <textarea
              required
              className={`${fieldClass} min-h-20 py-2`}
              value={form.assessment_rationale}
              onChange={(e) => set({ assessment_rationale: e.target.value })}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Button size="sm" disabled={busy}>
            Registrar avaliação
          </Button>
        </div>
      </form>
    );

  if (incident.status === 'notification') {
    const pending = [
      ['anpd', 'ANPD', d.anpd],
      ['data_subjects', 'Titulares', d.data_subjects],
    ].filter(([, , info]) => info?.state === 'pending' || info?.state === 'overdue');
    const channel = pending.some(([key]) => key === form.channel) ? form.channel : pending[0]?.[0];
    const overdue = pending.find(([key]) => key === channel)?.[2]?.state === 'overdue';
    return (
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={submit('notify', {
          channel,
          notified_at: new Date(form.notified_at).toISOString(),
          reference: form.reference,
          late_justification: form.late_justification,
        })}
      >
        <Field label="Comunicação a registrar">
          <select
            className={fieldClass}
            value={channel}
            onChange={(e) => set({ channel: e.target.value })}
          >
            {pending.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Data e hora da comunicação">
          <Input
            type="datetime-local"
            required
            value={form.notified_at}
            onChange={(e) => set({ notified_at: e.target.value })}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field
            label={
              channel === 'anpd'
                ? 'Número do protocolo na ANPD'
                : 'Meio e alcance (ex.: carta e e-mail aos 40 titulares)'
            }
          >
            <Input
              required
              value={form.reference}
              onChange={(e) => set({ reference: e.target.value })}
            />
          </Field>
        </div>
        {overdue && (
          <div className="sm:col-span-2">
            <Field label="Justificativa do atraso (obrigatória fora do prazo)">
              <textarea
                required
                className={`${fieldClass} min-h-16 py-2`}
                value={form.late_justification}
                onChange={(e) => set({ late_justification: e.target.value })}
              />
            </Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <Button size="sm" disabled={busy || !channel}>
            Registrar comunicação
          </Button>
        </div>
      </form>
    );
  }

  if (incident.status === 'remediation')
    return (
      <form
        className="space-y-3"
        onSubmit={submit('close', {
          root_cause: form.root_cause,
          corrective_actions: form.corrective_actions,
        })}
      >
        <Field label="Causa raiz">
          <textarea
            required
            className={`${fieldClass} min-h-16 py-2`}
            value={form.root_cause}
            onChange={(e) => set({ root_cause: e.target.value })}
          />
        </Field>
        <Field label="Ações corretivas">
          <textarea
            required
            className={`${fieldClass} min-h-16 py-2`}
            value={form.corrective_actions}
            onChange={(e) => set({ corrective_actions: e.target.value })}
          />
        </Field>
        <Button size="sm" disabled={busy}>
          Encerrar incidente
        </Button>
      </form>
    );
  return null;
}

const NEXT_LABEL = {
  open: 'Registrar contenção',
  contained: 'Avaliar risco e dano',
  investigation: 'Avaliar risco e dano',
  notification: 'Registrar comunicação',
  remediation: 'Encerrar incidente',
};

/**
 * Security incident response: containment, risk assessment, ANPD/data subject notification with
 * the 3-business-day deadline computed by the server, and closure with root cause.
 */
export default function IncidentResponsePanel({ organizationId, incidents, canManage, onChanged }) {
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const active = incidents.filter((i) => i.status !== 'closed');
  const closed = incidents.filter((i) => i.status === 'closed');

  const advance = async (incident, step, fields) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await advanceSecurityIncident({
        organizationId,
        id: incident.id,
        step,
        ...fields,
      });
      setNotice(
        `${incident.incident_number}: ${STATUS[result.status] || result.status}. Etapa assinada e registrada no livro de auditoria.`,
      );
      setOpenId('');
      await onChanged();
    } catch (e) {
      setError(e.message || 'Não foi possível registrar a etapa.');
    } finally {
      setBusy(false);
    }
  };

  const card = (incident) => (
    <li key={incident.id} className="rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-medium">
            {incident.incident_number} — {incident.title}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Risco {(RISK[incident.risk_level] || incident.risk_level || '').toLowerCase()} ·
            detectado em {dt(incident.detected_at)}
            {incident.affected_subjects_estimate
              ? ` · ${incident.affected_subjects_estimate} titular(es) estimados`
              : ''}
          </p>
        </div>
        <span className="rounded-full border px-2 py-0.5 text-xs">
          {STATUS[incident.status] || incident.status}
        </span>
      </div>
      <Stepper status={incident.status} />
      <div className="mt-3 flex flex-wrap gap-2">
        <DeadlineChip label="ANPD" info={incident.deadlines?.anpd} />
        <DeadlineChip label="Titulares" info={incident.deadlines?.data_subjects} />
      </div>
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Registro da resposta</summary>
        <dl className="mt-2 grid gap-1">
          {[
            ['Contenção', incident.containment_actions, incident.contained_at],
            ['Avaliação', incident.assessment_rationale, incident.assessed_at],
            ['Protocolo ANPD', incident.anpd_protocol, incident.anpd_notified_at],
            [
              'Comunicação aos titulares',
              incident.data_subject_notification_method,
              incident.data_subjects_notified_at,
            ],
            ['Justificativa de atraso', incident.notification_late_justification, ''],
            ['Causa raiz', incident.root_cause, ''],
            ['Ações corretivas', incident.corrective_actions, incident.closed_at],
          ]
            .filter(([, value]) => value)
            .map(([label, value, at]) => (
              <div key={label}>
                <dt className="inline font-semibold">{label}: </dt>
                <dd className="inline">
                  {value}
                  {at ? ` (${dt(at)})` : ''}
                </dd>
              </div>
            ))}
        </dl>
      </details>
      {canManage && incident.status !== 'closed' && (
        <div className="mt-3">
          {openId === incident.id ? (
            <div className="rounded-lg border bg-muted/20 p-3">
              <NextStep
                incident={incident}
                busy={busy}
                onSubmit={(step, fields) => advance(incident, step, fields)}
              />
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                type="button"
                onClick={() => setOpenId('')}
              >
                Cancelar
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setOpenId(incident.id)}>
              {NEXT_LABEL[incident.status]}
            </Button>
          )}
        </div>
      )}
    </li>
  );

  const overdue = active.filter((i) =>
    [i.deadlines?.anpd?.state, i.deadlines?.data_subjects?.state].includes('overdue'),
  ).length;

  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
        <AlertTriangle className="h-5 w-5 text-amber-600" />
        Resposta a incidentes
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Contenção → avaliação de risco → comunicação à ANPD e aos titulares (3 dias úteis da
        ciência) → encerramento com causa raiz. Cada etapa é assinada e vai ao livro de auditoria.
      </p>
      {overdue > 0 && (
        <p role="alert" className="status-danger mt-3 rounded-lg border p-2 text-sm">
          <Clock className="mr-1 inline h-4 w-4" />
          {overdue} incidente(s) com prazo de comunicação vencido.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="status-success mt-3 rounded-lg border p-2 text-sm">
          {notice}
        </p>
      )}
      {active.length ? (
        <ul className="mt-4 space-y-3">{active.map(card)}</ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum incidente em andamento.</p>
      )}
      {closed.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            Encerrados ({closed.length})
          </summary>
          <ul className="mt-3 space-y-3">{closed.map(card)}</ul>
        </details>
      )}
      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        Prazo calculado de forma conservadora (só fins de semana descontados) a partir da detecção.
        A obrigação concreta de comunicar depende da avaliação do Encarregado de Dados; o ETHRA não
        envia nada à ANPD — o protocolo é registrado após o envio pelo canal oficial.
      </p>
    </section>
  );
}
