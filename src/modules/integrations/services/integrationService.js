import { readAll } from '@/platform/data/readAll';
import { ethraData } from '@/platform/data';

const nowIso = () => new Date().toISOString();

export async function queueIntegrationJob({
  organizationId,
  unitId = '',
  integrationType,
  direction = 'outbound',
  sourceEntityType,
  sourceEntityId,
  externalId = '',
  payloadHash = '',
  createdById,
}) {
  if (!organizationId || !integrationType || !sourceEntityType || !sourceEntityId || !createdById)
    throw new Error('Dados insuficientes para enfileirar integração.');
  const existing = await ethraData.IntegrationJob.filter({
    organization_id: organizationId,
    integration_type: integrationType,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
    status: 'queued',
  });
  if (existing.length) return existing[0];
  return ethraData.IntegrationJob.create({
    organization_id: organizationId,
    unit_id: unitId,
    integration_type: integrationType,
    direction,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
    external_id: externalId,
    status: 'queued',
    attempts: 0,
    payload_hash: payloadHash,
    response_code: '',
    response_summary: '',
    created_by_id: createdById,
    created_at: nowIso(),
  });
}

export async function listIntegrationJobs({
  organizationId = '',
  unitId = '',
  integrationType = '',
  status = '',
}) {
  let rows = organizationId
    ? await readAll(
        ethraData.IntegrationJob,
        { organization_id: organizationId, ...(unitId ? { unit_id: unitId } : {}) },
        '-created_at',
      )
    : [];
  if (unitId) rows = rows.filter((r) => r.unit_id === unitId);
  if (integrationType) rows = rows.filter((r) => r.integration_type === integrationType);
  if (status) rows = rows.filter((r) => r.status === status);
  return rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}
