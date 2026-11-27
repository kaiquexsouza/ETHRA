import { readAll, unitFor } from './access.ts';
import {
  BillingError,
  assessEvent,
  bpaConflictIds,
  referenceCompetence,
  roundMoney,
  text,
  validCompetence,
  workflowFor,
} from './policy.ts';

// Read-only operational summary; no patient identifiers or clinical text returned.
export async function preflight(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const competence = text(body.competence);
  const workflow = text(body.workflow || 'SIA');
  if (!validCompetence(competence)) throw new BillingError('Competência inválida.');
  if (!['SIA', 'SIH', 'OTHER'].includes(workflow)) throw new BillingError('Fluxo desconhecido.');
  const query = { organization_id: unit.organization_id, unit_id: unit.id, competence };
  const [allEvents, allBatches, refs] = await Promise.all([
    readAll(db.BillingEvent, query),
    readAll(db.BillingBatch, query),
    readAll(db.SusReferenceVersion, { organization_id: unit.organization_id }),
  ]);
  const events = allEvents.filter((e) => workflowFor(e.billing_type) === workflow);
  const batches = allBatches.filter((b) => workflowFor(b.billing_type) === workflow);
  const versions = [
    ...new Set(
      events
        .filter((e) => e.coding_system === 'SIGTAP')
        .map(referenceCompetence)
        .filter(validCompetence),
    ),
  ];
  if (versions.length > 12)
    throw new BillingError('Mais de 12 referências no recorte; revise as competências.', 413);
  const catalogues = (
    await Promise.all(
      versions.map((version) =>
        readAll(
          db.ProcedureCatalog,
          {
            organization_id: unit.organization_id,
            coding_system: 'SIGTAP',
            version,
            status: 'active',
          },
          'code',
        ),
      ),
    )
  ).flat();
  const catalogueByVersion = new Map<string, any[]>();
  for (const row of catalogues) {
    const key = `${row.coding_system}:${row.code}:${row.version}`;
    catalogueByVersion.set(key, [...(catalogueByVersion.get(key) || []), row]);
  }
  const conflicts = bpaConflictIds(allEvents);
  const issueGroups = new Map<string, any>();
  const affected = new Set<string>();
  const recordIssue = (issue: any) => {
    const key = issue.code;
    const previous = issueGroups.get(key);
    issueGroups.set(key, {
      code: key,
      message: issue.message,
      severity: issue.severity,
      occurrences: (previous?.occurrences || 0) + 1,
    });
  };
  for (const event of events) {
    const matches =
      catalogueByVersion.get(
        `${event.coding_system}:${event.procedure_code}:${referenceCompetence(event)}`,
      ) || [];
    const issues = assessEvent(event, matches.length === 1 ? matches[0] : null, unit);
    if (conflicts.has(event.id))
      issues.push({
        code: 'BPA_MIXED_INSTRUMENT',
        severity: 'error',
        message: 'Mesmo procedimento registrado em BPA-C e BPA-I nesta competência.',
      });
    for (const issue of issues) {
      recordIssue(issue);
      if (issue.severity === 'error') affected.add(event.id);
    }
  }
  for (const batch of batches) {
    const linked = allEvents.filter((e) => e.batch_id === batch.id);
    if (
      batch.assembly_status !== 'complete' ||
      linked.length !== batch.total_events ||
      linked.some((e) => e.billing_type !== batch.billing_type || e.payer_type !== batch.payer_type)
    )
      recordIssue({
        code: 'BATCH_REVIEW',
        severity: 'error',
        message: 'Lote legado/incompleto ou vínculos divergentes. Revisar montagem.',
      });
  }
  const kinds =
    workflow === 'SIA'
      ? ['BPA_C', 'BPA_I', 'APAC']
      : workflow === 'SIH'
        ? ['AIH']
        : ['TISS', 'other'];
  const instruments = kinds.map((instrument) => {
    const rows = events.filter((e) => e.billing_type === instrument);
    return {
      instrument,
      events: rows.length,
      eligible: rows.filter((e) => e.status === 'ready' && !e.batch_id && !affected.has(e.id))
        .length,
      in_batches: rows.filter((e) => e.batch_id).length,
      with_issues: rows.filter((e) => affected.has(e.id)).length,
      estimated_value: roundMoney(
        rows.reduce(
          (sum, e) => sum + (Number.isFinite(Number(e.total_value)) ? Number(e.total_value) : 0),
          0,
        ),
      ),
    };
  });
  const months = versions.length ? versions : [competence];
  const references = months.flatMap((month) =>
    ['SIGTAP', 'CNES'].map((type) => ({
      type,
      competence: month,
      loaded: refs.some(
        (r) => r.reference_type === type && r.competence === month && r.status === 'synced',
      ),
    })),
  );
  const issues = [...issueGroups.values()].sort(
    (a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1),
  );
  return {
    generated_at: new Date().toISOString(),
    workflow,
    presentation_competence: competence,
    events: events.length,
    eligible: instruments.reduce((sum, i) => sum + i.eligible, 0),
    errors: issues.filter((i) => i.severity === 'error').reduce((sum, i) => sum + i.occurrences, 0),
    warnings: issues
      .filter((i) => i.severity === 'warning')
      .reduce((sum, i) => sum + i.occurrences, 0),
    estimated_value: roundMoney(instruments.reduce((sum, i) => sum + i.estimated_value, 0)),
    reported_accepted_value: roundMoney(
      batches.reduce((sum, b) => sum + Number(b.accepted_value || 0), 0),
    ),
    reported_denied_value: roundMoney(
      batches.reduce((sum, b) => sum + Number(b.denied_value || 0), 0),
    ),
    received_value: null,
    official_submission_allowed: false,
    instruments,
    references,
    issues,
    hospital_visits:
      workflow === 'SIH' ? new Set(events.map((e) => e.visit_id).filter(Boolean)).size : 0,
    purpose: 'CONFERENCIA_INTERNA_NAO_TRANSMITIR',
  };
}
