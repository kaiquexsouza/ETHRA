import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import { uploadPrivatePdf } from '@/lib/privateFiles';

export const SUPPLIER_CERTIFICATE_TYPES = {
  municipal_rio_verde: {
    label: 'Municipal — Rio Verde/GO',
    issuer: 'Prefeitura Municipal de Rio Verde',
    jurisdiction: 'Rio Verde/GO',
    source_url: 'https://www.rioverde.go.gov.br/servico/certidoes-cnd/',
    mode: 'api_or_assisted',
  },
  state_goias: {
    label: 'Estadual — Goiás',
    issuer: 'Secretaria da Economia do Estado de Goiás',
    jurisdiction: 'Goiás',
    source_url:
      'https://www.go.gov.br/servicos/servico/emitir-certidao-negativa-de-debitos--fazenda-estadual',
    mode: 'api_or_assisted',
  },
  federal: {
    label: 'Federal — RFB/PGFN',
    issuer: 'Receita Federal do Brasil / PGFN',
    jurisdiction: 'Brasil',
    source_url: 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal',
    mode: 'api_or_assisted',
  },
  labor: {
    label: 'Trabalhista — CNDT',
    issuer: 'Tribunal Superior do Trabalho',
    jurisdiction: 'Brasil',
    source_url: 'https://www.tst.jus.br/certidao1',
    mode: 'api_or_assisted',
  },
};

const daysUntil = (date) => {
  if (!date) return null;
  const end = new Date(`${date}T23:59:59`).getTime();
  return Math.ceil((end - Date.now()) / 86400000);
};

export function certificateOperationalStatus(row) {
  if (!row) return 'missing';
  const days = daysUntil(row.expiry_date);
  if (row.certificate_result === 'positive') return 'irregular';
  if (row.certificate_result === 'unavailable' || row.certificate_result === 'pending')
    return 'pending';
  if (days != null && days < 0) return 'expired';
  if (days != null && days <= 30) return 'expiring';
  if (
    ['negative', 'positive_with_negative_effect', 'issued_regular'].includes(row.certificate_result)
  )
    return 'regular';
  return row.regularity_status || 'pending';
}

export function summarizeSupplierRegularity(certificates = []) {
  const latest = {};
  [...certificates]
    .filter((row) => row.status === 'active')
    .sort(
      (a, b) =>
        Date.parse(b.issue_date || b.last_checked_at || 0) -
        Date.parse(a.issue_date || a.last_checked_at || 0),
    )
    .forEach((row) => {
      if (!latest[row.certificate_type]) latest[row.certificate_type] = row;
    });
  const missing = Object.keys(SUPPLIER_CERTIFICATE_TYPES).filter((type) => !latest[type]);
  const statuses = Object.fromEntries(
    Object.keys(SUPPLIER_CERTIFICATE_TYPES).map((type) => [
      type,
      certificateOperationalStatus(latest[type]),
    ]),
  );
  let overall = 'regular';
  if (Object.values(statuses).includes('irregular')) overall = 'irregular';
  else if (
    missing.length ||
    Object.values(statuses).some((value) => ['missing', 'expired', 'pending'].includes(value))
  )
    overall = 'pending';
  else if (Object.values(statuses).includes('expiring')) overall = 'expiring';
  return { overall, latest, statuses, missing };
}

export async function loadSupplierRegularityWorkspace() {
  const [suppliers, certificates] = await Promise.all([
    ethraData.Supplier.filter({ status: 'active' }),
    ethraData.SupplierComplianceCertificate.list(),
  ]);
  return {
    suppliers,
    certificates: certificates.filter((row) => row.status !== 'cancelled'),
  };
}

export async function loadSupplierCertificates(supplierId) {
  const certificates = await ethraData.SupplierComplianceCertificate.filter({
    supplier_id: supplierId,
  });
  return certificates
    .filter((row) => row.status !== 'cancelled')
    .sort(
      (a, b) =>
        Date.parse(b.issue_date || b.last_checked_at || 0) -
        Date.parse(a.issue_date || a.last_checked_at || 0),
    );
}

