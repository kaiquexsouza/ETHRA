import { readAll, unitFor } from './access.ts';
import { listClinicalCandidates } from './clinicalCandidates.ts';
import { text } from './policy.ts';

// Operational entry point: competence belongs to capture/validation/batches,
// never to authorization or entry into the analyst's workspace.
export async function billingWorkspace(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const query = { organization_id: unit.organization_id, unit_id: unit.id };
  const [clinical, production, lots] = await Promise.all([
    listClinicalCandidates(db, access, { unitId: unit.id, organizationId: unit.organization_id }),
    readAll(db.BillingEvent, query, '-created_at'),
    readAll(db.BillingBatch, query, '-created_at'),
  ]);
  const events = production
    .filter((row: any) =>
      ['captured', 'validation', 'ready', 'rejected', 'glosa', 'reprocessed'].includes(row.status),
    )
    .map((row: any) => ({
      id: row.id,
      competence: row.competence,
      procedure_code: row.procedure_code,
      procedure_name: row.procedure_name,
      status: row.status,
      validation_errors: row.validation_errors || [],
      billing_type: row.billing_type,
      payer_type: row.payer_type,
      created_at: row.created_at,
    }));
  const batches = lots
    .filter((row: any) => !['cancelled', 'paid', 'received'].includes(row.status))
    .map((row: any) => ({
      id: row.id,
      competence: row.competence,
      status: row.status,
      billing_type: row.billing_type,
      payer_type: row.payer_type,
    }));
  return {
    unit: { id: unit.id, organization_id: unit.organization_id, code: unit.code, name: unit.name },
    candidates: clinical.candidates,
    events,
    batches,
    complete: true,
    competences: [
      ...new Set([...events, ...batches].map((row: any) => row.competence).filter(Boolean)),
    ]
      .sort()
      .reverse(),
  };
}
