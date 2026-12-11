import { resolveEngagement, normalizedCbo, serviceDay } from './professionals.ts';
import { verifyCareAuthorization } from './careAuthorizations.ts';
import { readAll, scopedRecord, unitFor } from './access.ts';
import {
  BillingError,
  assessEvent,
  catalogueMatches,
  digits,
  EDITABLE_EVENT_STATUSES,
  estimateUnitValue,
  referenceCompetence,
  text,
  validCompetence,
} from './policy.ts';

export const nowIso = () => new Date().toISOString();
const money = (value: any) => Math.round(Number(value || 0) * 100) / 100;

function rateActiveOn(rate: any, day: string) {
  return (
    rate?.status === 'active' &&
    (!rate.effective_from || rate.effective_from <= day) &&
    (!rate.effective_to || rate.effective_to >= day)
  );
}

async function resolveContractRate(db: any, event: any, rateId: string) {
  if (!event.provider_contract_id)
    throw new BillingError(
      'O vínculo profissional não possui contrato ativo. Vincule a PJ a um contrato antes de faturar.',
      409,
    );
  if (!rateId)
    throw new BillingError('Selecione o item da tabela contratual que remunera este serviço.', 409);
  const rate = (
    await db.ContractServiceRate.filter({
      id: rateId,
      contract_id: event.provider_contract_id,
      status: 'active',
    })
  )[0];
  if (!rate)
    throw new BillingError('Item da tabela contratual não localizado para este contrato.', 409);
  const day = serviceDay(event.performed_at);
  if (
    rate.organization_id !== event.organization_id ||
    rate.unit_id !== event.unit_id ||
    !rateActiveOn(rate, day)
  )
    throw new BillingError('Item contratual fora da unidade ou vigência do atendimento.', 409);
  const mapped = Array.isArray(rate.procedure_codes)
    ? rate.procedure_codes.map((code: any) => text(code)).filter(Boolean)
    : [];
  if (mapped.length && event.procedure_code && !mapped.includes(event.procedure_code))
    throw new BillingError(
      'O procedimento selecionado não está mapeado para este item da tabela contratual.',
      409,
    );
  const aggregate = await db.ContractBillingEntry.filter({
    contract_id: event.provider_contract_id,
    competence: event.competence,
    service_rate_id: rate.id,
  });
  if (aggregate.some((entry: any) => entry.status !== 'cancelled'))
    throw new BillingError(
      'Este item contratual já foi lançado de forma agregada nesta competência. Cancele o agregado antes de lançar por paciente.',
      409,
    );
  const unitValue = money(rate.unit_price);
  if (unitValue < 0) throw new BillingError('Valor contratual inválido.', 409);
  return {
    rate,
    fields: {
      contract_service_rate_id: rate.id,
      contract_service_code: rate.service_code || '',
      contract_service_name: rate.service_name || event.procedure_name || 'Serviço contratado',
      contract_billing_unit: rate.billing_unit || 'unidade',
      contract_unit_value: unitValue,
      contract_total_value: money(Number(event.quantity || 0) * unitValue),
      contract_rate_source_instrument: rate.source_instrument || '',
      contract_pricing_status: 'resolved',
      contract_finance_status: 'pending_billing',
    },
  };
}

