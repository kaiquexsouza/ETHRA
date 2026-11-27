import { accessFor, unitFor } from './carePolicy.generated.ts';
import { operationalCensus } from './careCensus.generated.ts';
// Same actor and Care policy, packaged locally to avoid preview/live nested-invocation drift.
export function createCarePresencePort(db, user, unitId, previewPermissions) {
  return async (payload) => {
    const access = await accessFor(db, user, payload.area, false);
    const unit = await unitFor(db, access, unitId);
    return operationalCensus(db, access, unit, { purpose: payload.purpose, previewPermissions });
  };
}
