import { ethraRuntime } from '@/platform/runtime';
import { createPurchaseAttestationClient } from './purchaseAttestationClient';
const client = createPurchaseAttestationClient({
  invoke: (body) => ethraRuntime.functions.invoke('secureProcessAction', body),
  storage: () => window.sessionStorage,
  newId: () => 'ATTEST-' + crypto.randomUUID(),
});
export const getPurchaseAttestationStatus = (scope) => client.inspect(scope);
export async function submitPurchaseAttestation(scope, financeDepartmentId) {
  const result = await client.submit(scope, financeDepartmentId);
  window.dispatchEvent(new Event('ethra:process-changed'));
  return result;
}
