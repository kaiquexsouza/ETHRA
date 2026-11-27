import { nowIso } from './common.ts';

export async function evaluateCompetence(
  db: any,
  orgId: string,
  unitId: string,
  competence: string,
) {
  let events = await db.BillingEvent.filter({ organization_id: orgId, competence });
  let issues = await db.BillingValidationIssue.filter({
    organization_id: orgId,
    competence,
    status: 'open',
  });
  let batches = await db.BillingBatch.filter({ organization_id: orgId, competence });
  let transmissions = await db.BillingTransmission.filter({ organization_id: orgId, competence });
  if (unitId) {
    events = events.filter((x: any) => x.unit_id === unitId);
    issues = issues.filter((x: any) => !x.unit_id || x.unit_id === unitId);
    batches = batches.filter((x: any) => x.unit_id === unitId);
    transmissions = transmissions.filter((x: any) => !x.unit_id || x.unit_id === unitId);
  }
  const sigtap = !!(
    await db.SusReferenceVersion.filter({
      organization_id: orgId,
      reference_type: 'SIGTAP',
      competence,
      status: 'synced',
    })
  )[0];
  const cnes = !!(
    await db.SusReferenceVersion.filter({
      organization_id: orgId,
      reference_type: 'CNES',
      competence,
      status: 'synced',
    })
  )[0];
  const blocking = issues.filter((x: any) => ['blocking', 'error'].includes(x.severity));
  const eventsWithIssue = events.filter((x: any) => ['captured', 'validation'].includes(x.status));
  const batchesOpen = batches.filter((x: any) => x.status !== 'closed');
  const transmissionsOpen = transmissions.filter(
    (x: any) => !['accepted', 'rejected', 'closed'].includes(x.status),
  );
  const transmissionsAccepted = transmissions.filter((x: any) =>
    ['accepted', 'closed'].includes(x.status),
  );
  const gross = events.reduce((sum: number, x: any) => sum + Number(x.total_value || 0), 0);
  const accepted = batches.reduce((sum: number, x: any) => sum + Number(x.accepted_value || 0), 0);
  const denied = batches.reduce((sum: number, x: any) => sum + Number(x.denied_value || 0), 0);
  const canReady =
    sigtap && cnes && !blocking.length && !eventsWithIssue.length && events.length > 0;
  const canClose =
    canReady &&
    batches.length > 0 &&
    !batchesOpen.length &&
    transmissionsAccepted.length > 0 &&
    !transmissionsOpen.length;
  return {
    events_total: events.length,
    events_ready: events.filter((x: any) =>
      ['ready', 'submitted', 'accepted', 'closed'].includes(x.status),
    ).length,
    events_with_issue: eventsWithIssue.length,
    open_issues: issues.length,
    blocking_issues: blocking.length,
    batches_total: batches.length,
    batches_open: batchesOpen.length,
    transmissions_total: transmissions.length,
    transmissions_open: transmissionsOpen.length,
    transmissions_accepted: transmissionsAccepted.length,
    gross_value: gross,
    accepted_value: accepted,
    denied_value: denied,
    sigtap_synced: sigtap,
    cnes_synced: cnes,
    can_ready: canReady,
    can_close: canClose,
  };
}
export async function logCompetenceEvent(
  db: any,
  row: any,
  user: any,
  eventType: string,
  fromStatus: string,
  toStatus: string,
  note: string,
  snapshot: any = {},
) {
  return db.BillingCompetenceEvent.create({
    organization_id: row.organization_id,
    unit_id: row.unit_id,
    billing_competence_id: row.id,
    competence: row.competence,
    event_type: eventType,
    from_status: fromStatus || '',
    to_status: toStatus || '',
    user_id: user.id,
    user_name: user.full_name || user.email || '',
    occurred_at: nowIso(),
    note,
    snapshot,
  });
}
