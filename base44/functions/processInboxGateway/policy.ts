// Canonical, provider-neutral routing projection. Does not move or approve a Process.
// Stage ownership belongs here; labels/stage ordering remain in processConfig.js.
export const SECTORS = [
  {
    key: 'origin',
    label: 'Meu setor / Protocolos',
    path: '/protocolos',
    permission: 'screen.protocols',
    operators: ['process.view', 'process.approve.origin', 'process.create'],
  },
  {
    key: 'purchases',
    label: 'Compras',
    path: '/compras',
    permission: 'screen.purchases',
    operators: ['purchase.manage', 'purchase.approve', 'process.view'],
  },
  {
    key: 'contracts',
    label: 'Contratos',
    path: '/contratos/vigentes',
    permission: 'screen.contracts',
    operators: ['contract.manage', 'contract.approve', 'process.view'],
  },
  {
    key: 'inventory',
    label: 'Almoxarifado',
    path: '/almoxarifado',
    permission: 'screen.inventory',
    operators: ['inventory.manage', 'inventory.approve', 'inventory.view'],
  },
  {
    key: 'finance',
    label: 'Financeiro',
    path: '/financeiro',
    permission: 'screen.finance',
    operators: ['finance.manage', 'process.view'],
  },
  {
    key: 'legal',
    label: 'Jurídico',
    path: '/protocolos',
    permission: 'screen.protocols',
    operators: ['legal.opinion.create'],
  },
];

export const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);
export const visibleSectors = (permissions: string[]) =>
  SECTORS.filter(
    (sector) =>
      has(permissions, sector.permission) &&
      sector.operators.some((code) => has(permissions, code)),
  );
export const isTerminal = (process: any) =>
  ['completed', 'cancelled', 'rejected'].includes(process.status) ||
  ['paid', 'closed'].includes(process.current_stage);

export function ownerOf(process: any): string {
  if (isTerminal(process)) return '';
  if (
    process.status === 'returned' ||
    ['request', 'coordinator_approval', 'awaiting_attestation'].includes(process.current_stage)
  )
    return 'origin';
  if (process.process_type === 'purchase') {
    if (
      [
        'department_analysis',
        'pricing',
        'quotations',
        'supplier_documents',
        'purchase_completed',
      ].includes(process.current_stage)
    )
      return 'purchases';
    if (['finance_processing', 'finance_payment'].includes(process.current_stage)) return 'finance';
    if (['awaiting_delivery', 'receiving'].includes(process.current_stage)) return 'inventory';
  }
  if (process.process_type === 'contracting') {
    if (process.current_stage === 'legal_review') return 'legal';
    if (
      [
        'department_analysis',
        'market_research',
        'contract_documents',
        'draft',
        'legal_adjustment',
        'formalization',
        'signatures',
        'active_contract',
        'contract_monitoring',
        'renewal',
      ].includes(process.current_stage)
    )
      return 'contracts';
  }
  return '';
}

export function relatedTo(process: any, user: any) {
  return (
    [
      process.requester_user_id,
      process.coordinator_user_id,
      process.current_responsible_user_id,
      ...(process.participant_user_ids || []),
    ].includes(user.id) ||
    Boolean(
      user.department_id &&
        [
          process.requester_department_id,
          process.target_department_id,
          process.current_department_id,
          ...(process.participant_department_ids || []),
        ].includes(user.department_id),
    )
  );
}

export function canSee(process: any, user: any, permissions: string[]) {
  if (has(permissions, '*') || has(permissions, 'audit.view')) return true;
  const sectors = visibleSectors(permissions).map((sector) => sector.key);
  if (relatedTo(process, user) && sectors.length) return true;
  // Receiving roles see the process they need to operate, not all purchases across all stages.
  if (sectors.includes(ownerOf(process)) && ownerOf(process) !== 'origin') return true;
  // Purchasing/contracting may follow their own released requests after handoff.
  const released =
    process.coordinator_approval_status === 'approved' &&
    !['request', 'coordinator_approval'].includes(process.current_stage);
  return (
    released &&
    ((process.process_type === 'purchase' && sectors.includes('purchases')) ||
      (process.process_type === 'contracting' && sectors.includes('contracts')))
  );
}

export const TERMINAL_STATUSES = ['completed', 'cancelled', 'rejected'];
export const TERMINAL_STAGES = ['paid', 'closed'];
const OWNER_STAGES: Record<string, Record<string, string[]>> = {
  purchase: {
    purchases: [
      'department_analysis',
      'pricing',
      'quotations',
      'supplier_documents',
      'purchase_completed',
    ],
    finance: ['finance_processing', 'finance_payment'],
    inventory: ['awaiting_delivery', 'receiving'],
  },
  contracting: {
    legal: ['legal_review'],
    contracts: [
      'department_analysis',
      'market_research',
      'contract_documents',
      'draft',
      'legal_adjustment',
      'formalization',
      'signatures',
      'active_contract',
      'contract_monitoring',
      'renewal',
    ],
  },
};

