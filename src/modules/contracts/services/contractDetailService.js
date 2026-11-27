import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

export async function loadContractDetail(contractId) {
  // Load the primary record directly by id. Detail pages must not depend on a
  // compound filter adapter: the contract already came from an authorized list.
  let contract = null;
  try {
    contract = await ethraData.Contract.get(contractId);
  } catch (error) {
    if (!/not found|404|não localizado/i.test(String(error?.message || error))) throw error;
  }
  if (!contract) {
    return {
      contract: null,
      documents: [],
      addenda: [],
      payments: [],
      reconciliations: [],
      monthlyLimits: [],
      serviceRates: [],
      fundingAllocations: [],
      process: null,
      user: null,
      unit: null,
      warnings: ['Contrato não localizado ou sem permissão de leitura.'],
    };
  }

  const results = await Promise.allSettled([
    ethraData.ContractDocument.filter({ contract_id: contractId }),
    ethraData.ContractAddendum.filter({ contract_id: contractId }),
    ethraData.ContractPayment.filter({ contract_id: contractId }),
    ethraData.ContractProductionReconciliation.filter({ contract_id: contractId }),
    ethraData.ContractMonthlyLimit.filter({
      contract_id: contractId,
      status: 'active',
    }),
    ethraData.ContractServiceRate.filter({ contract_id: contractId, status: 'active' }),
    ethraData.ContractFundingAllocation.filter({ contract_id: contractId }),
    ethraData.FundingSource.filter({ organization_id: contract.organization_id }),
    ethraData.ParliamentaryAmendment.filter({
      organization_id: contract.organization_id,
    }),
    ethraData.FinancialAccount.filter({ organization_id: contract.organization_id }),
    contract.process_id
      ? ethraData.Process.filter({ id: contract.process_id })
      : Promise.resolve([]),
    ethraRuntime.auth.me(),
    ethraData.Unit.filter({ id: contract.unit_id }),
  ]);
  const value = (index, fallback) =>
    results[index]?.status === 'fulfilled' ? results[index].value : fallback;
  const documents = value(0, []);
  const addenda = value(1, []);
  const payments = value(2, []);
  const reconciliations = value(3, []);
  const monthlyLimits = value(4, []);
  const serviceRates = value(5, []);
  const rawFundingAllocations = value(6, []);
  const fundingSources = value(7, []);
  const amendments = value(8, []);
  const accounts = value(9, []);
  const processes = value(10, []);
  const user = value(11, null);
  const units = value(12, []);
  const fundingMap = new Map(fundingSources.map((row) => [row.id, row]));
  const amendmentMap = new Map(amendments.map((row) => [row.id, row]));
  const accountMap = new Map(accounts.map((row) => [row.id, row]));
  const today = new Date().toISOString().slice(0, 10);
  const fundingAllocations = [...rawFundingAllocations]
    .filter((row) => row.status !== 'cancelled')
    .sort((a, b) => String(b.effective_from || '').localeCompare(String(a.effective_from || '')))
    .map((row) => ({
      ...row,
      funding_source: fundingMap.get(row.funding_source_id) || null,
      amendment: amendmentMap.get(row.parliamentary_amendment_id) || null,
      financial_account: accountMap.get(row.financial_account_id) || null,
      is_current:
        row.status === 'active' &&
        row.effective_from <= today &&
        (!row.effective_to || row.effective_to >= today),
    }));
  const warnings = results
    .map((result, index) =>
      result.status === 'rejected'
        ? [
            'documentos',
            'aditivos',
            'pagamentos',
            'conciliações de produção',
            'tetos por competência',
            'tabela contratual',
            'histórico de fontes',
            'fontes de recurso',
            'emendas',
            'contas financeiras',
            'protocolo de origem',
            'usuário',
            'unidade',
          ][index]
        : null,
    )
    .filter(Boolean)
    .map(
      (label) => `Não foi possível carregar ${label}; o restante do contrato continua disponível.`,
    );

  return {
    contract,
    documents: [...documents].sort(
      (a, b) => new Date(b.uploaded_at || 0).getTime() - new Date(a.uploaded_at || 0).getTime(),
    ),
    addenda: [...addenda]
      .filter((x) => x.status !== 'cancelled')
      .sort(
        (a, b) =>
          new Date(b.signature_date || 0).getTime() - new Date(a.signature_date || 0).getTime(),
      ),
    payments: [...payments]
      .filter((x) => x.status !== 'cancelled')
      .sort((a, b) => (b.competence || '').localeCompare(a.competence || '')),
    reconciliations: [...reconciliations]
      .filter((x) => x.status !== 'cancelled')
      .sort((a, b) => (b.competence || '').localeCompare(a.competence || '')),
    monthlyLimits: [...monthlyLimits].sort((a, b) =>
      (a.competence || '').localeCompare(b.competence || ''),
    ),
    serviceRates: [...serviceRates].sort((a, b) =>
      String(a.specialty || a.service_name || '').localeCompare(
        String(b.specialty || b.service_name || ''),
        'pt-BR',
      ),
    ),
    fundingAllocations,
    process: processes[0] || null,
    user,
    unit: units[0] || null,
    warnings,
  };
}
