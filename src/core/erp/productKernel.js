export const ETHRA_PRODUCT = Object.freeze({
  name: 'ETHRA Hospital OS',
  packageName: 'ethra-hospital-os',
  runtimeContractVersion: 1,
});

export const ETHRA_DOMAIN_NAMES = [
  'administration',
  'processes',
  'purchases',
  'suppliers',
  'contracts',
  'inventory',
  'governance',
  'finance',
  'privacy',
  'integrations',
  'clinical',
  'regulation',
  'billing',
  'queues',
  'cortex',
];

export const ETHRA_CANONICAL_EVENT_TYPES = Object.freeze([
  'process.created',
  'purchase.received',
  'contract.formalized',
  'contract.funding.changed',
  'patient.encounter.started',
  'clinical.order.placed',
  'clinical.procedure.performed',
  'medication.dispensed',
  'medication.administered',
  'material.consumed',
  'clinical.visit.closed',
  'billing.production.generated',
  'finance.title.settled',
]);
