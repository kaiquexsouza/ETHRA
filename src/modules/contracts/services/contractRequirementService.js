import { ethraData } from '@/platform/data';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { signedProcessMovement } from '@/lib/signedActions';
import { daysUntil } from '@/lib/deadlines';

export const loadContractRequirementDocuments = (processId) =>
  ethraData.ProcessDocument.filter({ process_id: processId });

function documentStatus(expiryDate) {
  if (!expiryDate) return 'valid';
  const days = daysUntil(expiryDate);
  if (days == null) return 'valid';
  if (days < 0) return 'expired';
  if (days <= 30) return 'expiring';
  return 'valid';
}

export async function uploadContractRequirement({ process, user, requirement, form }) {
  if (!requirement || !form.file || !user) throw new Error('Selecione o requisito e anexe o PDF.');
  const file = await uploadPrivatePdf(form.file);
  const now = new Date().toISOString();
  const created = await ethraData.ProcessDocument.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    category: 'contract_requirement',
    document_type: requirement.code,
    document_name: requirement.label,
    file_uri: file.file_uri,
    file_name: file.file_name,
    mime_type: file.mime_type,
    issue_date: form.issue_date || undefined,
    expiry_date: form.expiry_date || undefined,
    issuer: form.issuer.trim(),
    status: documentStatus(form.expiry_date),
    required_document: true,
    uploaded_by_id: user.id,
    uploaded_by_name: user.full_name || user.email,
    uploaded_at: now,
    notes: form.notes.trim(),
  });
  await signedProcessMovement({
    process,
    user,
    movementType: 'document_added',
    updateProcess: false,
    actionLabel: `Inclusão de documento — ${requirement.label}`,
    note: `Documento “${requirement.label}” anexado ao processo em PDF.`,
    snapshot: {
      document_id: created.id,
      document_type: requirement.code,
      file_name: file.file_name,
      issue_date: form.issue_date || '',
      expiry_date: form.expiry_date || '',
      issuer: form.issuer.trim(),
    },
  });
  return created;
}