export async function registerSupplierCertificate({ supplier, type, form, user }) {
  if (!supplier || !SUPPLIER_CERTIFICATE_TYPES[type])
    throw new Error('Fornecedor ou tipo de certidão inválido.');
  if (!form.file) throw new Error('Anexe o PDF da certidão.');
  if (!form.issue_date || !form.expiry_date)
    throw new Error('Informe emissão e validade da certidão.');
  const meta = SUPPLIER_CERTIFICATE_TYPES[type];
  const uploaded = await uploadPrivatePdf(form.file);
  const existing = await ethraData.SupplierComplianceCertificate.filter({
    supplier_id: supplier.id,
    certificate_type: type,
    status: 'active',
  });
  for (const row of existing)
    await ethraData.SupplierComplianceCertificate.update(row.id, {
      status: 'superseded',
    });
  const validityDays = daysUntil(form.expiry_date);
  const operational =
    form.certificate_result === 'positive'
      ? 'irregular'
      : validityDays != null && validityDays < 0
        ? 'expired'
        : validityDays != null && validityDays <= 30
          ? 'expiring'
          : 'regular';
  const created = await ethraData.SupplierComplianceCertificate.create({
    organization_id: supplier.organization_id,
    supplier_id: supplier.id,
    supplier_name: supplier.legal_name,
    cnpj: supplier.cnpj,
    certificate_type: type,
    issuer: meta.issuer,
    jurisdiction: meta.jurisdiction,
    certificate_number: String(form.certificate_number || '').trim(),
    control_code: String(form.control_code || '').trim(),
    certificate_result: form.certificate_result || 'negative',
    regularity_status: operational,
    issue_date: form.issue_date,
    expiry_date: form.expiry_date,
    file_uri: uploaded.file_uri,
    file_name: uploaded.file_name,
    source_url: meta.source_url,
    verification_method: 'manual_upload',
    automatic_issue: false,
    last_checked_at: new Date().toISOString(),
    next_check_at: new Date(Date.now() + 86400000).toISOString(),
    supersedes_id: existing[0]?.id || '',
    status: 'active',
    notes: String(form.notes || '').trim(),
  });
  await createActionSignature({
    organizationId: supplier.organization_id,
    entityType: 'supplier',
    entityId: supplier.id,
    actionType: 'supplier_certificate_registered',
    actionLabel: `Cadastro de certidão — ${meta.label}`,
    user,
    snapshot: {
      supplier_id: supplier.id,
      cnpj: supplier.cnpj,
      certificate_id: created.id,
      certificate_type: type,
      issue_date: form.issue_date,
      expiry_date: form.expiry_date,
      certificate_result: form.certificate_result,
    },
  });
  await refreshSupplierRegularitySummary(supplier.id);
  return created;
}

export async function refreshSupplierRegularitySummary(supplierId) {
  const [supplierRows, certificates] = await Promise.all([
    ethraData.Supplier.filter({ id: supplierId }),
    loadSupplierCertificates(supplierId),
  ]);
  const supplier = supplierRows[0];
  if (!supplier) return null;
  const summary = summarizeSupplierRegularity(certificates);
  await ethraData.Supplier.update(supplier.id, {
    fiscal_regularity_status: summary.overall,
    fiscal_regularity_checked_at: new Date().toISOString(),
    fiscal_regularity_missing: summary.missing,
  });
  return summary;
}

export async function getSupplierComplianceIntegrationStatus() {
  const response = await ethraRuntime.functions.invoke('supplierComplianceGateway', {
    action: 'status',
  });
  return response?.data || response || {};
}

export const getFederalCndIntegrationStatus = getSupplierComplianceIntegrationStatus;

export async function refreshSupplierCertificate(supplierId, certificateType) {
  const response = await ethraRuntime.functions.invoke('supplierComplianceGateway', {
    action: 'refresh_certificate',
    supplierId,
    certificateType,
  });
  const data = response?.data || response || {};
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function refreshFederalCertificate(supplierId) {
  return refreshSupplierCertificate(supplierId, 'federal');
}
