export class CareError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const text = (value: any) => (typeof value === 'string' ? value.trim() : '');
export const entityTypeOf = (name: string) => name.replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase();
export const nowIso = () => new Date().toISOString();
export const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);
export const areas: any = {
  scheduling: {
    screen: 'screen.scheduling',
    write: 'scheduling.manage',
    scopes: ['registration', 'regulation', 'unit'],
  },
  attendance: {
    screen: 'screen.attendance',
    write: 'attendance.manage',
    scopes: ['registration', 'unit'],
  },
  guides: {
    screen: 'screen.guides',
    write: 'guides.manage',
    scopes: ['registration', 'billing', 'regulation', 'unit'],
  },
  surgery: { screen: 'screen.surgery', write: 'surgery.manage', scopes: ['unit'] },
  beds: { screen: 'screen.beds', write: 'beds.manage', scopes: ['registration', 'unit'] },
};
export async function readAll(entity: any, query: any, sort = 'id', maximum = 10000) {
  const result: any[] = [];
  for (let skip = 0; skip <= maximum; skip += 250) {
    const page = await entity.filter(query, sort, 250, skip);
    if (!Array.isArray(page) || result.length + page.length > maximum)
      throw new CareError(
        'Recorte excede o limite seguro. Reduza o período; nenhum resultado parcial foi utilizado.',
        413,
      );
    result.push(...page);
    if (page.length < 250) return result;
  }
  throw new CareError('Não foi possível concluir a paginação.', 503);
}
export function currentGrant(grant: any) {
  return (
    grant.status === 'active' &&
    (!grant.starts_at || Date.parse(grant.starts_at) <= Date.now()) &&
    (!grant.ends_at || Date.parse(grant.ends_at) >= Date.now())
  );
}
export async function accessFor(db: any, user: any, area: string, write = false) {
  if (!user?.id) throw new CareError('Sessão necessária.', 401);
  if (user.status === 'inactive') throw new CareError('Usuário inativo.', 403);
  const policy = areas[area];
  if (!policy) throw new CareError('Área operacional inválida.');
  if (user.role === 'admin')
    return { user, area, policy, admin: true, permissions: ['*'], links: [], grants: [] };
  if (!user.organization_id || !user.access_profile_id)
    throw new CareError('Vínculo institucional e perfil necessários.', 403);
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      organization_id: user.organization_id,
      status: 'active',
    })
  )[0];
  const permissions = Array.isArray(profile?.permissions) ? profile.permissions : [];
  if (!has(permissions, policy.screen) || (write && !has(permissions, policy.write)))
    throw new CareError('Seu perfil não permite esta operação.', 403);
  const links = await readAll(db.UserUnit, {
    user_id: user.id,
    organization_id: user.organization_id,
    status: 'active',
  });
  const grants = (
    await readAll(db.ClinicalAccessGrant, {
      user_id: user.id,
      organization_id: user.organization_id,
      status: 'active',
    })
  ).filter((grant) => currentGrant(grant) && policy.scopes.includes(grant.access_scope));
  return { user, area, policy, admin: false, permissions, links, grants };
}
export async function unitsFor(db: any, access: any) {
  const units = await readAll(db.Unit, {
    status: 'active',
    ...(!access.admin ? { organization_id: access.user.organization_id } : {}),
  });
  const orgs = await readAll(db.Organization, {
    status: 'active',
    ...(!access.admin ? { id: access.user.organization_id } : {}),
  });
  return units.filter(
    (unit) =>
      orgs.some((org) => org.id === unit.organization_id) &&
      (access.admin ||
        (access.links.some((link: any) => link.unit_id === unit.id) &&
          access.grants.some((grant: any) => grant.unit_id === unit.id))),
  );
}
export async function unitFor(db: any, access: any, id: string) {
  if (!id) throw new CareError('Selecione a unidade.');
  const unit = (await unitsFor(db, access)).find((row) => row.id === id);
  if (!unit)
    throw new CareError(
      'Sem vínculo e concessão vigente para esta unidade. Solicite a configuração do acesso ao administrador.',
      403,
    );
  return unit;
}
export const scope = (unit: any) => ({ organization_id: unit.organization_id, unit_id: unit.id });
export async function record(db: any, entity: string, id: string, unit: any) {
  if (!id) throw new CareError('Registro de referência não informado.');
  const row = (await db[entity].filter({ id, ...scope(unit) }))[0];
  if (!row) throw new CareError('Registro não localizado no contexto autorizado da unidade.', 404);
  return row;
}
export async function patientFor(db: any, id: string, unit: any) {
  const row = await record(db, 'Patient', id, unit);
  if (row.status !== 'active' || row.deceased)
    throw new CareError('Paciente não está ativo para esta operação.', 409);
  return row;
}
export async function visitFor(db: any, id: string, patientId: string, unit: any, open = false) {
  const row = await record(db, 'ClinicalVisit', id, unit);
  if (row.patient_id !== patientId || (open && row.status !== 'open'))
    throw new CareError('Paciente e episódio incompatíveis, ou atendimento encerrado.', 409);
  return row;
}
export function timeRange(start: any, end: any) {
  const from = text(start),
    to = text(end);
  if (
    !/(Z|[+-]\d{2}:\d{2})$/.test(from) ||
    !/(Z|[+-]\d{2}:\d{2})$/.test(to) ||
    !Number.isFinite(Date.parse(from)) ||
    !Number.isFinite(Date.parse(to)) ||
    Date.parse(to) <= Date.parse(from)
  )
    throw new CareError(
      'Informe início e término válidos, com fuso horário e término posterior ao início.',
    );
  return { start: new Date(from).toISOString(), end: new Date(to).toISOString() };
}
export const overlaps = (a: string, b: string, c: string, d: string) =>
  Date.parse(a) < Date.parse(d) && Date.parse(c) < Date.parse(b);
