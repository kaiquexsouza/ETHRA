export interface CortexEvidenceRef {
  entity: string;
  id: string;
  unitId: string;
  asOf: string;
}
export interface CortexContext {
  userId: string;
  organizationId: string;
  unitId: string;
  personaId: string;
  permissions: string[];
  scopeKey: string;
  route?: string;
  record?: { entity: string; id: string };
  filters?: Record<string, string>;
}
export const CORTEX_RELATIONS = Object.freeze([
  ['ClinicalVisit', 'patient_id', 'Patient'],
  ['ClinicalVisit', 'appointment_id', 'CareAppointment'],
  ['ClinicalRecord', 'visit_id', 'ClinicalVisit'],
  ['ClinicalRecord', 'professional_id', 'HealthProfessional'],
  ['ClinicalRecord', 'provider_contract_id', 'Contract'],
  ['ProfessionalEngagement', 'supplier_id', 'Supplier'],
  ['BillingEvent', 'visit_id', 'ClinicalVisit'],
  ['BillingEvent', 'provider_contract_id', 'Contract'],
  ['Contract', 'process_id', 'Process'],
  ['Contract', 'supplier_id', 'Supplier'],
  ['PurchaseItem', 'process_id', 'Process'],
  ['InventoryPurchaseReceipt', 'purchase_process_id', 'Process'],
  ['InventoryPurchaseReceiptLine', 'receipt_id', 'InventoryPurchaseReceipt'],
  ['InventoryPurchaseReceiptLine', 'product_id', 'InventoryProduct'],
  ['FinancialTitle', 'process_id', 'Process'],
  ['FinancialTitle', 'contract_id', 'Contract'],
  ['GovernanceAllocation', 'partnership_id', 'Partnership'],
  ['Process', 'current_department_id', 'Department'],
  ['Process', 'work_plan_id', 'WorkPlan'],
  ['Process', 'goal_id', 'WorkPlanGoal'],
  ['Process', 'funding_source_id', 'FundingSource'],
  ['ProcessMovement', 'process_id', 'Process'],
  ['ProcessDocument', 'process_id', 'Process'],
  ['Quotation', 'process_id', 'Process'],
  ['Quotation', 'supplier_id', 'Supplier'],
  ['QuotationMap', 'selected_quotation_id', 'Quotation'],
  ['QuotationMap', 'selected_supplier_id', 'Supplier'],
  ['ContractAddendum', 'contract_id', 'Contract'],
  ['ContractPayment', 'contract_id', 'Contract'],
  ['ContractPayment', 'financial_title_id', 'FinancialTitle'],
  ['InventoryBalance', 'product_id', 'InventoryProduct'],
  ['InventoryBalance', 'location_id', 'InventoryLocation'],
  ['InventoryBatch', 'product_id', 'InventoryProduct'],
  ['InventoryBatch', 'supplier_id', 'Supplier'],
  ['InventoryMovement', 'product_id', 'InventoryProduct'],
  ['InventoryMovement', 'batch_id', 'InventoryBatch'],
  ['InventoryMovement', 'purchase_process_id', 'Process'],
  ['FinancialTitle', 'funding_source_id', 'FundingSource'],
  ['FinancialTitle', 'partnership_id', 'Partnership'],
  ['FinancialSettlement', 'title_id', 'FinancialTitle'],
  ['WorkPlan', 'partnership_id', 'Partnership'],
  ['WorkPlanGoal', 'work_plan_id', 'WorkPlan'],
  ['AccountabilityCycle', 'work_plan_id', 'WorkPlan'],
  ['AccountabilityCycle', 'partnership_id', 'Partnership'],
  ['MaintenanceWorkOrder', 'asset_id', 'HospitalAsset'],
  ['MaintenanceWorkOrder', 'contract_id', 'Contract'],
  ['HospitalAsset', 'inventory_product_id', 'InventoryProduct'],
  ['ClinicalVisit', 'regulation_request_id', 'RegulationRequest'],
  ['ClinicalVisit', 'queue_ticket_id', 'QueueTicket'],
  ['ClinicalVisit', 'bed_occupancy_id', 'BedOccupancy'],
  ['ClinicalRecord', 'professional_engagement_id', 'ProfessionalEngagement'],
  ['ProfessionalEngagement', 'contract_id', 'Contract'],
  ['BillingEvent', 'clinical_record_id', 'ClinicalRecord'],
  ['BillingEvent', 'batch_id', 'BillingBatch'],
  ['ClinicalAccessGrant', 'unit_id', 'Unit'],
  ['ClinicalAccessLog', 'visit_id', 'ClinicalVisit'],
  ['UserUnit', 'unit_id', 'Unit'],
]);
export function authorizedLinks(rows, targets, field) {
  const ids = new Set(targets.map((row) => row.id));
  return rows
    .filter((row) => typeof row[field] === 'string' && ids.has(row[field]))
    .map((row) => ({ from: row.id, field, to: row[field] }));
}
