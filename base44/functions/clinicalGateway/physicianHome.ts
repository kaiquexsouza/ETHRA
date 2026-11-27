import { sessionAccess, requireUnit, has, readAll, deny } from './unitAccess.ts';
import { professionalChoicesForUser } from './professionalContext.ts';

export const ACTIVE_EPISODE_STATUSES = ['open', 'in_progress'];
export const SIGNED_RECORD_STATUSES = ['signed', 'amended'];
export function unitTimeZone(unit: any) {
  const configured = typeof unit.time_zone === 'string' ? unit.time_zone : '';
  try {
    if (configured) {
      new Intl.DateTimeFormat('pt-BR', { timeZone: configured }).format();
      return configured;
    }
  } catch {}
  return 'America/Sao_Paulo';
}
export function dayInZone(instant: any, timeZone: string) {
  if (!instant || !Number.isFinite(Date.parse(instant))) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const patientMini = (patient: any) => ({
  id: patient.id,
  full_name: patient.full_name,
  social_name: patient.social_name || '',
  birth_date: patient.birth_date || '',
  medical_record_number: patient.medical_record_number || '',
});
const validGrant = (grant: any, now: number) =>
  grant.status === 'active' &&
  (!grant.starts_at || Date.parse(grant.starts_at) <= now) &&
  (!grant.ends_at || Date.parse(grant.ends_at) >= now);
export async function clinicalHome(db: any, user: any, body: any) {
  const access = await sessionAccess(db, user);
  if (!has(access.permissions, 'screen.clinical'))
    throw deny('Seu perfil não possui acesso clínico.');
  const unit = requireUnit(access, String(body.unitId || ''));
  const timeZone = unitTimeZone(unit),
    now = new Date().toISOString(),
    today = dayInZone(now, timeZone);
  const base: any = {
    unit: { id: unit.id, code: unit.code, name: unit.name },
    time_zone: timeZone,
    today,
    complete: true,
    summary: null,
    worklists: {},
    professional_contexts: [],
  };
  if (body.preview === true) {
    if (!access.admin) throw deny('Simulação permitida apenas ao administrador.');
    return {
      ...base,
      role: 'preview',
      identity: {
        status: 'preview',
        display_name: user.full_name || 'Administrador',
        salutation: '',
      },
      message:
        'Prévia do perfil Médico. Você continua autenticado como administrador; nenhum profissional foi personificado e nenhuma fila foi atribuída a você.',
    };
  }
  const grants = access.admin
    ? []
    : (
        await readAll(db.ClinicalAccessGrant, {
          organization_id: unit.organization_id,
          unit_id: unit.id,
          user_id: user.id,
          status: 'active',
        })
      ).filter(
        (grant) =>
          validGrant(grant, Date.now()) &&
          ['care_team', 'unit', 'audit'].includes(grant.access_scope) &&
          ['physician', 'nurse', 'allied_health', 'pharmacy', 'auditor'].includes(
            grant.clinical_role,
          ),
      );
  if (!access.admin && !grants.length)
    throw deny(
      'Sem concessão clínica vigente nesta unidade. Solicite a revisão do vínculo assistencial.',
    );
  const grant = grants.find((row) => row.clinical_role === 'physician') || grants[0];
  const role = access.admin ? 'admin' : grant.clinical_role;
  const globalUnitAccess =
    access.admin || grants.some((row) => ['unit', 'audit'].includes(row.access_scope));
  let identity: any = { status: 'viewer', display_name: user.full_name || '', salutation: '' };
  let professionals: any[] = [],
    choices: any[] = [];
  if (role === 'physician') {
    professionals = await readAll(db.HealthProfessional, {
      organization_id: unit.organization_id,
      user_id: user.id,
      status: 'active',
    });
    const problem = !professionals.length
      ? 'missing_professional'
      : professionals.length > 1
        ? 'ambiguous_professional'
        : '';
    if (problem)
      return {
        ...base,
        role,
        identity: { status: problem, display_name: user.full_name || '', salutation: '' },
        message:
          problem === 'missing_professional'
            ? 'Seu login ainda não está vinculado a um cadastro profissional ativo. Solicite a vinculação; isso não significa ausência de pacientes.'
            : 'Há mais de um cadastro profissional ativo para este login. É necessária conciliação antes de apresentar uma identidade médica.',
      };
    choices = await professionalChoicesForUser(
      db,
      user,
      unit.organization_id,
      unit.id,
      now,
      timeZone,
    );
    if (!choices.length)
      return {
        ...base,
        role,
        identity: {
          status: 'missing_engagement',
          display_name: user.full_name || '',
          salutation: '',
        },
        message:
          'O cadastro profissional não possui vínculo assistencial válido nesta unidade. Confira vigência, prestador, especialidade e contrato, quando aplicável.',
      };
    const professional = professionals[0];
    identity = {
      status: 'linked',
      professional_id: professional.id,
      display_name: professional.display_name || professional.full_name,
      salutation: ['Dr.', 'Dra.'].includes(professional.salutation) ? professional.salutation : '',
    };
  }
  const query = { organization_id: unit.organization_id, unit_id: unit.id };
  const visits = await readAll(db.ClinicalVisit, query, '-started_at');
  const appointments = await readAll(db.CareAppointment, query, 'scheduled_start');
  const engagementIds = new Set(choices.map((row) => row.engagement_id));
  const professionalIds = new Set(professionals.map((row) => row.id));
  const ownAppointment = (row: any) =>
    engagementIds.has(row.professional_engagement_id) ||
    professionalIds.has(row.health_professional_id);
  const appointmentById = new Map(appointments.map((row) => [row.id, row]));
  const isMine = (visit: any) => {
    const appointment: any = visit.appointment_id
      ? appointmentById.get(visit.appointment_id)
      : null;
    const consistentAppointment =
      appointment &&
      appointment.patient_id === visit.patient_id &&
      (!appointment.visit_id || appointment.visit_id === visit.id);
    return (
      visit.responsible_user_id === user.id ||
      (visit.care_team_user_ids || []).includes(user.id) ||
      engagementIds.has(visit.professional_engagement_id) ||
      professionalIds.has(visit.health_professional_id) ||
      Boolean(consistentAppointment && ownAppointment(appointment))
    );
  };
  const visibleVisits = globalUnitAccess ? visits : visits.filter(isMine);
  // Unit access never relabels another clinician's episodes as this doctor's own patients.
  const myVisits = visibleVisits.filter(isMine);
  const myActive = myVisits.filter((visit) => ACTIVE_EPISODE_STATUSES.includes(visit.status));
  const myAppointments = appointments.filter(ownAppointment);
  const todayAppointments = myAppointments.filter(
    (row) =>
      dayInZone(row.scheduled_start, timeZone) === today &&
      !['cancelled', 'no_show'].includes(row.status),
  );
  const from = String(body.dateFrom || today),
    to = String(body.dateTo || today);
  for (const day of [from, to])
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(`${day}T00:00:00Z`)) ||
      new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day
    )
      throw deny('Período de consulta inválido.', 400);
  if (from > to) throw deny('Período final anterior ao inicial.', 400);
  const closed = myVisits.filter(
    (visit) =>
      ['completed', 'closed'].includes(visit.status) &&
      dayInZone(visit.ended_at, timeZone) >= from &&
      dayInZone(visit.ended_at, timeZone) <= to,
  );
  const listedVisits = [...myActive, ...closed];
  const ids = [
    ...new Set([
      ...listedVisits.map((row) => row.patient_id),
      ...todayAppointments.map((row) => row.patient_id),
    ]),
  ];
  const patients = ids.length ? await readAll(db.Patient, { ...query, id: { $in: ids } }) : [];
  const patientById = new Map(patients.map((row) => [row.id, patientMini(row)]));
  const visitIds = myVisits.map((row) => row.id);
  const recordRows = visitIds.length
    ? await readAll(db.ClinicalRecord, { ...query, visit_id: { $in: visitIds } }, '-signed_at', [
        'id',
        'patient_id',
        'visit_id',
        'status',
        'signed_at',
        'record_type',
        'authored_at',
      ])
    : [];
  const signedRecords = recordRows.filter(
    (row) =>
      SIGNED_RECORD_STATUSES.includes(row.status) &&
      row.signed_at &&
      myVisits.some((visit) => visit.id === row.visit_id && visit.patient_id === row.patient_id),
  );
  const hydrate = (visit: any) => {
    const records = signedRecords.filter((row) => row.visit_id === visit.id);
    const appointment: any = appointmentById.get(visit.appointment_id);
    const inProgress =
      visit.status === 'in_progress' ||
      (visit.status === 'open' && appointment?.status === 'in_service');
    const waiting = visit.status === 'open' && appointment?.status === 'arrived';
    return {
      id: visit.id,
      patient_id: visit.patient_id,
      unit_id: unit.id,
      visit_number: visit.visit_number,
      visit_type: visit.visit_type,
      status: visit.status,
      started_at: visit.started_at,
      ended_at: visit.ended_at || '',
      appointment_id: visit.appointment_id || '',
      specialty: appointment?.specialty || '',
      work_status: inProgress
        ? 'in_progress'
        : waiting
          ? 'waiting'
          : ACTIVE_EPISODE_STATUSES.includes(visit.status)
            ? 'other_open'
            : 'completed',
      patient: patientById.get(visit.patient_id) || {
        id: visit.patient_id,
        full_name: 'Identidade indisponível — revisar vínculo',
      },
      record_count: records.length,
      last_record_at: records[0]?.signed_at || '',
      href: `/prontuario?patientId=${encodeURIComponent(visit.patient_id)}&visitId=${encodeURIComponent(visit.id)}&unitId=${encodeURIComponent(unit.id)}`,
    };
  };
  const hydrated = myActive.map(hydrate);
  const agenda = todayAppointments.map((row) => {
    const visit = visibleVisits.find(
      (visit) =>
        visit.id === row.visit_id &&
        visit.patient_id === row.patient_id &&
        visit.appointment_id === row.id,
    );
    return {
      id: row.id,
      patient_id: row.patient_id,
      unit_id: unit.id,
      patient: patientById.get(row.patient_id) || { id: row.patient_id },
      scheduled_start: row.scheduled_start,
      status: row.status,
      specialty: row.specialty || '',
      appointment_type: row.appointment_type,
      visit_id: visit?.id || '',
      href: visit ? hydrate(visit).href : '',
    };
  });
  const withoutSigned = hydrated.filter((row) => !row.record_count);
  const recentResults = signedRecords
    .filter(
      (row) => row.record_type === 'result' && myActive.some((visit) => visit.id === row.visit_id),
    )
    .map((row) => ({
      id: row.id,
      visit_id: row.visit_id,
      patient_id: row.patient_id,
      signed_at: row.signed_at,
      patient: patientById.get(row.patient_id),
      href: hydrate(myActive.find((visit) => visit.id === row.visit_id)).href,
    }));
  return {
    ...base,
    role,
    access_scope: globalUnitAccess ? 'unit' : 'care_team',
    identity,
    professional_contexts: choices.map(({ cns, ...choice }) => choice),
    date_from: from,
    date_to: to,
    summary: {
      my_open_visits: hydrated.length,
      my_unique_patients: new Set(hydrated.map((row) => row.patient_id)).size,
      open_visits: globalUnitAccess
        ? visibleVisits.filter((row) => ACTIVE_EPISODE_STATUSES.includes(row.status)).length
        : null,
      waiting_visits: hydrated.filter((row) => row.work_status === 'waiting').length,
      in_progress_visits: hydrated.filter((row) => row.work_status === 'in_progress').length,
      other_open_visits: hydrated.filter((row) => row.work_status === 'other_open').length,
      without_signed_record: withoutSigned.length,
      scheduled_today: agenda.length,
      recent_results: recentResults.length,
      completed_in_period: closed.length,
      scheduled_regulation: agenda.filter(
        (row) => appointments.find((a) => a.id === row.id)?.regulation_request_id,
      ).length,
    },
    worklists: {
      my_open_visits: hydrated,
      waiting_visits: hydrated.filter((row) => row.work_status === 'waiting'),
      in_progress_visits: hydrated.filter((row) => row.work_status === 'in_progress'),
      other_open_visits: hydrated.filter((row) => row.work_status === 'other_open'),
      today_appointments: agenda,
      completed_visits: closed.map(hydrate),
      without_signed_record: withoutSigned,
      recent_results: recentResults,
      scheduled_regulation: [],
    },
  };
}
