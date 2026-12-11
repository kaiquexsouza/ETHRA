import {
  boolValue,
  canonicalRow,
  digits,
  eventProblems,
  findVisit,
  inferBillingType,
  inferRegulationStatus,
  listValue,
  nowIso,
  numberValue,
  parseDate,
  sha256,
  text,
  validateImportRow,
} from '../common.ts';
import { referenceTypeFromSource, upsertReferenceVersion } from '../references.ts';

export async function handle(ctx: any) {
  const { action, db, orgId, unitId, competence, user, body, perms } = ctx;

  if (action === 'register_import') {
    const source = (
      await db.BillingSourceSystem.filter({ id: body.sourceSystemId, organization_id: orgId })
    )[0];
    if (!source)
      return Response.json({ error: 'Sistema de origem não localizado.' }, { status: 404 });
    const row = await db.BillingImportJob.create({
      organization_id: orgId,
      unit_id: unitId,
      source_system_id: source.id,
      profile_id: text(body.profileId),
      competence: text(body.competence),
      import_type: body.importType || 'other',
      file_name: text(body.fileName),
      file_uri: text(body.fileUri),
      file_format: body.fileFormat || 'other',
      parser_status: body.parserStatus || 'not_analyzed',
      detected_columns: Array.isArray(body.detectedColumns) ? body.detectedColumns : [],
      preview_rows: [],
      field_mapping: body.fieldMapping || {},
      status: 'queued',
      record_count: 0,
      accepted_count: 0,
      rejected_count: 0,
      summary: 'Arquivo registrado para validação/importação no cockpit SUS.',
      created_by_id: user.id,
      created_at: nowIso(),
    });
    return Response.json({ import_job: row });
  }

  if (action === 'save_import_profile') {
    const source = (
      await db.BillingSourceSystem.filter({ id: body.sourceSystemId, organization_id: orgId })
    )[0];
    if (!source)
      return Response.json({ error: 'Sistema de origem não localizado.' }, { status: 404 });
    const payload = {
      organization_id: orgId,
      source_system_id: source.id,
      name: text(body.name),
      import_type: body.importType || 'other',
      file_format: body.fileFormat || 'other',
      delimiter: text(body.delimiter),
      encoding: text(body.encoding) || 'UTF-8',
      has_header: body.hasHeader !== false,
      field_mapping: body.fieldMapping || {},
      required_fields: Array.isArray(body.requiredFields) ? body.requiredFields : [],
      notes: text(body.notes),
      updated_at: nowIso(),
    };
    if (!payload.name)
      return Response.json(
        { error: 'Informe um nome para o perfil de importação.' },
        { status: 400 },
      );
    if (body.profileId) {
      const current = (
        await db.BillingImportProfile.filter({ id: body.profileId, organization_id: orgId })
      )[0];
      if (!current)
        return Response.json({ error: 'Perfil de importação não localizado.' }, { status: 404 });
      await db.BillingImportProfile.update(current.id, payload);
      return Response.json({ profile: { ...current, ...payload } });
    }
    const created = await db.BillingImportProfile.create({
      ...payload,
      status: 'homologation',
      created_by_id: user.id,
      created_at: nowIso(),
    });
    return Response.json({ profile: created });
  }

  if (action === 'validate_import_rows') {
    const job = (await db.BillingImportJob.filter({ id: body.jobId, organization_id: orgId }))[0];
    if (!job)
      return Response.json({ error: 'Arquivo de importação não localizado.' }, { status: 404 });
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
    const mapping = body.mapping || job.field_mapping || {};
    const results: any[] = [];
    let accepted = 0,
      rejected = 0;
    for (let index = 0; index < rows.length; index++) {
      const validation = await validateImportRow(
        db,
        orgId,
        job.import_type,
        rows[index],
        mapping,
        job.competence,
      );
      if (validation.issues.length) rejected++;
      else accepted++;
      if (results.length < 30 && validation.issues.length)
        results.push({ row_number: index + 2, issue_codes: validation.issues });
    }
    await db.BillingImportJob.update(job.id, {
      parser_status: 'mapped',
      record_count: rows.length,
      accepted_count: accepted,
      rejected_count: rejected,
      summary: `${rows.length} linha(s) validadas: ${accepted} apta(s), ${rejected} com pendência(s).`,
    });
    return Response.json({
      ok: true,
      job_id: job.id,
      total: rows.length,
      accepted,
      rejected,
      sample_issues: results,
      truncated: Array.isArray(body.rows) && body.rows.length > 1000,
    });
  }

  if (action === 'commit_import_rows') {
    const job = (await db.BillingImportJob.filter({ id: body.jobId, organization_id: orgId }))[0];
    if (!job)
      return Response.json({ error: 'Arquivo de importação não localizado.' }, { status: 404 });
    const source = (
      await db.BillingSourceSystem.filter({ id: job.source_system_id, organization_id: orgId })
    )[0];
    if (!source)
      return Response.json(
        { error: 'Sistema de origem do arquivo não localizado.' },
        { status: 404 },
      );
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
    const mapping = body.mapping || job.field_mapping || {};
    await db.BillingImportJob.update(job.id, {
      status: 'processing',
      summary: 'Importação em processamento.',
    });
    let accepted = 0,
      rejected = 0,
      duplicates = 0,
      skipped = 0;
    const returnAgg = new Map<string, { accepted: number; denied: number; rows: number }>();
    const referenceCounts = new Map<string, number>();

    for (let index = 0; index < rows.length; index++) {
      const raw = rows[index];
      const canonical = canonicalRow(raw, mapping);
      const rowHash = await sha256({ source: source.code, type: job.import_type, canonical });
      const prior = (
        await db.BillingImportRecordLink.filter({ import_job_id: job.id, row_hash: rowHash })
      )[0];
      if (prior) {
        duplicates++;
        continue;
      }
      const validation = await validateImportRow(
        db,
        orgId,
        job.import_type,
        raw,
        mapping,
        job.competence,
      );
      if (validation.issues.length) {
        rejected++;
        await db.BillingImportRecordLink.create({
          organization_id: orgId,
          unit_id: job.unit_id || unitId,
          import_job_id: job.id,
          row_number: index + 2,
          row_hash: rowHash,
          import_type: job.import_type,
          status: 'rejected',
          target_entity_type: '',
          target_entity_id: '',
          issue_codes: validation.issues,
          summary:
            'Linha rejeitada por validação estrutural; nenhum dado clínico bruto foi persistido neste registro de erro.',
          created_by_id: user.id,
          created_at: nowIso(),
        });
        continue;
      }

      let targetType = '',
        targetId = '';
      if (job.import_type === 'regulation') {
        const all = await db.RegulationRequest.filter({ organization_id: orgId });
        const status = inferRegulationStatus(canonical.status);
        const request = await db.RegulationRequest.create({
          organization_id: orgId,
          unit_id: job.unit_id || validation.patient.unit_id,
          patient_id: validation.patient.id,
          request_number: `IMP-${new Date().getFullYear()}-${String(all.length + 1).padStart(7, '0')}`,
          request_type: text(canonical.procedure_code) ? 'procedure' : 'consultation',
          specialty: text(canonical.specialty),
          procedure_code: text(canonical.procedure_code),
          priority: 'elective',
          clinical_summary: 'Solicitação importada de sistema regulatório externo.',
          requested_by_user_id: user.id,
          requested_at: parseDate(canonical.request_date, nowIso()),
          origin_unit_id: job.unit_id || validation.patient.unit_id,
          destination_unit_id: '',
          status,
          authorization_number: text(canonical.authorization_number),
          scheduled_at:
            status === 'scheduled' || status === 'attended'
              ? parseDate(canonical.scheduled_date, undefined as any)
              : undefined,
          attended_at:
            status === 'attended' ? parseDate(canonical.performed_at, nowIso()) : undefined,
          return_reason: '',
          mira_status: 'pending',
          rira_reference: '',
          external_system: source.code,
          external_id: text(canonical.external_id) || text(canonical.authorization_number),
          notes: `Importação ${job.id}`,
        });
        targetType = 'regulation_request';
        targetId = request.id;
      } else if (job.import_type === 'authorization') {
        let existing = (
          await db.RegulationRequest.filter({
            organization_id: orgId,
            patient_id: validation.patient.id,
            authorization_number: text(canonical.authorization_number),
          })
        )[0];
        if (existing) {
          await db.RegulationRequest.update(existing.id, {
            status: 'authorized',
            procedure_code: text(canonical.procedure_code) || existing.procedure_code,
            external_system: source.code,
            external_id: text(canonical.external_id) || existing.external_id,
            last_sync_at: nowIso(),
          });
          targetType = 'regulation_request';
          targetId = existing.id;
        } else {
          const all = await db.RegulationRequest.filter({ organization_id: orgId });
          const request = await db.RegulationRequest.create({
            organization_id: orgId,
            unit_id: job.unit_id || validation.patient.unit_id,
            patient_id: validation.patient.id,
            request_number: `AUT-${new Date().getFullYear()}-${String(all.length + 1).padStart(7, '0')}`,
            request_type: 'procedure',
            specialty: '',
            procedure_code: text(canonical.procedure_code),
            priority: 'elective',
            clinical_summary: 'Autorização importada de sistema externo.',
            requested_by_user_id: user.id,
            requested_at: nowIso(),
            origin_unit_id: job.unit_id || validation.patient.unit_id,
            destination_unit_id: '',
            status: 'authorized',
            authorization_number: text(canonical.authorization_number),
            return_reason: '',
            mira_status: 'pending',
            rira_reference: '',
            external_system: source.code,
            external_id: text(canonical.external_id) || text(canonical.authorization_number),
            last_sync_at: nowIso(),
            notes: `Importação ${job.id}`,
          });
          targetType = 'regulation_request';
          targetId = request.id;
        }
      } else if (job.import_type === 'production') {
        const visit = await findVisit(db, validation.patient.id, canonical.visit_number);
        const eventUnitId = job.unit_id || validation.patient.unit_id;
        const unit = (await db.Unit.filter({ id: eventUnitId }))[0] || null;
        const eventCompetence = text(canonical.competence) || job.competence;
        const procedure =
          (
            await db.ProcedureCatalog.filter({
              organization_id: orgId,
              coding_system: 'SIGTAP',
              version: eventCompetence,
              code: text(canonical.procedure_code),
              status: 'active',
            })
          )[0] ||
          (
            await db.ProcedureCatalog.filter({
              organization_id: orgId,
              coding_system: 'SIGTAP',
              code: text(canonical.procedure_code),
              status: 'active',
            })
          )[0] ||
          null;
        const regulation = text(canonical.authorization_number)
          ? (
              await db.RegulationRequest.filter({
                organization_id: orgId,
                patient_id: validation.patient.id,
                authorization_number: text(canonical.authorization_number),
              })
            )[0]
          : null;
        const event: any = {
          organization_id: orgId,
          unit_id: eventUnitId,
          patient_id: validation.patient.id,
          visit_id: visit.id,
          clinical_record_id: '',
          regulation_request_id: regulation?.id || '',
          regulation_source_system: regulation?.external_system || source.code,
          regulation_external_id: regulation?.external_id || '',
          procedure_catalog_id: procedure?.id || '',
          coding_system: 'SIGTAP',
          procedure_code: text(canonical.procedure_code),
          procedure_name:
            procedure?.name || text(canonical.procedure_name) || 'Procedimento SUS importado',
          performed_at: parseDate(canonical.performed_at, nowIso()),
          performed_by_user_id: '',
          quantity: Math.max(numberValue(canonical.quantity) || 1, 0.001),
          unit_value: Number(procedure?.value || 0),
          payer_type: 'SUS',
          authorization_number: text(canonical.authorization_number),
          cnes: digits(canonical.cnes) || digits(unit?.cnes),
          cbo: digits(canonical.cbo),
          competence: eventCompetence,
          billing_type: inferBillingType(canonical.billing_type),
          batch_id: '',
          created_at: nowIso(),
          created_by_id: user.id,
        };
        event.total_value = event.quantity * event.unit_value;
        const problems = eventProblems(event, procedure);
        event.validation_errors = problems
          .filter((x: any) => ['blocking', 'error'].includes(x.severity))
          .map((x: any) => x.message);
        event.status = event.validation_errors.length ? 'validation' : 'ready';
        const created = await db.BillingEvent.create(event);
        targetType = 'billing_event';
        targetId = created.id;
      } else if (job.import_type === 'reference') {
        const referenceType = referenceTypeFromSource(source);
        const rowCompetence = text(canonical.competence) || job.competence;
        if (!rowCompetence) {
          rejected++;
          await db.BillingImportRecordLink.create({
            organization_id: orgId,
            unit_id: job.unit_id || unitId,
            import_job_id: job.id,
            row_number: index + 2,
            row_hash: rowHash,
            import_type: job.import_type,
            status: 'rejected',
            target_entity_type: '',
            target_entity_id: '',
            issue_codes: ['REFERENCE_COMPETENCE_MISSING'],
            summary: 'Referência sem competência/versionamento; nenhuma atualização foi aplicada.',
            created_by_id: user.id,
            created_at: nowIso(),
          });
          continue;
        }
        if (referenceType === 'SIGTAP') {
          const code = text(canonical.code);
          const existing = (
            await db.ProcedureCatalog.filter({
              organization_id: orgId,
              coding_system: 'SIGTAP',
              version: rowCompetence,
              code,
            })
          )[0];
          const statusText = text(canonical.status).toLowerCase();
          const payload: any = {
            organization_id: orgId,
            coding_system: 'SIGTAP',
            version: rowCompetence,
            code,
            name: text(canonical.description) || `Procedimento ${code}`,
            description: text(canonical.description),
            value: numberValue(canonical.value),
            requires_authorization: boolValue(canonical.requires_authorization),
            compatibility_rules: {
              allowed_cbos: listValue(canonical.allowed_cbos).map(digits).filter(Boolean),
              allowed_cnes: listValue(canonical.allowed_cnes).map(digits).filter(Boolean),
            },
            status: /inativ|exclu|nao/.test(statusText) ? 'inactive' : 'active',
          };
          if (existing) {
            await db.ProcedureCatalog.update(existing.id, payload);
            targetId = existing.id;
          } else {
            const created = await db.ProcedureCatalog.create(payload);
            targetId = created.id;
          }
          targetType = 'procedure_catalog';
        } else if (referenceType === 'CNES') {
          const cnes = digits(canonical.code);
          if (!cnes) {
            rejected++;
            await db.BillingImportRecordLink.create({
              organization_id: orgId,
              unit_id: job.unit_id || unitId,
              import_job_id: job.id,
              row_number: index + 2,
              row_hash: rowHash,
              import_type: job.import_type,
              status: 'rejected',
              target_entity_type: '',
              target_entity_id: '',
              issue_codes: ['CNES_CODE_INVALID'],
              summary: 'Linha CNES sem código numérico válido.',
              created_by_id: user.id,
              created_at: nowIso(),
            });
            continue;
          }
          const existing = (
            await db.CnesEstablishmentReference.filter({
              organization_id: orgId,
              competence: rowCompetence,
              cnes,
            })
          )[0];
          const statusText = text(canonical.status).toLowerCase();
          const payload: any = {
            organization_id: orgId,
            competence: rowCompetence,
            cnes,
            establishment_name: text(canonical.description) || `CNES ${cnes}`,
            municipality: text(canonical.municipality),
            state: text(canonical.state).toUpperCase(),
            municipality_ibge: digits(canonical.municipality_ibge),
            status: /inativ|desativ|baixad/.test(statusText)
              ? 'inactive'
              : statusText
                ? 'active'
                : 'unknown',
            service_codes: listValue(canonical.service_codes),
            cbo_codes: listValue(canonical.cbo_codes).map(digits).filter(Boolean),
            source_system_id: source.id,
            source_version_id: '',
            updated_at: nowIso(),
          };
          if (existing) {
            await db.CnesEstablishmentReference.update(existing.id, payload);
            targetId = existing.id;
          } else {
            const created = await db.CnesEstablishmentReference.create({
              ...payload,
              created_at: nowIso(),
            });
            targetId = created.id;
          }
          targetType = 'cnes_establishment_reference';
        } else {
          skipped++;
          await db.BillingImportRecordLink.create({
            organization_id: orgId,
            unit_id: job.unit_id || unitId,
            import_job_id: job.id,
            row_number: index + 2,
            row_hash: rowHash,
            import_type: job.import_type,
            status: 'skipped',
            target_entity_type: '',
            target_entity_id: '',
            issue_codes: ['REFERENCE_SOURCE_UNSUPPORTED'],
            summary:
              'A origem ainda não possui adaptador de referência homologado. Nenhum cadastro foi alterado.',
            created_by_id: user.id,
            created_at: nowIso(),
          });
          continue;
        }
        referenceCounts.set(rowCompetence, (referenceCounts.get(rowCompetence) || 0) + 1);
      } else if (job.import_type === 'billing_return') {
        const batch = (
          await db.BillingBatch.filter({
            organization_id: orgId,
            batch_number: text(canonical.batch_number),
          })
        )[0];
        if (!batch) {
          rejected++;
          await db.BillingImportRecordLink.create({
            organization_id: orgId,
            unit_id: job.unit_id || unitId,
            import_job_id: job.id,
            row_number: index + 2,
            row_hash: rowHash,
            import_type: job.import_type,
            status: 'rejected',
            target_entity_type: '',
            target_entity_id: '',
            issue_codes: ['BATCH_NOT_FOUND'],
            summary: 'Retorno rejeitado porque o lote informado não existe no ETHRA.',
            created_by_id: user.id,
            created_at: nowIso(),
          });
          continue;
        }
        const agg = returnAgg.get(batch.id) || { accepted: 0, denied: 0, rows: 0 };
        agg.accepted += numberValue(canonical.accepted_value);
        agg.denied += numberValue(canonical.denied_value);
        agg.rows++;
        returnAgg.set(batch.id, agg);
        targetType = 'billing_batch';
        targetId = batch.id;
      } else {
        skipped++;
        await db.BillingImportRecordLink.create({
          organization_id: orgId,
          unit_id: job.unit_id || unitId,
          import_job_id: job.id,
          row_number: index + 2,
          row_hash: rowHash,
          import_type: job.import_type,
          status: 'skipped',
          target_entity_type: '',
          target_entity_id: '',
          issue_codes: ['MANUAL_REVIEW_REQUIRED'],
          summary:
            'Tipo de importação mantido para homologação manual; nenhuma alteração operacional foi aplicada.',
          created_by_id: user.id,
          created_at: nowIso(),
        });
        continue;
      }

      accepted++;
      await db.BillingImportRecordLink.create({
        organization_id: orgId,
        unit_id: job.unit_id || unitId,
        import_job_id: job.id,
        row_number: index + 2,
        row_hash: rowHash,
        import_type: job.import_type,
        status: 'accepted',
        target_entity_type: targetType,
        target_entity_id: targetId,
        issue_codes: [],
        summary: `Registro importado para ${targetType}.`,
        created_by_id: user.id,
        created_at: nowIso(),
      });
    }

    for (const [batchId, agg] of returnAgg.entries())
      await db.BillingBatch.update(batchId, {
        accepted_value: agg.accepted,
        denied_value: agg.denied,
        status: 'processed',
        notes: `Retorno processado pelo arquivo ${job.file_name}: ${agg.rows} linha(s).`,
      });
    for (const [refCompetence] of referenceCounts.entries()) {
      const referenceType = referenceTypeFromSource(source);
      const total =
        referenceType === 'SIGTAP'
          ? (
              await db.ProcedureCatalog.filter({
                organization_id: orgId,
                coding_system: 'SIGTAP',
                version: refCompetence,
              })
            ).length
          : referenceType === 'CNES'
            ? (
                await db.CnesEstablishmentReference.filter({
                  organization_id: orgId,
                  competence: refCompetence,
                })
              ).length
            : 0;
      await upsertReferenceVersion(db, orgId, source, refCompetence, total, user);
    }
    const status = rejected || skipped ? (accepted ? 'partial' : 'failed') : 'processed';
    await db.BillingImportJob.update(job.id, {
      status,
      record_count: rows.length,
      accepted_count: accepted,
      rejected_count: rejected,
      summary: `${accepted} importado(s), ${rejected} rejeitado(s), ${duplicates} duplicado(s), ${skipped} mantido(s) para revisão.`,
      completed_at: nowIso(),
    });
    return Response.json({
      ok: true,
      total: rows.length,
      accepted,
      rejected,
      duplicates,
      skipped,
      status,
      truncated: Array.isArray(body.rows) && body.rows.length > 1000,
    });
  }

  return null;
}
