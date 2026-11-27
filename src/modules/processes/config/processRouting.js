export const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export function resolveProcessApproval({ requesterDepartment, departments, positions, users }) {
  if (!requesterDepartment) return { user: null, label: '', position: null, required: false };
  const required =
    requesterDepartment.approval_required !== false && requesterDepartment.approval_mode !== 'none';
  const ownPosition =
    positions.find((p) => p.id === requesterDepartment.responsible_position_id) ||
    positions.find((p) => p.department_id === requesterDepartment.id && p.can_approve_requests);
  const parentDepartment = departments.find(
    (d) => d.id === requesterDepartment.parent_department_id,
  );
  const parentPosition = parentDepartment
    ? positions.find((p) => p.id === parentDepartment.responsible_position_id) ||
      positions.find((p) => p.department_id === parentDepartment.id && p.can_approve_requests)
    : null;
  const useParent = requesterDepartment.approval_mode === 'parent_head';
  const position = useParent ? parentPosition || ownPosition : ownPosition;
  const configuredId =
    position?.holder_user_id ||
    requesterDepartment.approval_user_id ||
    requesterDepartment.coordinator_user_id ||
    '';
  const linkedUser = users.find((u) => u.id === configuredId) || null;
  const label =
    position?.title ||
    (useParent && parentDepartment
      ? `Chefia de ${parentDepartment.name}`
      : `Chefia de ${requesterDepartment.name}`);
  return { user: linkedUser, label, position, required };
}

export function resolveRoutingTargets({ processType, routingRules, departments }) {
  const rule = routingRules.find((r) => r.process_type === processType);
  if (rule) {
    const target = departments.find((d) => d.id === rule.destination_department_id);
    return target ? [target] : [];
  }
  const expected = processType === 'purchase' ? 'compras' : 'contratos';
  const exact = departments.filter((d) => normalize(d.name) === expected);
  return exact.length ? exact : departments;
}
