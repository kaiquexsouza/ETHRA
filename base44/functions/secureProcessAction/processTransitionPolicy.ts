// Server-side workflow guard for secureProcessAction.
//
// The browser proposes a movement (type + patch). This module decides whether the
// authenticated actor may perform it from the CURRENT persisted state. It never
// trusts the stage, department or status sent by the client: every decision is
// revalidated here, inside the per-process lock, before anything is written.
//
// Keep the edges aligned with src/modules/processes/config/processConfig.js.

export const NOTE_MIN_LENGTH = 10;

const fail = (message: string, status = 403) => Object.assign(new Error(message), { status });

const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);
const hasAny = (permissions: string[], codes: string[]) =>
  codes.some((code) => has(permissions, code));

// Fields that describe the workflow position of a process. A patch touching any
// of them is a transition and must match a rule below.
export const WORKFLOW_FIELDS = [
  'status',
  'current_stage',
  'current_department_id',
  'current_responsible_user_id',
  'coordinator_approval_status',
  'coordinator_approved_by_user_id',
  'coordinator_approved_by_name',
  'coordinator_approved_at',
  'returned_reason',
  'rejection_reason',
  'closed_at',
];

type Edge = { from: string; to: string[]; permissions: string[] | 'attestation' };

const PURCHASE_ROLES = ['purchase.manage', 'purchase.approve'];
const FINANCE_ROLES = ['finance.manage'];
const INVENTORY_ROLES = ['inventory.manage', 'inventory.approve'];
const CONTRACT_ROLES = ['contract.manage', 'contract.approve'];
const LEGAL_ROLES = ['legal.opinion.create'];

// Forward edges executed through movementType "stage_changed".
export const STAGE_EDGES: Record<string, Edge[]> = {
  purchase: [
    { from: 'pricing', to: ['quotations', 'supplier_documents'], permissions: PURCHASE_ROLES },
    { from: 'quotations', to: ['pricing', 'supplier_documents'], permissions: PURCHASE_ROLES },
    { from: 'supplier_documents', to: ['purchase_completed'], permissions: PURCHASE_ROLES },
    { from: 'purchase_completed', to: ['finance_processing'], permissions: PURCHASE_ROLES },
    { from: 'finance_processing', to: ['awaiting_delivery'], permissions: FINANCE_ROLES },
    {
      from: 'awaiting_delivery',
      to: ['receiving', 'awaiting_attestation'],
      permissions: INVENTORY_ROLES,
    },
    { from: 'receiving', to: ['awaiting_attestation'], permissions: INVENTORY_ROLES },
    { from: 'awaiting_attestation', to: ['finance_payment'], permissions: 'attestation' },
  ],
  contracting: [
    { from: 'market_research', to: ['contract_documents'], permissions: CONTRACT_ROLES },
    { from: 'contract_documents', to: ['draft'], permissions: CONTRACT_ROLES },
    { from: 'draft', to: ['legal_review'], permissions: CONTRACT_ROLES },
    { from: 'legal_review', to: ['formalization', 'legal_adjustment'], permissions: LEGAL_ROLES },
    { from: 'legal_adjustment', to: ['legal_review'], permissions: CONTRACT_ROLES },
    { from: 'formalization', to: ['signatures'], permissions: CONTRACT_ROLES },
    { from: 'signatures', to: ['contract_monitoring'], permissions: CONTRACT_ROLES },
    { from: 'contract_monitoring', to: ['renewal', 'closed'], permissions: CONTRACT_ROLES },
    { from: 'renewal', to: ['contract_monitoring', 'closed'], permissions: CONTRACT_ROLES },
  ],
};

// Sector returns (devoluções) that send the process back to a specific, allowed
// earlier stage. The reason is mandatory and the destination is never free text.
export const RETURN_EDGES: Record<string, Edge[]> = {
  purchase: [
    {
      from: 'finance_processing',
      to: ['purchase_completed', 'supplier_documents'],
      permissions: FINANCE_ROLES,
    },
  ],
  contracting: [],
};

export function allowedStageTargets(processType: string, fromStage: string) {
  return (STAGE_EDGES[processType] || [])
    .filter((edge) => edge.from === fromStage)
    .flatMap((edge) => edge.to);
}

export function allowedReturnTargets(processType: string, fromStage: string) {
  return (RETURN_EDGES[processType] || [])
    .filter((edge) => edge.from === fromStage)
    .flatMap((edge) => edge.to);
}

function requireNote(note: string, what: string) {
  if (String(note || '').trim().length < NOTE_MIN_LENGTH)
    throw fail(
      `${what} exige motivo com pelo menos ${NOTE_MIN_LENGTH} caracteres, registrado na trilha do processo.`,
      400,
    );
}

