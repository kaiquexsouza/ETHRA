export function getDepartmentAncestorIds(departmentId, departments = []) {
  const byId = new Map(departments.map((item) => [item.id, item]));
  const start = byId.get(departmentId);
  if (!start?.organization_id) return [];
  const result = [];
  const seen = new Set();
  let current = start;
  while (current) {
    if (seen.has(current.id) || current.organization_id !== start.organization_id) return [];
    seen.add(current.id);
    result.push(current.id);
    if (!current.parent_department_id) break;
    current = byId.get(current.parent_department_id);
    if (!current) return [];
  }
  return result;
}

export function getAssignablePositions(departmentId, departments = [], positions = []) {
  if (!departmentId) return [];
  const organizationId = departments.find(
    (department) => department.id === departmentId,
  )?.organization_id;
  const allowedDepartments = new Set(getDepartmentAncestorIds(departmentId, departments));
  return positions.filter(
    (position) =>
      position.organization_id === organizationId && allowedDepartments.has(position.department_id),
  );
}
