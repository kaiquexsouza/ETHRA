import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};

export async function loadSupplyPlanning(unitId) {
  if (!unitId) throw new Error('Selecione uma unidade para analisar o abastecimento.');
  const response = await ethraRuntime.functions.invoke('inventoryPlanningGateway', {
    action: 'planning',
    unitId,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}
