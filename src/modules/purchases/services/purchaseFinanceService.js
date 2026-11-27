import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};

export async function loadPurchaseFinanceDashboard(unitId = '') {
  const sync = await ethraRuntime.functions.invoke('financialCoreGateway', {
    action: 'sync_titles',
    unitId,
  });
  const syncData = unwrap(sync);
  if (syncData?.error) throw new Error(syncData.error);

  const response = await ethraRuntime.functions.invoke('purchaseFinanceGateway', {
    action: 'dashboard',
    unitId,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function payPurchaseProcess({
  processId,
  competence,
  invoiceNumber,
  paymentDate,
  proofFileUri = '',
  proofFileName = '',
  notes = '',
}) {
  const response = await ethraRuntime.functions.invoke('purchaseFinanceGateway', {
    action: 'pay',
    processId,
    competence,
    invoiceNumber,
    paymentDate,
    proofFileUri,
    proofFileName,
    notes,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}
