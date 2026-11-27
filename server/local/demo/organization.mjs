import fs from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_PROFILE_TEMPLATES } from '../../../src/modules/administration/config/permissionCatalog.js';
import { PERSONAS } from '../../../src/modules/administration/config/personaConfig.js';

const reference = JSON.parse(
  fs.readFileSync(new URL('./department-reference.json', import.meta.url), 'utf8'),
);
const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const names = [
  'Alice Aurora',
  'Bruno Vale',
  'Clara Horizonte',
  'Daniel Lume',
  'Elisa Jardim',
  'Felipe Cedro',
  'Gabriela Sol',
  'Hugo Rio',
  'Isabela Serra',
  'João Prisma',
  'Karina Lago',
  'Lucas Monte',
  'Marina Brisa',
  'Nicolas Campo',
  'Olivia Luz',
  'Pedro Carvalho',
  'Rafaela Estrela',
  'Samuel Nobre',
  'Talita Flor',
  'Victor Porto',
  'Yasmin Prado',
  'André Oliveira',
  'Bianca Mello',
  'Caio Farias',
  'Diana Freitas',
  'Eduardo Rocha',
  'Fernanda Costa',
  'Gustavo Lima',
  'Helena Duarte',
  'Igor Paiva',
  'Julia Reis',
  'Leandro Cruz',
  'Marta Vieira',
  'Noemi Castro',
  'Otávio Melo',
  'Paula Alves',
  'Ricardo Neves',
];
const profileFor = (name) =>
  ({
    Superintendência: 'Diretoria / Gerência',
    'Gerência Operacional Hospitalar': 'Diretoria / Gerência',
    'Gerência Administrativa e Financeira': 'Diretoria / Gerência',
    Compras: 'Coordenador Compras',
    Contratos: 'Coordenador Contratos',
    Financeiro: 'Financeiro',
    Jurídico: 'Jurídico',
    Almoxarifado: 'Coordenador Almoxarifado',
    'Patrimônio e Almoxarifado': 'Coordenador Almoxarifado',
    'Prestação de Contas': 'Prestação de Contas',
    Faturamento: 'Faturamento SUS Unificado',
    Recepção: 'Recepção / Atendimento',
    NIR: 'Regulação Assistencial',
    'Centro Cirúrgico / CME': 'Centro Cirúrgico / Internação',
    'Manutenção Predial': 'Patrimônio / Manutenção',
    Ouvidoria: 'Encarregado / Privacidade',
  })[name] || 'Coordenador Setorial';

