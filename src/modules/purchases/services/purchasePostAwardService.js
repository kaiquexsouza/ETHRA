import { ethraData } from '@/platform/data';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { signedProcessMovement } from '@/lib/signedActions';

export async function loadPurchaseSupplierDocuments(processId) {
  return ethraData.ProcessDocument.filter({
    process_id: processId,
    category: 'purchase_supplier_document',
  });
}

export async function savePurchaseSupplierDocument({
  process,
  user,
  documentType,
  documentName,
  file,
  issuer = '',
  issueDate = '',
  expiryDate = '',
  notes = '',
}) {
  if (!file) throw new Error('Selecione o PDF.');
  const uploaded = await uploadPrivatePdf(file),
    now = new Date().toISOString();
  const doc = await ethraData.ProcessDocument.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    category: 'purchase_supplier_document',
    document_type: documentType,
    document_name: documentName,
    file_uri: uploaded.file_uri,
    file_name: uploaded.file_name,
    mime_type: uploaded.mime_type,
    issuer: String(issuer || '').trim(),
    issue_date: issueDate || undefined,
    expiry_date: expiryDate || undefined,
    required_document: true,
    status: 'valid',
    uploaded_by_id: user.id,
    uploaded_by_name: user.full_name || user.email,
    uploaded_at: now,
    notes: String(notes || '').trim(),
  });
  await signedProcessMovement({
    process,
    user,
    movementType: 'document_added',
    updateProcess: false,
    actionLabel: `Inclusão de documento do fornecedor — ${documentName}`,
    note: `Documento “${documentName}” anexado para formalização da compra.`,
    snapshot: { document_id: doc.id, document_type: documentType, file_name: uploaded.file_name },
  });
  return doc;
}

export async function resolvePurchaseRoutingDepartments(organizationId) {
  if (!organizationId) throw new Error('Organização do processo não informada.');
  const departments = await ethraData.Department.filter({
    organization_id: organizationId,
    status: 'active',
  });
  const normalize = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  return {
    finance: departments.find((d) => normalize(d.name) === 'financeiro') || null,
    warehouse:
      departments.find(
        (d) =>
          normalize(d.name) === 'almoxarifado' ||
          normalize(d.name).includes('patrimonio e almoxarifado'),
      ) || null,
  };
}

// Administrative dossier shown to Finance before it authorizes the commitment:
// winning proposal, value, supplier and the items being bought. Read-only.
export async function loadPurchaseAwardSummary(processId) {
  const [maps, quotations, items] = await Promise.all([
    ethraData.QuotationMap.filter({ process_id: processId, process_type: 'purchase' }),
    ethraData.Quotation.filter({ process_id: processId }),
    ethraData.PurchaseItem.filter({ process_id: processId }),
  ]);
  const map =
    [...maps]
      .filter((row) => row.selected_quotation_id)
      .sort((a, b) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0))[0] || null;
  const winner = quotations.find((row) => row.id === map?.selected_quotation_id) || null;
  const lowest = [...quotations]
    .filter((row) => Number(row.total_value) > 0)
    .sort((a, b) => Number(a.total_value) - Number(b.total_value))[0];
  return {
    map,
    winner,
    quotationCount: quotations.length,
    lowestValue: lowest ? Number(lowest.total_value) : null,
    items: items.filter((row) => row.status !== 'cancelled'),
  };
}

// Allowed destinations for a Finance return. The server enforces the same list
// (RETURN_EDGES in secureProcessAction/processTransitionPolicy.ts).
export const FINANCE_RETURN_TARGETS = [
  { stage: 'purchase_completed', label: 'Compras — revisar pedido/formalização' },
  { stage: 'supplier_documents', label: 'Compras — documentação do fornecedor vencedor' },
];

export async function returnPurchaseFromFinance({ process, user, toStage, note }) {
  const target = FINANCE_RETURN_TARGETS.find((row) => row.stage === toStage);
  if (!target) throw new Error('Escolha um destino de devolução permitido.');
  return signedProcessMovement({
    process,
    user,
    movementType: 'returned',
    actionLabel: `Devolução do Financeiro para ${target.label}`,
    note: String(note || '').trim(),
    patch: {
      status: 'in_progress',
      current_stage: toStage,
      ...(process.target_department_id
        ? { current_department_id: process.target_department_id }
        : {}),
    },
    snapshot: { return_kind: 'finance_to_purchasing', return_target: toStage },
  });
}

export async function advancePurchasePostAward({
  process,
  user,
  toStage,
  label,
  note,
  currentDepartmentId = '',
  status = 'in_progress',
  snapshot = {},
}) {
  return signedProcessMovement({
    process,
    user,
    movementType: 'stage_changed',
    actionLabel: label,
    note,
    patch: {
      status,
      current_stage: toStage,
      ...(currentDepartmentId ? { current_department_id: currentDepartmentId } : {}),
    },
    snapshot,
  });
}
