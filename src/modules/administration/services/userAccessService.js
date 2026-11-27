import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { readAll } from '@/platform/data/readAll';
import { createUserDirectoryReader } from './userDirectoryReader';
export { getDepartmentAncestorIds, getAssignablePositions } from './organizationalHierarchy';

const directory = createUserDirectoryReader(ethraData);
export const loadAdministrationUsersPage = (options) => directory.listUsers(options);
export const loadAdministrationInvitationsPage = (options) => directory.listInvitations(options);
export const findPendingInvitationAccount = (invitation) =>
  directory.findInvitationAccount(invitation);

// Reference catalogues are complete or fail explicitly; opening this screen never grants access.
export async function loadAdministrationUsersData() {
  const [orgs, units, deps, profiles, positions, actor] = await Promise.all([
    readAll(ethraData.Organization, { status: 'active' }),
    readAll(ethraData.Unit, { status: 'active' }),
    readAll(ethraData.Department, { status: 'active' }),
    readAll(ethraData.AccessProfile),
    readAll(ethraData.OrganizationalPosition, { status: 'active' }),
    ethraRuntime.auth.me(),
  ]);
  return { orgs, units, deps, profiles, positions, actor };
}

export async function loadUserAccessFormData(userId) {
  const [orgs, units, deps, profiles, positions, links, actor] = await Promise.all([
    ethraData.Organization.filter({ status: 'active' }),
    ethraData.Unit.filter({ status: 'active' }),
    ethraData.Department.filter({ status: 'active' }),
    ethraData.AccessProfile.filter({ status: 'active' }),
    ethraData.OrganizationalPosition.filter({ status: 'active' }),
    ethraData.UserUnit.filter({ user_id: userId, status: 'active' }),
    ethraRuntime.auth.me(),
  ]);
  return { orgs, units, deps, profiles, positions, links, actor };
}

export async function inviteConfiguredUser({ form, actor }) {
  await directory.assertInvitationAvailable(form);
  await ethraRuntime.auth.inviteUser(form.email.trim(), 'user');
  return ethraData.UserInvitation.create({
    organization_id: form.organization_id,
    email: form.email.trim().toLowerCase(),
    full_name: form.full_name.trim(),
    department_id: form.department_id,
    position_id: form.position_id || '',
    access_profile_id: form.access_profile_id,
    unit_ids: form.unit_ids,
    status: 'pending',
    invited_by_id: actor.id,
    invited_by_name: actor.full_name || actor.email,
    invited_at: new Date().toISOString(),
    notes:
      'Configuração de acesso preparada pelo Superadmin. Após o aceite, um administrador deve revisar e salvar o acesso explicitamente.',
  });
}

export const markInvitationAccepted = (invitationId) =>
  ethraData.UserInvitation.update(invitationId, {
    status: 'accepted',
    accepted_at: new Date().toISOString(),
  });
export const revokeInvitation = (invitationId) =>
  ethraData.UserInvitation.update(invitationId, { status: 'revoked' });

export async function loadAccessProfiles() {
  const [organizations, profiles] = await Promise.all([
    ethraData.Organization.filter({ status: 'active' }),
    ethraData.AccessProfile.list(),
  ]);
  return {
    organizations,
    profiles: [...profiles].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
  };
}
export async function saveAccessProfile({ profileId = '', payload }) {
  return profileId
    ? ethraData.AccessProfile.update(profileId, payload)
    : ethraData.AccessProfile.create(payload);
}
export async function toggleAccessProfileStatus(profile) {
  if (profile.name === 'Superadmin ETHRA') return profile;
  const status = profile.status === 'inactive' ? 'active' : 'inactive';
  await ethraData.AccessProfile.update(profile.id, { status });
  return { ...profile, status };
}

export async function loadOrgStructure() {
  const actor = await ethraRuntime.auth.me();
  const scope = actor.organization_id ? { organization_id: actor.organization_id } : {};
  const [departments, positions] = await Promise.all([
    readAll(ethraData.Department, { ...scope, status: 'active' }),
    readAll(ethraData.OrganizationalPosition, { ...scope, status: 'active' }),
  ]);
  const holderIds = [
    ...new Set(positions.map((position) => position.holder_user_id).filter(Boolean)),
  ];
  const holders = holderIds.length
    ? await readAll(ethraData.User, { ...scope, id: { $in: holderIds } })
    : [];
  const names = new Map(holders.map((user) => [user.id, user.full_name || user.email]));
  return {
    departments: [...departments].sort(
      (a, b) =>
        Number(Boolean(b.org_chart_2026)) - Number(Boolean(a.org_chart_2026)) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    ),
    positions: positions.map((position) => ({
      ...position,
      holder_name: names.get(position.holder_user_id) || '',
    })),
  };
}

export async function loadAdminCatalogReferences() {
  const [organizations, departments, positions] = await Promise.all([
    ethraData.Organization.filter({ status: 'active' }),
    ethraData.Department.filter({ status: 'active' }),
    ethraData.OrganizationalPosition.filter({ status: 'active' }),
  ]);
  return { organizations, departments, positions };
}

