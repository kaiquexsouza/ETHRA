import { ethraRuntime } from '@/platform/runtime';
import { assertCurrentSingleSession } from '@/platform/session/singleSessionGuard';

const relatedEntities = [
  'QuotationItem',
  'QuotationMap',
  'Quotation',
  'ContractPayment',
  'ContractAddendum',
  'ContractDocument',
  'Contract',
  'ContractQuotationMap',
  'ContractQuotation',
  'PurchaseItemChange',
  'PurchaseItem',
  'ProcessDocument',
  'ActionSignature',
  'ProcessMovement',
];

async function deleteOne(entity, id) {
  if (!entity || !id) throw new Error('Registro inválido para exclusão.');
  if (typeof entity.delete === 'function') return entity.delete(id);
  if (typeof entity.deleteMany === 'function') return entity.deleteMany({ id });
  throw new Error('A entidade não disponibiliza operação de exclusão.');
}

async function deleteWhere(entity, filter) {
  if (!entity) return;
  if (typeof entity.deleteMany === 'function') return entity.deleteMany(filter);
  if (typeof entity.filter === 'function' && typeof entity.delete === 'function') {
    const rows = await entity.filter(filter);
    await Promise.all(rows.map((row) => entity.delete(row.id)));
  }
}

export async function deleteProcessAsAdmin(
  process,
  user,
  reason = 'Exclusão manual pelo Superadmin',
) {
  if (!process || !user) throw new Error('Processo ou usuário indisponível.');
  if (user.role !== 'admin') throw new Error('Somente o Superadmin pode excluir processos.');
  await assertCurrentSingleSession({ maxAgeMs: 0 });

  await ethraRuntime.entities.ProcessDeletionLog.create({
    organization_id: process.organization_id || '',
    protocol_number: process.protocol_number,
    process_id: process.id,
    deleted_by_id: user.id,
    deleted_by_name: user.full_name || user.email,
    deleted_at: new Date().toISOString(),
    reason,
    snapshot: {
      process_type: process.process_type,
      subject: process.subject,
      requester_name: process.requester_name,
      requester_department_id: process.requester_department_id,
      status: process.status,
      current_stage: process.current_stage,
      opened_at: process.opened_at,
      closed_at: process.closed_at || '',
    },
  });

  // O processo principal é removido primeiro para a ação responder rápido ao usuário.
  // A limpeza dos registros vinculados é feita em paralelo logo em seguida.
  await deleteOne(ethraRuntime.entities.Process, process.id);

  const cleanup = Promise.allSettled(
    relatedEntities.map((entityName) =>
      deleteWhere(ethraRuntime.entities[entityName], { process_id: process.id }),
    ),
  );

  // Não bloqueia a navegação esperando várias requisições de limpeza.
  cleanup.then((results) => {
    const failures = results.filter((r) => r.status === 'rejected');
    if (failures.length) console.warn('Limpeza parcial após exclusão de processo:', failures);
  });
}
