import { ethraData } from '@/platform/data';

export async function loadComplianceWorkspace() {
  const [requirements, users, evidences] = await Promise.all([
    ethraData.LegalComplianceRequirement.list('-review_date', 500),
    ethraData.User.list(),
    ethraData.ComplianceEvidence.list('-captured_at', 1000),
  ]);
  return { requirements, users, evidences };
}

export async function createComplianceRequirement({ organizationId, form }) {
  return ethraData.LegalComplianceRequirement.create({
    organization_id: organizationId,
    ...form,
    reference: form.reference.trim(),
    source_url: String(form.source_url || '').trim(),
    title: form.title.trim(),
    requirement: form.requirement.trim(),
    evidence_module: form.evidence_module.trim(),
    evidence_notes: form.evidence_notes.trim(),
    responsible_area: String(form.responsible_area || '').trim(),
    created_at: new Date().toISOString(),
    status: 'active',
  });
}

export async function registerComplianceEvidence({ row, reference, notes, user }) {
  const evidence = await ethraData.ComplianceEvidence.create({
    organization_id: row.organization_id,
    requirement_id: row.id,
    entity_type: 'manual_evidence',
    entity_id: `EVID-${Date.now()}`,
    reference: reference.trim(),
    captured_at: new Date().toISOString(),
    captured_by_id: user.id,
    notes: notes.trim(),
    status: 'valid',
  });
  await ethraData.LegalComplianceRequirement.update(row.id, {
    evidence_notes: notes.trim(),
    review_date: row.review_date || undefined,
  });
  return evidence;
}
