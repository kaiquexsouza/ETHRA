import { BillingError, text } from './policy.ts';
import { readAll, unitFor } from './access.ts';
import { appendBillingAudit } from '../billingAudit.ts';

const UFS = new Set(
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '),
);
export const normalizedCbo = (value: any) => text(value).toUpperCase();
export const validCbo = (value: any) => /^[0-9A-Z]{6}$/.test(normalizedCbo(value));
export function validDay(value: any) {
  const raw = text(value);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
    Number.isFinite(Date.parse(`${raw}T12:00:00Z`)) &&
    new Date(`${raw}T12:00:00Z`).toISOString().slice(0, 10) === raw
  );
}
export function serviceDay(value: any) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new BillingError('Data do serviço inválida.');
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function activeOn(row: any, day: string) {
  return (
    row?.status === 'active' &&
    validDay(row.starts_on) &&
    row.starts_on <= day &&
    (!row.ends_on || (validDay(row.ends_on) && row.ends_on >= day))
  );
}
const list = (value: any) =>
  Array.isArray(value)
    ? [...new Set(value.map((x: any) => text(x).toUpperCase()).filter(Boolean))]
    : [];
function admin(access: any) {
  if (access.user?.role !== 'admin')
    throw new BillingError(
      'Somente o Superadmin gerencia profissionais, vínculos e especialidades.',
      403,
    );
}
async function organization(db: any, id: string) {
  const org = (await db.Organization.filter({ id, status: 'active' }, 'id', 1))[0];
  if (!org) throw new BillingError('Organização ativa não localizada.', 404);
  return org;
}
async function scoped(db: any, entity: string, id: string, orgId: string) {
  const row = (await db[entity].filter({ id, organization_id: orgId }, 'id', 1))[0];
  if (!row) throw new BillingError('Cadastro não localizado na organização.', 404);
  return row;
}
const entityTypeOf = (name: string) => name.replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase();

