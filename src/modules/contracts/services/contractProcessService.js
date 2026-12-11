import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { signRelatedAction, signedProcessMovement } from '@/lib/signedActions';
import {
  ensureSupplierFromWinner,
  isValidCnpj,
} from '@/modules/suppliers/services/supplierService';

const nowIso = () => new Date().toISOString();
const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export async function loadContractQuotationContext(processId) {
  const [quotes, maps, suppliers] = await Promise.all([
    ethraData.ContractQuotation.filter({ process_id: processId }),
    ethraData.QuotationMap.filter({ process_id: processId, process_type: 'contracting' }),
    ethraData.Supplier.filter({ status: 'active' }),
  ]);
  return { quotes: quotes.filter((x) => x.status !== 'disqualified'), maps, suppliers };
}

export async function registerContractQuotation({ process, user, form, total }) {
  if (!String(form.supplier_name || '').trim() || Number(total) <= 0)
    throw new Error('Informe fornecedor e valor total da proposta.');
  let file = {};
  if (form.file) file = await uploadPrivatePdf(form.file);
  const quotation = await ethraData.ContractQuotation.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    supplier_id: form.supplier_id || '',
    supplier_name: String(form.supplier_name).trim(),
    supplier_cnpj: String(form.supplier_cnpj || '').trim(),
    quote_date: form.quote_date,
    valid_until: form.valid_until || undefined,
    term_months: Number(form.term_months || 0),
    monthly_value: Number(form.monthly_value || 0),
    total_value: Number(total),
    payment_terms: String(form.payment_terms || '').trim(),
    service_start_terms: String(form.service_start_terms || '').trim(),
    proposal_file_uri: file.file_uri || '',
    proposal_file_name: file.file_name || '',
    notes: String(form.notes || '').trim(),
    status: 'received',
  });
  await signRelatedAction({
    process,
    user,
    actionType: 'contract_quotation_added',
    actionLabel: 'Registro de proposta na pesquisa de mercado',
    entityType: 'contract',
    entityId: quotation.id,
    snapshot: {
      supplier_name: quotation.supplier_name,
      total_value: quotation.total_value,
      monthly_value: quotation.monthly_value,
      term_months: quotation.term_months,
    },
  });
  return quotation;
}

export async function generateContractQuotationMap({ process, user, quotes, maps, recommended }) {
  const valid = quotes.filter((q) => q.status !== 'disqualified');
  if (valid.length < 3) throw new Error('Cadastre pelo menos 3 propostas válidas.');
  for (const map of maps.filter((x) => x.status !== 'superseded'))
    await ethraData.QuotationMap.update(map.id, { status: 'superseded' });
  const snapshot = {
    protocol_number: process.protocol_number,
    subject: process.subject,
    quotations: valid.map((q) => ({
      id: q.id,
      supplier_id: q.supplier_id,
      supplier_name: q.supplier_name,
      supplier_cnpj: q.supplier_cnpj,
      monthly_value: q.monthly_value,
      total_value: q.total_value,
      term_months: q.term_months,
      payment_terms: q.payment_terms,
      service_start_terms: q.service_start_terms,
    })),
    recommended_quotation_id: recommended.id,
  };
  const map = await ethraData.QuotationMap.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    process_type: 'contracting',
    criterion: 'lowest_global_price',
    map_number: `MC-CONTR-${process.protocol_number}-${String(maps.length + 1).padStart(2, '0')}`,
    quotation_ids: valid.map((q) => q.id),
    recommended_quotation_id: recommended.id,
    generated_by_id: user.id,
    generated_by_name: user.full_name || user.email,
    generated_at: nowIso(),
    snapshot,
    status: 'generated',
  });
  await signRelatedAction({
    process,
    user,
    actionType: 'contract_quotation_map_generated',
    actionLabel: 'Geração do mapa de pesquisa de mercado',
    entityType: 'contract',
    entityId: map.id,
    snapshot: { map_number: map.map_number, recommended_quotation_id: recommended.id },
  });
  return map;
}

