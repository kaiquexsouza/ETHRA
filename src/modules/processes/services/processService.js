import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { normalize } from '../config/processRouting';

const RETIRED_PRESENTATION_PROCESS_NUMBERS = new Set([
  'CEMAB-2026-DEMO-001',
  'CEMAB-2026-DEMO-CONTRATO-001',
  'HMIAB-2026-000002',
]);
const presentationProcesses = (rows = []) =>
  rows.filter((row) => !RETIRED_PRESENTATION_PROCESS_NUMBERS.has(row.protocol_number));

/**
 * Year, type, status and order are applied by the server. At most `limit` rows come
 * back; `truncated` means more exist and the screen must say so (never silent).
 */
export async function loadProtocolsContext({
  unitId = '',
  previewPermissions = undefined,
  year = '',
  type = '',
  status = '',
  order = 'created_desc',
} = {}) {
  if (!unitId) throw new Error('Aguarde a unidade ativa no topo.');
  const response = await ethraRuntime.functions.invoke('processInboxGateway', {
    action: 'list_protocols',
    unitId,
    year,
    type,
    status,
    order,
    ...(previewPermissions ? { previewPermissions } : {}),
  });
  const data = response?.data ?? response;
  if (data?.error || !Array.isArray(data?.processes))
    throw new Error(data?.error || 'Não foi possível carregar a lista de protocolos.');
  return {
    processes: presentationProcesses(data.processes),
    truncated: Boolean(data.truncated),
    limit: Number(data.limit || 0),
  };
}

export async function loadProcessModuleContext(processType) {
  const [processes, units] = await Promise.all([
    ethraData.Process.filter({ process_type: processType }),
    ethraData.Unit.filter({ status: 'active' }),
  ]);
  return { processes: presentationProcesses(processes), units };
}

export async function loadProcessDetailContext(processId) {
  const [processes, movements, signatures, units, departments, funding, amendments, user] =
    await Promise.all([
      ethraData.Process.filter({ id: processId }),
      ethraData.ProcessMovement.filter({ process_id: processId }),
      ethraData.ActionSignature.filter({ process_id: processId }),
      ethraData.Unit.list(),
      ethraData.Department.list(),
      ethraData.FundingSource.list(),
      ethraData.ParliamentaryAmendment.list(),
      ethraRuntime.auth.me(),
    ]);
  return {
    process: processes[0] || null,
    movements: [...movements].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)),
    signatures: [...signatures].sort((a, b) => Date.parse(b.signed_at) - Date.parse(a.signed_at)),
    units,
    departments,
    funding,
    amendments,
    user,
  };
}

export async function loadNewProcessContext() {
  const [
    units,
    departments,
    users,
    positions,
    routingRules,
    uoms,
    partnerships,
    plans,
    goals,
    funding,
    amendments,
    user,
  ] = await Promise.all([
    ethraData.Unit.filter({ status: 'active' }),
    ethraData.Department.filter({ status: 'active' }),
    ethraData.User.list(),
    ethraData.OrganizationalPosition.filter({ status: 'active' }),
    ethraData.WorkflowRoutingRule.filter({ status: 'active' }),
    ethraData.UnitOfMeasure.filter({ status: 'active' }),
    ethraData.Partnership.filter({ status: 'active' }),
    ethraData.WorkPlan.filter({ status: 'active' }),
    ethraData.WorkPlanGoal.filter({ status: 'active' }),
    ethraData.FundingSource.filter({ status: 'active' }),
    ethraData.ParliamentaryAmendment.filter({
      status: { $in: ['approved', 'available', 'executing'] },
    }),
    ethraRuntime.auth.me(),
  ]);
  return {
    units,
    departments,
    users: users.filter((x) => x.status !== 'inactive'),
    positions,
    routingRules,
    uoms,
    governance: { partnerships, plans, goals, funding, amendments },
    user,
  };
}

export function resolveInitialProcessForm({
  units,
  departments,
  routingRules,
  user,
  preferredUnitId = '',
}) {
  const preferredUnit = units.some((unit) => unit.id === preferredUnitId)
    ? preferredUnitId
    : units[0]?.id || '';
  const requesterDepartmentId =
    user?.department_id && departments.some((x) => x.id === user.department_id)
      ? user.department_id
      : '';
  const purchaseRule = routingRules.find((r) => r.process_type === 'purchase');
  const targetId =
    purchaseRule?.destination_department_id ||
    departments.find((x) => normalize(x.name) === 'compras')?.id ||
    '';
  return { preferredUnit, requesterDepartmentId, targetId };
}

export { resolveProcessApproval, resolveRoutingTargets } from '../config/processRouting';

export async function createProcessRequest({ form, requestItems = [], commandId }) {
  const response = await ethraRuntime.functions.invoke('secureProcessAction', {
    action: 'create_process',
    commandId,
    form,
    requestItems,
  });
  const data = response?.data ?? response;
  if (data?.error || !data?.process?.id)
    throw new Error(data?.error || 'Não foi possível concluir a abertura do protocolo.');
  window.dispatchEvent(new CustomEvent('ethra:process-changed'));
  return data;
}

export async function createUnitOfMeasure({ organizationId, code, label, user }) {
  return ethraData.UnitOfMeasure.create({
    organization_id: organizationId,
    code: String(code || '').toUpperCase(),
    label,
    status: 'active',
    created_by_id: user.id,
    created_by_name: user.full_name || user.email,
  });
}