async function persist(db: any, access: any, entity: string, id: string, payload: any) {
  const previous = id ? await scoped(db, entity, id, payload.organization_id) : null;
  const now = new Date().toISOString();
  const data = { ...payload, updated_at: now, updated_by_id: access.user.id };
  const row = previous
    ? (await db[entity].update(id, data), { ...previous, ...data })
    : await db[entity].create({ ...data, created_at: now });
  try {
    await appendBillingAudit(db, access.user, {
      organization_id: payload.organization_id,
      unit_id: row.unit_id,
      event_type: previous ? 'billing_registry_updated' : 'billing_registry_created',
      entity_type: entityTypeOf(entity),
      entity_id: row.id,
      occurred_at: now,
      snapshot: { previous_data: previous || {}, new_data: data },
    });
  } catch {
    throw new BillingError(
      `Cadastro ${row.id} salvo, mas o histórico falhou. Não repita a inclusão; solicite conferência desse registro.`,
      409,
    );
  }
  return row;
}
export async function professionalWorkspace(db: any, access: any, body: any) {
  admin(access);
  const org = await organization(db, text(body.organizationId));
  const [
    professionals,
    engagements,
    specialties,
    units,
    suppliers,
    contracts,
    users,
    professionalDocuments,
  ] = await Promise.all([
    readAll(db.HealthProfessional, { organization_id: org.id }),
    readAll(db.ProfessionalEngagement, { organization_id: org.id }),
    readAll(db.BillingSpecialty, { organization_id: org.id }),
    readAll(db.Unit, { organization_id: org.id, status: 'active' }),
    readAll(db.Supplier, { organization_id: org.id, status: 'active' }),
    readAll(db.Contract, { organization_id: org.id, status: 'active' }),
    readAll(db.User, { organization_id: org.id, status: 'active' }),
    readAll(db.SupplierDocument, { organization_id: org.id }),
  ]);
  return {
    professionals,
    engagements,
    specialties,
    units,
    suppliers: suppliers.map((s) => ({ id: s.id, legal_name: s.legal_name, cnpj: s.cnpj })),
    contracts: contracts.map((c) => ({
      id: c.id,
      unit_id: c.unit_id,
      supplier_id: c.supplier_id,
      contract_number: c.contract_number,
      start_date: c.start_date,
      end_date: c.end_date,
    })),
    users: users.map((u) => ({ id: u.id, full_name: u.full_name, email: u.email })),
    documents: professionalDocuments
      .filter((doc: any) => doc.health_professional_id && doc.status !== 'cancelled')
      .sort((a: any, b: any) =>
        String(b.uploaded_at || '').localeCompare(String(a.uploaded_at || '')),
      ),
    complete: true,
  };
}
export async function saveProfessional(db: any, access: any, body: any) {
  admin(access);
  const org = await organization(db, text(body.organizationId));
  const p = body.record || {};
  const payload = {
    organization_id: org.id,
    full_name: text(p.full_name),
    display_name: text(p.display_name),
    salutation: text(p.salutation),
    cns: text(p.cns),
    council: text(p.council).toUpperCase(),
    council_number: text(p.council_number),
    council_uf: text(p.council_uf).toUpperCase(),
    rqe: text(p.rqe),
    user_id: text(p.user_id),
    status: p.status === 'inactive' ? 'inactive' : 'active',
  };
  if (!['', 'Dr.', 'Dra.'].includes(payload.salutation) || payload.display_name.length > 120)
    throw new BillingError('Tratamento ou nome de exibição inválido.');
  if (
    payload.full_name.length < 3 ||
    !/^\d{15}$/.test(payload.cns) ||
    /^(\d)\1+$/.test(payload.cns)
  )
    throw new BillingError(
      'Informe nome e CNS de 15 dígitos, sem repetição única. Conferência cadastral no CADSUS ainda é necessária.',
    );
  if (!payload.council || !payload.council_number || !UFS.has(payload.council_uf))
    throw new BillingError('Informe conselho, número de registro e UF válidos.');
  if (payload.user_id) {
    const u = await scoped(db, 'User', payload.user_id, org.id);
    if (u.status === 'inactive') throw new BillingError('Usuário vinculado está inativo.');
  }
  const duplicates = await db.HealthProfessional.filter(
    {
      organization_id: org.id,
      $or: [
        { cns: payload.cns },
        {
          council: payload.council,
          council_number: payload.council_number,
          council_uf: payload.council_uf,
        },
      ],
    },
    'id',
    10,
  );
  if (duplicates.some((x: any) => x.id !== body.id))
    throw new BillingError(
      'Profissional já cadastrado com este CNS ou conselho/registro/UF. Edite o cadastro existente.',
      409,
    );
  return { professional: await persist(db, access, 'HealthProfessional', text(body.id), payload) };
}
export async function saveProfessionalDocument(db: any, access: any, body: any) {
  admin(access);
  const org = await organization(db, text(body.organizationId));
  const p = body.record || {};
  const professional = await scoped(
    db,
    'HealthProfessional',
    text(p.health_professional_id),
    org.id,
  );
  const documentType = text(p.document_type);
  const allowedTypes = new Set(['professional_council_card', 'rqe', 'council_clearance']);
  if (!allowedTypes.has(documentType))
    throw new BillingError('Tipo de documento profissional não suportado.');
  if (!text(p.file_uri) || !text(p.file_name))
    throw new BillingError('Arquivo privado do documento profissional é obrigatório.');
  if (p.issue_date && !validDay(p.issue_date)) throw new BillingError('Data de emissão inválida.');
  if (p.expiry_date && !validDay(p.expiry_date))
    throw new BillingError('Data de validade inválida.');
  if (p.issue_date && p.expiry_date && p.expiry_date < p.issue_date)
    throw new BillingError('A validade não pode anteceder a emissão.');
  if (documentType === 'council_clearance' && !p.expiry_date)
    throw new BillingError('Informe a validade da certidão de regularidade do conselho.');
  if (documentType === 'rqe' && !text(professional.rqe))
    throw new BillingError(
      'Cadastre o número do RQE no profissional antes de anexar o documento correspondente.',
      409,
    );

  const now = new Date().toISOString();
  const sameType = await db.SupplierDocument.filter({
    organization_id: org.id,
    health_professional_id: professional.id,
    document_type: documentType,
    status: 'active',
  });
  if (documentType !== 'rqe') {
    for (const current of sameType) {
      await db.SupplierDocument.update(current.id, { status: 'superseded' });
    }
  }

  const row = await db.SupplierDocument.create({
    organization_id: org.id,
    unit_id: '',
    supplier_id: '',
    contract_id: '',
    process_id: '',
    health_professional_id: professional.id,
    document_type: documentType,
    document_name:
      text(p.document_name) ||
      (documentType === 'professional_council_card'
        ? 'Carteira profissional do conselho'
        : documentType === 'rqe'
          ? 'RQE'
          : 'Certidão de regularidade do conselho'),
    council: text(p.council || professional.council).toUpperCase(),
    issue_date: text(p.issue_date) || undefined,
    expiry_date: text(p.expiry_date) || undefined,
    file_uri: text(p.file_uri),
    file_name: text(p.file_name),
    verification_status:
      p.expiry_date && p.expiry_date < new Date().toISOString().slice(0, 10)
        ? 'expired'
        : 'pending',
    uploaded_by_id: access.user.id,
    uploaded_by_name: access.user.full_name || access.user.email || '',
    uploaded_at: now,
    source: 'manual',
    status: 'active',
    notes: text(p.notes),
  });
  await appendBillingAudit(db, access.user, {
    organization_id: org.id,
    unit_id: row.unit_id,
    event_type: 'professional_document_uploaded',
    entity_type: 'supplier_document',
    entity_id: row.id,
    occurred_at: now,
    snapshot: {
      previous_data: {},
      new_data: {
        health_professional_id: professional.id,
        document_type: documentType,
        expiry_date: row.expiry_date || '',
        file_name: row.file_name,
      },
    },
  });
  return { document: row };
}

