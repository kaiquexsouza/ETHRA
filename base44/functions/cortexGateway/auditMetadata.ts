const ADMIN_EVIDENCE = new Set([
  'Process',
  'Contract',
  'ContractPayment',
  'FinancialTitle',
  'InventoryProduct',
  'InventoryBalance',
  'InventoryBatch',
  'InventoryMovement',
  'Supplier',
  'SupplierComplianceCertificate',
  'Partnership',
  'GovernanceAllocation',
  'AccountabilityCycle',
  'InstitutionalDocument',
  'HospitalAsset',
  'MaintenanceWorkOrder',
]);
export function auditEvidence(sources = []) {
  return sources
    .filter((row) => ADMIN_EVIDENCE.has(row.entity))
    .map((row) => row.entity + ':' + row.id)
    .slice(0, 200);
}
export function auditReference(reference) {
  return reference && ADMIN_EVIDENCE.has(reference.entity)
    ? { entity: reference.entity, id: reference.id }
    : { entity: '', id: '' };
}
export function minimalToolTrace(trace = []) {
  return trace
    .filter((row) => ['tool.result', 'tool.denied'].includes(row.type) && row.toolId)
    .map((row) => ({
      tool_id: row.toolId,
      domain: row.domain,
      status: row.status,
      duration_ms: Math.max(0, Number(row.durationMs || 0)),
      evidence_count: Number(row.evidenceCount || 0),
    }))
    .slice(0, 32);
}
