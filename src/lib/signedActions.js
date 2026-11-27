import { ethraRuntime } from '@/platform/runtime';

const labels = {
  created: 'Criação do processo',
  forwarded: 'Encaminhamento do processo',
  coordinator_approved: 'Liberação pelo coordenador do setor solicitante',
  coordinator_rejected: 'Reprovação pelo coordenador do setor solicitante',
  coordinator_returned: 'Devolução pelo coordenador do setor solicitante',
  approved: 'Aprovação da solicitação',
  rejected: 'Reprovação da solicitação',
  returned: 'Devolução para correção',
  corrected: 'Correção e reenvio',
  stage_changed: 'Alteração de etapa',
  comment: 'Registro de observação',
  document_added: 'Inclusão de documento',
  updated: 'Alteração de registro',
  purchase_item_added: 'Inclusão de item da compra',
  quotation_added: 'Registro de cotação',
  quotation_map_generated: 'Geração do mapa de cotação',
  quotation_map_approved: 'Aprovação do mapa de cotação',
};

const commandId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
const unwrap = (response) => response?.data || response;

/**
 * Registra assinatura e cadeia de auditoria no backend.
 * O hash não é mais calculado no navegador: a função secureAudit usa a sessão
 * autenticada recebida pelo servidor e acrescenta o evento ao ledger encadeado.
 */
export async function createActionSignature({
  organizationId,
  unitId = '',
  entityType = 'other',
  entityId,
  processId = '',
  movementId = '',
  actionType,
  actionLabel,
  user,
  signedAt = new Date().toISOString(),
  snapshot = {},
}) {
  if (!user || !organizationId || !entityId || !actionType)
    throw new Error('Dados insuficientes para registrar a ação auditável.');
  const response = await ethraRuntime.functions.invoke('secureAudit', {
    organizationId,
    unitId,
    entityType,
    entityId,
    processId,
    movementId,
    actionType,
    actionLabel: actionLabel || labels[actionType] || actionType,
    signedAt,
    snapshot,
    commandId: commandId('AUD'),
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data?.signature || data;
}

/**
 * Toda mudança relevante de estado do processo passa pelo backend.
 * O servidor valida perfil/etapa, aplica uma lista branca de campos, registra
 * movimentação, assinatura e ledger e possui idempotência por commandId.
 */
export async function signedProcessMovement({
  process,
  user,
  movementType,
  note = '',
  patch = {},
  actionLabel,
  snapshot = {},
  updateProcess = true,
}) {
  if (!process || !user) throw new Error('Usuário ou processo indisponível para registrar a ação.');
  const response = await ethraRuntime.functions.invoke('secureProcessAction', {
    processId: process.id,
    commandId: commandId('PROC'),
    movementType,
    note,
    patch,
    actionLabel: actionLabel || labels[movementType] || movementType,
    snapshot,
    updateProcess,
    // Lets the server refuse a decision taken on a screen that is already stale.
    ...(updateProcess && process.current_stage !== undefined
      ? { expectedStage: process.current_stage || '' }
      : {}),
  });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('ethra:process-changed'));
  return data;
}

export async function signRelatedAction({
  process,
  user,
  actionType,
  actionLabel,
  entityType = 'process',
  entityId,
  snapshot = {},
}) {
  return createActionSignature({
    organizationId: process.organization_id,
    unitId: process.unit_id || '',
    entityType,
    entityId: entityId || process.id,
    processId: process.id,
    actionType,
    actionLabel,
    user,
    snapshot,
  });
}