export async function listContractRates(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const engagementId = text(body.professionalEngagementId);
  if (!engagementId)
    return { contract: null, rates: [], complete: true, message: 'Selecione o executante.' };
  const performedAt = text(body.performedAt) || new Date().toISOString();
  const snapshot = await resolveEngagement(db, unit, engagementId, performedAt, 'executor');
  if (!snapshot.contract_id)
    return {
      contract: null,
      rates: [],
      complete: false,
      message: 'O vínculo selecionado não possui contrato associado.',
    };
  const contract = (
    await db.Contract.filter({ id: snapshot.contract_id, organization_id: unit.organization_id })
  )[0];
  if (!contract) throw new BillingError('Contrato do vínculo profissional não localizado.', 409);
  const day = serviceDay(performedAt);
  const rates = (
    await readAll(db.ContractServiceRate, {
      organization_id: unit.organization_id,
      unit_id: unit.id,
      contract_id: contract.id,
      status: 'active',
    })
  ).filter((rate: any) => rateActiveOn(rate, day) && rate.requires_patient !== false);
  const procedureCode = text(body.procedureCode);
  return {
    contract: {
      id: contract.id,
      contract_number: contract.contract_number,
      supplier_id: contract.supplier_id,
      supplier_name: contract.supplier_name,
      financial_model: contract.financial_model,
      monthly_ceiling: contract.monthly_ceiling,
      start_date: contract.start_date,
      end_date: contract.end_date,
    },
    rates: rates.map((rate: any) => ({
      ...rate,
      suggested:
        Boolean(procedureCode) &&
        (rate.service_code === procedureCode ||
          (Array.isArray(rate.procedure_codes) && rate.procedure_codes.includes(procedureCode))),
    })),
    complete: rates.length > 0,
    message: rates.length
      ? ''
      : 'Este contrato ainda não possui tabela de serviços cadastrada. Cadastre os valores contratuais antes de faturar.',
  };
}
export async function ensureOpen(db: any, unit: any, competence: string) {
  if (!validCompetence(competence)) throw new BillingError('Competência inválida.');
  const closed = await db.BillingCompetence.filter({
    organization_id: unit.organization_id,
    unit_id: unit.id,
    competence,
    status: 'closed',
  });
  if (closed.length)
    throw new BillingError('Competência fechada. É necessária reabertura justificada.', 409);
}
export async function exactCatalogue(db: any, event: any) {
  const query: any = {
    organization_id: event.organization_id,
    coding_system: event.coding_system,
    code: event.procedure_code,
    status: 'active',
  };
  if (event.coding_system === 'SIGTAP') query.version = referenceCompetence(event);
  if (event.procedure_catalog_id) query.id = event.procedure_catalog_id;
  const rows = await db.ProcedureCatalog.filter(query, 'id', 2);
  if (rows.length > 1)
    throw new BillingError(
      'Catálogo duplicado para código e competência; revise antes de faturar.',
      409,
    );
  return rows[0] || null;
}
export async function auditBilling(
  db: any,
  user: any,
  row: any,
  entity: string,
  action: string,
  snapshot: any,
) {
  return db.AuditLog.create({
    organization_id: row.organization_id,
    user_id: user.id,
    user_name: user.full_name || user.email || '',
    action,
    entity_type: entity,
    entity_id: row.id,
    new_data: snapshot,
    occurred_at: nowIso(),
  });
}
export async function ensureCaptureAudit(db: any, user: any, event: any) {
  const existing = await db.AuditLog.filter(
    {
      organization_id: event.organization_id,
      entity_type: 'billing_event',
      entity_id: event.id,
      action: 'billing_event_captured',
    },
    'id',
    1,
  );
  if (existing.length) return;
  await auditBilling(db, user, event, 'billing_event', 'billing_event_captured', {
    competence: event.competence,
    reference_competence: event.reference_competence,
    billing_type: event.billing_type,
    clinical_record_id: event.clinical_record_id,
    visit_id: event.visit_id,
    professional_engagement_id: event.professional_engagement_id,
    supplier_id: event.supplier_id,
    provider_contract_id: event.provider_contract_id,
    contract_service_rate_id: event.contract_service_rate_id,
    reference_total_value: event.reference_total_value,
    contract_total_value: event.contract_total_value,
    status: event.status,
  });
}

