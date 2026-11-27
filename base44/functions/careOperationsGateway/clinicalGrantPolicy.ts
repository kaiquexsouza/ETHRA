// Pure policy shared with the generated Cortex knowledge mirror.
const clinicalScreen = (permissions: string[], code: string) =>
  Array.isArray(permissions) && (permissions.includes('*') || permissions.includes(code));
const narrativeRoles = new Set(['physician', 'nurse', 'allied_health', 'pharmacy', 'auditor']);
const authorRoles = new Set(['physician', 'nurse', 'allied_health', 'pharmacy']);
export const canReadClinicalNarrative = (grant: any, permissions: string[]) =>
  Boolean(
    grant &&
      clinicalScreen(permissions, 'screen.clinical') &&
      narrativeRoles.has(grant.clinical_role) &&
      ['unit', 'care_team', 'audit'].includes(grant.access_scope),
  );
export const canAuthorClinicalGrant = (grant: any, permissions: string[]) =>
  canReadClinicalNarrative(grant, permissions) && authorRoles.has(grant.clinical_role);
export const canRegisterClinicalGrant = (grant: any, permissions: string[]) =>
  Boolean(
    grant &&
      grant.clinical_role === 'registration' &&
      grant.access_scope === 'registration' &&
      (clinicalScreen(permissions, 'screen.attendance') ||
        clinicalScreen(permissions, 'screen.clinical')),
  );

export const canAuthorClinicalRecords = (grant: any, permissions: string[]) =>
  canAuthorClinicalGrant(grant, permissions) && ['unit', 'care_team'].includes(grant.access_scope);
