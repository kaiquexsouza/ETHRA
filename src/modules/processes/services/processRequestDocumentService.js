import { ethraData } from '@/platform/data';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { signedProcessMovement } from '@/lib/signedActions';

export const REQUEST_DOCUMENT_CATEGORY = 'request_attachment';

/** Documents attached by the requesting sector (justification, specification, budget). */
export async function loadRequestDocuments(processId) {
  const rows = await ethraData.ProcessDocument.filter({
    process_id: processId,
    category: REQUEST_DOCUMENT_CATEGORY,
  });
  return [...rows].sort((a, b) => Date.parse(b.uploaded_at) - Date.parse(a.uploaded_at));
}

/**
 * New versions never overwrite previous files: each upload is a new record with an
 * incremented version and a signed movement in the process timeline.
 */
export async function addRequestDocument({ process, user, file, documentName, notes = '' }) {
  const name = String(documentName || '').trim();
  if (!name) throw new Error('Informe o nome do documento.');
  if (!file) throw new Error('Selecione o PDF.');
  const existing = await loadRequestDocuments(process.id);
  const version =
    existing.filter((row) => row.document_name.toLowerCase() === name.toLowerCase()).length + 1;
  const uploaded = await uploadPrivatePdf(file);
  const now = new Date().toISOString();
  const doc = await ethraData.ProcessDocument.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    process_id: process.id,
    category: REQUEST_DOCUMENT_CATEGORY,
    document_type: 'request_attachment',
    document_name: name,
    file_uri: uploaded.file_uri,
    file_name: uploaded.file_name,
    mime_type: uploaded.mime_type,
    required_document: false,
    status: 'valid',
    uploaded_by_id: user.id,
    uploaded_by_name: user.full_name || user.email,
    uploaded_at: now,
    notes: [`Versão ${version}`, String(notes || '').trim()].filter(Boolean).join(' • '),
  });
  await signedProcessMovement({
    process,
    user,
    movementType: 'document_added',
    updateProcess: false,
    actionLabel: `Anexo da solicitação — ${name} (v${version})`,
    note: `Documento “${name}” (versão ${version}) anexado à solicitação: ${uploaded.file_name}.`,
    snapshot: { document_id: doc.id, version, file_name: uploaded.file_name },
  });
  return doc;
}
