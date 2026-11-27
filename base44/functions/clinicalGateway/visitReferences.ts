import { clinicalReadSession, clinicalReadGrants } from './readPolicy.ts';
import { isClinicalEntryAuthor } from './entryAccess.ts';
import { requireUnit, deny } from './unitAccess.ts';

const identifier = (value: any, label: string) => {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.trim().length > 128)
    throw deny(`Referência inválida: ${label}.`, 400);
  return value.trim();
};

// Preflight all references before the first write. This never creates memberships or grants.
export async function clinicalVisitReferences(db: any, user: any, body: any, context: any) {
  const { unit, patient, grants, access } = context;
  if (patient.status !== 'active' || patient.deceased === true)
    throw deny(
      'O cadastro do paciente não está ativo para abrir atendimento. Solicite revisão cadastral.',
      409,
    );
  const ownAuthor = grants.some(
    (g: any) =>
      isClinicalEntryAuthor(g, access.permissions) &&
      ['unit', 'care_team'].includes(g.access_scope),
  );
  const broad = grants.some(
    (g: any) =>
      (isClinicalEntryAuthor(g, access.permissions) && g.access_scope === 'unit') ||
      (g.clinical_role === 'registration' && g.access_scope === 'registration'),
  );
  const requestedResponsible = identifier(body.responsible_user_id, 'responsável');
  const responsible = requestedResponsible || (ownAuthor ? user.id : '');
  const submitted = body.care_team_user_ids ?? [];
  if (!Array.isArray(submitted) || submitted.length > 25)
    throw deny('Informe uma lista de até 25 membros da equipe assistencial.', 400);
  const members: string[] = submitted.map((value: any) => {
    const id = identifier(value, 'membro da equipe');
    if (!id) throw deny('Membro da equipe sem identificação.', 400);
    return id;
  });
  const ids: string[] = [
    ...new Set([...(ownAuthor ? [user.id] : []), responsible, ...members].filter(Boolean)),
  ];
  if (ids.length > 25) throw deny('A equipe excede o limite de 25 membros por abertura.', 400);
  if (!broad && ids.some((id) => id !== user.id))
    throw deny(
      'O escopo de equipe não permite designar outros profissionais. Solicite à equipe de cadastro ou responsável autorizado da unidade.',
      403,
    );
  for (const id of ids) {
    if (id === user.id) {
      if (!ownAuthor)
        throw deny(
          'O operador de cadastro não pode ser indicado como responsável clínico sem concessão assistencial de autoria.',
          403,
        );
      continue;
    }
    const users = await db.User.filter({ id }, 'id', 2, 0, [
      'id',
      'status',
      'role',
      'organization_id',
      'access_profile_id',
    ]);
    if (users.length !== 1 || users[0].status === 'inactive')
      throw deny('Responsável ou membro da equipe não está disponível para este atendimento.', 409);
    const candidate = users[0];
    const candidateAccess = await clinicalReadSession(db, candidate, {});
    const candidateUnit = requireUnit(candidateAccess, unit.id);
    if (candidateUnit.organization_id !== unit.organization_id)
      throw deny('Equipe fora da organização assistencial autorizada.', 403);
    const candidateGrants = await clinicalReadGrants(
      db,
      candidate,
      unit,
      candidateAccess.permissions,
    );
    if (
      !candidateGrants.some(
        (g: any) =>
          isClinicalEntryAuthor(g, candidateAccess.permissions) &&
          ['unit', 'care_team'].includes(g.access_scope),
      )
    )
      throw deny(
        'Responsável ou membro da equipe precisa de concessão de autoria clínica vigente na unidade.',
        403,
      );
  }
  const departmentId = identifier(body.department_id || user.department_id || '', 'setor');
  if (departmentId) {
    // Department is organization-wide in the existing schema; no invented unit mapping.
    const departments = await db.Department.filter(
      { id: departmentId, organization_id: unit.organization_id, status: 'active' },
      'id',
      2,
      0,
      ['id', 'organization_id', 'status'],
    );
    if (
      departments.length !== 1 ||
      departments[0].organization_id !== unit.organization_id ||
      departments[0].status !== 'active'
    )
      throw deny('O setor não está ativo na organização deste atendimento.', 409);
  }
  const regulationId = identifier(body.regulation_request_id, 'regulação');
  if (regulationId) {
    const query = {
      id: regulationId,
      organization_id: unit.organization_id,
      unit_id: unit.id,
      patient_id: patient.id,
    };
    const rows = await db.RegulationRequest.filter(query, 'id', 2, 0, [
      'id',
      'organization_id',
      'unit_id',
      'patient_id',
      'status',
      'visit_id',
      'appointment_id',
    ]);
    const request = rows.length === 1 ? rows[0] : null;
    if (
      !request ||
      request.id !== regulationId ||
      request.organization_id !== unit.organization_id ||
      request.unit_id !== unit.id ||
      request.patient_id !== patient.id
    )
      throw deny(
        'A solicitação de regulação não pertence ao contexto deste paciente e unidade.',
        409,
      );
    if (request.status !== 'authorized' || request.visit_id || request.appointment_id)
      throw deny(
        'A regulação deve estar autorizada e sem episódio ou agenda vinculados. Abra o vínculo existente ou solicite conciliação à Regulação.',
        409,
      );
    const existing = await db.ClinicalVisit.filter(
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
        regulation_request_id: regulationId,
      },
      'id',
      2,
      0,
      ['id'],
    );
    if (existing.length)
      throw deny(
        'Já existe atendimento vinculado a essa regulação. Abra o episódio existente para evitar duplicidade.',
        409,
      );
  }
  return {
    department_id: departmentId,
    responsible_user_id: responsible,
    care_team_user_ids: ids,
    regulation_request_id: regulationId,
    status: ownAuthor && responsible === user.id ? 'in_progress' : 'open',
  };
}
