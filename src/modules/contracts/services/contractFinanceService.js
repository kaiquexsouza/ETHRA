import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
export async function loadContractFinanceDashboard({
  organizationId = '',
  unitId = '',
  competence = '',
} = {}) {
  if (unitId && competence) {
    const prepared = await ethraRuntime.functions.invoke('contractFinanceGateway', {
      action: 'ensure_fixed_obligations',
      unitId,
      competence,
    });
    const preparedData = unwrap(prepared);
    if (preparedData?.error) throw new Error(preparedData.error);
  }
  const response = await ethraRuntime.functions.invoke('contractFinanceGateway', {
    action: 'finance_dashboard',
    organizationId,
    unitId,
    competence,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function payContractObligation({
  paymentId,
  invoiceNumber,
  paidValue,
  paymentDate,
  invoiceFileUri = '',
  invoiceFileName = '',
  proofFileUri = '',
  proofFileName = '',
  notes = '',
}) {
  const response = await ethraRuntime.functions.invoke('contractFinanceGateway', {
    action: 'pay_obligation',
    paymentId,
    invoiceNumber,
    paidValue: Number(paidValue || 0),
    paymentDate,
    invoiceFileUri,
    invoiceFileName,
    proofFileUri,
    proofFileName,
    notes,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}
