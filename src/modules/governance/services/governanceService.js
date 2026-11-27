import { readAll } from '@/platform/data/readAll';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import { ethraRuntime } from '@/platform/runtime';

const commandId = () =>
  `TRANSP-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
async function transparencyCommand(action, organizationId, payload) {
  const response = await ethraRuntime.functions.invoke('transparencyGateway', {
    action,
    organizationId,
    commandId: commandId(),
    payload,
  });
  const data = response?.data || response || {};
  if (data.error) throw new Error(data.error);
  return data;
}

const now = () => new Date().toISOString();

export async function loadGovernanceData({ organizationId, unitId }) {
  if (!organizationId || !unitId) throw new Error('Aguarde a unidade ativa.');
  const query = { organization_id: organizationId };
  const rows = await Promise.all(
    ['Partnership', 'WorkPlan', 'WorkPlanGoal', 'AccountabilityCycle', 'FundingSource'].map(
      (entity) => readAll(ethraData[entity], query),
    ),
  );
  const [partnerships, plans, goals, cycles, funding] = rows.map((list) =>
    list.filter((row) => !row.unit_id || row.unit_id === unitId),
  );
  return { partnerships, plans, goals, cycles, funding };
}

async function audit({
  organizationId,
  unitId = '',
  entityId,
  actionType,
  actionLabel,
  user,
  snapshot,
}) {
  return createActionSignature({
    organizationId,
    unitId,
    entityType: 'governance',
    entityId,
    actionType,
    actionLabel,
    user,
    snapshot,
  });
}

export async function createPartnership({ organizationId, payload, user }) {
  const row = await ethraData.Partnership.create({
    ...payload,
    organization_id: organizationId,
    responsible_user_id: user.id,
    status: 'active',
  });
  await audit({
    organizationId,
    unitId: row.unit_id || '',
    entityId: row.id,
    actionType: 'partnership_created',
    actionLabel: 'Cadastro de parceria pública',
    user,
    snapshot: {
      legal_regime: row.legal_regime,
      instrument_type: row.instrument_type,
      instrument_number: row.instrument_number,
      subject: row.subject,
      start_date: row.start_date,
      end_date: row.end_date,
      total_value: row.total_value,
    },
  });
  return row;
}

export async function createWorkPlan({ organizationId, payload, user }) {
  const row = await ethraData.WorkPlan.create({
    ...payload,
    organization_id: organizationId,
    responsible_user_id: user.id,
    status: 'active',
  });
  await audit({
    organizationId,
    unitId: row.unit_id || '',
    entityId: row.id,
    actionType: 'work_plan_created',
    actionLabel: 'Cadastro de plano de trabalho',
    user,
    snapshot: {
      partnership_id: row.partnership_id,
      code: row.code,
      title: row.title,
      version: row.version,
      start_date: row.start_date,
      end_date: row.end_date,
      approved_value: row.approved_value,
    },
  });
  return row;
}

export async function createWorkPlanGoal({ organizationId, payload, user }) {
  const row = await ethraData.WorkPlanGoal.create({
    ...payload,
    organization_id: organizationId,
    responsible_user_id: user.id,
    status: 'active',
  });
  await audit({
    organizationId,
    unitId: row.unit_id || '',
    entityId: row.id,
    actionType: 'work_plan_goal_created',
    actionLabel: 'Cadastro de meta do plano de trabalho',
    user,
    snapshot: {
      work_plan_id: row.work_plan_id,
      code: row.code,
      title: row.title,
      indicator: row.indicator,
      target_value: row.target_value,
      unit_measure: row.unit_measure,
    },
  });
  return row;
}

export async function createAccountabilityCycle({ organizationId, payload, user }) {
  const row = await ethraData.AccountabilityCycle.create({
    ...payload,
    organization_id: organizationId,
    responsible_user_id: user.id,
    status: 'preparation',
  });
  await audit({
    organizationId,
    unitId: row.unit_id || '',
    entityId: row.id,
    actionType: 'accountability_cycle_opened',
    actionLabel: 'Abertura de competência de prestação de contas',
    user,
    snapshot: {
      partnership_id: row.partnership_id,
      work_plan_id: row.work_plan_id,
      competence: row.competence,
      period_start: row.period_start,
      period_end: row.period_end,
      due_date: row.due_date,
    },
  });
  return row;
}

export async function createFundingSource({ organizationId, payload, user }) {
  const row = await ethraData.FundingSource.create({
    ...payload,
    organization_id: organizationId,
    responsible_user_id: user.id,
    status: 'active',
  });
  await audit({
    organizationId,
    unitId: row.unit_id || '',
    entityId: row.id,
    actionType: 'funding_source_created',
    actionLabel: 'Cadastro de fonte de recurso',
    user,
    snapshot: {
      partnership_id: row.partnership_id,
      code: row.code,
      name: row.name,
      source_type: row.source_type,
      reference: row.reference,
      approved_value: row.approved_value,
    },
  });
  return row;
}

export async function loadPublicationQueue() {
  return ethraData.PublicationQueue.list('-fact_date', 500);
}

export async function loadTransparencyWorkspace() {
  const [queue, contracts, documents, partnerships] = await Promise.all([
    loadPublicationQueue(),
    ethraData.Contract.list(),
    ethraData.InstitutionalDocument.list(),
    ethraData.Partnership.list(),
  ]);
  return { queue, contracts, documents, partnerships };
}

export async function queuePublication({
  organizationId,
  unitId = '',
  partnershipId = '',
  sourceEntityType,
  sourceEntityId,
  title,
  category = '',
  factDate = '',
  dueDate = '',
  fileUri = '',
  fileName = '',
  tceStatus = 'pending',
  sghStatus = 'not_applicable',
  user,
  notes = '',
}) {
  // Queueing is decided on the server by the transparency.manage permission.
  void user;
  const data = await transparencyCommand('queue', organizationId, {
    unit_id: unitId,
    partnership_id: partnershipId,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
    title,
    category,
    fact_date: factDate,
    due_date: dueDate,
    file_uri: fileUri,
    file_name: fileName,
    tce_status: tceStatus,
    sgh_status: sghStatus,
    notes,
  });
  return data.row;
}

export async function updatePublicationStatus({
  row,
  status,
  portalReference = '',
  tceStatus = undefined,
  sghStatus = undefined,
  tceReference = undefined,
  sghReference = undefined,
  notes = '',
  user = null,
}) {
  void user; // the server identifies who acts from the session
  // Approval and publication are checked on the server (permission and stage order) and signed.
  const data = await transparencyCommand('update_status', row.organization_id, {
    id: row.id,
    status,
    portal_reference: portalReference,
    tce_status: tceStatus,
    sgh_status: sghStatus,
    tce_reference: tceReference,
    sgh_reference: sghReference,
    notes,
  });
  return data.row;
}

export async function createGovernanceAllocation({
  organizationId,
  unitId = '',
  partnershipId,
  workPlanId = '',
  goalId = '',
  fundingSourceId = '',
  sourceEntityType,
  sourceEntityId,
  referenceNumber = '',
  allocatedValue = 0,
  user,
  notes = '',
}) {
  const existing = await ethraData.GovernanceAllocation.filter({
    organization_id: organizationId,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
  });
  if (existing.length) {
    const current = existing[0];
    await ethraData.GovernanceAllocation.update(current.id, {
      partnership_id: partnershipId,
      work_plan_id: workPlanId,
      goal_id: goalId,
      funding_source_id: fundingSourceId,
      reference_number: referenceNumber,
      allocated_value: Number(allocatedValue || 0),
      notes: String(notes || '').trim(),
    });
    await audit({
      organizationId,
      unitId,
      entityId: current.id,
      actionType: 'governance_allocation_updated',
      actionLabel: 'Atualização de vínculo de execução à parceria pública',
      user,
      snapshot: {
        partnership_id: partnershipId,
        work_plan_id: workPlanId,
        goal_id: goalId,
        funding_source_id: fundingSourceId,
        source_entity_type: sourceEntityType,
        source_entity_id: sourceEntityId,
        allocated_value: Number(allocatedValue || 0),
      },
    });
    return {
      ...current,
      partnership_id: partnershipId,
      work_plan_id: workPlanId,
      goal_id: goalId,
      funding_source_id: fundingSourceId,
      reference_number: referenceNumber,
      allocated_value: Number(allocatedValue || 0),
      notes: String(notes || '').trim(),
    };
  }
  const row = await ethraData.GovernanceAllocation.create({
    organization_id: organizationId,
    unit_id: unitId,
    partnership_id: partnershipId,
    work_plan_id: workPlanId,
    goal_id: goalId,
    funding_source_id: fundingSourceId,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
    reference_number: referenceNumber,
    allocated_value: Number(allocatedValue || 0),
    created_by_id: user.id,
    created_at: now(),
    notes: String(notes || '').trim(),
  });
  await audit({
    organizationId,
    unitId,
    entityId: row.id,
    actionType: 'governance_allocation_created',
    actionLabel: 'Vínculo de execução à parceria pública',
    user,
    snapshot: {
      partnership_id: partnershipId,
      work_plan_id: workPlanId,
      goal_id: goalId,
      funding_source_id: fundingSourceId,
      source_entity_type: sourceEntityType,
      source_entity_id: sourceEntityId,
      allocated_value: Number(allocatedValue || 0),
    },
  });
  return row;
}
