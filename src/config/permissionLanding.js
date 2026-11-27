import { NAVIGATION_PERMISSION } from '@/config/navigationConfig';

// Sector work screens come before shared operational ones (scheduling, attendance), so a
// physician lands on the clinical record and a regulator on regulation, not on scheduling.
const PREFERRED_LANDINGS = ['/dashboard', '/prontuario', '/regulacao', '/faturamento'];

/** Navigation only. Never grants permissions or replaces server authorization. */
export function permissionLanding(hasPermission) {
  for (const path of PREFERRED_LANDINGS)
    if (hasPermission(NAVIGATION_PERMISSION[path])) return path;
  for (const [path, permission] of Object.entries(NAVIGATION_PERMISSION)) {
    if (hasPermission(permission)) {
      // Contract-only users start in the registry, not in a general process inbox.
      return path === '/contratos' ? '/contratos/vigentes' : path;
    }
  }
  return '';
}
