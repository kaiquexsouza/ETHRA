import { CORTEX_RELATIONS } from './knowledge.ts';
export type CortexDomain =
  | 'purchasing'
  | 'contracts'
  | 'suppliers'
  | 'inventory'
  | 'finance'
  | 'governance'
  | 'clinical'
  | 'regulation'
  | 'billing'
  | 'privacy'
  | 'integrations';
export interface CortexGraphRegion {
  id: string;
  domain: CortexDomain;
  entities: readonly string[];
}
export const CORTEX_DOMAIN_GRAPH = Object.freeze({
  version: 'ethra-domain-graph-v1',
  regions: [
    {
      id: 'process.workflow',
      domain: 'purchasing',
      entities: ['Process', 'ProcessMovement', 'ProcessDocument'],
    },
    {
      id: 'purchase.quotation',
      domain: 'purchasing',
      entities: ['Quotation', 'QuotationMap', 'PurchaseItem'],
    },
    {
      id: 'purchase.receipt',
      domain: 'purchasing',
      entities: ['InventoryPurchaseReceipt', 'InventoryPurchaseReceiptLine'],
    },
    {
      id: 'supplier.regularity',
      domain: 'suppliers',
      entities: ['Supplier', 'SupplierDocument', 'SupplierComplianceCertificate'],
    },
    {
      id: 'contract.lifecycle',
      domain: 'contracts',
      entities: ['Contract', 'ContractAddendum', 'ContractDocument'],
    },
    {
      id: 'contract.production',
      domain: 'contracts',
      entities: ['ContractPayment', 'ContractProductionReconciliation'],
    },
    {
      id: 'supply.availability',
      domain: 'inventory',
      entities: ['InventoryProduct', 'InventoryLocation', 'InventoryBalance', 'InventoryBatch'],
    },
    {
      id: 'supply.consumption',
      domain: 'inventory',
      entities: ['InventoryMovement', 'InventoryRequest', 'InventoryRequestItem'],
    },
    {
      id: 'asset.maintenance',
      domain: 'inventory',
      entities: ['HospitalAsset', 'MaintenanceWorkOrder', 'MaintenancePlan'],
    },
    {
      id: 'finance.origin',
      domain: 'finance',
      entities: [
        'FinancialTitle',
        'FinancialSettlement',
        'FundingSource',
        'ContractFundingAllocation',
      ],
    },
    {
      id: 'governance.execution',
      domain: 'governance',
      entities: [
        'Partnership',
        'WorkPlan',
        'WorkPlanGoal',
        'GovernanceAllocation',
        'AccountabilityCycle',
      ],
    },
    {
      id: 'governance.compliance',
      domain: 'governance',
      entities: ['InstitutionalDocument', 'ComplianceEvidence', 'PublicationQueue'],
    },
    {
      id: 'clinical.episode',
      domain: 'clinical',
      entities: ['Patient', 'ClinicalVisit', 'ClinicalRecord'],
    },
    {
      id: 'care.operations',
      domain: 'clinical',
      entities: ['CareAppointment', 'QueueTicket', 'BedResource', 'BedOccupancy', 'SurgicalCase'],
    },
    {
      id: 'regulation.flow',
      domain: 'regulation',
      entities: ['RegulationRequest', 'RegulationEvent'],
    },
    {
      id: 'billing.production',
      domain: 'billing',
      entities: [
        'BillingEvent',
        'BillingBatch',
        'HealthProfessional',
        'ProfessionalEngagement',
        'CareAuthorization',
      ],
    },
    {
      id: 'privacy.access',
      domain: 'privacy',
      entities: [
        'ClinicalAccessGrant',
        'ClinicalAccessLog',
        'UserUnit',
        'AccessProfile',
        'ProcessingActivity',
        'SecurityIncident',
        'DataProtectionCase',
      ],
    },
    { id: 'integration.jobs', domain: 'integrations', entities: ['IntegrationJob'] },
  ] as CortexGraphRegion[],
  relations: CORTEX_RELATIONS,
});
export function activatedRegions(entities: string[]) {
  const actual = new Set(entities);
  return CORTEX_DOMAIN_GRAPH.regions
    .filter((region) => region.entities.some((entity) => actual.has(entity)))
    .map((region) => ({ id: region.id, domain: region.domain }));
}
// Only joins rows already authorized by the domain gateways. Never resolves an ID by name.
export function graphSnapshot(sources: any[] = [], edges: any[] = []) {
  return {
    version: CORTEX_DOMAIN_GRAPH.version,
    edges,
    regions: activatedRegions(sources.map((row) => row.entity)),
    nodes: sources
      .filter((row) => row.origin === 'ethra_live' && row.entity !== 'DatasetMetadata')
      .map((row) => ({ key: row.key, entity: row.entity, id: row.id, unitId: row.unitId }))
      .slice(0, 200),
  };
}