function touchesWorkflow(patch: any) {
  return Object.keys(patch || {}).some((key) => WORKFLOW_FIELDS.includes(key));
}

export type TransitionInput = {
  process: any;
  user: any;
  permissions: string[];
  movementType: string;
  patch: any;
  note: string;
  updateProcess: boolean;
  departments: any[];
  canAct: boolean;
};

export type TransitionDecision = {
  kind: 'annotation' | 'decision' | 'edge' | 'return' | 'correction' | 'admin_override';
  administrativeOverride: boolean;
  extraFields: string[];
};

/**
 * Throws an Error with an HTTP status when the movement is not allowed.
 * Returns metadata the caller records in the movement/audit snapshot.
 */
export function evaluateProcessTransition(input: TransitionInput): TransitionDecision {
  const { process, user, permissions, movementType, note, departments } = input;
  const patch = input.patch || {};
  const admin = user?.role === 'admin';
  const stage = String(process.current_stage || '');
  const type = String(process.process_type || '');
  const targetStage = patch.current_stage === undefined ? stage : String(patch.current_stage);
  const departmentById = (id: string) => departments.find((row: any) => row.id === id) || null;

  if (['rejected', 'cancelled'].includes(process.status) || ['paid', 'closed'].includes(stage)) {
    if (input.updateProcess && touchesWorkflow(patch))
      throw fail('Processo encerrado não aceita nova movimentação de etapa.', 409);
  }

  if (patch.current_department_id && !departmentById(String(patch.current_department_id))?.id)
    throw fail('Setor de destino inexistente ou de outra organização.', 400);

  // Annotations (document_added, comment, updated without workflow fields).
  if (!input.updateProcess || !touchesWorkflow(patch)) {
    if (input.updateProcess && Object.keys(patch).length && movementType !== 'corrected')
      throw fail('Alteração de campos não permitida por este comando.', 400);
    if (!input.canAct)
      throw fail('Seu perfil não possui permissão para registrar ações neste processo.', 403);
    return { kind: 'annotation', administrativeOverride: false, extraFields: [] };
  }

  // ---- Origin approval (chefia do setor solicitante) -----------------------
  if (
    ['coordinator_approved', 'coordinator_returned', 'coordinator_rejected'].includes(movementType)
  ) {
    if (stage !== 'coordinator_approval' || process.status !== 'pending_coordinator_approval')
      throw fail('A solicitação não está aguardando liberação hierárquica.', 409);
    const designated = String(process.coordinator_user_id || '');
    const isDesignated =
      designated && designated === user.id && has(permissions, 'process.approve.origin');
    if (!isDesignated && !admin)
      throw fail(
        'Somente a chefia responsável prevista para o setor solicitante pode decidir esta liberação.',
        403,
      );
    const override = !isDesignated && admin;
    if (override) requireNote(note, 'A liberação administrativa excepcional');
    if (movementType === 'coordinator_approved') {
      if (targetStage !== 'department_analysis')
        throw fail(
          'A liberação encaminha o processo somente para análise do setor de destino.',
          400,
        );
      if (
        process.target_department_id &&
        patch.current_department_id &&
        patch.current_department_id !== process.target_department_id
      )
        throw fail(
          'O encaminhamento deve seguir para o setor de destino definido no protocolo.',
          400,
        );
      if (
        patch.coordinator_approved_by_user_id &&
        patch.coordinator_approved_by_user_id !== user.id
      )
        throw fail('A liberação deve ser registrada em nome de quem a executou.', 400);
      if (patch.status && !['in_review', 'in_progress', 'approved'].includes(patch.status))
        throw fail('Situação incompatível com a liberação.', 400);
    } else {
      requireNote(note, movementType === 'coordinator_returned' ? 'A devolução' : 'A reprovação');
      const expected = movementType === 'coordinator_returned' ? 'returned' : 'rejected';
      if (patch.status !== expected) throw fail('Situação incompatível com a decisão.', 400);
      if (targetStage !== 'coordinator_approval')
        throw fail('A decisão da chefia não pode alterar a etapa do processo.', 400);
    }
    return { kind: 'decision', administrativeOverride: override, extraFields: [] };
  }

  // ---- Destination analysis (Compras / Contratos) --------------------------
  if (
    ['approved', 'rejected', 'returned'].includes(movementType) &&
    stage === 'department_analysis'
  ) {
    const destinationPermission = type === 'purchase' ? 'purchase.approve' : 'contract.approve';
    const current = departmentById(String(process.current_department_id || ''));
    const inSector = Boolean(
      current &&
        (user.department_id === current.id ||
          user.department_id === current.parent_department_id ||
          user.id === current.approval_user_id ||
          user.id === current.coordinator_user_id),
    );
    if (!admin && !(has(permissions, destinationPermission) && inSector))
      throw fail(
        'Somente usuários com alçada do setor de destino podem decidir esta análise.',
        403,
      );
    if (movementType === 'approved') {
      const next = type === 'purchase' ? 'pricing' : 'market_research';
      if (targetStage !== next) throw fail('A aprovação segue somente para a próxima etapa.', 400);
    } else {
      requireNote(note, movementType === 'returned' ? 'A devolução' : 'A reprovação');
      if (movementType === 'returned') {
        if (patch.status !== 'returned') throw fail('Situação incompatível com a devolução.', 400);
        if (
          patch.current_department_id &&
          patch.current_department_id !== process.requester_department_id
        )
          throw fail('A devolução da análise retorna somente ao setor solicitante.', 400);
      } else if (patch.status !== 'rejected') throw fail('Situação incompatível.', 400);
      if (targetStage !== stage) throw fail('A decisão não pode alterar a etapa.', 400);
    }
    return { kind: 'decision', administrativeOverride: false, extraFields: [] };
  }

  // ---- Sector-to-sector return (e.g. Financeiro → Compras) -----------------
  if (movementType === 'returned') {
    const edge = (RETURN_EDGES[type] || []).find((row) => row.from === stage);
    if (!edge) throw fail('Esta etapa não admite devolução a outro setor.', 409);
    if (!edge.to.includes(targetStage))
      throw fail(
        `Destino de devolução não permitido. Destinos aceitos: ${edge.to.join(', ')}.`,
        400,
      );
    if (!admin && !hasAny(permissions, edge.permissions as string[]))
      throw fail('Seu perfil não possui alçada para devolver nesta etapa.', 403);
    requireNote(note, 'A devolução');
    if (patch.status && !['in_progress', 'returned'].includes(patch.status))
      throw fail('Situação incompatível com a devolução.', 400);
    return { kind: 'return', administrativeOverride: false, extraFields: [] };
  }

  // ---- Correction and resubmission by the requester ------------------------
  if (movementType === 'corrected') {
    if (process.status !== 'returned')
      throw fail('Somente solicitações devolvidas podem ser corrigidas e reenviadas.', 409);
    if (!admin && process.requester_user_id !== user.id)
      throw fail('Somente o solicitante pode corrigir e reenviar a solicitação.', 403);
    if (targetStage !== 'coordinator_approval')
      throw fail('O reenvio retorna para nova liberação hierárquica.', 400);
    if (
      patch.current_department_id &&
      patch.current_department_id !== process.requester_department_id
    )
      throw fail('O reenvio parte do setor solicitante.', 400);
    if (
      patch.current_responsible_user_id &&
      patch.current_responsible_user_id !== process.coordinator_user_id
    )
      throw fail('O reenvio retorna para a chefia prevista no protocolo.', 400);
    if (patch.status !== 'pending_coordinator_approval')
      throw fail('Situação incompatível com o reenvio.', 400);
    return {
      kind: 'correction',
      administrativeOverride: false,
      extraFields: ['subject', 'description'],
    };
  }

  // ---- Forward stage edges --------------------------------------------------
  if (movementType === 'stage_changed') {
    const edge = (STAGE_EDGES[type] || []).find(
      (row) => row.from === stage && row.to.includes(targetStage),
    );
    if (edge) {
      if (process.status === 'returned')
        throw fail('Processo devolvido aguarda correção antes de avançar.', 409);
      const allowed =
        admin ||
        (edge.permissions === 'attestation'
          ? input.canAct
          : hasAny(permissions, edge.permissions as string[]));
      if (!allowed)
        throw fail('Seu perfil não possui alçada para executar esta etapa do processo.', 403);
      if (patch.status && !['in_progress', 'in_review', 'approved'].includes(patch.status))
        throw fail('Situação incompatível com o avanço de etapa.', 400);
      return { kind: 'edge', administrativeOverride: false, extraFields: [] };
    }
    if (admin) {
      requireNote(note, 'A movimentação administrativa fora do fluxo');
      return { kind: 'admin_override', administrativeOverride: true, extraFields: [] };
    }
    const options = allowedStageTargets(type, stage);
    throw fail(
      options.length
        ? `Transição não permitida a partir desta etapa. Próximas etapas válidas: ${options.join(', ')}.`
        : 'Esta etapa não possui avanço manual; ela é concluída pelo módulo responsável.',
      409,
    );
  }

  if (admin) {
    requireNote(note, 'A movimentação administrativa');
    return { kind: 'admin_override', administrativeOverride: true, extraFields: [] };
  }
  throw fail('Tipo de movimentação não permitido para alterar a etapa do processo.', 400);
}
