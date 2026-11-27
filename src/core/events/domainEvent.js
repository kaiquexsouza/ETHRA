const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*$/;

export function createDomainEvent({
  eventId = '',
  type,
  sourceDomain,
  organizationId,
  unitId = '',
  actorId = '',
  correlationId = '',
  entityType = '',
  entityId = '',
  occurredAt = new Date().toISOString(),
  payload = {},
}) {
  if (!EVENT_TYPE_PATTERN.test(String(type || '')))
    throw new Error('Tipo de evento ETHRA inválido. Use o formato dominio.acao.');
  if (!sourceDomain) throw new Error('Domínio de origem do evento é obrigatório.');
  if (!organizationId) throw new Error('Organização do evento é obrigatória.');

  const id =
    eventId ||
    globalThis.crypto?.randomUUID?.() ||
    `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  return Object.freeze({
    event_id: id,
    type,
    source_domain: sourceDomain,
    organization_id: organizationId,
    unit_id: unitId,
    actor_id: actorId,
    correlation_id: correlationId || id,
    entity_type: entityType,
    entity_id: entityId,
    occurred_at: occurredAt,
    payload: Object.freeze({ ...payload }),
  });
}
