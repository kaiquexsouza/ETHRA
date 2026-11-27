import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import {
  REGULATION_NEXT_ACTION,
  REGULATION_TRANSITIONS,
  regulationNextAction,
  regulationTransitionAllowed,
} from './policy.ts';

const nowIso = () => new Date().toISOString();
const ACTIVE_STATUSES = new Set([
  'requested',
  'triage',
  'waiting',
  'authorized',
  'scheduled',
  'returned',
]);

async function grantFor(db, user, unitId = '') {
  if (user.role === 'admin')
    return {
      access_scope: 'regulation',
      clinical_role: 'regulation',
      organization_id: user.organization_id || '',
      unit_id: unitId,
      status: 'active',
    };
  const rows = await db.ClinicalAccessGrant.filter({ user_id: user.id, status: 'active' });
  const now = Date.now();
  return (
    rows.find(
      (grant) =>
        (!user.organization_id || grant.organization_id === user.organization_id) &&
        (!unitId || grant.unit_id === unitId) &&
        ['regulation', 'unit', 'audit'].includes(grant.access_scope) &&
        (!grant.starts_at || Date.parse(grant.starts_at) <= now) &&
        (!grant.ends_at || Date.parse(grant.ends_at) >= now),
    ) || null
  );
}

async function scopedUnit(db, user, unitId) {
  if (!unitId) throw Object.assign(new Error('Selecione a unidade da Regulação.'), { status: 400 });
  const unit = (await db.Unit.filter({ id: unitId, status: 'active' }))[0];
  if (!unit) throw Object.assign(new Error('Unidade não localizada.'), { status: 404 });
  const grant = await grantFor(db, user, unit.id);
  if (user.role !== 'admin' && !grant)
    throw Object.assign(new Error('Seu perfil não possui escopo de Regulação nesta unidade.'), {
      status: 403,
    });
  if (
    user.role !== 'admin' &&
    user.organization_id &&
    unit.organization_id !== user.organization_id
  )
    throw Object.assign(new Error('Unidade fora da sua organização.'), { status: 403 });
  return { unit, grant };
}

const patientMini = (patient) => ({
  id: patient.id,
  medical_record_number: patient.medical_record_number || '',
  full_name: patient.full_name || '',
  social_name: patient.social_name || '',
  birth_date: patient.birth_date || '',
  cns: patient.cns || '',
});

async function logEvent(db, request, user, type, fromStatus, toStatus, note = '') {
  return db.RegulationEvent.create({
    organization_id: request.organization_id,
    unit_id: request.unit_id,
    regulation_request_id: request.id,
    event_type: type,
    from_status: fromStatus || '',
    to_status: toStatus || '',
    occurred_at: nowIso(),
    user_id: user.id,
    user_name: user.full_name || user.email,
    note,
    external_reference: request.external_id || '',
  });
}

