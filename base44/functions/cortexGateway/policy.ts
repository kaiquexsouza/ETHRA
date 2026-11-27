import { canReadClinicalNarrative } from './generatedKnowledge.ts';
export class CortexError extends Error {
  constructor(message, status = 400, code = 'invalid_request') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const SAFE_UNAVAILABLE =
  'Não localizei esse registro no recorte autorizado. Confira o identificador e a unidade ativa.';

export const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const hasEthra = (permissions, code) =>
  Array.isArray(permissions) && (permissions.includes('*') || permissions.includes(code));

const anyEthra = (permissions, codes) => codes.some((code) => hasEthra(permissions, code));

export function mapEthraPermissions(
  permissions = [],
  { clinicalGrant = null, admin = false } = {},
) {
  const mapped = new Set(['catalog.read']);
  if (admin) mapped.add('support.metrics');
  if (admin || hasEthra(permissions, 'screen.expirations')) mapped.add('expirations.read');
  if (admin || anyEthra(permissions, ['screen.reports', 'report.export']))
    mapped.add('report.export');
  if (
    admin ||
    anyEthra(permissions, [
      'screen.protocols',
      'screen.purchases',
      'screen.contracts',
      'screen.finance',
      'screen.inventory',
      'process.view',
    ])
  )
    mapped.add('process.route');
  if (admin || anyEthra(permissions, ['screen.purchases', 'purchase.manage']))
    mapped.add('purchase.read');
  if (
    admin ||
    (hasEthra(permissions, 'screen.inventory') &&
      anyEthra(permissions, [
        'inventory.view',
        'inventory.manage',
        'inventory.approve',
        'inventory.count',
      ]))
  )
    mapped.add('inventory.read');
  if (admin || anyEthra(permissions, ['screen.contracts', 'contract.manage']))
    mapped.add('contracts.read');
  if (admin || hasEthra(permissions, 'finance.manage')) mapped.add('finance.read');
  if (admin || anyEthra(permissions, ['screen.billing', 'billing.manage']))
    mapped.add('billing.read');
  if (
    admin ||
    anyEthra(permissions, [
      'screen.suppliers',
      'supplier.view',
      'supplier.manage',
      'screen.purchases',
      'screen.contracts',
    ])
  )
    mapped.add('supplier.read');
  if (admin || anyEthra(permissions, ['screen.governance', 'accountability.manage']))
    mapped.add('governance.read');
  if (admin || anyEthra(permissions, ['screen.lgpd'])) mapped.add('privacy.read');
  if (admin || anyEthra(permissions, ['screen.assets', 'assets.manage'])) mapped.add('assets.read');
  if (admin || anyEthra(permissions, ['screen.maintenance', 'maintenance.manage']))
    mapped.add('maintenance.read');
  if (admin || anyEthra(permissions, ['screen.integrations'])) mapped.add('integrations.read');
  for (const [permission, codes] of [
    ['care.presence', ['screen.attendance', 'screen.beds']],
    ['care.agenda', ['screen.scheduling', 'screen.attendance']],
    ['care.beds', ['screen.beds']],
    ['care.surgery', ['screen.surgery']],
    ['care.regulation', ['screen.regulation']],
    ['care.guides', ['screen.guides']],
    ['care.queues', ['screen.queues']],
  ])
    if (admin || anyEthra(permissions, codes)) mapped.add(permission);

  // Patient-level Cortex access deliberately requires a real active clinical grant,
  // even for an administrator. Administrative privilege is not clinical need-to-know.
  if (canReadClinicalNarrative(clinicalGrant, permissions)) {
    mapped.add('clinical.own');
    mapped.add('care.own');
  }

  return [...mapped];
}

export const has = (context, permission) => Boolean(context?.permissions?.includes(permission));

export function requirePermission(context, permission) {
  if (!has(context, permission))
    throw new CortexError(
      'Essa consulta ultrapassa seu acesso atual. O Cortex não leu nem incluiu o conteúdo restrito.',
      403,
      'permission_denied',
    );
}