export async function approveContractQuotation({
  process,
  user,
  map,
  selected,
  quotes,
  justification = '',
}) {
  if (!map || !selected) throw new Error('Mapa ou proposta não localizada.');
  const override = selected.id !== map.recommended_quotation_id;
  if (override && !String(justification).trim())
    throw new Error('Justifique a seleção de proposta diferente do menor valor global.');
  if (!isValidCnpj(selected.supplier_cnpj))
    throw new Error(
      'O fornecedor vencedor precisa ter um CNPJ válido antes da aprovação da pesquisa de mercado.',
    );
  const supplier = await ensureSupplierFromWinner({
    process,
    user,
    quotation: selected,
    moduleType: 'contracting',
    quotationMapId: map.id,
  });
  await ethraData.QuotationMap.update(map.id, {
    selected_quotation_id: selected.id,
    selected_supplier_id: supplier.id,
    selected_supplier_name: selected.supplier_name,
    selection_justification: String(justification).trim(),
    status: 'approved',
  });
  for (const q of quotes)
    await ethraData.ContractQuotation.update(q.id, {
      status: q.id === selected.id ? 'selected' : 'received',
      ...(q.id === selected.id ? { supplier_id: supplier.id } : {}),
    });
  await signedProcessMovement({
    process,
    user,
    movementType: 'stage_changed',
    actionLabel: 'Aprovação da pesquisa de mercado',
    note: `Pesquisa de mercado aprovada. Proposta selecionada: ${selected.supplier_name}. Fornecedor vinculado automaticamente à Base de Fornecedores.`,
    patch: { status: 'in_progress', current_stage: 'contract_documents' },
    snapshot: {
      selected_quotation_id: selected.id,
      selected_supplier_id: supplier.id,
      selected_supplier_name: selected.supplier_name,
      total_value: selected.total_value,
      monthly_value: selected.monthly_value,
      term_months: selected.term_months,
      override,
      justification: String(justification).trim(),
    },
  });
  return supplier;
}

export async function loadContractProcessContext(process) {
  const [docs, maps, quotes, contracts, departments] = await Promise.all([
    ethraData.ProcessDocument.filter({ process_id: process.id }),
    ethraData.QuotationMap.filter({ process_id: process.id, process_type: 'contracting' }),
    ethraData.ContractQuotation.filter({ process_id: process.id }),
    ethraData.Contract.filter({ process_id: process.id }),
    ethraData.Department.filter({ status: 'active' }),
  ]);
  return {
    docs,
    maps,
    quotes,
    contracts,
    departments,
    legalDepartment: departments.find((d) => normalize(d.name) === 'juridico') || null,
    contractsDepartment:
      departments.find((d) => d.id === process.target_department_id) ||
      departments.find((d) => normalize(d.name) === 'contratos') ||
      null,
  };
}

export async function saveContractProcessArtifact({
  process,
  user,
  file,
  notes = '',
  type,
  name,
  nextStage,
  label,
  note,
  targetDepartmentId,
}) {
  if (!file) throw new Error('Selecione o PDF.');
  const uploaded = await uploadPrivatePdf(file),
    now = nowIso();
  const created = await ethraData.ProcessDocument.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    category: 'contract_flow',
    document_type: type,
    document_name: name,
    file_uri: uploaded.file_uri,
    file_name: uploaded.file_name,
    mime_type: uploaded.mime_type,
    status: 'valid',
    required_document: true,
    uploaded_by_id: user.id,
    uploaded_by_name: user.full_name || user.email,
    uploaded_at: now,
    notes: String(notes || '').trim(),
  });
  await signedProcessMovement({
    process,
    user,
    movementType: 'document_added',
    actionLabel: label,
    note,
    patch: {
      status: 'in_progress',
      current_stage: nextStage,
      ...(targetDepartmentId ? { current_department_id: targetDepartmentId } : {}),
    },
    snapshot: { document_id: created.id, document_type: type, file_name: uploaded.file_name },
  });
  return created;
}

const makeCommandId = (prefix = 'CONFORM') =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export async function formalizeContractFromProcess({
  process,
  selectedQuote,
  form,
  commandId = '',
}) {
  if (!form.file || !selectedQuote)
    throw new Error('Anexe o contrato assinado e confirme a proposta selecionada.');
  const uploaded = await uploadPrivatePdf(form.file);
  try {
    const response = await ethraRuntime.functions.invoke('contractFormalizationGateway', {
      action: 'formalize_from_process',
      commandId: commandId || makeCommandId(),
      processId: process.id,
      contractNumber: String(form.contract_number || '').trim(),
      signatureDate: form.signature_date,
      startDate: form.start_date,
      endDate: form.end_date,
      monthlyValue: Number(form.monthly_value || 0) || Number(selectedQuote.monthly_value || 0),
      currentValue: Number(form.current_value || 0) || Number(selectedQuote.total_value || 0),
      paymentFrequency: form.payment_frequency,
      category: String(form.category || '').trim(),
      contractType: String(form.contract_type || '').trim(),
      serviceKind: form.service_kind || 'general',
      financialModel: form.financial_model || 'production_no_ceiling',
      monthlyCeiling: Number(form.monthly_ceiling || 0),
      ceilingSource: String(form.ceiling_source || '').trim(),
      ceilingNotes: String(form.ceiling_notes || '').trim(),
      notes: String(form.notes || '').trim(),
      signedContractFileUri: uploaded.file_uri,
      signedContractFileName: uploaded.file_name,
    });
    const data = response?.data || response || {};
    if (data?.error) throw new Error(data.error);
    return data.contract;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error?.message ||
        'Não foi possível formalizar o contrato a partir do protocolo.',
    );
  }
}
