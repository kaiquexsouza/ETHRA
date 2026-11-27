import {
  loadPurchaseProjectionSource,
  purchaseProjectionSourceHash,
} from './purchaseProjectionSource.ts';
import { sessionAccess, requireUnit, readAll, deny } from './unitAccess.ts';
import { attestationRecovery } from './processActionRecovery.ts';
import { normalize } from './processRouting.ts';

export function purchaseAttestationBody(body: any) {
  for (const key of ['processId', 'commandId', 'financeDepartmentId'])
    if (typeof body[key] !== 'string' || !/^[a-zA-Z0-9_-]{1,180}$/.test(body[key]))
      throw deny('Identificação da tentativa ou do setor financeiro incompleta.', 400);
  return {
    action: 'purchase_attestation',
    processId: body.processId,
    commandId: body.commandId,
    movementType: 'stage_changed',
    actionLabel: 'Ateste do recebimento pelo setor solicitante',
    note: 'Recebimento físico e fiscal conferido pelo setor solicitante. Processo encaminhado ao Financeiro.',
    patch: {
      status: 'in_progress',
      current_stage: 'finance_payment',
      current_department_id: body.financeDepartmentId,
    },
    snapshot: {},
    updateProcess: true,
  };
}
export async function pendingProcessCommands(db: any, process: any) {
  const pages = await Promise.all(
    ['failed', 'processing'].map((status) =>
      readAll(
        db.CommandExecution,
        {
          organization_id: process.organization_id,
          entity_id: process.id,
          command_type: 'process_action',
          status,
        },
        'id',
        undefined,
        100,
      ),
    ),
  );
  return pages
    .flat()
    .filter(
      (row: any) => row.organization_id === process.organization_id && row.entity_id === process.id,
    );
}
export async function validateAttestationRequest(db: any, process: any, body: any, previous: any) {
  if (process.process_type !== 'purchase' || process.current_stage !== 'awaiting_attestation')
    throw deny(
      'O processo não está disponível para um novo atesto. Confira a tentativa anterior e atualize a tela.',
      409,
    );
  const pending = await pendingProcessCommands(db, process);
  if (pending.some((row: any) => row.id !== previous?.id))
    throw deny(
      'Há outra tentativa processual pendente. Confira sua situação antes de iniciar um novo atesto.',
      409,
    );
  const rows = await db.Department.filter(
    {
      id: body.patch.current_department_id,
      organization_id: process.organization_id,
      status: 'active',
    },
    'id',
    2,
  );
  if (
    rows.length !== 1 ||
    rows[0].organization_id !== process.organization_id ||
    normalize(rows[0].name) !== 'financeiro'
  )
    throw deny('Configure um setor Financeiro ativo da organização antes do atesto.', 409);
}
export async function purchaseAttestationStatus(db: any, user: any, body: any, canAct: any) {
  const validId = (value: any) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,180}$/.test(value);
  if (!validId(body.processId) || (body.commandId !== undefined && !validId(body.commandId)))
    throw deny('Identificação do processo ou da tentativa inválida.', 400);
  const processes = await db.Process.filter({ id: body.processId }, 'id', 2);
  if (processes.length > 1) throw deny('Identificação de compra ambígua.', 409);
  const process = processes[0];
  if (!process || process.process_type !== 'purchase') throw deny('Compra não localizada.', 404);
  const access = await sessionAccess(db, user);
  const unit = requireUnit(access, process.unit_id);
  if (unit.organization_id !== process.organization_id) throw deny('Organização incompatível.');
  let rows;
  if (body.commandId) {
    rows = await db.CommandExecution.filter(
      {
        organization_id: process.organization_id,
        command_id: body.commandId,
      },
      'id',
      2,
    );
  } else rows = await pendingProcessCommands(db, process);
  const eligible = rows.filter(
    (row: any) => row.entity_id === process.id && row.organization_id === process.organization_id,
  );
  const row = eligible.length === 1 ? eligible[0] : null;
  let original = process;
  if (row?.actor_user_id === user.id && row.result?.attestation_recovery) {
    try {
      original = attestationRecovery(
        process,
        row,
        { current_stage: 'finance_payment' },
        row.result?.request_hash,
      ).process;
    } catch {
      /* Status may still report completed or needs reconciliation, never mutate. */
    }
  }
  if (!canAct(original, user, access.permissions) && process.requester_user_id !== user.id)
    throw deny('Seu perfil não permite consultar esta tentativa.');
  if (rows.length !== eligible.length || rows.length > 1)
    return {
      state: 'needs_review',
      message: 'Há tentativas inconsistentes ou múltiplas. Solicite conciliação.',
    };
  if (!row) {
    if (body.commandId && process.current_stage !== 'awaiting_attestation')
      return {
        state: 'needs_review',
        message:
          'A tentativa não foi localizada e a etapa atual mudou. Atualize o processo e solicite conferência; não reenvie o atesto.',
      };
    return { state: body.commandId ? 'not_received' : 'idle' };
  }
  if (row.actor_user_id !== user.id)
    return {
      state: 'needs_review',
      message:
        'Há uma tentativa de outro responsável. Aguarde a conferência antes de iniciar novo atesto.',
    };
  if (
    row.command_type !== 'process_action' ||
    (row.status === 'completed' &&
      row.result?.attestation_recovery?.request_kind !== 'purchase_attestation')
  )
    return {
      state: 'needs_review',
      message: 'O registro não comprova este atesto. Solicite conferência.',
    };
  if (row.status === 'completed') return { state: 'completed', commandId: row.command_id };
  if (row.status === 'processing') return { state: 'processing', commandId: row.command_id };
  const journal = row.result?.attestation_recovery;
  if (journal?.request_kind !== 'purchase_attestation')
    return {
      state: 'needs_review',
      commandId: row.command_id,
      message: 'A tentativa anterior precisa de conciliação; não crie outro identificador.',
    };
  try {
    attestationRecovery(
      process,
      row,
      { current_stage: 'finance_payment' },
      row.result?.request_hash,
    );
  } catch {
    return {
      state: 'needs_review',
      commandId: row.command_id,
      message: 'O processo mudou após a tentativa. Preserve a correlação e solicite conciliação.',
    };
  }
  try {
    const restored = attestationRecovery(
      process,
      row,
      { current_stage: 'finance_payment' },
      row.result?.request_hash,
    ).process;
    await validateAttestationRequest(
      db,
      restored,
      { patch: { current_department_id: journal.after.current_department_id } },
      row,
    );
    const source = await loadPurchaseProjectionSource(db, restored);
    if ((await purchaseProjectionSourceHash(source, restored)) !== journal.source_hash)
      return {
        state: 'needs_review',
        commandId: row.command_id,
        message: 'As origens mudaram após a tentativa. Solicite conciliação antes de continuar.',
      };
  } catch (error) {
    return {
      state: Number(error?.status || 500) >= 500 ? 'unknown' : 'needs_review',
      commandId: row.command_id,
      message:
        'Não foi possível revalidar a origem da tentativa. Confira novamente ou solicite conciliação.',
    };
  }
  return {
    state: 'retry_available',
    commandId: row.command_id,
    financeDepartmentId: journal.after.current_department_id,
  };
}