async function workspace(db, user, body) {
  const { unit } = await scopedUnit(db, user, String(body.unitId || ''));
  const [requests, patients, events] = await Promise.all([
    db.RegulationRequest.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.Patient.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.RegulationEvent.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
  ]);
  const patientMap = new Map(patients.map((patient) => [patient.id, patientMini(patient)]));
  const eventsByRequest = new Map();
  for (const event of events) {
    const list = eventsByRequest.get(event.regulation_request_id) || [];
    list.push(event);
    eventsByRequest.set(event.regulation_request_id, list);
  }
  const now = Date.now();
  const rows = requests
    .map((row) => ({
      ...row,
      patient: patientMap.get(row.patient_id) || { id: row.patient_id },
      events: (eventsByRequest.get(row.id) || []).sort((a, b) =>
        String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')),
      ),
      waiting_days: row.requested_at
        ? Math.max(0, Math.floor((now - Date.parse(row.requested_at)) / 86400000))
        : 0,
      next_action: regulationNextAction(row.status),
      available_transitions: REGULATION_TRANSITIONS[row.status] || [],
      scheduled_overdue:
        row.status === 'scheduled' &&
        Boolean(row.scheduled_at) &&
        Date.parse(row.scheduled_at) < now,
    }))
    .sort((a, b) => String(b.requested_at || '').localeCompare(String(a.requested_at || '')));

  const byStatus = Object.fromEntries(
    Object.keys(REGULATION_TRANSITIONS).map((status) => [
      status,
      rows.filter((row) => row.status === status).length,
    ]),
  );
  return {
    unit: { id: unit.id, code: unit.code, name: unit.name },
    requests: rows,
    summary: {
      total: rows.length,
      active: rows.filter((row) => ACTIVE_STATUSES.has(row.status)).length,
      urgent: rows.filter(
        (row) => ['urgent', 'emergency'].includes(row.priority) && ACTIVE_STATUSES.has(row.status),
      ).length,
      scheduled_overdue: rows.filter((row) => row.scheduled_overdue).length,
      returned: byStatus.returned || 0,
      by_status: byStatus,
    },
    complete: true,
    external_integration: {
      enabled: false,
      status: 'preparation_only',
    },
  };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user?.id) return Response.json({ error: 'Sessão necessária.' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Utilize POST.' }, { status: 405 });

    const body = await req.json();
    const action = body?.action || '';
    const db = base44.asServiceRole.entities;

    if (action === 'workspace') return Response.json(await workspace(db, user, body));

    if (action === 'cortex_projection') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''));
      const fields = [
        'id',
        'organization_id',
        'unit_id',
        'request_number',
        'request_type',
        'specialty',
        'procedure_code',
        'priority',
        'status',
        'mira_status',
        'scheduled_at',
      ];
      const rows: any[] = [];
      for (let skip = 0; skip <= 2000; skip += 250) {
        const page = await db.RegulationRequest.filter(
          { organization_id: unit.organization_id, unit_id: unit.id },
          'id',
          250,
          skip,
          fields,
        );
        if (!Array.isArray(page) || rows.length + page.length > 2000)
          return Response.json({ error: 'Recorte amplo; refine a consulta.' }, { status: 413 });
        rows.push(...page);
        if (page.length < 250) return Response.json({ rows, complete: true });
      }
      return Response.json({ error: 'Recorte incompleto.' }, { status: 413 });
    }
    if (action === 'list') {
      const { unit } = await scopedUnit(db, user, String(body.unitId || ''));
      let rows = await db.RegulationRequest.filter({
        organization_id: unit.organization_id,
        unit_id: unit.id,
      });
      if (body.status) rows = rows.filter((row) => row.status === body.status);
      if (body.patientId) rows = rows.filter((row) => row.patient_id === body.patientId);
      return Response.json({
        requests: rows.sort((a, b) =>
          String(b.requested_at || '').localeCompare(String(a.requested_at || '')),
        ),
      });
    }

    if (action === 'create') {
      const patient = (
        await db.Patient.filter({
          id: body.patientId,
        })
      )[0];
      if (!patient) return Response.json({ error: 'Paciente não localizado.' }, { status: 404 });
      const { unit } = await scopedUnit(db, user, patient.unit_id);
      if (unit.organization_id !== patient.organization_id)
        return Response.json(
          { error: 'Paciente fora do contexto organizacional da unidade.' },
          { status: 403 },
        );

      if (body.destination_unit_id) {
        const destination = (
          await db.Unit.filter({ id: body.destination_unit_id, status: 'active' })
        )[0];
        if (!destination || destination.organization_id !== patient.organization_id)
          return Response.json(
            { error: 'Unidade de destino inválida para esta organização.' },
            { status: 400 },
          );
      }

      const all = await db.RegulationRequest.filter({ organization_id: patient.organization_id });
      const created = await db.RegulationRequest.create({
        organization_id: patient.organization_id,
        unit_id: patient.unit_id,
        patient_id: patient.id,
        request_number: `REG-${new Date().getFullYear()}-${String(all.length + 1).padStart(7, '0')}`,
        request_type: body.request_type || 'consultation',
        specialty: String(body.specialty || '').trim(),
        procedure_code: String(body.procedure_code || '').trim(),
        priority: body.priority || 'elective',
        clinical_summary: String(body.clinical_summary || '').trim(),
        requested_by_user_id: user.id,
        requested_at: nowIso(),
        origin_unit_id: patient.unit_id,
        destination_unit_id: body.destination_unit_id || '',
        status: 'requested',
        authorization_number: '',
        return_reason: '',
        mira_status: 'pending',
        rira_reference: '',
        external_system: '',
        external_id: '',
        notes: String(body.notes || '').trim(),
      });
      await logEvent(
        db,
        created,
        user,
        'created',
        '',
        created.status,
        'Solicitação regulatória criada.',
      );
      return Response.json({ request: created });
    }

    if (action === 'transition') {
      const row = (await db.RegulationRequest.filter({ id: body.requestId }))[0];
      if (!row) return Response.json({ error: 'Solicitação não localizada.' }, { status: 404 });
      const { unit } = await scopedUnit(db, user, row.unit_id);
      if (unit.organization_id !== row.organization_id)
        return Response.json(
          { error: 'Solicitação fora da organização autorizada.' },
          { status: 403 },
        );

      const nextStatus = String(body.status || row.status);
      if (!(nextStatus in REGULATION_TRANSITIONS))
        return Response.json({ error: 'Status regulatório inválido.' }, { status: 400 });
      if (!regulationTransitionAllowed(row.status, nextStatus))
        return Response.json(
          {
            error: `Transição de ${row.status} para ${nextStatus} não é permitida nesta etapa.`,
          },
          { status: 409 },
        );

      if (nextStatus === 'scheduled' && !body.scheduled_at && !row.scheduled_at)
        return Response.json({ error: 'Informe data e hora antes de agendar.' }, { status: 400 });
      if (nextStatus === 'returned' && !String(body.return_reason || '').trim())
        return Response.json({ error: 'Informe o motivo da devolução.' }, { status: 400 });
      if (['sent', 'confirmed'].includes(String(body.mira_status || '')))
        return Response.json(
          {
            error:
              'Transmissão/confirmação externa não está habilitada. Use apenas estados internos de preparação.',
          },
          { status: 409 },
        );

      const patch = { status: nextStatus };
      if (body.authorization_number !== undefined)
        patch.authorization_number = String(body.authorization_number || '').trim();
      if (body.scheduled_at) patch.scheduled_at = body.scheduled_at;
      if (nextStatus === 'attended') patch.attended_at = body.attended_at || nowIso();
      if (body.return_reason !== undefined)
        patch.return_reason = String(body.return_reason || '').trim();
      if (body.mira_status) patch.mira_status = body.mira_status;
      if (body.rira_reference !== undefined)
        patch.rira_reference = String(body.rira_reference || '').trim();
      if (body.external_system !== undefined)
        patch.external_system = String(body.external_system || '').trim();
      if (body.external_id !== undefined) patch.external_id = String(body.external_id || '').trim();

      await db.RegulationRequest.update(row.id, patch);
      await logEvent(
        db,
        row,
        user,
        nextStatus === row.status ? 'metadata_updated' : 'status_changed',
        row.status,
        nextStatus,
        String(body.note || '').trim(),
      );
      return Response.json({
        request: {
          ...row,
          ...patch,
          next_action: REGULATION_NEXT_ACTION[nextStatus] || 'Revisar solicitação',
        },
      });
    }

    return Response.json({ error: 'Ação de regulação não suportada.' }, { status: 400 });
  } catch (error) {
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('regulationGateway', error);
    return Response.json({ error: error?.message || 'Falha no gateway de regulação.' }, { status });
  }
});
