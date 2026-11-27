import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import { uploadPrivatePdf } from '@/lib/privateFiles';

const now = () => new Date().toISOString();

export async function loadAmendmentWorkspace() {
  const [amendments, funding, titles, units, partnerships, plans, user] = await Promise.all([
    ethraData.ParliamentaryAmendment.list('-year', 300),
    ethraData.FundingSource.list('code', 500),
    ethraData.FinancialTitle.list('-created_at', 1000),
    ethraData.Unit.filter({ status: 'active' }),
    ethraData.Partnership.list('-start_date', 300),
    ethraData.WorkPlan.list('-start_date', 300),
    ethraRuntime.auth.me(),
  ]);
  const usage = amendments.map((amendment) => {
    const linked = titles.filter(
      (title) => title.amendment_id === amendment.id && title.status !== 'cancelled',
    );
    const committed = linked.reduce((sum, row) => sum + Number(row.net_value || 0), 0);
    const settled = linked.reduce((sum, row) => sum + Number(row.settled_value || 0), 0);
    return {
      ...amendment,
      committed_value: committed,
      settled_value: settled,
      available_value: Number(amendment.approved_value || 0) - committed,
      titles_count: linked.length,
    };
  });
  return { amendments: usage, funding, titles, units, partnerships, plans, user };
}

export async function createParliamentaryAmendment({
  organizationId,
  payload,
  user,
  document = null,
}) {
  let uploaded = { file_uri: '', file_name: '' };
  if (document) uploaded = await uploadPrivatePdf(document);
  const createdAt = now();
  const amendment = await ethraData.ParliamentaryAmendment.create({
    ...payload,
    organization_id: organizationId,
    approved_value: Number(payload.approved_value || 0),
    transferred_value: Number(payload.transferred_value || 0),
    counterpart_value: Number(payload.counterpart_value || 0),
    capital_min_percent: Number(payload.capital_min_percent || 0),
    document_file_uri: uploaded.file_uri || '',
    document_file_name: uploaded.file_name || '',
    responsible_user_id: user.id,
    responsible_user_name: user.full_name || user.email,
    created_at: createdAt,
    updated_at: createdAt,
    status: payload.status || 'approved',
  });
  const funding = await ethraData.FundingSource.create({
    organization_id: organizationId,
    unit_id: payload.unit_id || '',
    partnership_id: payload.partnership_id || '',
    code: payload.code,
    name: 'Emenda ' + payload.code + ' — ' + payload.purpose,
    source_type: 'amendment',
    reference:
      payload.transferegov_reference ||
      payload.proposal_reference ||
      payload.author_reference ||
      payload.code,
    parliamentary_amendment_id: amendment.id,
    approved_value: Number(payload.approved_value || 0),
    status: ['closed', 'cancelled'].includes(payload.status) ? 'closed' : 'active',
    responsible_user_id: user.id,
    notes: 'Fonte criada automaticamente a partir da emenda ' + payload.code + '.',
  });
  await ethraData.ParliamentaryAmendment.update(amendment.id, {
    funding_source_id: funding.id,
    updated_at: now(),
  });
  await createActionSignature({
    organizationId,
    unitId: payload.unit_id || '',
    entityType: 'governance',
    entityId: amendment.id,
    actionType: 'parliamentary_amendment_created',
    actionLabel: 'Cadastro de emenda parlamentar e fonte vinculada',
    user,
    snapshot: {
      code: payload.code,
      year: payload.year,
      government_level: payload.government_level,
      author_name: payload.author_name,
      purpose: payload.purpose,
      approved_value: Number(payload.approved_value || 0),
      funding_source_id: funding.id,
    },
  });
  return { amendment: { ...amendment, funding_source_id: funding.id }, funding };
}

export async function updateParliamentaryAmendment({ amendment, patch, user }) {
  const payload = {
    ...patch,
    approved_value:
      patch.approved_value === undefined
        ? amendment.approved_value
        : Number(patch.approved_value || 0),
    transferred_value:
      patch.transferred_value === undefined
        ? amendment.transferred_value
        : Number(patch.transferred_value || 0),
    updated_at: now(),
  };
  await ethraData.ParliamentaryAmendment.update(amendment.id, payload);
  if (amendment.funding_source_id)
    await ethraData.FundingSource.update(amendment.funding_source_id, {
      name:
        'Emenda ' + (patch.code || amendment.code) + ' — ' + (patch.purpose || amendment.purpose),
      approved_value: payload.approved_value,
      status: ['closed', 'cancelled'].includes(patch.status || amendment.status)
        ? 'closed'
        : 'active',
    });
  await createActionSignature({
    organizationId: amendment.organization_id,
    unitId: amendment.unit_id || '',
    entityType: 'governance',
    entityId: amendment.id,
    actionType: 'parliamentary_amendment_updated',
    actionLabel: 'Atualização de emenda parlamentar',
    user,
    snapshot: payload,
  });
  return { ...amendment, ...payload };
}