/**
 * The same rule as canSee(), expressed as a data query so the database narrows the
 * rows instead of loading every process of the unit. Returns null when the profile
 * sees every process. canSee() is still applied to each returned row.
 */
export function visibilityQuery(user: any, permissions: string[]) {
  if (has(permissions, '*') || has(permissions, 'audit.view')) return null;
  const sectors = visibleSectors(permissions).map((sector) => sector.key);
  if (!sectors.length) return { id: '__ethra_no_visible_process__' };
  const branches: any[] = [
    { requester_user_id: user.id },
    { coordinator_user_id: user.id },
    { current_responsible_user_id: user.id },
    { participant_user_ids: user.id },
  ];
  if (user.department_id)
    branches.push(
      { requester_department_id: user.department_id },
      { target_department_id: user.department_id },
      { current_department_id: user.department_id },
      { participant_department_ids: user.department_id },
    );
  for (const [processType, owners] of Object.entries(OWNER_STAGES))
    for (const [sector, stages] of Object.entries(owners))
      if (sectors.includes(sector))
        branches.push({
          process_type: processType,
          current_stage: { $in: stages },
          status: { $nin: ['returned', ...TERMINAL_STATUSES] },
        });
  for (const [processType, sector] of [
    ['purchase', 'purchases'],
    ['contracting', 'contracts'],
  ])
    if (sectors.includes(sector))
      branches.push({
        process_type: processType,
        coordinator_approval_status: 'approved',
        current_stage: { $nin: ['request', 'coordinator_approval'] },
      });
  return { $or: branches };
}

export const activeQuery = {
  status: { $nin: TERMINAL_STATUSES },
  current_stage: { $nin: TERMINAL_STAGES },
};
export const terminalQuery = {
  $or: [{ status: { $in: TERMINAL_STATUSES } }, { current_stage: { $in: TERMINAL_STAGES } }],
};

export function isRecipient(process: any, user: any, permissions: string[]) {
  const owner = ownerOf(process);
  if (!owner || !visibleSectors(permissions).some((sector) => sector.key === owner)) return false;
  if (owner !== 'origin' || has(permissions, '*')) return true;
  if (process.current_stage === 'coordinator_approval' && process.status !== 'returned') {
    return (
      has(permissions, 'process.approve.origin') &&
      [process.coordinator_user_id, process.current_responsible_user_id].includes(user.id)
    );
  }
  return (
    process.requester_user_id === user.id ||
    process.current_responsible_user_id === user.id ||
    Boolean(user.department_id && process.requester_department_id === user.department_id)
  );
}

const routingIdentity = (process: any) =>
  `${ownerOf(process)}:${process.current_department_id || ''}`;

export function arrivalFor(process: any, movements: any[] = []) {
  const owner = ownerOf(process);
  const ordered = [...movements].sort(
    (a, b) =>
      String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')) ||
      String(b.id).localeCompare(String(a.id)),
  );
  // Read only signed routing evidence. Comments/documents in the same sector are not new arrivals.
  const entry = ordered.find((movement) => {
    if (!movement.signature_id) return false;
    const before = {
      ...process,
      current_stage: movement.from_stage,
      current_department_id: movement.from_department_id,
      status: movement.snapshot?.status_before || 'in_progress',
    };
    const after = {
      ...process,
      current_stage: movement.to_stage,
      current_department_id: movement.to_department_id,
      status: movement.snapshot?.status_after || 'in_progress',
    };
    return (
      ownerOf(after) === owner &&
      (movement.movement_type === 'created' ||
        routingIdentity(before) !== routingIdentity(after) ||
        ['returned', 'coordinator_returned', 'corrected', 'coordinator_approved'].includes(
          movement.movement_type,
        ))
    );
  });
  return {
    delivery_key: `${process.id}:${owner}:${entry?.id || process.opened_at || process.id}`,
    arrived_at: entry?.occurred_at || process.opened_at || process.last_movement_at,
    from_department_id: entry?.from_department_id || process.requester_department_id || '',
  };
}

export function processHref(process: any, permissions: string[]) {
  if (has(permissions, 'screen.protocols')) return `/protocolos/${process.id}`;
  const sector =
    visibleSectors(permissions).find((item) => item.key === ownerOf(process)) ||
    visibleSectors(permissions).find((item) =>
      ['purchases', 'contracts', 'finance', 'inventory'].includes(item.key),
    );
  const prefix = {
    purchases: '/compras',
    contracts: '/contratos',
    finance: '/financeiro',
    inventory: '/almoxarifado',
  }[sector?.key || ''];
  return prefix ? `${prefix}/processos/${process.id}` : '';
}
