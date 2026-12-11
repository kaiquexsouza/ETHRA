import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

export async function loadInventoryWorkspace({ unitId = '', previewPermissions = undefined } = {}) {
  try {
    const response = await ethraRuntime.functions.invoke('inventoryWorkspaceGateway', {
      action: 'workspace',
      unitId,
      ...(previewPermissions ? { previewPermissions } : {}),
    });
    const data = response?.data ?? response;
    if (data?.error) throw new Error(data.error);
    if (!data?.complete || data.unit_id !== unitId)
      throw new Error('Contexto do Almoxarifado divergente. Selecione a unidade novamente.');
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error || error?.message || 'Não foi possível carregar o Almoxarifado.',
    );
  }
}

export async function loadPurchaseReceiptWorkspace({ unitId, organizationId }) {
  if (!unitId || !organizationId)
    return { processes: [], maps: [], suppliers: [], groups: [], subgroups: [] };
  const [processes, maps, suppliers, groups, subgroups, receipts] = await Promise.all([
    ethraData.Process.filter({ unit_id: unitId, process_type: 'purchase' }),
    ethraData.QuotationMap.filter({
      unit_id: unitId,
      process_type: 'purchase',
      status: 'approved',
    }),
    ethraData.Supplier.filter({ status: 'active' }),
    ethraData.InventoryProductGroup.filter({
      organization_id: organizationId,
      status: 'active',
    }),
    ethraData.InventoryProductSubgroup.filter({
      organization_id: organizationId,
      status: 'active',
    }),
    ethraData.InventoryPurchaseReceipt.filter({
      organization_id: organizationId,
      unit_id: unitId,
    }),
  ]);
  return {
    processes: [...processes].sort((a, b) => Date.parse(b.opened_at) - Date.parse(a.opened_at)),
    maps,
    suppliers,
    groups,
    subgroups,
    receipts,
  };
}
