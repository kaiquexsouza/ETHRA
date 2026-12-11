// Trilha do faturamento no livro encadeado (AuditLedgerEvent). Fica na raiz do gateway porque
// scripts/sync-audit-ledger.mjs só cria a cópia para quem importa './auditLedger.generated.ts'.
import { appendLedgerEvent } from './auditLedger.generated.ts';

export function appendBillingAudit(db: any, user: any, { unit_id, snapshot, ...event }: any) {
  return appendLedgerEvent(db, {
    occurred_at: new Date().toISOString(),
    ...event,
    ...(unit_id ? { unit_id } : {}),
    actor_user_id: user.id,
    actor_name: user.full_name || user.email || user.id,
    // Cópia em árvore: o hash precisa cobrir exatamente o JSON que será gravado.
    snapshot: JSON.parse(JSON.stringify(snapshot)),
  });
}

/** Só elo válido conta: tentativa pendente ou descartada não é registro de auditoria. */
export async function hasBillingAudit(db: any, query: any) {
  const rows = await db.AuditLedgerEvent.filter({ ...query, chain_status: 'valid' }, 'id', 1);
  return rows.length > 0;
}
