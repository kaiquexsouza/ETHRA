import { sessionAccess, requireUnit, has, readAll, deny } from './unitAccess.ts';
import { clinicalHome, dayInZone, unitTimeZone } from './physicianHome.ts';
// Read projection owned by Clinical. Never reads narrative or opens break-glass.
export async function cortexWorklist(db: any, user: any, body: any) {
  if (body.purpose !== 'care_coordination') throw deny('Finalidade clínica obrigatória.', 400);
  const access = await sessionAccess(db, user, body.previewPermissions);
  if (!has(access.permissions, 'screen.clinical')) throw deny('Acesso clínico necessário.');
  if (access.preview) throw deny('Prévia de persona não personifica um profissional.');
  const unit = requireUnit(access, String(body.unitId || ''));
  const grants = await readAll(db.ClinicalAccessGrant, {
    user_id: user.id,
    organization_id: unit.organization_id,
    unit_id: unit.id,
    status: 'active',
  });
  if (
    !grants.some(
      (row) =>
        ['care_team', 'unit', 'audit'].includes(row.access_scope) &&
        ['physician', 'nurse', 'allied_health', 'pharmacy', 'auditor'].includes(
          row.clinical_role,
        ) &&
        (!row.starts_at || Date.parse(row.starts_at) <= Date.now()) &&
        (!row.ends_at || Date.parse(row.ends_at) >= Date.now()),
    )
  )
    throw deny('Concessão clínica vigente obrigatória, inclusive para administradores.');
  const home = await clinicalHome(db, user, { unitId: unit.id });
  if (!home.summary) throw deny(home.message || 'Vínculo assistencial não resolvido.', 409);
  const today = home.today;
  const timezone = unitTimeZone(unit);
  const visits = (home.worklists.my_open_visits || [])
    .filter((row) => dayInZone(row.started_at, timezone) === today)
    .map((row) => ({
      id: row.id,
      organization_id: unit.organization_id,
      unit_id: unit.id,
      patient_id: row.patient_id,
      visit_number: row.visit_number,
      status: row.status,
      started_at: row.started_at,
      appointment_id: row.appointment_id,
    }));
  const appointments = (home.worklists.today_appointments || []).map((row) => ({
    id: row.id,
    organization_id: unit.organization_id,
    unit_id: unit.id,
    patient_id: row.patient_id,
    visit_id: row.visit_id,
    scheduled_start: row.scheduled_start,
    status: row.status,
  }));
  const ids = new Set([...visits, ...appointments].map((row) => row.patient_id));
  const patients = [
    ...new Map(
      [...home.worklists.my_open_visits, ...home.worklists.today_appointments]
        .filter((row) => ids.has(row.patient_id) && row.patient?.id)
        .map((row) => [
          row.patient.id,
          {
            id: row.patient.id,
            organization_id: unit.organization_id,
            unit_id: unit.id,
            full_name: row.patient.full_name,
            medical_record_number: row.patient.medical_record_number,
          },
        ]),
    ).values(),
  ];
  for (const patient of patients)
    await db.ClinicalAccessLog.create({
      organization_id: unit.organization_id,
      unit_id: unit.id,
      patient_id: patient.id,
      user_id: user.id,
      user_name: user.full_name || user.email || '',
      access_type: 'view_patient',
      entity_type: 'cortex_worklist',
      entity_id: '',
      visit_id: visits.find((row) => row.patient_id === patient.id)?.id || '',
      purpose: 'Coordenação do cuidado (ETHRA Córtex)',
      occurred_at: new Date().toISOString(),
      break_glass_id: '',
    });
  return { visits, appointments, patients, complete: true, today, purpose: 'care_coordination' };
}
