import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};

const financeStatus = (error) =>
  Number(error?.response?.status || error?.status || error?.response?.data?.status || 0);

const financeError = (error, fallback) => {
  const status = financeStatus(error);
  if (status === 429)
    return new Error(
      'O Financeiro atingiu um limite momentâneo de requisições. A tela tentou novamente automaticamente; aguarde alguns segundos se o provedor ainda estiver limitado.',
    );
  return new Error(
    error?.response?.data?.error || error?.data?.error || error?.message || fallback,
  );
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function invokeFinanceRead(payload, fallback, attempts = 3) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await ethraRuntime.functions.invoke('financialCoreGateway', payload);
      const data = unwrap(response);
      if (data?.error) throw new Error(data.error);
      return data;
    } catch (error) {
      lastError = error;
      if (financeStatus(error) !== 429 || attempt === attempts - 1) break;
      await sleep(650 * (attempt + 1));
    }
  }
  throw financeError(lastError, fallback);
}

export async function loadFinancialCore({
  unitId = '',
  titleType = '',
  status = '',
  origin = '',
  query = '',
  page = 1,
  pageSize = 50,
} = {}) {
  return invokeFinanceRead(
    {
      action: 'dashboard',
      unitId,
      titleType,
      status,
      origin,
      query,
      page,
      pageSize,
      sync: false,
    },
    'Não foi possível carregar o núcleo financeiro.',
  );
}

export async function loadFinancialReferenceData(unitId = '') {
  return invokeFinanceRead(
    {
      action: 'reference_data',
      unitId,
      sync: false,
    },
    'Não foi possível carregar contas, fontes e contratos financeiros.',
  );
}

export async function syncFinancialTitles(unitId = '') {
  try {
    const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
      action: 'sync_titles',
      unitId,
    });
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw financeError(error, 'Não foi possível sincronizar os títulos financeiros.');
  }
}

export async function createFinancialAccount(account) {
  const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
    action: 'create_account',
    account,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function updateFinancialTitleFunding({
  titleId,
  fundingSourceId = '',
  amendmentId = '',
  confirmed = false,
  note = '',
}) {
  const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
    action: 'update_title_funding',
    titleId,
    fundingSourceId,
    amendmentId,
    confirmed,
    note,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function settleFinancialTitle(payload) {
  const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
    action: 'settle',
    ...payload,
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function loadContractFundingHistory({ contractId, unitId = '' }) {
  try {
    const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
      action: 'contract_funding_history',
      contractId,
      unitId,
    });
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Não foi possível carregar o histórico de fontes do contrato.',
    );
  }
}

export async function setContractFundingAllocation({
  contractId,
  unitId = '',
  commandId,
  fundingSourceId,
  amendmentId = '',
  financialAccountId = '',
  effectiveFrom,
  reason,
  confirmed = false,
  note = '',
}) {
  try {
    const response = await ethraRuntime.functions.invoke('financialCoreGateway', {
      action: 'set_contract_funding',
      contractId,
      unitId,
      commandId,
      fundingSourceId,
      amendmentId,
      financialAccountId,
      effectiveFrom,
      reason,
      confirmed,
      note,
    });
    const data = unwrap(response);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Não foi possível alterar a fonte de pagamento do contrato.',
    );
  }
}
