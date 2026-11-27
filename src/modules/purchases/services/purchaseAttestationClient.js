const PREFIX = 'ethra:purchase-attestation:v1:';
const token = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,180}$/.test(value);
const message = (error) =>
  error?.response?.data?.error ||
  error?.data?.error ||
  error?.message ||
  'Não foi possível confirmar a tentativa. Consulte sua situação antes de reenviar.';
export function createPurchaseAttestationClient({ invoke, storage, newId }) {
  const active = new Map();
  const keyFor = (scope) => {
    if (!['userId', 'organizationId', 'unitId', 'processId'].every((key) => token(scope[key])))
      throw new Error('Atualize a sessão e a unidade antes de conferir o atesto.');
    return PREFIX + [scope.userId, scope.organizationId, scope.unitId, scope.processId].join(':');
  };
  const read = (scope) => {
    const raw = storage().getItem(keyFor(scope));
    if (!raw) return null;
    let row;
    try {
      row = JSON.parse(raw);
    } catch {
      throw new Error(
        'A identificação local está inconsistente. Preserve a tentativa e solicite suporte.',
      );
    }
    if (
      row.version !== 1 ||
      row.scope !== keyFor(scope) ||
      !token(row.commandId) ||
      !token(row.financeDepartmentId)
    )
      throw new Error(
        'A identificação local não corresponde a este processo. Solicite conferência.',
      );
    return row;
  };
  const save = (scope, row) => {
    const value = {
      version: 1,
      scope: keyFor(scope),
      commandId: row.commandId,
      financeDepartmentId: row.financeDepartmentId,
    };
    storage().setItem(keyFor(scope), JSON.stringify(value));
    if (storage().getItem(keyFor(scope)) !== JSON.stringify(value))
      throw new Error(
        'O navegador não conseguiu guardar a identificação. Nenhum atesto foi enviado.',
      );
    return value;
  };
  const call = async (body) => {
    try {
      const response = await invoke(body),
        data = response?.data || response;
      if (data?.error) throw new Error(data.error);
      return data;
    } catch (error) {
      throw new Error(message(error));
    }
  };
  const inspect = async (scope) => {
    const pending = read(scope);
    const status = await call({
      action: 'purchase_attestation_status',
      processId: scope.processId,
      ...(pending ? { commandId: pending.commandId } : {}),
    });
    if (status.state === 'completed') {
      try {
        storage().removeItem(keyFor(scope));
      } catch {
        /* Keep the receipt if cleanup is unavailable. */
      }
    }
    if (
      status.state === 'retry_available' &&
      token(status.commandId) &&
      token(status.financeDepartmentId)
    )
      save(scope, status);
    return {
      ...status,
      ...(status.state === 'not_received' && pending
        ? { commandId: pending.commandId, financeDepartmentId: pending.financeDepartmentId }
        : {}),
    };
  };
  const submit = async (scope, financeDepartmentId) => {
    const key = keyFor(scope);
    if (active.has(key)) return active.get(key);
    const work = (async () => {
      // Reads never trigger a business retry. submit is called only by the user's button.
      const status = await inspect(scope);
      if (status.state === 'completed') return { ok: true, idempotent: true };
      if (!['idle', 'retry_available', 'not_received'].includes(status.state))
        throw new Error(
          status.message || 'A tentativa ainda precisa de conferência. Não crie outro atesto.',
        );
      let pending = read(scope);
      if (!pending) {
        if (!token(financeDepartmentId))
          throw new Error('Configure o setor Financeiro antes de atestar.');
        pending = save(scope, { commandId: newId(), financeDepartmentId });
      }
      const result = await call({
        action: 'purchase_attestation',
        processId: scope.processId,
        commandId: pending.commandId,
        financeDepartmentId: pending.financeDepartmentId,
      });
      if (result?.ok !== true)
        throw new Error('Não foi possível confirmar o resultado. Confira a mesma tentativa.');
      try {
        storage().removeItem(key);
      } catch {
        /* The server receipt remains authoritative. */
      }
      return result;
    })();
    active.set(key, work);
    try {
      return await work;
    } finally {
      if (active.get(key) === work) active.delete(key);
    }
  };
  return { inspect, submit };
}
