import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import {
  linkContractedSupplier,
  normalizeCnpj,
} from '@/modules/suppliers/services/supplierService';

const numberValue = (value) => Number(String(value ?? '').replace(',', '.')) || 0;

const presentationContracts = (rows = []) =>
  rows.filter((row) => row.contract_number !== 'DEMO-001/2026');

export async function loadContractRegistryWorkspace() {
  const [contracts, payments, reconciliations, addenda, units, suppliers, processes, user] =
    await Promise.all([
      ethraData.Contract.list(),
      ethraData.ContractPayment.list(),
      ethraData.ContractProductionReconciliation.list(),
      ethraData.ContractAddendum.list(),
      ethraData.Unit.filter({ status: 'active' }),
      ethraData.Supplier.filter({ status: 'active' }),
      ethraData.Process.filter({ process_type: 'contracting' }),
      ethraRuntime.auth.me(),
    ]);
  const visibleContracts = presentationContracts(contracts);
  const visibleIds = new Set(visibleContracts.map((contract) => contract.id));
  return {
    contracts: visibleContracts,
    payments: payments.filter((payment) => visibleIds.has(payment.contract_id)),
    reconciliations: reconciliations.filter((row) => visibleIds.has(row.contract_id)),
    addenda: addenda.filter((row) => visibleIds.has(row.contract_id) && row.status !== 'cancelled'),
    units,
    suppliers,
    processes: processes.filter(
      (process) => process.protocol_number !== 'CEMAB-2026-DEMO-CONTRATO-001',
    ),
    user,
  };
}

async function ensureContractSupplier({ organizationId, form, suppliers, user }) {
  let supplierId = form.supplier_id;
  if (!supplierId) {
    if (!String(form.supplier_name || '').trim() || !String(form.supplier_cnpj || '').trim())
      throw new Error('Informe a razão social e o CNPJ da contratada.');
    const existing = suppliers.find(
      (s) => normalizeCnpj(s.cnpj) === normalizeCnpj(form.supplier_cnpj),
    );
    if (existing) supplierId = existing.id;
    else {
      const created = await ethraData.Supplier.create({
        organization_id: organizationId,
        cnpj: normalizeCnpj(form.supplier_cnpj),
        legal_name: String(form.supplier_name).trim(),
        business_scopes: ['contracting'],
        registry_source: 'manual',
        registry_lookup_status: 'pending',
        created_from_process_id: form.process_id,
        created_from_module: 'contracting',
        last_updated_by_id: user.id,
        last_updated_by_name: user.full_name || user.email,
        status: 'active',
      });
      supplierId = created.id;
    }
  }
  const supplier =
    suppliers.find((s) => s.id === supplierId) ||
    (await ethraData.Supplier.filter({ id: supplierId }))[0];
  if (supplier) {
    const scopes = [...new Set([...(supplier.business_scopes || []), 'contracting'])];
    await ethraData.Supplier.update(supplierId, {
      business_scopes: scopes,
      last_updated_by_id: user.id,
      last_updated_by_name: user.full_name || user.email,
      status: 'active',
    });
  }
  return supplierId;
}

