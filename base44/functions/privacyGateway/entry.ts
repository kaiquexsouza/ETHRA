import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import {
  INCIDENT_DEADLINE_BASIS,
  businessDeadline,
  incidentDeadlines,
  planIncidentStep,
} from './incidentLifecycle.ts';

const nowIso = () => new Date().toISOString();
const addYearsDate = (iso: string, years: number) => {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
};
const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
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
    entity_type: 'privacy',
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
    entity_type: 'privacy',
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
    entity_type: 'privacy',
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
    entity_type: 'privacy',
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
      error_message: error?.message || 'Falha na operação de privacidade.',
      completed_at: nowIso(),
    }).catch(() => {});
}

// Clinical record retention (CFM / Lei 13.787/2018: at least 20 years). Only metadata is read
// here: the privacy officer manages retention and legal hold without seeing clinical content.
const OFFICIAL_CLINICAL = ['signed', 'amended', 'entered_in_error'];
const CLINICAL_RETENTION_FIELDS = [
  'id',
  'patient_id',
  'status',
  'retention_until',
  'legal_hold',
  'legal_hold_reason',
];
async function clinicalRecordsMeta(db: any, query: any) {
  const rows: any[] = [];
  for (let skip = 0; skip < 50000; skip += 500) {
    const page = await db.ClinicalRecord.filter(
      { ...query, status: { $in: OFFICIAL_CLINICAL } },
      'id',
      500,
      skip,
    );
    rows.push(
      ...page.map((row: any) =>
        Object.fromEntries(CLINICAL_RETENTION_FIELDS.map((k) => [k, row[k]])),
      ),
    );
    if (page.length < 500) return rows;
  }
  throw new Error('Volume de registros clínicos acima do limite desta consulta.');
}
async function clinicalRetentionOverview(db: any, orgId: string) {
  const today = nowIso().slice(0, 10);
  const records = await clinicalRecordsMeta(db, { organization_id: orgId });
  const policies = (await db.DataRetentionPolicy.filter({ organization_id: orgId })).filter(
    (p: any) => p.data_domain === 'clinical' && p.status === 'active',
  );
  const held = records.filter((r: any) => r.legal_hold === true);
  const heldPatientIds = [...new Set(held.map((r: any) => r.patient_id))];
  const patients = heldPatientIds.length
    ? await db.Patient.filter({ organization_id: orgId, id: { $in: heldPatientIds } })
    : [];
  const byId = new Map(patients.map((p: any) => [p.id, p]));
  const dates = records
    .map((r: any) => String(r.retention_until || ''))
    .filter(Boolean)
    .sort();
  const minimumYears = policies.length
    ? Math.min(...policies.map((p: any) => Number(p.retention_years || 0)))
    : 0;
  return {
    as_of: today,
    total_records: records.length,
    by_status: Object.fromEntries(
      OFFICIAL_CLINICAL.map((status) => [
        status,
        records.filter((r: any) => r.status === status).length,
      ]),
    ),
    without_retention_date: records.filter((r: any) => !r.retention_until).length,
    earliest_retention_until: dates[0] || '',
    // Past retention and not on hold: candidates for the review commission, never auto-deleted.
    due_for_disposal_review: records.filter(
      (r: any) => r.retention_until && r.retention_until <= today && r.legal_hold !== true,
    ).length,
    on_legal_hold: held.length,
    patients_on_hold: heldPatientIds.map((id) => ({
      patient_id: id,
      medical_record_number: byId.get(id)?.medical_record_number || '',
      full_name: byId.get(id)?.full_name || '',
      reason: held.find((r: any) => r.patient_id === id)?.legal_hold_reason || '',
      records: held.filter((r: any) => r.patient_id === id).length,
    })),
    policy: {
      active_clinical_policies: policies.length,
      minimum_retention_years: minimumYears,
      warning: !policies.length
        ? 'Nenhuma política ativa de retenção para prontuário clínico.'
        : minimumYears < 20
          ? 'Política de prontuário abaixo do mínimo legal de 20 anos.'
          : '',
    },
    disposal:
      'Descarte não automatizado: exige avaliação da comissão de revisão de prontuários e registro formal. Registros sob guarda legal nunca entram na avaliação.',
  };
}

