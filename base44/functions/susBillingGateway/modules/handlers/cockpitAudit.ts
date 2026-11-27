import { digits, eventProblems, nowIso, sortDesc, text } from '../common.ts';
import {
  syncCnesReference,
  syncSigtapReference,
  diagnoseSigtapReference,
  importSigtapPackage,
} from '../references.ts';
import { evaluateCompetence, logCompetenceEvent } from '../competence.ts';

export async function handle(ctx: any) {
  const { action, db, orgId, unitId, competence, user, body, perms } = ctx;

  if (action === 'diagnose_reference') {
    if (user.role !== 'admin')
      return Response.json(
        { error: 'Diagnóstico de carga restrito ao Superadmin.' },
        { status: 403 },
      );
    return Response.json(await diagnoseSigtapReference(db, orgId, competence));
  }
  if (action === 'cockpit') {
    let [sources, issues, imports, refs, transmissions, profiles, competences] = await Promise.all([
      db.BillingSourceSystem.filter({ organization_id: orgId }),
      db.BillingValidationIssue.filter({ organization_id: orgId }),
      db.BillingImportJob.filter({ organization_id: orgId }),
      db.SusReferenceVersion.filter({ organization_id: orgId }),
      db.BillingTransmission.filter({ organization_id: orgId }),
      db.BillingImportProfile.filter({ organization_id: orgId }),
      db.BillingCompetence.filter({ organization_id: orgId }),
    ]);
    if (unitId) {
      issues = issues.filter((x: any) => !x.unit_id || x.unit_id === unitId);
      imports = imports.filter((x: any) => !x.unit_id || x.unit_id === unitId);
      transmissions = transmissions.filter((x: any) => !x.unit_id || x.unit_id === unitId);
      competences = competences.filter((x: any) => !x.unit_id || x.unit_id === unitId);
    }
    if (competence) {
      issues = issues.filter((x: any) => !x.competence || x.competence === competence);
      imports = imports.filter((x: any) => !x.competence || x.competence === competence);
      transmissions = transmissions.filter(
        (x: any) => !x.competence || x.competence === competence,
      );
      competences = competences.filter((x: any) => x.competence === competence);
    }
    return Response.json({
      sources,
      issues: sortDesc(issues, 'created_at'),
      imports: sortDesc(imports, 'created_at'),
      references: sortDesc(refs, 'synced_at'),
      transmissions: sortDesc(transmissions, 'created_at'),
      profiles: sortDesc(profiles, 'updated_at'),
      competences: sortDesc(competences, 'updated_at'),
      competence: competences[0] || null,
      summary: {
        sources_total: sources.length,
        sources_live: sources.filter((x: any) => ['connected', 'production'].includes(x.status))
          .length,
        open_issues: issues.filter((x: any) => x.status === 'open').length,
        blocking_issues: issues.filter((x: any) => x.status === 'open' && x.severity === 'blocking')
          .length,
        imports_pending: imports.filter((x: any) =>
          ['queued', 'processing', 'partial', 'failed'].includes(x.status),
        ).length,
        transmissions_open: transmissions.filter(
          (x: any) => !['accepted', 'closed'].includes(x.status),
        ).length,
      },
    });
  }

  if (action === 'sync_reference_data') {
    if (!competence)
      return Response.json(
        { error: 'Informe a competência para sincronizar as referências SUS.' },
        { status: 400 },
      );
    const type = text(body.referenceType).toUpperCase();
    if (type === 'SIGTAP')
      return Response.json(await syncSigtapReference(db, orgId, competence, user));
    if (type === 'CNES') return Response.json(await syncCnesReference(db, orgId, competence, user));
    return Response.json(
      { error: 'Sincronização automática disponível nesta fase apenas para SIGTAP e CNES.' },
      { status: 400 },
    );
  }

  if (action === 'import_sigtap_package') {
    if (!competence)
      return Response.json({ error: 'Informe a competência do pacote SIGTAP.' }, { status: 400 });
    return Response.json(await importSigtapPackage(db, orgId, competence, body, user));
  }

  if (action === 'preaudit') {
    if (!competence)
      return Response.json(
        { error: 'Informe a competência para rodar a pré-auditoria.' },
        { status: 400 },
      );
    let events = await db.BillingEvent.filter({ organization_id: orgId, competence });
    if (unitId) events = events.filter((x: any) => x.unit_id === unitId);
    const catalog = await db.ProcedureCatalog.filter({ organization_id: orgId, status: 'active' });
    const catalogByVersion = new Map(
      catalog.map((p: any) => [
        `${String(p.coding_system || '').toUpperCase()}:${String(p.code || '')}:${String(p.version || '')}`,
        p,
      ]),
    );
    const catalogFallback = new Map(
      catalog.map((p: any) => [
        `${String(p.coding_system || '').toUpperCase()}:${String(p.code || '')}`,
        p,
      ]),
    );
    const cnesSynced = !!(
      await db.SusReferenceVersion.filter({
        organization_id: orgId,
        reference_type: 'CNES',
        competence,
        status: 'synced',
      })
    )[0];
    const cnesRows = cnesSynced
      ? await db.CnesEstablishmentReference.filter({ organization_id: orgId, competence })
      : [];
    const activeCnes = new Set(
      cnesRows.filter((x: any) => x.status !== 'inactive').map((x: any) => digits(x.cnes)),
    );
    let existing = await db.BillingValidationIssue.filter({
      organization_id: orgId,
      competence,
      status: 'open',
    });
    if (unitId) existing = existing.filter((x: any) => !x.unit_id || x.unit_id === unitId);
    const existingByKey = new Map(
      existing.map((i: any) => [`${i.billing_event_id || 'GLOBAL'}:${i.code}`, i]),
    );
    const activeKeys = new Set<string>();
    let created = 0,
      resolved = 0;

    for (const event of events) {
      const catalogKey = `${String(event.coding_system || '').toUpperCase()}:${String(event.procedure_code || '')}`;
      const catalogRow =
        catalogByVersion.get(
          `${catalogKey}:${String(event.reference_competence || event.competence || competence)}`,
        ) ||
        (event.coding_system === 'SIGTAP' ? null : catalogFallback.get(catalogKey)) ||
        null;
      const problems = eventProblems(event, catalogRow);
      if (
        event.payer_type === 'SUS' &&
        cnesSynced &&
        event.cnes &&
        !activeCnes.has(digits(event.cnes))
      )
        problems.push({
          code: 'CNES_NOT_FOUND',
          title: 'CNES não localizado na competência',
          message:
            'O CNES informado não consta como estabelecimento ativo na referência CNES carregada para esta competência.',
          severity: 'error',
          rule_source: 'CNES',
          reference_system: 'CNES',
        });
      for (const p of problems) {
        const key = `${event.id}:${p.code}`;
        activeKeys.add(key);
        if (!existingByKey.has(key)) {
          await db.BillingValidationIssue.create({
            organization_id: orgId,
            unit_id: event.unit_id || unitId,
            billing_event_id: event.id,
            billing_batch_id: event.batch_id || '',
            competence,
            severity: p.severity,
            code: p.code,
            title: p.title,
            message: p.message,
            rule_source: p.rule_source,
            reference_system: p.reference_system,
            status: 'open',
            created_at: nowIso(),
          });
          created++;
        }
      }
      const errors = problems
        .filter((x: any) => ['blocking', 'error'].includes(x.severity))
        .map((x: any) => x.message);
      if (['captured', 'validation', 'ready'].includes(event.status))
        await db.BillingEvent.update(event.id, {
          validation_errors: errors,
          status: errors.length ? 'validation' : 'ready',
        });
    }

    const duplicateGroups = new Map<string, any[]>();
    for (const e of events) {
      const key = [e.patient_id, e.procedure_code, e.performed_at, e.quantity].join('|');
      if (!duplicateGroups.has(key)) duplicateGroups.set(key, []);
      duplicateGroups.get(key)!.push(e);
    }
    for (const group of duplicateGroups.values()) {
      if (group.length < 2) continue;
      for (const e of group.slice(1)) {
        const key = `${e.id}:SUS_DUPLICATE`;
        activeKeys.add(key);
        if (!existingByKey.has(key)) {
          await db.BillingValidationIssue.create({
            organization_id: orgId,
            unit_id: e.unit_id || unitId,
            billing_event_id: e.id,
            billing_batch_id: e.batch_id || '',
            competence,
            severity: 'warning',
            code: 'SUS_DUPLICATE',
            title: 'Duplicidade provável',
            message:
              'Há outro evento com o mesmo paciente, procedimento, data/hora e quantidade. Revise antes da remessa.',
            rule_source: 'ETHRA_CORE',
            reference_system: 'ETHRA',
            status: 'open',
            created_at: nowIso(),
          });
          created++;
        }
      }
    }

    for (const type of ['SIGTAP', 'CNES']) {
      const synced = (
        await db.SusReferenceVersion.filter({
          organization_id: orgId,
          reference_type: type,
          competence,
          status: 'synced',
        })
      )[0];
      const code = `REF_${type}`;
      const key = `GLOBAL:${code}`;
      if (!synced) {
        activeKeys.add(key);
        if (!existingByKey.has(key)) {
          await db.BillingValidationIssue.create({
            organization_id: orgId,
            unit_id: unitId,
            billing_event_id: '',
            billing_batch_id: '',
            competence,
            severity: 'warning',
            code,
            title: `${type} da competência ainda não sincronizado`,
            message: `A pré-auditoria estrutural foi executada, mas a referência ${type} da competência ainda não está carregada/versionada. Não considerar o lote homologado para transmissão oficial.`,
            rule_source: type,
            reference_system: type,
            status: 'open',
            created_at: nowIso(),
          });
          created++;
        }
      }
    }

    for (const issue of existing) {
      const key = `${issue.billing_event_id || 'GLOBAL'}:${issue.code}`;
      if (
        !activeKeys.has(key) &&
        ['ETHRA_CORE', 'SUS_CORE', 'SIGTAP', 'CNES'].includes(issue.rule_source)
      ) {
        await db.BillingValidationIssue.update(issue.id, {
          status: 'resolved',
          resolved_by_id: user.id,
          resolved_at: nowIso(),
          resolution_note: 'Resolvido automaticamente após nova pré-auditoria.',
        });
        resolved++;
      }
    }
    const fresh = await db.BillingValidationIssue.filter({
      organization_id: orgId,
      competence,
      status: 'open',
    });
    const relevant = unitId ? fresh.filter((x: any) => !x.unit_id || x.unit_id === unitId) : fresh;
    let competenceRow: any = null;
    let assessment: any = null;
    if (unitId) {
      assessment = await evaluateCompetence(db, orgId, unitId, competence);
      competenceRow = (
        await db.BillingCompetence.filter({ organization_id: orgId, unit_id: unitId, competence })
      )[0];
      const fromStatus = competenceRow?.status || '';
      const nextStatus =
        competenceRow?.status === 'closed'
          ? 'closed'
          : ['submitted', 'processed'].includes(competenceRow?.status)
            ? competenceRow.status
            : assessment.can_ready
              ? 'ready'
              : 'preaudit';
      const payload: any = {
        ...assessment,
        status: nextStatus,
        last_evaluated_at: nowIso(),
        updated_at: nowIso(),
      };
      delete payload.can_ready;
      delete payload.can_close;
      if (!competenceRow) {
        competenceRow = await db.BillingCompetence.create({
          organization_id: orgId,
          unit_id: unitId,
          competence,
          ...payload,
          created_by_id: user.id,
          created_at: nowIso(),
        });
        await logCompetenceEvent(
          db,
          competenceRow,
          user,
          'created',
          '',
          nextStatus,
          'Competência criada automaticamente após pré-auditoria.',
          assessment,
        );
      } else {
        await db.BillingCompetence.update(competenceRow.id, payload);
        competenceRow = { ...competenceRow, ...payload };
        await logCompetenceEvent(
          db,
          competenceRow,
          user,
          nextStatus === 'ready' && fromStatus !== 'ready' ? 'ready' : 'evaluated',
          fromStatus,
          nextStatus,
          'Competência atualizada automaticamente após pré-auditoria.',
          assessment,
        );
      }
    }
    return Response.json({
      ok: true,
      events: events.length,
      created,
      resolved,
      open_issues: relevant.length,
      blocking: relevant.filter((x: any) => x.severity === 'blocking').length,
      errors: relevant.filter((x: any) => x.severity === 'error').length,
      warnings: relevant.filter((x: any) => x.severity === 'warning').length,
      competence: competenceRow,
      assessment,
    });
  }

  return null;
}