export async function createContractRegistryRecord({ form, units, suppliers, processes, user }) {
  if (!form.process_id)
    throw new Error(
      'Novos contratos devem nascer de um Protocolo de Contratação. Abra a contratação pelo módulo de Protocolos.',
    );
  const sourceProcess = processes.find((p) => p.id === form.process_id) || null;
  if (!sourceProcess || sourceProcess.process_type !== 'contracting')
    throw new Error('O protocolo vinculado não é uma contratação válida.');
  if (!['signatures', 'contract_monitoring'].includes(sourceProcess.current_stage))
    throw new Error('O protocolo ainda não chegou à etapa de formalização do contrato.');
  const existingContract = (await ethraData.Contract.filter({ process_id: form.process_id }))[0];
  if (existingContract)
    throw new Error(
      `Este protocolo já gerou o contrato ${existingContract.contract_number}. Abra o contrato existente.`,
    );
  const selectedUnit = units.find((u) => u.id === form.unit_id);
  const organizationId = selectedUnit?.organization_id || user.organization_id;
  if (!organizationId) throw new Error('Organização do contrato não identificada.');
  const supplierId = await ensureContractSupplier({ organizationId, form, suppliers, user });
  const value = numberValue(form.original_value);
  const now = new Date().toISOString();
  const contract = await ethraData.Contract.create({
    organization_id: organizationId,
    unit_id: form.unit_id,
    process_id: form.process_id || '',
    partnership_id: sourceProcess?.partnership_id || '',
    work_plan_id: sourceProcess?.work_plan_id || '',
    goal_id: sourceProcess?.goal_id || '',
    funding_source_id: sourceProcess?.funding_source_id || '',
    parliamentary_amendment_id: sourceProcess?.parliamentary_amendment_id || '',
    funding_destination_confirmed: Boolean(sourceProcess?.funding_destination_confirmed),
    funding_destination_note: sourceProcess?.funding_destination_note || '',
    supplier_id: supplierId,
    supplier_name: String(form.supplier_name || '').trim(),
    supplier_cnpj: normalizeCnpj(form.supplier_cnpj),
    contract_number: String(form.contract_number || '').trim(),
    subject: String(form.subject || '').trim(),
    category: String(form.category || '').trim(),
    contract_type: String(form.contract_type || '').trim(),
    signature_date: form.signature_date || undefined,
    start_date: form.start_date,
    end_date: form.end_date,
    original_value: value,
    current_value: value,
    monthly_value: numberValue(form.monthly_value),
    payment_frequency: form.payment_frequency,
    financial_model: form.financial_model || 'production_no_ceiling',
    monthly_ceiling:
      form.financial_model === 'monthly_ceiling' ? numberValue(form.monthly_ceiling) : 0,
    ceiling_source: String(form.ceiling_source || '').trim(),
    ceiling_notes: String(form.ceiling_notes || '').trim(),
    billing_reconciliation_enabled: true,
    allow_overage: true,
    responsible_user_id: user.id,
    status: 'active',
    notes: String(form.notes || '').trim(),
  });
  await linkContractedSupplier({
    contract,
    process: sourceProcess,
    user,
    supplierId,
  });

  if (form.process_id) {
    const docs = await ethraData.ProcessDocument.filter({
      process_id: form.process_id,
      document_type: 'contrato_assinado',
    });
    const signed = [...docs].sort(
      (a, b) => Date.parse(b.uploaded_at) - Date.parse(a.uploaded_at),
    )[0];
    if (signed?.file_uri)
      await ethraData.ContractDocument.create({
        organization_id: organizationId,
        unit_id: form.unit_id,
        contract_id: contract.id,
        process_id: form.process_id,
        document_type: 'signed_contract',
        document_name: 'Contrato assinado',
        file_uri: signed.file_uri,
        file_name: signed.file_name || 'Contrato assinado.pdf',
        issue_date: form.signature_date || undefined,
        uploaded_by_id: user.id,
        uploaded_by_name: user.full_name || user.email,
        uploaded_at: now,
        status: 'active',
        notes: 'Documento importado automaticamente do processo de contratação.',
      });
  }
  await createActionSignature({
    organizationId,
    unitId: form.unit_id,
    entityType: 'contract',
    entityId: contract.id,
    processId: form.process_id || '',
    actionType: 'contract_created',
    actionLabel: 'Cadastro do contrato vigente',
    user,
    signedAt: now,
    snapshot: {
      contract_number: contract.contract_number,
      supplier_name: contract.supplier_name,
      start_date: contract.start_date,
      end_date: contract.end_date,
      current_value: contract.current_value,
      financial_model: contract.financial_model,
      monthly_ceiling: contract.monthly_ceiling || 0,
    },
  });
  return contract;
}

export async function loadContractDetailWorkspace(contractId) {
  const [contracts, documents, addenda, payments, user] = await Promise.all([
    ethraData.Contract.filter({ id: contractId }),
    ethraData.ContractDocument.filter({ contract_id: contractId }),
    ethraData.ContractAddendum.filter({ contract_id: contractId }),
    ethraData.ContractPayment.filter({ contract_id: contractId }),
    ethraRuntime.auth.me(),
  ]);
  return { contract: contracts[0] || null, documents, addenda, payments, user };
}
