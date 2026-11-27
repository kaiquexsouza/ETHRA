import { CareError, text, nowIso } from './common.ts';
function stable(value: any): any {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  return value;
}
export async function execute(
  db: any,
  access: any,
  unit: any,
  body: any,
  work: () => Promise<any>,
) {
  const id = text(body.commandId);
  if (!id || id.length > 160) throw new CareError('Identificador do comando obrigatório.');
  const query = {
    organization_id: unit.organization_id,
    command_id: `asset:${access.user.id}:${id}`,
  };
  const fingerprint = JSON.stringify(stable({ ...body, commandId: undefined }));
  let entry = (await db.CommandExecution.filter(query))[0];
  if (
    entry &&
    (entry.actor_user_id !== access.user.id || entry.result?.fingerprint !== fingerprint)
  )
    throw new CareError('Comando já utilizado com outro conteúdo.', 409);
  if (entry?.status === 'completed') return { ...entry.result.data, idempotent: true };
  if (entry?.status === 'processing')
    throw new CareError('Comando em execução. Aguarde a conciliação antes de repetir.', 409);
  entry =
    entry ||
    (await db.CommandExecution.create({
      ...query,
      command_type: body.action,
      actor_user_id: access.user.id,
      actor_name: access.user.full_name || '',
      entity_type: 'care_operation',
      entity_id: unit.id,
      status: 'processing',
      created_at: nowIso(),
      result: { fingerprint },
    }));
  await db.CommandExecution.update(entry.id, { status: 'processing', result: { fingerprint } });
  try {
    const data = await work();
    await db.CommandExecution.update(entry.id, {
      status: 'completed',
      result: { fingerprint, data },
      completed_at: nowIso(),
    });
    return data;
  } catch (error) {
    await db.CommandExecution.update(entry.id, {
      status: 'failed',
      error_message:
        error instanceof CareError
          ? error.message
          : 'Operação parcial: confirmar estado antes de repetir.',
      result: { fingerprint },
    }).catch(() => {});
    throw error;
  }
}