// Clinical access audit: who read or wrote a patient's record, and review of emergency
// ("break-glass") access. Metadata only; the clinical content is never returned here.
const ACCESS_LABELS: Record<string, string> = {
  view_patient: 'Consulta ao cadastro',
  view_record: 'Leitura do prontuário',
  create_record: 'Registro ou alteração',
  break_glass: 'Acesso excepcional',
  export: 'Exportação',
  other: 'Outro',
};
// Older rows stored internal purpose codes; show them in words.
const PURPOSE_LABELS: Record<string, string> = {
  care_coordination: 'Coordenação do cuidado (ETHRA Córtex)',
};
async function findPatient(db: any, orgId: string, p: any) {
  const rows = await db.Patient.filter(
    p.patient_id
      ? { organization_id: orgId, id: String(p.patient_id) }
      : {
          organization_id: orgId,
          medical_record_number: String(p.medical_record_number || '').trim(),
        },
    'id',
    2,
  );
  if (rows.length !== 1)
    throw new Error('Paciente não localizado de forma única pelo número de prontuário.');
  return rows[0];
}
async function clinicalAccessReport(db: any, user: any, orgId: string, p: any) {
  const patient = await findPatient(db, orgId, p);
  const days = Math.min(Math.max(Number(p.days || 90), 1), 3650);
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const logs = (
    await db.ClinicalAccessLog.filter(
      { organization_id: orgId, patient_id: patient.id },
      '-occurred_at',
      1000,
    )
  ).filter((row: any) => String(row.occurred_at || '') >= since);
  const byUser = new Map<string, any>();
  for (const row of logs) {
    const current = byUser.get(row.user_id) || {
      user_id: row.user_id,
      user_name: row.user_name || '',
      accesses: 0,
      last_access: '',
      exceptional: 0,
    };
    current.accesses++;
    if (row.break_glass_id || row.access_type === 'break_glass') current.exceptional++;
    if (String(row.occurred_at) > current.last_access) current.last_access = row.occurred_at;
    byUser.set(row.user_id, current);
  }
  // Reading the access trail is itself an access to personal data: record it.
  await db.ClinicalAccessLog.create({
    organization_id: orgId,
    unit_id: patient.unit_id || '',
    patient_id: patient.id,
    visit_id: '',
    user_id: user.id,
    user_name: user.full_name || user.email,
    access_type: 'other',
    entity_type: 'access_audit',
    entity_id: '',
    purpose: 'Auditoria de acessos ao prontuário (LGPD)',
    occurred_at: nowIso(),
    break_glass_id: '',
  });
  return {
    patient: {
      id: patient.id,
      medical_record_number: patient.medical_record_number || '',
      full_name: patient.full_name || '',
    },
    days,
    total: logs.length,
    truncated: logs.length >= 1000,
    by_user: [...byUser.values()].sort((a, b) => b.accesses - a.accesses),
    accesses: logs.slice(0, 300).map((row: any) => ({
      id: row.id,
      occurred_at: row.occurred_at,
      user_name: row.user_name || '',
      access_type: row.access_type,
      access_label: ACCESS_LABELS[row.access_type] || row.access_type,
      purpose: PURPOSE_LABELS[row.purpose] || row.purpose || '',
      exceptional: Boolean(row.break_glass_id) || row.access_type === 'break_glass',
    })),
  };
}
async function breakGlassQueue(db: any, orgId: string) {
  const all = await db.BreakGlassAccess.filter({ organization_id: orgId }, '-requested_at', 200);
  const pending = all.filter((row: any) => row.review_status === 'pending');
  const recent = all.filter((row: any) => row.review_status !== 'pending').slice(0, 20);
  const rows = [...pending, ...recent];
  const patientIds = [...new Set(rows.map((row: any) => row.patient_id))];
  const patients = patientIds.length
    ? await db.Patient.filter({ organization_id: orgId, id: { $in: patientIds } })
    : [];
  const byPatient = new Map(patients.map((row: any) => [row.id, row]));
  const describe = async (row: any) => ({
    id: row.id,
    user_id: row.user_id,
    user_name: row.user_name,
    justification: row.justification,
    requested_at: row.requested_at,
    expires_at: row.expires_at,
    review_status: row.review_status,
    reviewed_at: row.reviewed_at || '',
    medical_record_number: byPatient.get(row.patient_id)?.medical_record_number || '',
    patient_name: byPatient.get(row.patient_id)?.full_name || '',
    accesses_in_window: (
      await db.ClinicalAccessLog.filter(
        { organization_id: orgId, break_glass_id: row.id },
        'id',
        500,
      )
    ).length,
  });
  return {
    pending: await Promise.all(pending.map(describe)),
    reviewed: await Promise.all(recent.map(describe)),
  };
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
    const canRead =
      user.role === 'admin' || has(perms, 'screen.lgpd') || has(perms, 'privacy.manage');
    const canManage = user.role === 'admin' || has(perms, 'privacy.manage');
    if (!canRead)
      return Response.json(
        { error: 'Seu perfil não possui acesso ao módulo de privacidade.' },
        { status: 403 },
      );
    const orgId = await resolveOrgId(db, user, String(body.organizationId || ''));
    if (!orgId)
      return Response.json(
        { error: 'Organização não configurada para a sessão.' },
        { status: 400 },
      );

    if (action === 'list') {
      const [activities, cases, policies, incidents] = await Promise.all([
        db.ProcessingActivity.filter({ organization_id: orgId }),
        db.DataProtectionCase.filter({ organization_id: orgId }),
        db.DataRetentionPolicy.filter({ organization_id: orgId }),
        db.SecurityIncident.filter({ organization_id: orgId }),
      ]);
      return Response.json({
        activities: activities.sort((a: any, b: any) =>
          String(b.created_date || b.last_review_at || '').localeCompare(
            String(a.created_date || a.last_review_at || ''),
          ),
        ),
        cases: cases.sort((a: any, b: any) =>
          String(b.opened_at || '').localeCompare(String(a.opened_at || '')),
        ),
        policies: policies.sort((a: any, b: any) =>
          String(a.data_domain || '').localeCompare(String(b.data_domain || '')),
        ),
        incidents: incidents
          .sort((a: any, b: any) =>
            String(b.detected_at || '').localeCompare(String(a.detected_at || '')),
          )
          .map((row: any) => ({ ...row, deadlines: incidentDeadlines(row) })),
      });
    }

    if (action === 'clinical_retention_overview')
      return Response.json(await clinicalRetentionOverview(db, orgId));
    if (action === 'clinical_access_report' || action === 'break_glass_queue') {
      if (!canManage)
        return Response.json(
          { error: 'A auditoria de acessos ao prontuário é restrita ao Encarregado de Dados.' },
          { status: 403 },
        );
      return Response.json(
        action === 'break_glass_queue'
          ? await breakGlassQueue(db, orgId)
          : await clinicalAccessReport(db, user, orgId, body.payload || {}),
      );
    }

    if (!canManage)
      return Response.json(
        {
          error:
            'Seu perfil possui acesso de consulta, mas não pode alterar registros de privacidade.',
        },
        { status: 403 },
      );
    const commandId = String(body.commandId || '').trim();
    if (!commandId)
      return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });
    const start = await beginCommand(db, user, orgId, commandId, `privacy_${action}`);
    execution = start.execution;
    if (start.done) return Response.json(start.result);

    if (action === 'create_activity') {
      const p = body.payload || {};
      if (
        !String(p.name || '').trim() ||
        !String(p.purpose || '').trim() ||
        !String(p.legal_basis || '').trim()
      )
        throw new Error('Atividade, finalidade e hipótese/base legal são obrigatórias.');
      const row = await db.ProcessingActivity.create({
        organization_id: orgId,
        unit_id: p.unit_id || '',
        name: String(p.name).trim(),
        purpose: String(p.purpose).trim(),
        data_categories: Array.isArray(p.data_categories) ? p.data_categories : [],
        sensitive_data: Boolean(p.sensitive_data),
        data_subjects: Array.isArray(p.data_subjects) ? p.data_subjects : [],
        legal_basis: String(p.legal_basis).trim(),
        legal_basis_detail: String(p.legal_basis_detail || '').trim(),
        controller: String(p.controller || '').trim(),
        operators: Array.isArray(p.operators) ? p.operators : [],
        sharing_parties: Array.isArray(p.sharing_parties) ? p.sharing_parties : [],
        retention_period: String(p.retention_period || '').trim(),
        security_controls: Array.isArray(p.security_controls) ? p.security_controls : [],
        international_transfer: Boolean(p.international_transfer),
        risk_level: p.risk_level || 'medium',
        responsible_user_id: user.id,
        status: 'active',
        last_review_at: nowIso(),
        next_review_date: p.next_review_date || undefined,
        notes: String(p.notes || '').trim(),
      });
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'processing_activity_created',
        'Cadastro de atividade de tratamento de dados',
        {
          name: row.name,
          purpose: row.purpose,
          legal_basis: row.legal_basis,
          sensitive_data: row.sensitive_data,
          risk_level: row.risk_level,
          international_transfer: row.international_transfer,
          retention_period: row.retention_period,
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, row }));
    }

    if (action === 'create_case') {
      const p = body.payload || {};
      if (!String(p.title || '').trim()) throw new Error('Título do caso é obrigatório.');
      const caseNumber =
        String(p.case_number || '').trim() ||
        `DP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const row = await db.DataProtectionCase.create({
        organization_id: orgId,
        unit_id: p.unit_id || '',
        case_number: caseNumber,
        case_type: p.case_type || 'data_subject_request',
        title: String(p.title).trim(),
        description: String(p.description || '').trim(),
        opened_at: p.opened_at || nowIso(),
        due_date: p.due_date || undefined,
        risk_level: p.risk_level || 'medium',
        contains_sensitive_data: Boolean(p.contains_sensitive_data),
        responsible_user_id: user.id,
        created_by_id: user.id,
        status: 'open',
        resolution: '',
        notes: String(p.notes || '').trim(),
      });
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'data_protection_case_opened',
        'Abertura de caso de proteção de dados',
        {
          case_number: row.case_number,
          case_type: row.case_type,
          title: row.title,
          risk_level: row.risk_level,
          contains_sensitive_data: row.contains_sensitive_data,
          due_date: row.due_date || '',
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, row }));
    }

    if (action === 'review_break_glass') {
      const p = body.payload || {};
      const decision = String(p.decision || '');
      const notes = String(p.notes || '').trim();
      if (!['validated', 'questioned'].includes(decision))
        throw new Error('Informe se o acesso excepcional foi validado ou questionado.');
      if (notes.length < 10)
        throw new Error('Registre a análise do acesso excepcional com pelo menos 10 caracteres.');
      const access = (
        await db.BreakGlassAccess.filter({ organization_id: orgId, id: String(p.id || '') })
      )[0];
      if (!access) throw new Error('Acesso excepcional não localizado.');
      if (access.review_status !== 'pending')
        throw new Error('Este acesso excepcional já foi revisado.');
      if (access.user_id === user.id)
        throw new Error('Quem utilizou o acesso excepcional não pode revisá-lo.');
      const reviewedAt = nowIso();
      await db.BreakGlassAccess.update(access.id, {
        review_status: decision,
        reviewed_by_id: user.id,
        reviewed_at: reviewedAt,
      });
      const accesses = await db.ClinicalAccessLog.filter(
        { organization_id: orgId, break_glass_id: access.id },
        'id',
        500,
      );
      await appendAudit(
        db,
        user,
        orgId,
        access.unit_id || '',
        access.id,
        'break_glass_reviewed',
        decision === 'validated'
          ? 'Acesso excepcional ao prontuário validado'
          : 'Acesso excepcional ao prontuário questionado',
        {
          break_glass_id: access.id,
          patient_id: access.patient_id,
          accessed_by: access.user_id,
          justification: access.justification,
          decision,
          notes,
          accesses_in_window: accesses.length,
          reviewed_at: reviewedAt,
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, { ok: true, decision, accesses: accesses.length }),
      );
    }

    if (action === 'set_clinical_legal_hold') {
      const p = body.payload || {};
      const hold = p.hold === true;
      const reason = String(p.reason || '').trim();
      if (reason.length < 10)
        throw new Error(
          'Justifique a guarda legal (ou sua retirada) com pelo menos 10 caracteres.',
        );
      const target = await findPatient(db, orgId, p);
      const records = await clinicalRecordsMeta(db, {
        organization_id: orgId,
        patient_id: target.id,
      });
      const changing = records.filter((r: any) => (r.legal_hold === true) !== hold);
      for (const record of changing)
        await db.ClinicalRecord.update(record.id, {
          legal_hold: hold,
          legal_hold_reason: hold ? reason : '',
        });
      await appendAudit(
        db,
        user,
        orgId,
        target.unit_id || '',
        target.id,
        hold ? 'clinical_legal_hold_placed' : 'clinical_legal_hold_released',
        hold ? 'Guarda legal do prontuário aplicada' : 'Guarda legal do prontuário retirada',
        {
          patient_id: target.id,
          medical_record_number: target.medical_record_number || '',
          reason,
          hold,
          record_ids: changing.map((r: any) => r.id),
          records_total: records.length,
        },
        commandId,
      );
      return Response.json(
        await finishCommand(db, execution, {
          ok: true,
          hold,
          patient_id: target.id,
          changed: changing.length,
          records: records.length,
        }),
      );
    }

    if (action === 'create_retention_policy') {
      const p = body.payload || {};
      if (
        !String(p.data_domain || '').trim() ||
        !String(p.record_type || '').trim() ||
        !String(p.retention_rule || '').trim()
      )
        throw new Error('Domínio, tipo de registro e regra de retenção são obrigatórios.');
      const retentionYears = Number(p.retention_years || 0);
      if (p.data_domain === 'clinical' && (!Number.isFinite(retentionYears) || retentionYears < 20))
        throw new Error(
          'Política de prontuário clínico deve prever guarda mínima de 20 anos, sem prejuízo de guarda superior ou legal hold.',
        );
      const row = await db.DataRetentionPolicy.create({
        organization_id: orgId,
        unit_id: p.unit_id || '',
        data_domain: p.data_domain,
        record_type: String(p.record_type).trim(),
        legal_basis: String(p.legal_basis || '').trim(),
        retention_years: retentionYears,
        retention_rule: String(p.retention_rule).trim(),
        trigger_event: String(p.trigger_event || '').trim(),
        disposal_method: String(p.disposal_method || '').trim(),
        legal_hold_supported: p.legal_hold_supported !== false,
        responsible_user_id: user.id,
        review_date: p.review_date || undefined,
        status: 'active',
        notes: String(p.notes || '').trim(),
        created_by_id: user.id,
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'retention_policy_created',
        'Cadastro de política de retenção',
        {
          data_domain: row.data_domain,
          record_type: row.record_type,
          retention_years: row.retention_years,
          retention_rule: row.retention_rule,
          legal_hold_supported: row.legal_hold_supported,
          review_date: row.review_date || '',
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, row }));
    }

    if (action === 'create_incident') {
      const p = body.payload || {};
      if (!String(p.title || '').trim()) throw new Error('Título do incidente é obrigatório.');
      const detectedAt = p.detected_at ? new Date(p.detected_at) : new Date();
      if (Number.isNaN(detectedAt.getTime())) throw new Error('Data de detecção inválida.');
      // The ANPD deadline runs from detection: a future time would silently extend it.
      if (detectedAt.getTime() > Date.now() + 5 * 60000)
        throw new Error('A data de detecção não pode estar no futuro.');
      const incidentNumber =
        String(p.incident_number || '').trim() ||
        `INC-DP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const row = await db.SecurityIncident.create({
        organization_id: orgId,
        unit_id: p.unit_id || '',
        incident_number: incidentNumber,
        title: String(p.title).trim(),
        description: String(p.description || '').trim(),
        detected_at: detectedAt.toISOString(),
        reported_at: p.reported_at || undefined,
        contains_personal_data: Boolean(p.contains_personal_data),
        contains_sensitive_data: Boolean(p.contains_sensitive_data),
        affected_subjects_estimate: Number(p.affected_subjects_estimate || 0),
        risk_level: p.risk_level || 'medium',
        anpd_notification_required: Boolean(p.anpd_notification_required),
        anpd_due_at: businessDeadline(detectedAt.toISOString()),
        data_subject_notification_required: Boolean(p.data_subject_notification_required),
        containment_actions: String(p.containment_actions || '').trim(),
        root_cause: String(p.root_cause || '').trim(),
        corrective_actions: String(p.corrective_actions || '').trim(),
        notification_deadline_basis: INCIDENT_DEADLINE_BASIS,
        record_retention_until: addYearsDate(detectedAt.toISOString(), 5),
        responsible_user_id: user.id,
        created_by_id: user.id,
        status: 'open',
      });
      await appendAudit(
        db,
        user,
        orgId,
        row.unit_id || '',
        row.id,
        'security_incident_opened',
        'Registro de incidente de segurança',
        {
          incident_number: row.incident_number,
          title: row.title,
          detected_at: row.detected_at,
          contains_personal_data: row.contains_personal_data,
          contains_sensitive_data: row.contains_sensitive_data,
          risk_level: row.risk_level,
          anpd_notification_required: row.anpd_notification_required,
          anpd_due_at: row.anpd_due_at || '',
          notification_deadline_basis: row.notification_deadline_basis || '',
          record_retention_until: row.record_retention_until || '',
        },
        commandId,
      );
      return Response.json(await finishCommand(db, execution, { ok: true, row }));
    }

    if (action === 'advance_incident') {
      const p = body.payload || {};
      const incident = (
        await db.SecurityIncident.filter({ organization_id: orgId, id: String(p.id || '') })
      )[0];
      if (!incident) throw new Error('Incidente não localizado.');
      const plan = planIncidentStep(incident, String(p.step || ''), p, nowIso());
      await db.SecurityIncident.update(incident.id, plan.changes);
      await appendAudit(
        db,
        user,
        orgId,
        incident.unit_id || '',
        incident.id,
        plan.event,
        plan.title,
        { incident_number: incident.incident_number, from_status: incident.status, ...plan.audit },
        commandId,
      );
      const row = { ...incident, ...plan.changes };
      return Response.json(
        await finishCommand(db, execution, {
          ok: true,
          status: row.status,
          deadlines: incidentDeadlines(row),
        }),
      );
    }

    throw new Error('Ação de privacidade não suportada.');
  } catch (error) {
    console.error('privacyGateway', error);
    try {
      const base44 = createClientFromRequest(req);
      if (execution) await failCommand(base44.asServiceRole.entities, execution, error);
    } catch {}
    return Response.json(
      { error: error?.message || 'Falha no gateway de privacidade.' },
      { status: 500 },
    );
  }
});
