import { has, nowIso, text } from '../common.ts';
import { evaluateCompetence, logCompetenceEvent } from '../competence.ts';

export async function handle(ctx: any) {
  const { action, db, orgId, unitId, competence, user, body, perms } = ctx;

  if (action === 'evaluate_competence') {
    if (!unitId || !competence)
      return Response.json({ error: 'Informe unidade e competência.' }, { status: 400 });
    const snapshot = await evaluateCompetence(db, orgId, unitId, competence);
    let row = (
      await db.BillingCompetence.filter({ organization_id: orgId, unit_id: unitId, competence })
    )[0];
    const fromStatus = row?.status || '';
    const nextStatus =
      row?.status === 'closed'
        ? 'closed'
        : ['submitted', 'processed'].includes(row?.status)
          ? row.status
          : snapshot.can_ready
            ? 'ready'
            : 'preaudit';
    const payload: any = {
      ...snapshot,
      status: nextStatus,
      last_evaluated_at: nowIso(),
      updated_at: nowIso(),
    };
    delete payload.can_ready;
    delete payload.can_close;
    if (!row) {
      row = await db.BillingCompetence.create({
        organization_id: orgId,
        unit_id: unitId,
        competence,
        ...payload,
        created_by_id: user.id,
        created_at: nowIso(),
      });
      await logCompetenceEvent(
        db,
        row,
        user,
        'created',
        '',
        row.status,
        'Competência criada e avaliada pelo motor SUS.',
        snapshot,
      );
    } else {
      await db.BillingCompetence.update(row.id, payload);
      const updated = { ...row, ...payload };
      await logCompetenceEvent(
        db,
        updated,
        user,
        nextStatus === 'ready' && fromStatus !== 'ready' ? 'ready' : 'evaluated',
        fromStatus,
        nextStatus,
        'Diagnóstico da competência atualizado.',
        snapshot,
      );
      row = updated;
    }
    return Response.json({ competence: row, assessment: snapshot });
  }

  if (action === 'close_competence') {
    if (!unitId || !competence)
      return Response.json({ error: 'Informe unidade e competência.' }, { status: 400 });
    const row = (
      await db.BillingCompetence.filter({ organization_id: orgId, unit_id: unitId, competence })
    )[0];
    if (!row)
      return Response.json({ error: 'Avalie a competência antes do fechamento.' }, { status: 400 });
    if (row.status === 'closed') return Response.json({ competence: row, already_closed: true });
    const snapshot = await evaluateCompetence(db, orgId, unitId, competence);
    if (!snapshot.can_close)
      return Response.json(
        {
          error:
            'A competência ainda não atende aos requisitos de fechamento: referências sincronizadas, ausência de críticas impeditivas, lotes fechados e remessas concluídas.',
          assessment: snapshot,
        },
        { status: 400 },
      );
    const patch: any = {
      ...snapshot,
      status: 'closed',
      closed_at: nowIso(),
      closed_by_id: user.id,
      last_evaluated_at: nowIso(),
      updated_at: nowIso(),
      notes: text(body.note) || row.notes || 'Competência encerrada no Faturamento SUS Unificado.',
    };
    delete patch.can_ready;
    delete patch.can_close;
    await db.BillingCompetence.update(row.id, patch);
    const updated = { ...row, ...patch };
    await logCompetenceEvent(
      db,
      updated,
      user,
      'closed',
      row.status,
      'closed',
      patch.notes,
      snapshot,
    );
    return Response.json({ competence: updated, assessment: snapshot });
  }

  if (action === 'reopen_competence') {
    if (user.role !== 'admin' && !has(perms, 'billing.manage'))
      return Response.json(
        { error: 'Seu perfil não pode reabrir competências fechadas.' },
        { status: 403 },
      );
    if (!unitId || !competence)
      return Response.json({ error: 'Informe unidade e competência.' }, { status: 400 });
    const reason = text(body.reason);
    if (!reason)
      return Response.json({ error: 'Informe a justificativa para reabertura.' }, { status: 400 });
    const row = (
      await db.BillingCompetence.filter({ organization_id: orgId, unit_id: unitId, competence })
    )[0];
    if (!row || row.status !== 'closed')
      return Response.json({ error: 'A competência informada não está fechada.' }, { status: 400 });
    const patch = {
      status: 'reopened',
      reopened_at: nowIso(),
      reopened_by_id: user.id,
      reopen_reason: reason,
      updated_at: nowIso(),
    };
    await db.BillingCompetence.update(row.id, patch);
    const updated = { ...row, ...patch };
    await logCompetenceEvent(db, updated, user, 'reopened', 'closed', 'reopened', reason, {
      closed_at: row.closed_at,
      previous_snapshot: {
        events_total: row.events_total,
        open_issues: row.open_issues,
        gross_value: row.gross_value,
      },
    });
    return Response.json({ competence: updated });
  }

  if (action === 'resolve_issue') {
    const issue = (
      await db.BillingValidationIssue.filter({ id: body.issueId, organization_id: orgId })
    )[0];
    if (!issue) return Response.json({ error: 'Crítica não localizada.' }, { status: 404 });
    await db.BillingValidationIssue.update(issue.id, {
      status: 'resolved',
      resolved_by_id: user.id,
      resolved_at: nowIso(),
      resolution_note: text(body.resolutionNote) || 'Resolvida manualmente no faturamento.',
    });
    return Response.json({ ok: true });
  }

  return null;
}
