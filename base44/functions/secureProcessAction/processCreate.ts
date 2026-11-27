import { sessionAccess, requireUnit, readAll, has, deny } from './unitAccess.ts';
import { resolveProcessApproval, resolveRoutingTargets } from './processRouting.ts';
import { appendAudit, sha256 } from './audit.ts';

const text = (v: any) => String(v ?? '').trim();
const queues = new Map<string, Promise<void>>();
// Serialize allocation in one worker. Durable uniqueness across workers still
// requires a transactional adapter; detect collisions and never renumber history.
export async function createProcess(db: any, user: any, body: any) {
  const access = await sessionAccess(db, user);
  if (!has(access.permissions, 'process.create'))
    throw deny('Seu perfil não permite criar protocolos.');
  const form = body.form || {};
  const unit = requireUnit(access, text(form.unit_id));
  const lockKey = unit.organization_id + ':' + unit.id;
  const previous = queues.get(lockKey) || Promise.resolve();
  let release: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(lockKey, current);
  await previous;
  try {
    return await execute(db, access, unit, body);
  } finally {
    release!();
    if (queues.get(lockKey) === current) queues.delete(lockKey);
  }
}

async function execute(db: any, access: any, unit: any, body: any) {
  const user = access.user,
    form = body.form || {};
  const key = text(body.commandId);
  if (!/^[a-zA-Z0-9_-]{12,160}$/.test(key)) throw deny('Identificador de abertura inválido.', 400);
  if (
    !['purchase', 'contracting'].includes(form.process_type) ||
    !['normal', 'urgent'].includes(form.priority) ||
    !text(form.subject) ||
    !text(form.description)
  )
    throw deny('Preencha tipo, assunto, descrição e prioridade válidos.', 400);
  const query = { organization_id: unit.organization_id };
  const departments = (await readAll(db.Department, { ...query, status: 'active' })).filter(
    (row: any) => !row.unit_id || row.unit_id === unit.id,
  );
  const requesterDepartment = departments.find(
    (row: any) => row.id === form.requester_department_id,
  );
  const targetDepartment = departments.find((row: any) => row.id === form.target_department_id);
  if (!requesterDepartment || !targetDepartment)
    throw deny('Setor fora da unidade/organização autorizada.');
  if (!access.admin && requesterDepartment.id !== user.department_id)
    throw deny('A solicitação deve ser aberta pelo setor do usuário.');
  const [positions, users, routingRules] = await Promise.all([
    readAll(db.OrganizationalPosition, { ...query, status: 'active' }),
    readAll(db.User, query),
    readAll(db.WorkflowRoutingRule, { ...query, status: 'active' }),
  ]);
  const targets = resolveRoutingTargets({
    processType: form.process_type,
    routingRules: routingRules.filter((row: any) => !row.unit_id || row.unit_id === unit.id),
    departments,
  });
  if (!targets.some((row: any) => row.id === targetDepartment.id))
    throw deny('Destino incompatível com o roteamento configurado.', 400);
  const approval = resolveProcessApproval({
    requesterDepartment,
    departments,
    positions,
    users: users.filter((row: any) => row.status !== 'inactive'),
  });
  const required = Boolean(approval.required);
  const items =
    form.process_type === 'purchase'
      ? (body.requestItems || []).map((row: any) => ({
          description: text(row.description),
          specification: text(row.specification),
          quantity: Number(row.quantity),
          unit: text(row.unit),
        }))
      : [];
  if (
    form.process_type === 'purchase' &&
    (!items.length ||
      items.length > 500 ||
      items.some(
        (row: any) =>
          !row.description || !row.unit || !Number.isFinite(row.quantity) || row.quantity <= 0,
      ))
  )
    throw deny('Informe de 1 a 500 itens com descrição, unidade e quantidade positiva.', 400);
  const references: any = {};
  for (const [field, entity] of Object.entries({
    partnership_id: 'Partnership',
    work_plan_id: 'WorkPlan',
    goal_id: 'WorkPlanGoal',
    funding_source_id: 'FundingSource',
    parliamentary_amendment_id: 'ParliamentaryAmendment',
  })) {
    if (!form[field]) continue;
    const row = (await db[entity as string].filter({ id: form[field], ...query }))[0];
    if (!row || (row.unit_id && row.unit_id !== unit.id))
      throw deny('Vínculo de governança fora do contexto autorizado.');
    references[field] = row;
  }
  if (references.work_plan_id && references.work_plan_id.partnership_id !== form.partnership_id)
    throw deny('Plano de trabalho incompatível com a parceria.', 400);
  if (references.goal_id && references.goal_id.work_plan_id !== form.work_plan_id)
    throw deny('Meta incompatível com o plano de trabalho.', 400);
  if (
    references.funding_source_id?.partnership_id &&
    form.partnership_id &&
    references.funding_source_id.partnership_id !== form.partnership_id
  )
    throw deny('Fonte incompatível com a parceria.', 400);
  if (
    (references.parliamentary_amendment_id ||
      references.funding_source_id?.parliamentary_amendment_id) &&
    !form.funding_destination_confirmed
  )
    throw deny('Confirme a compatibilidade da despesa com a finalidade da emenda.', 400);
  const commandId = 'process-create:' + user.id + ':' + key;
  const fingerprint = await sha256({ form, items });
  const executions = await db.CommandExecution.filter({ ...query, command_id: commandId }, 'id', 2);
  if (executions.length > 1)
    throw deny('Comando duplicado; concilie a abertura antes de continuar.', 409);
  let execution = executions[0];
  if (
    execution &&
    (execution.actor_user_id !== user.id || execution.result?.request_hash !== fingerprint)
  )
    throw deny('Esta abertura já foi enviada com outro conteúdo. Retome o pedido original.', 409);
  if (execution?.status === 'completed') return { ...execution.result, idempotent: true };
  if (execution?.status === 'processing')
    throw deny('Abertura em processamento. Atualize os protocolos antes de reenviar.', 409);
  const now = new Date().toISOString();
  if (!execution)
    execution = await db.CommandExecution.create({
      ...query,
      command_id: commandId,
      command_type: 'process_create',
      actor_user_id: user.id,
      actor_name: user.full_name || user.email,
      entity_type: 'process',
      status: 'processing',
      created_at: now,
      result: { request_hash: fingerprint },
    });
  else await db.CommandExecution.update(execution.id, { status: 'processing', error_message: '' });
  try {
    const existing = await db.Process.filter(
      { ...query, unit_id: unit.id, creation_command_id: commandId },
      'id',
      2,
    );
    if (existing.length > 1)
      throw deny('Abertura duplicada; concilie os protocolos existentes.', 409);
    let process = existing[0];
    if (!process) {
      const year = Number(
        new Intl.DateTimeFormat('en', {
          timeZone: unit.time_zone || 'America/Sao_Paulo',
          year: 'numeric',
        }).format(new Date(now)),
      );
      const history = await readAll(db.Process, { ...query, unit_id: unit.id, year });
      const sequence =
        Math.max(
          0,
          ...history.map((row: any) =>
            Math.max(
              Number(row.sequence) || 0,
              Number(text(row.protocol_number).match(/-(\d+)$/)?.[1]) || 0,
            ),
          ),
        ) + 1;
      process = await db.Process.create({
        ...query,
        unit_id: unit.id,
        creation_command_id: commandId,
        process_type: form.process_type,
        year,
        sequence,
        protocol_number:
          text(unit.code || 'PROC') + '-' + year + '-' + String(sequence).padStart(6, '0'),
        requester_user_id: user.id,
        requester_name: user.full_name || user.email,
        requester_department_id: requesterDepartment.id,
        target_department_id: targetDepartment.id,
        target_department_name: targetDepartment.name,
        coordinator_user_id: approval.user?.id || '',
        coordinator_name: required ? approval.label : 'Sem aprovação superior',
        coordinator_approval_status: required ? 'pending' : 'approved',
        subject: text(form.subject),
        description: text(form.description),
        priority: form.priority,
        status: required ? 'pending_coordinator_approval' : 'in_review',
        current_stage: required ? 'coordinator_approval' : 'department_analysis',
        current_department_id: required ? requesterDepartment.id : targetDepartment.id,
        current_responsible_user_id: required ? approval.user?.id || '' : '',
        participant_user_ids: [...new Set([user.id, approval.user?.id].filter(Boolean))],
        participant_department_ids: [...new Set([requesterDepartment.id, targetDepartment.id])],
        ...Object.fromEntries(
          Object.keys(references).map((field) => [field, references[field].id]),
        ),
        funding_destination_confirmed: Boolean(form.funding_destination_confirmed),
        funding_destination_note: text(form.funding_destination_note),
        opened_at: now,
        last_movement_at: now,
      });
    }
    const collisions = await db.Process.filter(
      { ...query, unit_id: unit.id, year: process.year, sequence: process.sequence },
      'id',
      2,
    );
    if (collisions.length > 1)
      throw deny(
        'Conflito de numeração detectado. Os registros foram preservados para conciliação.',
        409,
      );
    const createdItems = [];
    for (let index = 0; index < items.length; index++) {
      const itemQuery = { ...query, unit_id: unit.id, process_id: process.id, sequence: index + 1 };
      const matches = await db.PurchaseItem.filter(itemQuery, 'id', 2);
      if (matches.length > 1)
        throw deny('Itens duplicados na abertura; concilie antes de continuar.', 409);
      const item =
        matches[0] ||
        (await db.PurchaseItem.create({
          ...itemQuery,
          ...items[index],
          requester_user_id: user.id,
          status: 'active',
        }));
      createdItems.push(item);
      if (
        !(
          await db.PurchaseItemChange.filter(
            { purchase_item_id: item.id, action: 'created' },
            'id',
            1,
          )
        ).length
      )
        await db.PurchaseItemChange.create({
          ...query,
          unit_id: unit.id,
          process_id: process.id,
          purchase_item_id: item.id,
          action: 'created',
          user_id: user.id,
          user_name: user.full_name || user.email,
          changed_at: process.opened_at,
          after: items[index],
        });
    }
    const movementQuery = { ...query, process_id: process.id, movement_type: 'created' };
    const movement =
      (await db.ProcessMovement.filter(movementQuery, 'id', 1))[0] ||
      (await db.ProcessMovement.create({
        ...movementQuery,
        unit_id: unit.id,
        from_stage: '',
        to_stage: process.current_stage,
        from_department_id: requesterDepartment.id,
        to_department_id: process.current_department_id,
        user_id: user.id,
        user_name: user.full_name || user.email,
        user_email: user.email || '',
        department_id: user.department_id || '',
        occurred_at: process.opened_at,
        note: required
          ? 'Solicitação criada e enviada para aprovação hierárquica.'
          : 'Solicitação criada e encaminhada ao setor responsável.',
        snapshot: {
          command_id: commandId,
          status_after: process.status,
          purchase_items: items,
          approval_position_id: approval.position?.id || '',
        },
      }));
    await appendAudit(db, user, {
      process,
      movement,
      commandId,
      signedAt: process.opened_at,
      actionType: 'created',
      actionLabel: 'Abertura auditada do protocolo',
      snapshot: {
        protocol_number: process.protocol_number,
        purchase_items: items,
        approval_required: required,
        coordinator_user_id: process.coordinator_user_id,
        governance: Object.fromEntries(
          Object.entries(references).map(([field, row]: any) => [field, row.id]),
        ),
      },
    });
    const result = { process, items: createdItems, request_hash: fingerprint };
    await db.CommandExecution.update(execution.id, {
      status: 'completed',
      entity_id: process.id,
      result,
      completed_at: new Date().toISOString(),
    });
    return result;
  } catch (error) {
    await db.CommandExecution.update(execution.id, {
      status: 'failed',
      error_message: error.message,
      completed_at: new Date().toISOString(),
    }).catch(() => {});
    throw error;
  }
}
