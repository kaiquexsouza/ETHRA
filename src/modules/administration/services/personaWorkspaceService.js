import {
  loadDashboardWorkspace,
  loadReportingWorkspace,
} from '@/modules/governance/services/oversightService';
import { loadFinancialCore } from '@/modules/finance/services/financialCoreService';
import { loadPurchaseReceiptWorkspace } from '@/modules/inventory/services/inventoryQueryService';
import { getClinicalHome } from '@/modules/clinical/services/clinicalService';
import { loadBillingWorkspace } from '@/modules/billing/services/billingService';

const inUnit = (row, unitId) => !unitId || !row?.unit_id || row.unit_id === unitId;

export async function loadPersonaWorkspace({
  personaCode,
  unitId = '',
  previewPermissions = undefined,
}) {
  if (personaCode === 'contracts_analyst' || personaCode === 'purchases_analyst') {
    const workspace = await loadDashboardWorkspace();
    const processes = workspace.processes.filter(
      (row) =>
        row.process_type === (personaCode === 'contracts_analyst' ? 'contracting' : 'purchase') &&
        inUnit(row, unitId) &&
        !['completed', 'cancelled', 'rejected'].includes(row.status),
    );
    const contracts = workspace.contracts.filter((row) => inUnit(row, unitId));
    return { kind: 'processes', processes, contracts };
  }

  if (personaCode === 'finance_analyst') {
    const data = await loadFinancialCore({ unitId, pageSize: 8 });
    return { kind: 'finance', ...data };
  }

  if (personaCode === 'warehouse_assistant') {
    const base = await loadDashboardWorkspace();
    const unit = base.units.find((row) => row.id === unitId) || null;
    if (!unit) return { kind: 'warehouse', processes: [], receipts: [], requests: [] };
    const data = await loadPurchaseReceiptWorkspace({
      unitId: unit.id,
      organizationId: unit.organization_id,
    });
    return {
      kind: 'warehouse',
      processes: data.processes.filter(
        (row) =>
          !['completed', 'cancelled', 'rejected'].includes(row.status) &&
          ['awaiting_delivery', 'receiving', 'awaiting_attestation', 'finance_payment'].includes(
            row.current_stage,
          ),
      ),
      receipts: data.receipts || [],
    };
  }

  if (personaCode === 'accountability_analyst') {
    const data = await loadReportingWorkspace({ unitId, previewPermissions });
    return {
      kind: 'accountability',
      partnerships: data.partnerships || [],
      funding: (data.funding || []).filter((row) => inUnit(row, unitId)),
      allocations: (data.allocations || []).filter((row) => inUnit(row, unitId)),
      contracts: (data.contracts || []).filter((row) => inUnit(row, unitId)),
      processes: (data.processes || []).filter((row) => inUnit(row, unitId)),
    };
  }

  if (personaCode === 'physician') {
    if (!unitId)
      return {
        kind: 'clinical',
        summary: {},
        worklists: {},
        message: 'Selecione uma unidade para carregar o trabalho clínico.',
      };
    const data = await getClinicalHome({ unitId });
    return { kind: 'clinical', ...data };
  }

  if (personaCode === 'billing_analyst') {
    if (!unitId) throw new Error('Aguarde o carregamento da unidade no topo.');
    return { kind: 'billing', ...(await loadBillingWorkspace({ unitId })) };
  }

  return { kind: 'empty' };
}