export async function seedOrganization(c) {
  const { db, ensure, account, date, state, save } = c;
  const admins = await db.User.filter({ role: 'admin' }, 'id', 100);
  const baseAdmin = admins.find((user) => user.email === 'admin@ethra.local') || admins[0];
  if (!baseAdmin) throw new Error('Prepare o ambiente local antes da demonstração.');
  const org = await db.Organization.get(baseAdmin.organization_id);
  if (!org?.name?.startsWith('[DEMO]'))
    throw new Error('A carga exige uma organização local marcada [DEMO].');
  const originalUnits = await db.Unit.filter({ organization_id: org.id }, 'id', 100);
  const mainUnit = originalUnits.find((unit) => unit.code === 'DEV');
  if (!mainUnit) throw new Error('Unidade DEV de demonstração não encontrada.');
  await c.once('organization-labels', async () => {
    await db.Organization.update(org.id, { name: '[DEMO] Rede Hospitalar Aurora' });
    await db.Unit.update(mainUnit.id, { name: '[DEMO] Hospital Aurora' });
  });
  const secondary = await ensure('Unit', 'horizonte', {
    organization_id: org.id,
    code: 'HOR',
    name: '[DEMO] Centro Clínico Horizonte',
    time_zone: 'America/Sao_Paulo',
    status: 'active',
  });
  c.organizationId = org.id;
  c.units = [await db.Unit.get(mainUnit.id), secondary];
  c.scope = { organization_id: org.id, unit_id: mainUnit.id };
  c.departments = {};
  c.positions = {};
  c.people = {};
  c.profiles = {};
  for (const [name, permissions] of Object.entries(DEFAULT_PROFILE_TEMPLATES)) {
    c.profiles[name] = await ensure('AccessProfile', slug(name), {
      organization_id: org.id,
      name: `[DEMO] ${name}`,
      status: 'active',
      description: 'Perfil fictício para apresentação. Permissões baseadas no catálogo do produto.',
      permissions: [
        ...new Set([...permissions, 'process.create', 'process.view', 'document.upload']),
      ],
    });
  }
  for (const row of reference) {
    c.departments[row.name] = await ensure('Department', slug(row.name), {
      organization_id: org.id,
      name: row.name,
      code: row.code || slug(row.name).toUpperCase().slice(0, 12),
      approval_required: row.approval_required,
      approval_mode: row.approval_mode || 'none',
      org_chart_2026: row.org_chart_2026,
      status: 'active',
      workflow_scope:
        row.name === 'Compras' ? ['purchase'] : row.name === 'Contratos' ? ['contracting'] : [],
    });
  }
  for (const [index, row] of reference.entries()) {
    const department = c.departments[row.name];
    const title =
      row.name === 'Superintendência'
        ? 'Superintendente'
        : row.name.startsWith('Gerência')
          ? row.name.replace('Gerência', 'Gerente')
          : `Responsável por ${row.name}`;
    const level =
      row.name === 'Superintendência'
        ? 'superintendency'
        : row.name.startsWith('Gerência')
          ? 'management'
          : row.name.includes('Supervisão')
            ? 'supervision'
            : 'coordination';
    const baseProfile = c.profiles[profileFor(row.name)];
    const profile = await ensure('AccessProfile', `head-${slug(row.name)}`, {
      organization_id: org.id,
      name: `[DEMO] Chefia — ${row.name}`,
      permissions: [
        ...new Set([...baseProfile.permissions, 'process.approve.origin', 'process.update']),
      ],
      status: 'active',
    });
    const position = await ensure('OrganizationalPosition', slug(row.name), {
      organization_id: org.id,
      department_id: department.id,
      title: `[DEMO] ${title}`,
      hierarchy_level: level,
      can_approve_requests: true,
      approval_scope: row.name === 'Superintendência' ? 'organization' : 'department_tree',
      status: 'active',
      notes: '[DEMO] Cargo sintético; não reproduz ocupante real da instituição.',
    });
    const user = await ensure('User', `head-${slug(row.name)}`, {
      email: `chefia.${slug(row.name)}@demo.ethra.local`,
      full_name: `[DEMO] ${names[index]}`,
      role: 'user',
      organization_id: org.id,
      department_id: department.id,
      position_id: position.id,
      job_title: position.title,
      access_profile_id: profile.id,
      status: 'active',
    });
    await account(user);
    c.people[row.name] = user;
    c.positions[row.name] = position;
    for (const unit of c.units)
      await ensure('UserUnit', `${user.id}-${unit.id}`, {
        organization_id: org.id,
        user_id: user.id,
        unit_id: unit.id,
        status: 'active',
      });
    await ensure('CurrentRoleHolder', slug(row.name), {
      organization_id: org.id,
      position_id: position.id,
      user_id: user.id,
      status: 'active',
    });
  }
  await c.once('link-hierarchy', async () => {
    for (const row of reference) {
      const department = c.departments[row.name],
        parent = c.departments[row.parent_name];
      const position = c.positions[row.name],
        parentPosition = c.positions[row.parent_name],
        user = c.people[row.name];
      await db.Department.update(department.id, {
        parent_department_id: parent?.id || '',
        responsible_position_id: position.id,
        coordinator_user_id: user.id,
        coordinator_name: user.full_name,
      });
      await db.OrganizationalPosition.update(position.id, {
        parent_position_id: parentPosition?.id || '',
        holder_user_id: user.id,
        holder_name: user.full_name,
      });
    }
  });
  const extras = [
    ['solicitante', 'Sofia Aquarela', 'Farmácia', 'Usuário Setorial', '', ''],
    ['compras', 'Mateus Pinho', 'Compras', 'Usuário Compras', '', 'purchases_analyst'],
    ['contratos', 'Lara Cristal', 'Contratos', 'Usuário Contratos', '', 'contracts_analyst'],
    ['financeiro', 'Renata Mar', 'Financeiro', 'Financeiro', '', 'finance_analyst'],
    [
      'almoxarifado',
      'Tiago Jardim',
      'Almoxarifado',
      'Coordenador Almoxarifado',
      '',
      'warehouse_assistant',
    ],
    [
      'medica',
      'Laura Horizonte',
      'Consultórios',
      'Profissional Assistencial',
      'physician',
      'physician',
    ],
    [
      'enfermeiro',
      'Rafael Nascente',
      'Enfermagem — Posto, Observação e Triagem',
      'Profissional Assistencial',
      'nurse',
      '',
    ],
    ['recepcao', 'Camila Sol', 'Recepção', 'Recepção / Atendimento', 'registration', ''],
    ['regulacao', 'Diego Álamo', 'NIR', 'Regulação Assistencial', 'regulation', ''],
    [
      'faturamento',
      'Luiza Nuvem',
      'Faturamento',
      'Faturamento SUS Unificado',
      'billing',
      'billing_analyst',
    ],
    [
      'governanca',
      'Gabriel Ipê',
      'Prestação de Contas',
      'Prestação de Contas',
      '',
      'accountability_analyst',
    ],
    ['privacidade', 'Cecilia Fonte', 'Ouvidoria', 'Encarregado / Privacidade', '', ''],
    ['manutencao', 'Miguel Brisa', 'Manutenção Predial', 'Patrimônio / Manutenção', '', ''],
  ];
  c.operators = {};
  for (const [code, name, departmentName, profileName, clinicalRole, personaCode] of extras) {
    const department = c.departments[departmentName];
    const extraPermissions =
      code === 'medica' || code === 'enfermeiro'
        ? ['screen.attendance', 'screen.scheduling', 'screen.guides']
        : code === 'regulacao'
          ? ['scheduling.manage', 'guides.manage', 'screen.guides']
          : code === 'faturamento'
            ? ['guides.manage']
            : [];
    const profile = await ensure('AccessProfile', `operator-${code}`, {
      organization_id: org.id,
      name: `[DEMO] ${profileName} — ${name}`,
      permissions: [...new Set([...c.profiles[profileName].permissions, ...extraPermissions])],
      persona_code: personaCode,
      default_home: PERSONAS[personaCode]?.defaultHome || '/dashboard',
      status: 'active',
    });
    const position = await ensure('OrganizationalPosition', `operator-${code}`, {
      organization_id: org.id,
      title: `[DEMO] ${profileName}`,
      department_id: department.id,
      parent_position_id: c.positions[departmentName].id,
      hierarchy_level: 'support',
      can_approve_requests: false,
      approval_scope: 'none',
      status: 'active',
    });
    const user = await ensure('User', `operator-${code}`, {
      email: `${code}@demo.ethra.local`,
      full_name: `[DEMO] ${name}`,
      role: 'user',
      organization_id: org.id,
      department_id: department.id,
      position_id: position.id,
      job_title: position.title,
      access_profile_id: profile.id,
      status: 'active',
    });
    await account(user);
    await c.once(`link-operator-${code}`, () =>
      db.OrganizationalPosition.update(position.id, {
        holder_user_id: user.id,
        holder_name: user.full_name,
      }),
    );
    await ensure('CurrentRoleHolder', `operator-${code}`, {
      organization_id: org.id,
      position_id: position.id,
      user_id: user.id,
      status: 'active',
    });
    c.operators[code] = user;
    for (const unit of c.units) {
      await ensure('UserUnit', `${user.id}-${unit.id}`, {
        organization_id: org.id,
        user_id: user.id,
        unit_id: unit.id,
        status: 'active',
      });
      if (clinicalRole)
        await ensure('ClinicalAccessGrant', `${code}-${unit.code}`, {
          organization_id: org.id,
          unit_id: unit.id,
          user_id: user.id,
          clinical_role: clinicalRole,
          access_scope:
            clinicalRole === 'physician' || clinicalRole === 'nurse' ? 'unit' : clinicalRole,
          starts_at: `${date(-30)}T00:00:00Z`,
          status: 'active',
          granted_by_id: baseAdmin.id,
          granted_at: state.started_at,
          notes: '[DEMO] Concessão limitada à instalação fictícia.',
        });
    }
  }
  c.presenter = await account(
    await ensure('User', 'presenter', {
      email: 'apresentador@demo.ethra.local',
      full_name: '[DEMO] Apresentador Aurora',
      role: 'admin',
      organization_id: org.id,
      department_id: c.departments.Superintendência.id,
      status: 'active',
    }),
  );
  for (const unit of c.units) {
    await ensure('UserUnit', `presenter-${unit.id}`, {
      organization_id: org.id,
      user_id: c.presenter.id,
      unit_id: unit.id,
      status: 'active',
    });
    for (const clinicalRole of ['physician', 'nurse', 'registration', 'regulation', 'billing'])
      await ensure('ClinicalAccessGrant', `presenter-${clinicalRole}-${unit.code}`, {
        organization_id: org.id,
        unit_id: unit.id,
        user_id: c.presenter.id,
        clinical_role: clinicalRole,
        access_scope: ['physician', 'nurse'].includes(clinicalRole) ? 'unit' : clinicalRole,
        starts_at: `${date(-30)}T00:00:00Z`,
        status: 'active',
        granted_by_id: baseAdmin.id,
        granted_at: state.started_at,
        notes: '[DEMO] Conta de apresentação com acesso apenas aos cenários fictícios locais.',
      });
  }
  const credentials = state.credentials[c.presenter.id];
  fs.writeFileSync(
    resolve(c.directory, 'ACESSO-APRESENTACAO.txt'),
    `ETHRA — APRESENTAÇÃO LOCAL\n\nAbra: http://127.0.0.1:4173\nE-mail: ${credentials.email}\nSenha: ${credentials.password}\n\nTodos os cenários são fictícios. Outras funções em ACESSOS-DEMO.txt.\nNão envie os arquivos de acesso aos colegas; cada instalação gera suas próprias senhas.\n`,
    { mode: 0o600 },
  );
  for (const [type, destination] of [
    ['purchase', 'Compras'],
    ['contracting', 'Contratos'],
    ['financial', 'Financeiro'],
  ]) {
    await ensure('WorkflowRoutingRule', type, {
      organization_id: org.id,
      process_type: type,
      destination_department_id: c.departments[destination].id,
      requires_origin_approval: true,
      requires_destination_approval: true,
      status: 'active',
      notes: '[DEMO] Roteamento para apresentação.',
    });
  }
  for (const row of reference.filter((item) => item.approval_required)) {
    const parent = row.approval_mode === 'parent_head' ? row.parent_name : row.name;
    await ensure('ApprovalPolicy', slug(row.name), {
      organization_id: org.id,
      requester_department_id: c.departments[row.name].id,
      process_type: 'any',
      approval_required: true,
      approver_position_id: c.positions[parent || row.name].id,
      approver_user_id: c.people[parent || row.name].id,
      sequence: 1,
      status: 'active',
      notes: '[DEMO] Chefia fictícia vinculada ao organograma.',
    });
  }
  state.organization_id = org.id;
  state.unit_ids = c.units.map((unit) => unit.id);
  save();
}