export async function listAdminCatalog(entityName) {
  return ethraData[entityName].list('-created_date', 100);
}
export async function saveAdminCatalog(entityName, data, id = '') {
  const payload = { ...data };
  if (entityName === 'AccessProfile' && typeof payload.permissions === 'string')
    payload.permissions = payload.permissions
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  if (id) return ethraData[entityName].update(id, payload);
  return ethraData[entityName].create(payload);
}
export async function toggleAdminCatalogStatus(entityName, item) {
  const status = item.status === 'active' ? 'inactive' : 'active';
  await ethraData[entityName].update(item.id, { status });
  return { ...item, status };
}

export async function clearUserOrganizationalAssignments(userId, { keepPositionId = '' } = {}) {
  const [positions, approvalDeps, coordinatorDeps] = await Promise.all([
    ethraData.OrganizationalPosition.filter({ holder_user_id: userId }),
    ethraData.Department.filter({ approval_user_id: userId }),
    ethraData.Department.filter({ coordinator_user_id: userId }),
  ]);

  await Promise.all([
    ...positions
      .filter((position) => position.id !== keepPositionId)
      .map((position) =>
        ethraData.OrganizationalPosition.update(position.id, {
          holder_user_id: '',
          holder_name: '',
        }),
      ),
    ...approvalDeps.map((department) =>
      ethraData.Department.update(department.id, {
        approval_user_id: '',
        approval_name: '',
      }),
    ),
    ...coordinatorDeps.map((department) =>
      ethraData.Department.update(department.id, {
        coordinator_user_id: '',
        coordinator_name: '',
      }),
    ),
  ]);
}

export async function assignUserAccess({ user, form, positions, actor, note = '' }) {
  const position = positions.find((item) => item.id === form.position_id) || null;

  if (position?.holder_user_id && position.holder_user_id !== user.id) {
    throw new Error(
      'Este cargo/função já está vinculado a outro usuário. Desvincule o ocupante atual antes de continuar.',
    );
  }

  await clearUserOrganizationalAssignments(user.id, { keepPositionId: position?.id || '' });

  await ethraData.User.update(user.id, {
    organization_id: form.organization_id,
    department_id: form.department_id || '',
    position_id: position?.id || '',
    job_title: position?.title || '',
    access_profile_id: form.access_profile_id || '',
    status: user.status === 'inactive' ? 'inactive' : 'active',
  });

  if (position) {
    await ethraData.OrganizationalPosition.update(position.id, {
      holder_user_id: user.id,
      holder_name: '',
    });

    if (position.can_approve_requests && position.department_id) {
      await ethraData.Department.update(position.department_id, {
        responsible_position_id: position.id,
        coordinator_user_id: user.id,
        coordinator_name: '',
        approval_user_id: user.id,
        approval_name: '',
      });
    }
  }

  const existingLinks = await ethraData.UserUnit.filter({ user_id: user.id });
  await Promise.all(existingLinks.map((link) => ethraData.UserUnit.delete(link.id)));
  if (form.unit_ids?.length) {
    await ethraData.UserUnit.bulkCreate(
      form.unit_ids.map((unit_id) => ({
        user_id: user.id,
        organization_id: form.organization_id,
        unit_id,
        status: 'active',
      })),
    );
  }

  await ethraData.UserAssignmentChange.create({
    organization_id: form.organization_id,
    user_id: user.id,
    user_name: user.full_name || user.email,
    action: position ? 'assigned' : 'unassigned',
    position_id: position?.id || '',
    department_id: form.department_id || '',
    changed_by_id: actor.id,
    changed_by_name: actor.full_name || actor.email,
    changed_at: new Date().toISOString(),
    notes:
      note ||
      (position
        ? `Usuário vinculado à função ${position.title}.`
        : 'Usuário configurado sem cargo hierárquico ativo.'),
  });

  return { position };
}

export async function deactivateUserAccess(user, actor) {
  await clearUserOrganizationalAssignments(user.id);
  const links = await ethraData.UserUnit.filter({ user_id: user.id });
  await Promise.all(
    links.map((link) => ethraData.UserUnit.update(link.id, { status: 'inactive' })),
  );
  await ethraData.User.update(user.id, {
    status: 'inactive',
    position_id: '',
    job_title: '',
  });
  await ethraData.UserAssignmentChange.create({
    organization_id: user.organization_id || actor.organization_id || '',
    user_id: user.id,
    user_name: user.full_name || user.email,
    action: 'deactivated',
    changed_by_id: actor.id,
    changed_by_name: actor.full_name || actor.email,
    changed_at: new Date().toISOString(),
    notes:
      'Usuário desativado e removido das responsabilidades ativas. O histórico de processos e assinaturas permanece preservado.',
  });
}

export async function reactivateUserAccess(user, actor) {
  await ethraData.User.update(user.id, { status: 'active' });
  await ethraData.UserAssignmentChange.create({
    organization_id: user.organization_id || actor.organization_id || '',
    user_id: user.id,
    user_name: user.full_name || user.email,
    action: 'reactivated',
    changed_by_id: actor.id,
    changed_by_name: actor.full_name || actor.email,
    changed_at: new Date().toISOString(),
    notes: 'Usuário reativado. Revise setor, função, perfil e unidades antes do uso operacional.',
  });
}
