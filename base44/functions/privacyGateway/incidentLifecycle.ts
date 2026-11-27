// Security incident response (LGPD art. 48; Resolução CD/ANPD nº 15/2024).
// Pure rules: the gateway loads and saves; this module decides deadlines and transitions.

export const INCIDENT_DEADLINE_BASIS =
  'Resolução CD/ANPD nº 15/2024: comunicação à ANPD e aos titulares em até 3 dias úteis contados da ciência do incidente que possa acarretar risco ou dano relevante. Prazo calculado de forma conservadora (só sábados e domingos são descontados; feriados não), no horário de Brasília. A obrigação concreta depende da avaliação do encarregado.';

const BRT_OFFSET_MS = 3 * 3600000; // America/Sao_Paulo, no daylight saving since 2019.

/** End of the Nth business day (Mon–Fri) after the day of `fromIso`, Brasília time, as UTC ISO. */
export function businessDeadline(fromIso: string, businessDays = 3) {
  const start = new Date(fromIso);
  if (Number.isNaN(start.getTime())) throw new Error('Data de ciência do incidente inválida.');
  const local = new Date(start.getTime() - BRT_OFFSET_MS);
  const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
  let counted = 0;
  while (counted < businessDays) {
    day.setUTCDate(day.getUTCDate() + 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) counted++;
  }
  // 23:59:59.999 Brasília on that day.
  return new Date(day.getTime() + 86400000 - 1 + BRT_OFFSET_MS).toISOString();
}

function businessDaysLeft(nowIso: string, dueIso: string) {
  const now = new Date(nowIso).getTime();
  const due = new Date(dueIso).getTime();
  if (now > due) return 0;
  let left = 0;
  const cursor = new Date(now - BRT_OFFSET_MS);
  const last = new Date(due - BRT_OFFSET_MS);
  cursor.setUTCHours(0, 0, 0, 0);
  last.setUTCHours(0, 0, 0, 0);
  while (cursor < last) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) left++;
  }
  return left;
}

function channelState(
  required: boolean,
  assessed: boolean,
  dueAt: string,
  doneAt: string,
  now: string,
) {
  if (doneAt)
    return {
      state: 'done',
      due_at: dueAt,
      done_at: doneAt,
      late: Boolean(dueAt && doneAt > dueAt),
    };
  if (!assessed) return { state: 'undetermined', due_at: dueAt, done_at: '' };
  if (!required) return { state: 'not_required', due_at: '', done_at: '' };
  if (now > dueAt) return { state: 'overdue', due_at: dueAt, done_at: '' };
  return {
    state: 'pending',
    due_at: dueAt,
    done_at: '',
    business_days_left: businessDaysLeft(now, dueAt),
  };
}

/** Deadline view of one incident for the response panel. */
export function incidentDeadlines(incident: any, now = new Date().toISOString()) {
  const assessed =
    Boolean(incident.assessed_at) ||
    ['notification', 'remediation', 'closed'].includes(incident.status);
  const dueAt =
    incident.anpd_due_at || (incident.detected_at ? businessDeadline(incident.detected_at) : '');
  return {
    assessed,
    anpd: channelState(
      Boolean(incident.anpd_notification_required),
      assessed,
      dueAt,
      incident.anpd_notified_at || '',
      now,
    ),
    data_subjects: channelState(
      Boolean(incident.data_subject_notification_required),
      assessed,
      dueAt,
      incident.data_subjects_notified_at || '',
      now,
    ),
  };
}

const text = (value: any) => String(value ?? '').trim();
const RISK = ['low', 'medium', 'high', 'critical'];

function pendingNotifications(incident: any) {
  const missing = [];
  if (incident.anpd_notification_required && !incident.anpd_notified_at) missing.push('ANPD');
  if (incident.data_subject_notification_required && !incident.data_subjects_notified_at)
    missing.push('titulares');
  return missing;
}

/**
 * Validates one step of the response and returns the fields to save plus the audit payload.
 * Steps: contain (open) → assess (contained) → notify (notification, once per channel) → close (remediation).
 */