export async function captureEvent(db: any, access: any, body: any) {
  const { record: visit, unit } = await scopedRecord(
    db,
    'ClinicalVisit',
    text(body.visitId),
    access,
  );
  if (body.unitId && body.unitId !== unit.id)
    throw new BillingError('Atendimento fora da unidade selecionada.', 403);
  if (body.organizationId && body.organizationId !== unit.organization_id)
    throw new BillingError('Organização divergente.', 403);
  const patient = (
    await db.Patient.filter({ id: body.patientId, organization_id: unit.organization_id })
  )[0];
  if (!patient || visit.patient_id !== patient.id)
    throw new BillingError('Paciente e atendimento incompatíveis.');
  const competence = text(body.competence);
  await ensureOpen(db, unit, competence);
  let regulation: any = null;
  if (body.regulation_request_id) {
    regulation = (
      await db.RegulationRequest.filter({
        id: body.regulation_request_id,
        organization_id: unit.organization_id,
        unit_id: unit.id,
        patient_id: patient.id,
      })
    )[0];
    if (!regulation || ['returned', 'cancelled'].includes(regulation.status))
      throw new BillingError('Autorização incompatível com o paciente/unidade.');
  }
  let sourceRecord: any = null;
  if (body.clinical_record_id) {
    const record = (
      await db.ClinicalRecord.filter({
        id: body.clinical_record_id,
        organization_id: unit.organization_id,
        unit_id: unit.id,
        patient_id: patient.id,
        visit_id: visit.id,
      })
    )[0];
    if (!record) throw new BillingError('Registro clínico fora do atendimento.');
    if (record.record_type !== 'procedure' || record.status !== 'signed')
      throw new BillingError('Somente procedimento clínico assinado pode originar produção.', 409);
    const content = record.content || {};
    if (
      text(body.procedure_code) !== text(content.procedure_code) ||
      (body.coding_system || 'SIGTAP') !== (content.coding_system || 'internal') ||
      Number(body.quantity) !== Number(content.quantity) ||
      text(body.professional_engagement_id) !== text(record.professional_engagement_id) ||
      text(body.performed_at) !== text(record.signed_at || record.authored_at)
    )
      throw new BillingError(
        'A produção diverge do procedimento assinado. Corrija a origem no Clinical.',
        409,
      );
    sourceRecord = record;
    const existing = await db.BillingEvent.filter(
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
        clinical_record_id: record.id,
      },
      'id',
      2,
    );
    if (existing.length > 1)
      throw new BillingError(
        'Produção duplicada na origem. Concilie os registros existentes.',
        409,
      );
    if (existing[0]) {
      await ensureCaptureAudit(db, access.user, existing[0]);
      return { event: existing[0], idempotent: true, official_submission: false };
    }
  }
  const event: any = {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    patient_id: patient.id,
    visit_id: visit.id,
    clinical_record_id: text(body.clinical_record_id),
    regulation_request_id: regulation?.id || '',
    regulation_source_system: regulation?.external_system || '',
    regulation_external_id: regulation?.external_id || '',
    procedure_catalog_id: text(body.procedure_catalog_id),
    coding_system: body.coding_system || 'SIGTAP',
    procedure_code: text(body.procedure_code || regulation?.procedure_code),
    procedure_name: text(body.procedure_name),
    performed_at: text(body.performed_at),
    performed_by_user_id: visit.responsible_user_id || '',
    professional_cns: digits(body.professional_cns),
    quantity: Number(body.quantity),
    unit_value: Number(body.unit_value ?? 0),
    payer_type: body.payer_type || 'SUS',
    authorization_number: text(body.authorization_number || regulation?.authorization_number),
    cnes: digits(body.cnes) || digits(unit.cnes),
    cbo: normalizedCbo(body.cbo),
    competence,
    reference_competence: text(body.reference_competence),
    billing_type: text(body.billing_type),
    batch_id: '',
    created_at: nowIso(),
    created_by_id: access.user.id,
  };
  if (!text(body.professional_engagement_id))
    throw new BillingError('Selecione o vínculo do profissional executante com PJ e unidade.');
  const executor = await resolveEngagement(
    db,
    unit,
    text(body.professional_engagement_id),
    event.performed_at,
    'executor',
  );
  if (
    sourceRecord &&
    (text(sourceRecord.professional_id) !== text(executor.professional_id) ||
      text(sourceRecord.supplier_id) !== text(executor.supplier_id) ||
      text(sourceRecord.provider_contract_id) !== text(executor.contract_id) ||
      text(sourceRecord.specialty_id) !== text(executor.specialty_id) ||
      text(sourceRecord.cbo) !== text(executor.cbo))
  )
    throw new BillingError(
      'O vínculo atual difere do snapshot assinado. Revise a origem contratual sem alterar a autoria clínica.',
      409,
    );
  Object.assign(event, executorFields(executor));
  if (sourceRecord?.author_user_id) event.performed_by_user_id = sourceRecord.author_user_id;
  if (text(body.requesting_engagement_id)) {
    const requester = await resolveEngagement(
      db,
      unit,
      text(body.requesting_engagement_id),
      event.performed_at,
      'requester',
    );
    Object.assign(event, requesterFields(requester));
  }
  event.reference_competence = referenceCompetence(event);
  const catalogue = await exactCatalogue(db, event);
  if (body.procedure_catalog_id && !catalogueMatches(event, catalogue))
    throw new BillingError(
      'Catálogo selecionado pertence a outro código, organização ou competência. Selecione novamente.',
    );
  if (catalogue) {
    event.procedure_catalog_id = catalogue.id;
    event.procedure_name = catalogue.name;
    if (event.payer_type === 'SUS')
      event.unit_value = estimateUnitValue(catalogue, event.billing_type);
  }
  event.total_value = money(event.quantity * event.unit_value);
  event.reference_unit_value = money(event.unit_value);
  event.reference_total_value = event.total_value;
  const contractPricing = await resolveContractRate(db, event, text(body.contract_service_rate_id));
  Object.assign(event, contractPricing.fields);
  const issues = assessEvent(event, catalogue, unit);
  if (
    issues.some((i) =>
      [
        'PERFORMED_AT_INVALID',
        'QUANTITY_INVALID',
        'SUS_QUANTITY_INTEGER',
        'VALUE_INVALID',
        'PROCEDURE_REQUIRED',
        'INSTRUMENT_INVALID',
      ].includes(i.code),
    )
  )
    throw new BillingError(
      issues
        .filter((i) => i.severity === 'error')
        .map((i) => i.message)
        .join(' '),
    );
  event.validation_errors = issues.filter((i) => i.severity === 'error').map((i) => i.message);
  event.status = event.validation_errors.length ? 'validation' : 'ready';
  const created = await db.BillingEvent.create(event);
  try {
    await ensureCaptureAudit(db, access.user, created);
  } catch {
    throw new BillingError(
      `Lançamento ${created.id} salvo, mas a auditoria falhou. Não repita a captura; solicite revisão deste registro.`,
      409,
    );
  }
  return { event: created, issues, official_submission: false };
}
export async function revalidateEvent(db: any, access: any, body: any) {
  const { record: row, unit } = await scopedRecord(db, 'BillingEvent', text(body.eventId), access);
  await ensureOpen(db, unit, row.competence);
  if (['sent_to_finance', 'paid'].includes(row.contract_finance_status))
    throw new BillingError(
      'Este lançamento já gerou obrigação financeira. Reabra/corrija a competência antes de alterar o faturamento.',
      409,
    );
  if (row.batch_id || !EDITABLE_EVENT_STATUSES.includes(row.status))
    throw new BillingError(
      'Registro já vinculado a lote ou encerrado. A revalidação avulsa foi bloqueada.',
      409,
    );
  const allowed = new Set([
    'cbo',
    'professional_cns',
    'authorization_number',
    'professional_engagement_id',
    'requesting_engagement_id',
    'contract_service_rate_id',
  ]);
  const patch = body.patch || {};
  if (Object.keys(patch).some((k) => !allowed.has(k)))
    throw new BillingError('Campo não permitido na correção de faturamento.');
  const update: any = {};
  if (row.professional_engagement_id && ('cbo' in patch || 'professional_cns' in patch))
    throw new BillingError(
      'CBO e CNS são derivados do vínculo cadastrado; selecione outro vínculo em vez de sobrescrever os dados.',
    );
  for (const key of Object.keys(patch)) {
    if (
      [
        'professional_engagement_id',
        'requesting_engagement_id',
        'contract_service_rate_id',
      ].includes(key)
    )
      continue;
    update[key] =
      key === 'professional_cns'
        ? digits(patch[key])
        : key === 'cbo'
          ? normalizedCbo(patch[key])
          : text(patch[key]);
  }
  if ('professional_engagement_id' in patch)
    Object.assign(
      update,
      executorFields(
        await resolveEngagement(
          db,
          unit,
          text(patch.professional_engagement_id),
          row.performed_at,
          'executor',
        ),
      ),
    );
  if ('requesting_engagement_id' in patch)
    Object.assign(
      update,
      text(patch.requesting_engagement_id)
        ? requesterFields(
            await resolveEngagement(
              db,
              unit,
              text(patch.requesting_engagement_id),
              row.performed_at,
              'requester',
            ),
          )
        : {
            requesting_engagement_id: '',
            requesting_professional_id: '',
            requesting_professional_snapshot: {},
          },
    );

  if (row.care_authorization_id) {
    const { guide } = await verifyCareAuthorization(db, row, row.care_authorization_id);
    if (
      'authorization_number' in patch &&
      text(patch.authorization_number) !== guide.authorization_number
    )
      throw new BillingError('Número deve corresponder à guia vinculada.', 409);
    update.authorization_number = guide.authorization_number;
  }
  const merged = { ...row, ...update };
  const catalogue = await exactCatalogue(db, merged);
  const rateId =
    'contract_service_rate_id' in patch
      ? text(patch.contract_service_rate_id)
      : text(row.contract_service_rate_id);
  const pricing = await resolveContractRate(db, merged, rateId);
  Object.assign(update, pricing.fields);
  update.reference_unit_value = money(merged.unit_value);
  update.reference_total_value = money(
    Number(merged.quantity || 0) * Number(merged.unit_value || 0),
  );
  const priced = { ...merged, ...update };
  const issues = assessEvent(priced, catalogue, unit);
  update.validation_errors = issues.filter((i) => i.severity === 'error').map((i) => i.message);
  update.status = update.validation_errors.length ? 'validation' : 'ready';
  await db.BillingEvent.update(row.id, update);
  await auditBilling(db, access.user, row, 'billing_event', 'billing_event_revalidated', {
    status: update.status,
    fields: Object.keys(patch),
    previous_professional_engagement_id: row.professional_engagement_id || '',
    professional_engagement_id:
      update.professional_engagement_id || row.professional_engagement_id || '',
    issue_codes: issues.map((i) => i.code),
  });
  return { event: { ...row, ...update }, issues };
}
export async function listCatalogue(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const competence = text(body.referenceCompetence || body.competence);
  if (!validCompetence(competence)) throw new BillingError('Competência de referência inválida.');
  const codingSystem = text(body.codingSystem || 'SIGTAP');
  if (!['SIGTAP', 'TUSS', 'internal'].includes(codingSystem))
    throw new BillingError('Sistema de codificação desconhecido.');
  const query: any = {
    organization_id: unit.organization_id,
    coding_system: codingSystem,
    status: 'active',
  };
  if (codingSystem === 'SIGTAP') query.version = competence;
  const rows = await readAll(db.ProcedureCatalog, query, 'code');
  return {
    procedures: rows.map((row) => ({
      ...row,
      estimated_value: estimateUnitValue(row, text(body.instrument)),
    })),
    reference_competence: competence,
    complete: true,
  };
}

export function executorFields(snapshot: any) {
  return {
    professional_id: snapshot.professional_id,
    professional_engagement_id: snapshot.engagement_id,
    professional_name: snapshot.professional_name,
    professional_cns: snapshot.cns,
    performed_by_user_id: snapshot.user_id,
    cbo: snapshot.cbo,
    cnes: snapshot.cnes,
    supplier_id: snapshot.supplier_id,
    supplier_name: snapshot.supplier_name,
    provider_contract_id: snapshot.contract_id,
    specialty_id: snapshot.specialty_id,
    specialty_name: snapshot.specialty_name,
    professional_snapshot: snapshot,
  };
}
export function requesterFields(snapshot: any) {
  return {
    requesting_professional_id: snapshot.professional_id,
    requesting_engagement_id: snapshot.engagement_id,
    requesting_professional_snapshot: snapshot,
  };
}
