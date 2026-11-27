import { nowIso, text } from '../common.ts';
import { evaluateCompetence, logCompetenceEvent } from '../competence.ts';

export async function handle(ctx: any) {
  const { action, db, orgId, unitId, competence, user, body, perms } = ctx;

  if (action === 'prepare_transmission') {
    const batch = (await db.BillingBatch.filter({ id: body.batchId, organization_id: orgId }))[0];
    if (!batch) return Response.json({ error: 'Lote não localizado.' }, { status: 404 });
    if (batch.assembly_status !== 'complete' || batch.status !== 'ready')
      return Response.json(
        { error: 'Conclua a montagem e confira o lote interno antes do rascunho de remessa.' },
        { status: 409 },
      );
    const destination = (
      await db.BillingSourceSystem.filter({ id: body.destinationSystemId, organization_id: orgId })
    )[0];
    if (!destination)
      return Response.json({ error: 'Sistema de destino não localizado.' }, { status: 404 });
    const type = String(body.transmissionType || batch.billing_type || 'other');
    if (type !== batch.billing_type || type === 'mixed')
      return Response.json(
        { error: 'Remessa deve preservar o instrumento único do lote.' },
        { status: 409 },
      );
    if (
      Array.isArray(destination.supported_flows) &&
      destination.supported_flows.length &&
      !destination.supported_flows.includes(type) &&
      !destination.supported_flows.includes('FHIR')
    )
      return Response.json(
        { error: `${destination.name} não está mapeado para o fluxo ${type}.` },
        { status: 400 },
      );
    const open = await db.BillingValidationIssue.filter({
      organization_id: orgId,
      competence: batch.competence,
      status: 'open',
    });
    const blockers = open.filter(
      (x: any) =>
        ['blocking', 'error'].includes(x.severity) && (!x.unit_id || x.unit_id === batch.unit_id),
    );
    const previous = await db.BillingTransmission.filter({
      organization_id: orgId,
      billing_batch_id: batch.id,
      destination_system_id: destination.id,
      transmission_type: type,
    });
    const active = previous.find((x: any) => !['rejected', 'closed'].includes(x.status));
    if (active)
      return Response.json({
        transmission: active,
        blocking_issues: blockers.length,
        reused: true,
      });
    const status = 'draft';
    const row = await db.BillingTransmission.create({
      organization_id: orgId,
      unit_id: batch.unit_id,
      billing_batch_id: batch.id,
      destination_system_id: destination.id,
      transmission_type: type,
      competence: batch.competence,
      status,
      file_name: '',
      file_uri: '',
      file_hash: '',
      external_protocol: '',
      response_file_name: '',
      response_file_uri: '',
      response_summary: blockers.length
        ? `${blockers.length} crítica(s) impeditiva(s) ainda aberta(s).`
        : 'Rascunho interno, sem arquivo oficial. Leiaute, validação no captador e fluxo do gestor ainda precisam ser homologados.',
      created_by_id: user.id,
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    return Response.json({ transmission: row, blocking_issues: blockers.length });
  }

  if (action === 'update_transmission') {
    const row = (
      await db.BillingTransmission.filter({ id: body.transmissionId, organization_id: orgId })
    )[0];
    if (!row) return Response.json({ error: 'Remessa não localizada.' }, { status: 404 });
    const allowed = [
      'validated',
      'generated',
      'submitted',
      'accepted',
      'rejected',
      'partial',
      'closed',
    ];
    const status = text(body.status);
    if (!allowed.includes(status))
      return Response.json({ error: 'Status de remessa inválido.' }, { status: 400 });
    const patch: any = { status, updated_at: nowIso() };
    if (body.externalProtocol !== undefined) patch.external_protocol = text(body.externalProtocol);
    if (body.responseSummary !== undefined) patch.response_summary = text(body.responseSummary);
    if (status === 'submitted' && !row.submitted_at) patch.submitted_at = nowIso();
    await db.BillingTransmission.update(row.id, patch);
    if (row.billing_batch_id) {
      const batch = (
        await db.BillingBatch.filter({ id: row.billing_batch_id, organization_id: orgId })
      )[0];
      if (batch) {
        const batchPatch: any = {};
        if (status === 'submitted') {
          batchPatch.status = 'submitted';
          batchPatch.submitted_at = patch.submitted_at || nowIso();
          if (patch.external_protocol) batchPatch.external_reference = patch.external_protocol;
        }
        if (['accepted', 'partial', 'rejected'].includes(status)) batchPatch.status = 'processed';
        if (status === 'closed') {
          batchPatch.status = 'closed';
          batchPatch.closed_at = nowIso();
        }
        if (Object.keys(batchPatch).length) await db.BillingBatch.update(batch.id, batchPatch);
      }
    }
    const competenceRow = (
      await db.BillingCompetence.filter({
        organization_id: orgId,
        unit_id: row.unit_id,
        competence: row.competence,
      })
    )[0];
    if (competenceRow) {
      const fromStatus = competenceRow.status;
      let nextStatus = fromStatus;
      if (status === 'submitted' && !['processed', 'closed'].includes(fromStatus))
        nextStatus = 'submitted';
      if (['accepted', 'closed'].includes(status)) {
        const assessment = await evaluateCompetence(db, orgId, row.unit_id, row.competence);
        if (
          assessment.transmissions_total > 0 &&
          assessment.transmissions_open === 0 &&
          fromStatus !== 'closed'
        )
          nextStatus = 'processed';
      }
      const compPatch: any = { status: nextStatus, updated_at: nowIso() };
      if (nextStatus === 'submitted' && !competenceRow.submitted_at)
        compPatch.submitted_at = nowIso();
      if (nextStatus === 'processed') compPatch.processed_at = nowIso();
      await db.BillingCompetence.update(competenceRow.id, compPatch);
      if (nextStatus !== fromStatus)
        await logCompetenceEvent(
          db,
          { ...competenceRow, ...compPatch },
          user,
          nextStatus === 'submitted' ? 'submitted' : 'processed',
          fromStatus,
          nextStatus,
          `Competência atualizada após mudança da remessa ${row.transmission_type} para ${status}.`,
          { transmission_id: row.id, transmission_status: status },
        );
    }
    return Response.json({ transmission: { ...row, ...patch } });
  }

  return null;
}
