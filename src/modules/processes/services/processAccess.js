export function getDepartmentTreeIds(rootDepartmentId, departments = []) {
  if (!rootDepartmentId) return [];
  const result = new Set([rootDepartmentId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const department of departments) {
      if (
        department.parent_department_id &&
        result.has(department.parent_department_id) &&
        !result.has(department.id)
      ) {
        result.add(department.id);
        changed = true;
      }
    }
  }
  return [...result];
}

export function buildProcessAccessScope({
  user,
  permissions = [],
  departments = [],
  positions = [],
}) {
  if (!user) return { all: false, departmentIds: [], processTypes: [] };
  if (permissions.includes('*') || permissions.includes('audit.view')) {
    return { all: true, departmentIds: [], processTypes: ['purchase', 'contracting'] };
  }

  const position =
    positions.find((item) => item.id === user.position_id) ||
    positions.find((item) => item.holder_user_id === user.id) ||
    null;
  const approvalScope = position?.approval_scope || 'none';
  const baseDepartmentId = position?.department_id || user.department_id || '';
  let departmentIds = baseDepartmentId ? [baseDepartmentId] : [];

  if (approvalScope === 'organization')
    return { all: true, departmentIds: [], processTypes: ['purchase', 'contracting'] };
  if (approvalScope === 'department_tree')
    departmentIds = getDepartmentTreeIds(baseDepartmentId, departments);

  const processTypes = [];
  if (
    permissions.includes('purchase.manage') ||
    permissions.includes('purchase.approve') ||
    permissions.includes('finance.manage')
  )
    processTypes.push('purchase');
  if (
    permissions.includes('contract.manage') ||
    permissions.includes('contract.approve') ||
    permissions.includes('legal.opinion.create') ||
    permissions.includes('finance.manage')
  )
    processTypes.push('contracting');

  return {
    all: false,
    departmentIds: [...new Set(departmentIds)],
    processTypes: [...new Set(processTypes)],
  };
}

export function canViewProcess(process, scope, user) {
  if (!process || !user) return false;
  if (scope?.all) return true;
  if (
    process.requester_user_id === user.id ||
    process.current_responsible_user_id === user.id ||
    process.coordinator_user_id === user.id
  )
    return true;
  if (
    scope?.departmentIds?.includes(process.requester_department_id) ||
    scope?.departmentIds?.includes(process.current_department_id)
  )
    return true;
  if (scope?.processTypes?.includes(process.process_type)) return true;
  return false;
}

export function filterVisibleProcesses(processes = [], scope, user) {
  return processes.filter((process) => canViewProcess(process, scope, user));
}
