import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { daysUntil, deadlineLevel } from '@/lib/deadlines';
import { loadProtocolsContext } from '@/modules/processes/services/processService';

const visibleProcesses = (rows = []) =>
  rows.filter(
    (row) => !['CEMAB-2026-DEMO-001', 'CEMAB-2026-DEMO-CONTRATO-001'].includes(row.protocol_number),
  );
const visibleContracts = (rows = []) =>
  rows.filter((row) => row.contract_number !== 'DEMO-001/2026');

export async function loadDeadlineWorkspace() {
  const [contracts, documents, supplierCertificates, units, user] = await Promise.all([
    ethraData.Contract.list(),
    ethraData.InstitutionalDocument.list(),
    ethraData.SupplierComplianceCertificate.filter({ status: 'active' }),
    ethraData.Unit.filter({ status: 'active' }),
    ethraRuntime.auth.me(),
  ]);
  return {
    contracts: visibleContracts(contracts),
    documents,
    supplierCertificates,
    units,
    user,
  };
}

export async function loadDashboardWorkspace() {
  const [processes, contracts, documents, supplierCertificates, units] = await Promise.all([
    ethraData.Process.list(),
    ethraData.Contract.list(),
    ethraData.InstitutionalDocument.list(),
    ethraData.SupplierComplianceCertificate.filter({ status: 'active' }),
    ethraData.Unit.filter({ status: 'active' }),
  ]);
  return {
    processes: visibleProcesses(processes),
    contracts: visibleContracts(contracts),
    documents,
    supplierCertificates,
    units,
  };
}

export async function loadShellContext() {
  const [units, user, contracts, documents, supplierCertificates] = await Promise.all([
    ethraData.Unit.filter({ status: 'active' }),
    ethraRuntime.auth.me(),
    ethraData.Contract.list(),
    ethraData.InstitutionalDocument.list(),
    ethraData.SupplierComplianceCertificate.filter({ status: 'active' }),
  ]);
  return {
    units,
    user,
    contracts: visibleContracts(contracts),
    documents,
    supplierCertificates,
  };
}

export async function loadCriticalDeadlineData() {
  const [contracts, documents, supplierCertificates, user] = await Promise.all([
    ethraData.Contract.list(),
    ethraData.InstitutionalDocument.list(),
    ethraData.SupplierComplianceCertificate.filter({ status: 'active' }),
    ethraRuntime.auth.me(),
  ]);
  // The user's own recent acknowledgements: "Estou ciente" silences the pop-up (not the
  // pending item) for 24 hours, so it does not cover the screen on every page load.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const acknowledged = user?.id
    ? (await ethraData.ExpirationAlertAcknowledgement.filter({ user_id: user.id }))
        .filter((row) => String(row.acknowledged_at || '') >= since)
        .map((row) => `${row.source_type}:${row.source_id}`)
    : [];
  return {
    contracts: visibleContracts(contracts),
    documents,
    supplierCertificates,
    user,
    acknowledged,
  };
}

export async function acknowledgeDeadlineItems({ items, user }) {
  if (!user) return;
  for (const item of items) {
    await ethraData.ExpirationAlertAcknowledgement.create({
      organization_id: item.organization_id,
      unit_id: item.unit_id,
      source_type: item.type,
      source_id: item.id,
      source_name: item.name,
      user_id: user.id,
      user_name: user.full_name || user.email,
      acknowledged_at: new Date().toISOString(),
      days_remaining: item.days,
    });
  }
}

function documentStatus(expiryDate) {
  const level = deadlineLevel(daysUntil(expiryDate));
  return ['expired', 'critical', 'attention', 'preventive', 'regular'].includes(level)
    ? level
    : 'regular';
}

export async function createInstitutionalDocument({ form, units, user }) {
  if (!form.file) throw new Error('Anexe o PDF do documento institucional.');
  const file = await uploadPrivatePdf(form.file);
  const now = new Date().toISOString();
  const created = await ethraData.InstitutionalDocument.create({
    organization_id:
      units.find((u) => u.id === form.unit_id)?.organization_id || user.organization_id,
    unit_id: form.unit_id,
    category: form.category,
    document_type: form.document_type.trim(),
    name: form.name.trim(),
    number: form.number.trim(),
    issuer: form.issuer.trim(),
    issue_date: form.issue_date || undefined,
    expiry_date: form.expiry_date,
    periodicity: form.periodicity.trim(),
    responsible_user_id: user.id,
    renewal_responsible_user_id: user.id,
    file_uri: file.file_uri,
    file_name: file.file_name,
    mime_type: file.mime_type,
    status: documentStatus(form.expiry_date),
    renewal_status: 'not_started',
    uploaded_by_id: user.id,
    uploaded_by_name: user.full_name || user.email,
    uploaded_at: now,
    notes: form.notes.trim(),
  });
  await createActionSignature({
    organizationId: created.organization_id,
    unitId: created.unit_id,
    entityType: 'institutional_document',
    entityId: created.id,
    actionType: 'institutional_document_added',
    actionLabel: 'Cadastro de documento institucional',
    user,
    signedAt: now,
    snapshot: {
      document_id: created.id,
      name: created.name,
      document_type: created.document_type,
      number: created.number,
      expiry_date: created.expiry_date,
      file_name: file.file_name,
    },
  });
  return created;
}

export async function loadReportingWorkspace({ unitId, previewPermissions = undefined }) {
  const [response, directory] = await Promise.all([
    ethraRuntime.functions.invoke('financialCoreGateway', {
      action: 'accountability',
      unitId,
      ...(previewPermissions ? { previewPermissions } : {}),
    }),
    loadProtocolsContext({ unitId, previewPermissions }),
  ]);
  const data = response?.data ?? response;
  if (data?.error || !data?.complete)
    throw new Error(data?.error || 'Prestação de contas incompleta.');
  return { ...data, processes: directory.processes };
}
