import { has } from './policy.ts';
const supply = ['InventoryProduct', 'InventoryBalance', 'InventoryBatch', 'InventoryMovement'];
const procurement = [
  'Process',
  'PurchaseItem',
  'ProcessMovement',
  'InventoryPurchaseReceipt',
  'InventoryPurchaseReceiptLine',
];
const own = ['ClinicalVisit'];
const map = {
  'process.stalled': ['Process'],
  'process.backlog': ['Process', 'Department'],
  'purchasing.awaiting_receipt': ['Process', 'FinancialTitle'],
  'governance.partnership': ['Partnership', 'GovernanceAllocation'],
  'deadlines.week': ['FinancialTitle', 'AccountabilityCycle', 'InstitutionalDocument'],
  'inventory.risk_orders': [...supply, ...procurement],
  'catalog.help': [],
  'process.inspect': ['Process', 'ProcessMovement', 'Contract', 'FinancialTitle'],
  'contracts.inspect': ['Contract', 'Process', 'FinancialTitle', 'Supplier'],
  'finance.inspect': ['FinancialTitle', 'Process', 'Contract'],
  'contracts.expirations': ['Contract'],
  'contracts.query': ['Contract'],
  'contracts.low_balance': ['Contract', 'ContractPayment'],
  'system.support_metrics': ['CortexQueryAudit'],
  'finance.pending': ['FinancialTitle'],
  'billing.issues': ['BillingEvent'],
  'clinical.my_work': own,
  'care.agenda': ['CareAppointment'],
  'care.beds': ['BedResource'],
  'care.surgery': ['SurgicalCase'],
  'care.regulation': ['RegulationRequest'],
  'care.guides': ['CareAuthorization'],
  'care.queues': ['QueueTicket'],
  'assets.lookup': ['HospitalAsset'],
  'maintenance.pending': ['MaintenanceWorkOrder'],
  'suppliers.compliance': ['SupplierComplianceCertificate'],
  'governance.pending': ['AccountabilityCycle'],
  'privacy.overview': ['ProcessingActivity'],
  'integrations.health': ['IntegrationJob'],
  'inventory.stock': supply,
  'inventory.consumption': supply,
  'inventory.alerts': supply,
  'inventory.replenishment': [...supply, ...procurement],
  'purchasing.recurrence': ['InventoryProduct', ...procurement],
  'purchasing.recurring_scan': ['InventoryProduct', ...procurement],
};
export function dependenciesFor(tool, context) {
  if (tool === 'records.search') return ['Process', 'Contract', 'HospitalAsset', 'Supplier'];
  if (tool === 'hospital.overview') {
    const entities = [
      'Process',
      'Contract',
      'FinancialTitle',
      'InventoryProduct',
      'InventoryBalance',
      'BillingEvent',
      'HospitalAsset',
      'MaintenanceWorkOrder',
      'AccountabilityCycle',
      'SupplierComplianceCertificate',
      'ProcessingActivity',
      'IntegrationJob',
    ];
    // Overview intentionally excludes patient-level data.
    return entities;
  }
  const entities = map[tool] || [];
  return entities.filter(
    (entity) =>
      ![
        'PurchaseItem',
        'ProcessMovement',
        'InventoryPurchaseReceipt',
        'InventoryPurchaseReceiptLine',
      ].includes(entity) ||
      (entity === 'ProcessMovement'
        ? has(context, 'process.route')
        : has(context, 'purchase.read')),
  );
}
