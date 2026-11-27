import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';

export async function loadClinicalAccessAdministration() {
  const [users, units, grants, actor] = await Promise.all([
    ethraData.User.list(),
    ethraData.Unit.filter({ status: 'active' }),
    ethraData.ClinicalAccessGrant.list('-granted_at', 500),
    ethraRuntime.auth.me(),
  ]);
  return { users: users.filter((user) => user.status !== 'inactive'), units, grants, actor };
}

export async function grantClinicalAccess({ form, actor, users, units, activeGrants }) {
  const selectedUser = users.find((user) => user.id === form.user_id),
    unit = units.find((row) => row.id === form.unit_id);
  if (!selectedUser || !unit) throw new Error('Selecione usuário e unidade.');
  const conflicts = activeGrants.filter(
    (grant) => grant.user_id === form.user_id && grant.unit_id === form.unit_id,
  );
  for (const grant of conflicts)
    await ethraData.ClinicalAccessGrant.update(grant.id, { status: 'revoked' });
  const now = new Date().toISOString();
  const grant = await ethraData.ClinicalAccessGrant.create({
    organization_id: unit.organization_id,
    unit_id: unit.id,
    user_id: selectedUser.id,
    clinical_role: form.clinical_role,
    access_scope: form.access_scope,
    starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : now,
    ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : undefined,
    status: 'active',
    granted_by_id: actor.id,
    granted_at: now,
    notes: String(form.notes || '').trim(),
  });
  await createActionSignature({
    organizationId: unit.organization_id,
    unitId: unit.id,
    entityType: 'clinical',
    entityId: grant.id,
    actionType: 'clinical_access_granted',
    actionLabel: 'Concessão de acesso clínico',
    user: actor,
    snapshot: {
      user_id: selectedUser.id,
      user_name: selectedUser.full_name || selectedUser.email,
      clinical_role: grant.clinical_role,
      access_scope: grant.access_scope,
      unit_id: unit.id,
      starts_at: grant.starts_at,
      ends_at: grant.ends_at || '',
    },
  });
  return grant;
}

export async function revokeClinicalAccess({ grant, actor }) {
  await ethraData.ClinicalAccessGrant.update(grant.id, { status: 'revoked' });
  await createActionSignature({
    organizationId: grant.organization_id,
    unitId: grant.unit_id,
    entityType: 'clinical',
    entityId: grant.id,
    actionType: 'clinical_access_revoked',
    actionLabel: 'Revogação de acesso clínico',
    user: actor,
    snapshot: {
      user_id: grant.user_id,
      clinical_role: grant.clinical_role,
      access_scope: grant.access_scope,
      unit_id: grant.unit_id,
    },
  });
}