export function positive(value: any, label: string, integer = false) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || (integer && !Number.isSafeInteger(number)))
    throw new CareError(`${label} deve ser um número positivo${integer ? ' inteiro' : ''}.`);
  return number;
}
export const choose = (value: any, allowed: string[], label: string) => {
  const v = text(value);
  if (!allowed.includes(v)) throw new CareError(`${label} inválido.`);
  return v;
};
export const requireReason = (value: any) => {
  const reason = text(value);
  if (!reason) throw new CareError('Informe o motivo ou a evidência da operação.');
  return reason;
};
export async function engagementFor(db: any, unit: any, id: string, instant: string) {
  const row = await record(db, 'ProfessionalEngagement', id, unit);
  const day = instant.slice(0, 10);
  if (
    row.status !== 'active' ||
    (row.starts_on && day < row.starts_on) ||
    (row.ends_on && day > row.ends_on)
  )
    throw new CareError('Vínculo profissional fora da vigência da atividade.', 409);
  const professional = (
    await db.HealthProfessional.filter({
      id: row.professional_id,
      organization_id: unit.organization_id,
      status: 'active',
    })
  )[0];
  if (!professional) throw new CareError('Profissional ativo não localizado.', 409);
  if (row.contract_id) {
    const contract = await record(db, 'Contract', row.contract_id, unit);
    if (
      contract.status === 'terminated' ||
      (contract.start_date && day < contract.start_date) ||
      (contract.end_date && day > contract.end_date)
    )
      throw new CareError('Contrato profissional fora da vigência.', 409);
  }
  return { engagement: row, professional };
}
export async function createOnce(
  db: any,
  entity: string,
  unit: any,
  commandId: string,
  payload: any,
) {
  const existing = await db[entity].filter({ ...scope(unit), command_id: commandId }, 'id', 2);
  if (existing.length > 1)
    throw new CareError(
      'Duplicidade de comando identificada. Revisão necessária antes de prosseguir.',
      409,
    );
  return existing[0] || db[entity].create({ ...scope(unit), ...payload, command_id: commandId });
}
export async function event(
  db: any,
  access: any,
  unit: any,
  entity: string,
  row: any,
  action: string,
  commandId: string,
  previous = '',
  summary = '',
) {
  const key = `${commandId}:event:${entity}:${row.id}:${action}`;
  return createOnce(db, 'CareOperationEvent', unit, key, {
    entity_type: entityTypeOf(entity),
    entity_id: row.id,
    action,
    from_status: previous,
    to_status: row.status || row.availability_status || '',
    actor_user_id: access.user.id,
    actor_name: access.user.full_name || access.user.email || '',
    occurred_at: nowIso(),
    summary: text(summary),
    references: {
      patient_id: row.patient_id || '',
      visit_id: row.visit_id || '',
      appointment_id: row.appointment_id || '',
      resource_id: row.resource_id || '',
      bed_id: row.bed_id || '',
    },
  });
}
function stable(value: any): any {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  return value;
}
export async function execute(
  db: any,
  access: any,
  unit: any,
  body: any,
  work: () => Promise<any>,
) {
  const id = text(body.commandId);
  if (!id || id.length > 160) throw new CareError('Identificador do comando obrigatório.');
  const query = {
    organization_id: unit.organization_id,
    command_id: `care:${access.user.id}:${id}`,
  };
  const fingerprint = JSON.stringify(stable({ ...body, commandId: undefined }));
  let entry = (await db.CommandExecution.filter(query))[0];
  if (
    entry &&
    (entry.actor_user_id !== access.user.id || entry.result?.fingerprint !== fingerprint)
  )
    throw new CareError('Comando já utilizado com outro conteúdo.', 409);
  if (entry?.status === 'completed') return { ...entry.result.data, idempotent: true };
  if (entry?.status === 'processing')
    throw new CareError('Comando em execução. Aguarde a conciliação antes de repetir.', 409);
  entry =
    entry ||
    (await db.CommandExecution.create({
      ...query,
      command_type: body.action,
      actor_user_id: access.user.id,
      actor_name: access.user.full_name || '',
      entity_type: 'care_operation',
      entity_id: unit.id,
      status: 'processing',
      created_at: nowIso(),
      result: { fingerprint },
    }));
  await db.CommandExecution.update(entry.id, { status: 'processing', result: { fingerprint } });
  try {
    const data = await work();
    await db.CommandExecution.update(entry.id, {
      status: 'completed',
      result: { fingerprint, data },
      completed_at: nowIso(),
    });
    return data;
  } catch (error) {
    await db.CommandExecution.update(entry.id, {
      status: 'failed',
      error_message:
        error instanceof CareError
          ? error.message
          : 'Operação parcial: confirmar estado antes de repetir.',
      result: { fingerprint },
    }).catch(() => {});
    throw error;
  }
}
export async function logRead(db: any, access: any, unit: any, action: string, ids: string[]) {
  // Restricted metadata audit, without duplicating names, CNS/CPF or clinical narrative.
  return db.CareOperationEvent.create({
    ...scope(unit),
    entity_type: 'care_workspace',
    entity_id: unit.id,
    action,
    actor_user_id: access.user.id,
    actor_name: access.user.full_name || access.user.email || '',
    occurred_at: nowIso(),
    references: { area: access.area, patient_ids: [...new Set(ids)] },
  });
}
export const miniPatient = (p: any) => ({
  id: p.id,
  full_name: p.full_name,
  social_name: p.social_name || '',
  birth_date: p.birth_date || '',
  medical_record_number: p.medical_record_number || '',
});
export const miniVisit = (v: any) => ({
  id: v.id,
  patient_id: v.patient_id,
  unit_id: v.unit_id,
  visit_number: v.visit_number,
  status: v.status,
  visit_type: v.visit_type,
  started_at: v.started_at,
  appointment_id: v.appointment_id || '',
  queue_ticket_id: v.queue_ticket_id || '',
  bed_occupancy_id: v.bed_occupancy_id || '',
  primary_authorization_id: v.primary_authorization_id || '',
});
