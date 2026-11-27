/** Local-development persistence policies. Gateways remain responsible for domain authorization. */
export const fail = (message, status = 400, code = 'ETHRA_LOCAL_DATA_INVALID') =>
  Object.assign(new Error(message), { status, code });

export const gatewayOnlyEntities = new Set([
  // Demands and tasks: visibility depends on hierarchy and assignment (workTasksGateway).
  'WorkDemand',
  'WorkTask',
  'WorkTaskEvent',
  'Patient',
  'ClinicalVisit',
  'ClinicalRecord',
  'ClinicalAccessLog',
  'BreakGlassAccess',
  'RegulationRequest',
  'RegulationEvent',
  'CareAppointment',
  'CareAuthorization',
  'CareAuthorizationUsage',
  'CareOperationEvent',
  'CareResource',
  'CareScheduleSlot',
  'BedOccupancy',
  'BedResource',
  'SurgicalCase',
  'BillingBatch',
  'BillingCompetence',
  'BillingCompetenceEvent',
  'BillingEvent',
  'BillingImportJob',
  'BillingImportRecordLink',
  'BillingTransmission',
  'BillingValidationIssue',
  'ContractBillingEntry',
  'HealthProfessional',
  'ProfessionalEngagement',
  'UserSession',
]);

// These records only change through existing commands, signatures and ledgers.
const gatewayOnlyWrites = new Set([
  'InventoryBalance',
  'InventoryBatch',
  'InventoryMovement',
  'InventoryCount',
  'InventoryCountItem',
  'InventoryPurchaseReceipt',
  'InventoryPurchaseReceiptLine',
  'FinancialTitle',
  'FinancialSettlement',
  'CommandExecution',
  'AuditLedgerEvent',
  'CortexQueryAudit',
  // Queue, approval and publication go through transparencyGateway (transparency.manage).
  'PublicationQueue',
]);

const selfEditableUserFields = new Set(['full_name', 'phone', 'last_access_at']);
const administratorEditableUserFields = new Set([
  ...selfEditableUserFields,
  'status',
  'organization_id',
  'department_id',
  'position_id',
  'job_title',
  'access_profile_id',
]);

export function requireActor(user, serviceRole = false) {
  if (serviceRole) return;
  if (!user?.id) throw fail('Sessão autenticada necessária.', 401, 'ETHRA_SESSION_REQUIRED');
  if (user.status === 'inactive') throw fail('Usuário inativo.', 403, 'ETHRA_ACCESS_DENIED');
}

export function assertDirectOperation(entityName, operation, user, patch, serviceRole) {
  requireActor(user, serviceRole);
  if (serviceRole) return;
  if (gatewayOnlyEntities.has(entityName))
    throw fail(
      'Este domínio exige seu gateway autorizado, finalidade de uso e auditoria.',
      403,
      'ETHRA_GATEWAY_REQUIRED',
    );
  if (operation !== 'read' && gatewayOnlyWrites.has(entityName))
    throw fail('Esta alteração exige o comando do domínio.', 403, 'ETHRA_GATEWAY_REQUIRED');
  if (entityName !== 'User' || operation === 'read') return;
  if (operation !== 'update')
    throw fail('Contas são administradas pelo serviço de autenticação.', 403);
  const allowed = user.role === 'admin' ? administratorEditableUserFields : selfEditableUserFields;
  if (Object.keys(patch || {}).some((field) => !allowed.has(field)))
    throw fail('Campos de autenticação/acesso não autorizados nesta operação.', 403);
}

const literal = (allowed) => ({ sql: allowed ? '1' : '0', params: [] });
export function combineSql(parts, operator = 'AND') {
  if (!parts.length) return literal(operator === 'AND');
  return {
    sql: '(' + parts.map((part) => '(' + part.sql + ')').join(' ' + operator + ' ') + ')',
    params: parts.flatMap((part) => part.params),
  };
}

function resolveUserValue(value, user) {
  if (typeof value !== 'string' || !value.includes('{{')) return value;
  const match = /^\{\{user\.(?:data\.)?([A-Za-z_][A-Za-z0-9_]*)\}\}$/.exec(value);
  if (!match) return undefined;
  return user?.[match[1]];
}

/** Translate the RLS subset present in the exported schemas; unsupported forms deny. */
export function compileRowPolicy(policy, user, compileQuery) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) return literal(false);
  const parts = [];
  for (const [key, value] of Object.entries(policy)) {
    if (key === '$or' || key === '$and') {
      if (!Array.isArray(value) || !value.length) return literal(false);
      parts.push(
        combineSql(
          value.map((branch) => compileRowPolicy(branch, user, compileQuery)),
          key === '$or' ? 'OR' : 'AND',
        ),
      );
    } else if (key === 'user_condition') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return literal(false);
      const entries = Object.entries(value);
      parts.push(
        literal(
          entries.length > 0 &&
            entries.every(([field, expected]) =>
              ['id', 'role', 'email', 'status'].includes(field)
                ? user?.[field] !== undefined && user[field] === expected
                : false,
            ),
        ),
      );
    } else if (key === 'id' || /^data\.[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      const resolved = resolveUserValue(value, user);
      if (resolved === undefined || resolved === null || resolved === '') {
        parts.push(literal(false));
      } else {
        try {
          parts.push(compileQuery({ [key.replace(/^data\./, '')]: resolved }));
        } catch {
          return literal(false);
        }
      }
    } else {
      return literal(false);
    }
  }
  // An absent/empty rule must never accidentally become public access.
  return parts.length ? combineSql(parts) : literal(false);
}

export function compileUserPolicy(operation, user, compileQuery) {
  if (operation === 'read' && user?.role === 'admin') return literal(true);
  if (operation === 'read' || operation === 'update') {
    if (user?.role === 'admin') return literal(true);
    return compileQuery({ id: user?.id || '__invalid_actor__' });
  }
  return literal(false);
}