export function planIncidentStep(
  incident: any,
  step: string,
  p: any,
  now = new Date().toISOString(),
) {
  const status = incident.status;
  if (status === 'closed') throw new Error('Incidente encerrado não pode ser alterado.');

  if (step === 'contain') {
    if (status !== 'open') throw new Error('A contenção só é registrada em incidente aberto.');
    const actions = text(p.containment_actions);
    if (actions.length < 10)
      throw new Error('Descreva as ações de contenção (mínimo 10 caracteres).');
    const changes = { status: 'contained', containment_actions: actions, contained_at: now };
    return {
      changes,
      event: 'security_incident_contained',
      title: 'Incidente contido',
      audit: changes,
    };
  }

  if (step === 'assess') {
    if (status !== 'contained')
      throw new Error('Registre a contenção antes da avaliação de risco.');
    const rationale = text(p.assessment_rationale);
    if (rationale.length < 20)
      throw new Error('Fundamente a avaliação de risco e dano (mínimo 20 caracteres).');
    if (!RISK.includes(p.risk_level)) throw new Error('Informe o nível de risco.');
    const estimate = Number(p.affected_subjects_estimate ?? 0);
    if (!Number.isInteger(estimate) || estimate < 0)
      throw new Error('Informe a estimativa de titulares afetados.');
    const anpd = p.anpd_notification_required === true;
    const subjects = p.data_subject_notification_required === true;
    const personal = p.contains_personal_data === true;
    if ((anpd || subjects) && !personal)
      throw new Error('Comunicação à ANPD ou aos titulares pressupõe dados pessoais envolvidos.');
    const changes: any = {
      status: anpd || subjects ? 'notification' : 'remediation',
      assessment_rationale: rationale,
      assessed_at: now,
      risk_level: p.risk_level,
      affected_subjects_estimate: estimate,
      contains_personal_data: personal,
      contains_sensitive_data: p.contains_sensitive_data === true,
      anpd_notification_required: anpd,
      data_subject_notification_required: subjects,
      // Always counted from when the incident became known, never typed by the user.
      anpd_due_at: businessDeadline(incident.detected_at),
      notification_deadline_basis: INCIDENT_DEADLINE_BASIS,
    };
    return {
      changes,
      event: 'security_incident_assessed',
      title:
        anpd || subjects
          ? 'Incidente avaliado: comunicação exigida'
          : 'Incidente avaliado: sem comunicação',
      audit: changes,
    };
  }

  if (step === 'notify') {
    if (status !== 'notification') throw new Error('O incidente não está na etapa de comunicação.');
    const channel =
      p.channel === 'anpd' ? 'anpd' : p.channel === 'data_subjects' ? 'data_subjects' : '';
    if (!channel) throw new Error('Informe se a comunicação foi à ANPD ou aos titulares.');
    const required =
      channel === 'anpd'
        ? incident.anpd_notification_required
        : incident.data_subject_notification_required;
    if (!required) throw new Error('A avaliação não indicou esta comunicação.');
    if (channel === 'anpd' ? incident.anpd_notified_at : incident.data_subjects_notified_at)
      throw new Error('Esta comunicação já foi registrada.');
    const notifiedAt = text(p.notified_at) || now;
    const at = new Date(notifiedAt);
    if (Number.isNaN(at.getTime())) throw new Error('Data da comunicação inválida.');
    const atIso = at.toISOString();
    if (atIso > now) throw new Error('A comunicação não pode ter data futura.');
    if (atIso < new Date(incident.detected_at).toISOString())
      throw new Error('A comunicação não pode ser anterior à ciência do incidente.');
    const reference = text(p.reference);
    if (reference.length < 3)
      throw new Error(
        channel === 'anpd'
          ? 'Informe o número do protocolo da comunicação à ANPD.'
          : 'Informe o meio e o alcance da comunicação aos titulares.',
      );
    const due = incident.anpd_due_at || businessDeadline(incident.detected_at);
    const late = atIso > due;
    const lateJustification = text(p.late_justification);
    if (late && lateJustification.length < 20)
      throw new Error('Comunicação fora do prazo: justifique o atraso (mínimo 20 caracteres).');
    const changes: any =
      channel === 'anpd'
        ? { anpd_notified_at: atIso, anpd_protocol: reference }
        : { data_subjects_notified_at: atIso, data_subject_notification_method: reference };
    if (late)
      changes.notification_late_justification = [
        text(incident.notification_late_justification),
        lateJustification,
      ]
        .filter(Boolean)
        .join(' | ');
    if (!pendingNotifications({ ...incident, ...changes }).length) changes.status = 'remediation';
    return {
      changes,
      event:
        channel === 'anpd'
          ? 'security_incident_anpd_notified'
          : 'security_incident_subjects_notified',
      title:
        channel === 'anpd'
          ? 'Comunicação do incidente à ANPD registrada'
          : 'Comunicação do incidente aos titulares registrada',
      audit: {
        channel,
        notified_at: atIso,
        reference,
        due_at: due,
        late,
        late_justification: late ? lateJustification : '',
      },
    };
  }

  if (step === 'close') {
    if (status !== 'remediation')
      throw new Error('Só é possível encerrar após avaliação e comunicações exigidas.');
    const missing = pendingNotifications(incident);
    if (missing.length) throw new Error(`Comunicação pendente: ${missing.join(' e ')}.`);
    const rootCause = text(p.root_cause);
    const corrective = text(p.corrective_actions);
    if (rootCause.length < 10) throw new Error('Registre a causa raiz (mínimo 10 caracteres).');
    if (corrective.length < 10)
      throw new Error('Registre as ações corretivas (mínimo 10 caracteres).');
    const changes = {
      status: 'closed',
      root_cause: rootCause,
      corrective_actions: corrective,
      closed_at: now,
    };
    return {
      changes,
      event: 'security_incident_closed',
      title: 'Incidente encerrado',
      audit: changes,
    };
  }

  throw new Error('Etapa de resposta a incidente desconhecida.');
}