export async function saveSpecialty(db: any, access: any, body: any) {
  admin(access);
  const org = await organization(db, text(body.organizationId));
  const p = body.record || {};
  const payload = {
    organization_id: org.id,
    code: text(p.code).toUpperCase(),
    name: text(p.name),
    coding_system: text(p.coding_system) || 'SIGTAP',
    cbo_codes: list(p.cbo_codes),
    procedure_codes: list(p.procedure_codes),
    mapping_notes: text(p.mapping_notes),
    status: p.status === 'inactive' ? 'inactive' : 'active',
  };
  if (
    !payload.name ||
    !/^[A-Z0-9_-]{2,40}$/.test(payload.code) ||
    !['SIGTAP', 'TUSS', 'internal'].includes(payload.coding_system)
  )
    throw new BillingError('Informe nome, código interno e sistema de codificação.');
  if (
    payload.cbo_codes.some((c) => !validCbo(c)) ||
    payload.procedure_codes.some((c) =>
      payload.coding_system === 'SIGTAP' ? !/^\d{10}$/.test(c) : c.length > 40,
    )
  )
    throw new BillingError(
      'Revise os CBOs (6 caracteres) e códigos dos procedimentos (SIGTAP: 10 dígitos).',
    );
  const duplicates = await db.BillingSpecialty.filter(
    { organization_id: org.id, code: payload.code },
    'id',
    2,
  );
  if (duplicates.some((x: any) => x.id !== body.id))
    throw new BillingError('Código de especialidade já cadastrado.', 409);
  return { specialty: await persist(db, access, 'BillingSpecialty', text(body.id), payload) };
}
export async function saveEngagement(db: any, access: any, body: any) {
  admin(access);
  const p = body.record || {};
  const unit = await unitFor(db, access, text(p.unit_id), text(body.organizationId));
  const [professional, supplier, specialty] = await Promise.all([
    scoped(db, 'HealthProfessional', text(p.professional_id), unit.organization_id),
    scoped(db, 'Supplier', text(p.supplier_id), unit.organization_id),
    scoped(db, 'BillingSpecialty', text(p.specialty_id), unit.organization_id),
  ]);
  const payload = {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    professional_id: professional.id,
    supplier_id: supplier.id,
    contract_id: text(p.contract_id),
    specialty_id: specialty.id,
    cbo: normalizedCbo(p.cbo),
    cbo_name: text(p.cbo_name),
    starts_on: text(p.starts_on),
    ends_on: text(p.ends_on),
    roles: list(p.roles).map((x) => x.toLowerCase()),
    cnes_review_note: text(p.cnes_review_note),
    status: p.status === 'inactive' ? 'inactive' : 'active',
  };
  if (
    !validCbo(payload.cbo) ||
    !validDay(payload.starts_on) ||
    (payload.ends_on && (!validDay(payload.ends_on) || payload.ends_on < payload.starts_on))
  )
    throw new BillingError('Revise CBO e vigência do vínculo.');
  if (!payload.roles.length || payload.roles.some((r) => !['executor', 'requester'].includes(r)))
    throw new BillingError('Selecione atuação como executante e/ou solicitante.');
  if (
    payload.status === 'active' &&
    [professional, supplier, specialty].some((r) => r.status !== 'active')
  )
    throw new BillingError('Profissional, PJ e especialidade precisam estar ativos.');
  if (payload.contract_id) {
    const contract = await scoped(db, 'Contract', payload.contract_id, unit.organization_id);
    if (
      contract.unit_id !== unit.id ||
      contract.supplier_id !== supplier.id ||
      (payload.status === 'active' && !['active', 'renewal'].includes(contract.status))
    )
      throw new BillingError('Contrato incompatível com a PJ/unidade ou inativo.');
  }
  const twins = await db.ProfessionalEngagement.filter({
    organization_id: unit.organization_id,
    unit_id: unit.id,
    professional_id: professional.id,
    supplier_id: supplier.id,
    cbo: payload.cbo,
    specialty_id: specialty.id,
    status: 'active',
  });
  if (
    payload.status === 'active' &&
    twins.some(
      (x: any) =>
        x.id !== body.id &&
        (x.ends_on || '9999-12-31') >= payload.starts_on &&
        (payload.ends_on || '9999-12-31') >= x.starts_on,
    )
  )
    throw new BillingError('Já existe vínculo equivalente com vigência sobreposta.', 409);
  return {
    engagement: await persist(db, access, 'ProfessionalEngagement', text(body.id), payload),
  };
}
export function engagementSnapshot(
  unit: any,
  link: any,
  person: any,
  supplier: any,
  specialty: any,
  contract: any,
  performedAt: string,
  role = 'executor',
) {
  const day = serviceDay(performedAt);
  if (
    !link ||
    link.organization_id !== unit.organization_id ||
    link.unit_id !== unit.id ||
    !activeOn(link, day) ||
    !link.roles?.includes(role)
  )
    throw new BillingError(
      'Vínculo profissional sem vigência/atuação para esta unidade e data.',
      409,
    );
  if (
    [person, supplier, specialty].some(
      (r) => !r || r.organization_id !== unit.organization_id || r.status !== 'active',
    )
  )
    throw new BillingError('Profissional, PJ ou especialidade indisponíveis na organização.', 409);
  if (
    person.id !== link.professional_id ||
    supplier.id !== link.supplier_id ||
    specialty.id !== link.specialty_id
  )
    throw new BillingError('Relações do vínculo profissional inconsistentes.', 409);
  if (
    link.contract_id &&
    (!contract ||
      contract.organization_id !== unit.organization_id ||
      contract.unit_id !== unit.id ||
      contract.supplier_id !== supplier.id ||
      !['active', 'renewal'].includes(contract.status) ||
      !validDay(contract.start_date) ||
      (contract.end_date && !validDay(contract.end_date)) ||
      contract.start_date > day ||
      (contract.end_date && contract.end_date < day))
  )
    throw new BillingError('Contrato fora da vigência ou incompatível com o atendimento.', 409);
  if (!validCbo(link.cbo) || !/^\d{15}$/.test(person.cns))
    throw new BillingError('Cadastro do executante incompleto: revise CNS/CBO.', 409);
  return {
    professional_id: person.id,
    engagement_id: link.id,
    professional_name: person.full_name,
    cns: person.cns,
    council: person.council,
    council_number: person.council_number,
    council_uf: person.council_uf,
    rqe: person.rqe || '',
    user_id: person.user_id || '',
    cbo: link.cbo,
    cbo_name: link.cbo_name || '',
    supplier_id: supplier.id,
    supplier_name: supplier.legal_name,
    supplier_cnpj: supplier.cnpj || '',
    contract_id: contract?.id || '',
    contract_number: contract?.contract_number || '',
    unit_id: unit.id,
    cnes: unit.cnes || '',
    specialty_id: specialty.id,
    specialty_name: specialty.name,
    role,
    service_day: day,
    snapshot_at: new Date().toISOString(),
    cnes_validation: 'not_verified',
    cnes_review_note: link.cnes_review_note || '',
  };
}
export async function resolveEngagement(
  db: any,
  unit: any,
  id: string,
  performedAt: string,
  role = 'executor',
) {
  const link = await scoped(db, 'ProfessionalEngagement', id, unit.organization_id);
  // Reject wrong unit before fetching any professional identity.
  if (link.unit_id !== unit.id) throw new BillingError('Vínculo pertence a outra unidade.', 403);
  const [person, supplier, specialty, contract] = await Promise.all([
    scoped(db, 'HealthProfessional', link.professional_id, unit.organization_id),
    scoped(db, 'Supplier', link.supplier_id, unit.organization_id),
    scoped(db, 'BillingSpecialty', link.specialty_id, unit.organization_id),
    link.contract_id
      ? scoped(db, 'Contract', link.contract_id, unit.organization_id)
      : Promise.resolve(null),
  ]);
  return engagementSnapshot(unit, link, person, supplier, specialty, contract, performedAt, role);
}
export async function professionalChoices(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const date = text(body.performedAt) || new Date().toISOString();
  serviceDay(date);
  const links = await readAll(db.ProfessionalEngagement, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    status: 'active',
  });
  const ids = (key: string) => [...new Set(links.map((l) => l[key]).filter(Boolean))];
  const [persons, suppliers, specialties, contracts] = await Promise.all([
    ids('professional_id').length
      ? readAll(db.HealthProfessional, {
          organization_id: unit.organization_id,
          id: { $in: ids('professional_id') },
        })
      : Promise.resolve([]),
    ids('supplier_id').length
      ? readAll(db.Supplier, {
          organization_id: unit.organization_id,
          id: { $in: ids('supplier_id') },
        })
      : Promise.resolve([]),
    readAll(db.BillingSpecialty, { organization_id: unit.organization_id, status: 'active' }),
    ids('contract_id').length
      ? readAll(db.Contract, {
          organization_id: unit.organization_id,
          id: { $in: ids('contract_id') },
        })
      : Promise.resolve([]),
  ]);
  const map = (rows: any[]) => new Map(rows.map((row) => [row.id, row]));
  const p = map(persons),
    s = map(suppliers),
    sp = map(specialties),
    c = map(contracts);
  const choices: any[] = [];
  let unavailable = 0;
  for (const link of links) {
    try {
      const role = link.roles?.includes('executor') ? 'executor' : 'requester';
      choices.push({
        ...engagementSnapshot(
          unit,
          link,
          p.get(link.professional_id),
          s.get(link.supplier_id),
          sp.get(link.specialty_id),
          c.get(link.contract_id) || null,
          date,
          role,
        ),
        roles: link.roles,
      });
    } catch (e) {
      if (e instanceof BillingError) unavailable++;
      else throw e;
    }
  }
  return { choices, specialties, unavailable, complete: true };
}
