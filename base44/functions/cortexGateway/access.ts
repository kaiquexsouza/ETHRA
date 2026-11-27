import { CortexError, mapEthraPermissions } from './policy.ts';
import {
  canReadClinicalNarrative,
  canAuthorClinicalGrant,
  canAuthorClinicalRecords,
  canRegisterClinicalGrant,
} from './generatedKnowledge.ts';

export function boundedText(value, max = 2000) {
  if (typeof value !== 'string' || value.length > max)
    throw new CortexError('Texto inválido ou muito longo.');
  return value.trim();
}

export function requireReference(reference) {
  if (!reference) return null;
  if (
    typeof reference !== 'object' ||
    Array.isArray(reference) ||
    typeof reference.id !== 'string' ||
    typeof reference.entity !== 'string' ||
    reference.id.length > 120 ||
    reference.entity.length > 80 ||
    Object.keys(reference).some((key) => !['id', 'entity'].includes(key))
  )
    throw new CortexError('Referência de contexto inválida.');
  return { id: reference.id, entity: reference.entity };
}

async function activeClinicalGrants(db, access, unit) {
  if (!access?.user?.id) return { grants: [], complete: false };
  const rows = await db.ClinicalAccessGrant.filter(
    {
      user_id: access.user.id,
      organization_id: unit.organization_id,
      unit_id: unit.id,
      status: 'active',
    },
    'id',
    101,
    0,
    [
      'id',
      'user_id',
      'organization_id',
      'unit_id',
      'status',
      'clinical_role',
      'access_scope',
      'starts_at',
      'ends_at',
    ],
  );
  if (rows.length > 100) return { grants: [], complete: false };
  const now = Date.now();
  return {
    complete: true,
    grants: rows.filter(
      (row) =>
        row.user_id === access.user.id &&
        row.organization_id === unit.organization_id &&
        row.unit_id === unit.id &&
        row.status === 'active' &&
        (!row.starts_at || Date.parse(row.starts_at) <= now) &&
        (!row.ends_at || Date.parse(row.ends_at) >= now),
    ),
  };
}

const CLINICAL_ROLE_LABELS: Record<string, string> = {
  physician: 'Médico(a)',
  nurse: 'Enfermagem',
  registration: 'Recepção',
  regulation: 'Regulação',
  billing: 'Faturamento',
};

function persona(access, permissions, clinicalGrant) {
  if (access.preview) {
    if (permissions.includes('screen.clinical'))
      return ['clinical_preview', 'Perfil clínico simulado'];
    if (permissions.includes('screen.billing')) return ['billing_preview', 'Faturamento simulado'];
    if (permissions.includes('screen.finance')) return ['finance_preview', 'Financeiro simulado'];
    if (permissions.includes('screen.inventory'))
      return ['inventory_preview', 'Almoxarifado simulado'];
    if (permissions.includes('screen.purchases'))
      return ['purchasing_preview', 'Compras simuladas'];
    if (permissions.includes('screen.contracts'))
      return ['contracts_preview', 'Contratos simulados'];
    if (permissions.includes('screen.governance'))
      return ['governance_preview', 'Governança simulada'];
    return ['profile_preview', 'Perfil simulado'];
  }
  if (clinicalGrant?.clinical_role)
    return [
      `clinical_${clinicalGrant.clinical_role}`,
      `Assistência · ${CLINICAL_ROLE_LABELS[clinicalGrant.clinical_role] || clinicalGrant.clinical_role}`,
    ];
  if (access.admin) return ['administrator', 'Administrador ETHRA'];
  return ['institutional_user', 'Usuário institucional'];
}

export async function hostContext(db, access, unit) {
  if (!unit?.id || !unit.organization_id)
    throw new CortexError('Unidade institucional inválida.', 403, 'unit_invalid');
  const { grants, complete } = await activeClinicalGrants(db, access, unit);
  const readable = access.preview
    ? []
    : grants.filter((g) => canReadClinicalNarrative(g, access.permissions));
  const grant = readable.find((g) => g.access_scope !== 'care_team') || readable[0] || null;
  const clinicalAccess = Object.freeze({
    complete,
    organizationId: unit.organization_id,
    unitId: unit.id,
    readAllowed: readable.length > 0,
    authorRole:
      !access.preview && grants.some((g) => canAuthorClinicalRecords(g, access.permissions)),
    registrationAllowed:
      !access.preview &&
      grants.some(
        (g) =>
          canRegisterClinicalGrant(g, access.permissions) ||
          (canAuthorClinicalGrant(g, access.permissions) && g.access_scope === 'unit'),
      ),
    registrationOnly:
      !access.preview &&
      !readable.length &&
      grants.some((g) => canRegisterClinicalGrant(g, access.permissions)),
    teamLimited: readable.length > 0 && readable.every((g) => g.access_scope === 'care_team'),
  });
  const grantKey = grants
    .map((g) => [g.id, g.clinical_role, g.access_scope].join('/'))
    .sort()
    .join(',');

  const mapped = mapEthraPermissions(access.permissions, {
    clinicalGrant: grant,
    admin: access.admin && !access.preview,
  });
  const [personaId, label] = persona(access, access.permissions, grant);
  const asOf = new Date().toISOString();
  const permissionKey = mapped.slice().sort().join(',');
  return Object.freeze({
    mode: 'host',
    organizationId: unit.organization_id,
    unitId: unit.id,
    unitCode: unit.code || unit.id,
    unitName: unit.name || unit.code || unit.id,
    userId: access.user.id,
    userName: access.user.full_name || access.user.email || 'Usuário',
    departmentId: access.user.department_id || '',
    admin: access.admin,
    preview: access.preview,
    rawPermissions: [...access.permissions],
    permissions: mapped,
    clinicalAccess,
    clinicalGrant: grant
      ? {
          id: grant.id,
          clinical_role: grant.clinical_role,
          access_scope: grant.access_scope,
        }
      : null,
    personaId,
    label,
    asOf,
    datasetVersion: `ethra-live-${asOf.slice(0, 10)}`,
    scopeKey: [
      'ethra-live',
      access.user.id,
      unit.organization_id,
      unit.id,
      access.preview ? 'preview' : 'real',
      permissionKey,
      [...access.permissions].sort().join(','),
      complete ? 'grants-complete' : 'grants-incomplete',
      grantKey,
      grant?.id || 'no-clinical-grant',
      grant?.access_scope || '',
      grant?.clinical_role || '',
    ].join(':'),
  });
}

export const sameScope = (context, row, organizationWide = false) =>
  Boolean(
    row &&
      row.organization_id === context.organizationId &&
      ((organizationWide && !row.unit_id) || row.unit_id === context.unitId),
  );

export function canRoute(context, row) {
  if (!sameScope(context, row) || !context.permissions.includes('process.route')) return false;
  if (context.admin && !context.preview) return true;
  return (
    row.requester_user_id === context.userId ||
    row.coordinator_user_id === context.userId ||
    row.current_responsible_user_id === context.userId ||
    (row.participant_user_ids || []).includes(context.userId) ||
    (Boolean(context.departmentId) &&
      [
        row.requester_department_id,
        row.target_department_id,
        row.current_department_id,
        ...(row.participant_department_ids || []),
      ].includes(context.departmentId))
  );
}
