import { readAll, unitFor } from './access.ts';
import { BillingError, text } from './policy.ts';
import { captureEvent, ensureCaptureAudit } from './production.ts';
import { serviceDay } from './professionals.ts';

const minimalPatient = (patient: any) => ({
  id: patient.id,
  medical_record_number: patient.medical_record_number || '',
  display_name: patient.social_name || patient.full_name || '',
  birth_date: patient.birth_date || '',
});

async function candidateSource(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const [records, events, visits, patients] = await Promise.all([
    readAll(
      db.ClinicalRecord,
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
        record_type: 'procedure',
        status: 'signed',
      },
      '-signed_at',
    ),
    readAll(
      db.BillingEvent,
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
      },
      '-created_at',
    ),
    readAll(
      db.ClinicalVisit,
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
      },
      '-started_at',
    ),
    readAll(
      db.Patient,
      {
        organization_id: unit.organization_id,
        unit_id: unit.id,
      },
      'id',
    ),
  ]);

  const capturedRecordIds = new Set(
    events.map((event: any) => text(event.clinical_record_id)).filter(Boolean),
  );
  const visitMap = new Map(visits.map((visit: any) => [visit.id, visit]));
  const patientMap = new Map(patients.map((patient: any) => [patient.id, patient]));

  const candidates = records
    .filter((record: any) => !capturedRecordIds.has(record.id))
    .map((record: any) => {
      const content = record.content || {};
      const visit = visitMap.get(record.visit_id);
      const patient = patientMap.get(record.patient_id);
      const structured =
        Boolean(text(content.procedure_code)) &&
        Boolean(text(content.procedure_name)) &&
        Number(content.quantity || 0) > 0 &&
        Boolean(text(record.professional_engagement_id));
      const contractReady = Boolean(text(record.provider_contract_id));
      return {
        clinical_record_id: record.id,
        patient: patient ? minimalPatient(patient) : { id: record.patient_id },
        visit_id: record.visit_id,
        visit_number: visit?.visit_number || '',
        visit_status: visit?.status || '',
        regulation_request_id: record.regulation_request_id || visit?.regulation_request_id || '',
        performed_at: record.signed_at || record.authored_at || '',
        procedure_code: text(content.procedure_code),
        procedure_name: text(content.procedure_name),
        coding_system: text(content.coding_system) || 'internal',
        quantity: Number(content.quantity || 0),
        professional_id: record.professional_id || '',
        professional_engagement_id: record.professional_engagement_id || '',
        professional_name:
          record.professional_snapshot?.professional_name || record.author_name || '',
        supplier_id: record.supplier_id || '',
        supplier_name: record.professional_snapshot?.supplier_name || '',
        provider_contract_id: record.provider_contract_id || '',
        contract_number: record.professional_snapshot?.contract_number || '',
        specialty_id: record.specialty_id || '',
        specialty_name: record.professional_snapshot?.specialty_name || '',
        cbo: record.cbo || record.professional_snapshot?.cbo || '',
        candidate_status: !structured
          ? 'needs_clinical_correction'
          : contractReady
            ? 'ready_for_billing_validation'
            : 'needs_billing_mapping',
      };
    });

  return { unit, candidates, captured_count: capturedRecordIds.size };
}

export async function listClinicalCandidates(db: any, access: any, body: any) {
  const { unit, candidates } = await candidateSource(db, access, body);
  return {
    unit: { id: unit.id, code: unit.code, name: unit.name },
    candidates,
    count: candidates.length,
    privacy: {
      clinical_note_content_exposed: false,
      fields:
        'Identificação mínima do paciente, atendimento, procedimento executado e snapshot administrativo do vínculo profissional.',
    },
  };
}

async function resolveCandidateContractRate(db: any, unit: any, candidate: any) {
  if (!candidate.provider_contract_id)
    throw new BillingError(
      'O vínculo clínico não possui contrato de prestador. Regularize o vínculo antes da captura.',
      409,
    );
  const day = serviceDay(candidate.performed_at);
  const rates = await readAll(db.ContractServiceRate, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    contract_id: candidate.provider_contract_id,
    status: 'active',
  });
  const explicit = rates.filter((rate: any) => {
    const active =
      (!rate.effective_from || rate.effective_from <= day) &&
      (!rate.effective_to || rate.effective_to >= day);
    const codes = Array.isArray(rate.procedure_codes)
      ? rate.procedure_codes.map((code: any) => text(code))
      : [];
    const mapped =
      text(rate.service_code) === candidate.procedure_code ||
      codes.includes(candidate.procedure_code);
    return active && mapped;
  });
  if (!explicit.length)
    throw new BillingError(
      'Nenhum item contratual ativo está explicitamente mapeado para este procedimento. Faça o vínculo na tabela do contrato antes de faturar.',
      409,
    );
  if (explicit.length > 1)
    throw new BillingError(
      'Mais de um item contratual está mapeado para este procedimento. Selecione/corrija a tabela contratual antes da captura.',
      409,
    );
  return explicit[0];
}

export async function captureClinicalCandidate(db: any, access: any, body: any) {
  const recordId = text(body.clinicalRecordId);
  if (!recordId) throw new BillingError('Registro clínico não informado.');

  const { unit, candidates } = await candidateSource(db, access, body);
  const already = (
    await db.BillingEvent.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
      clinical_record_id: recordId,
    })
  )[0];
  if (already) {
    await ensureCaptureAudit(db, access.user, already);
    return { event: already, idempotent: true, official_submission: false };
  }

  const candidate = candidates.find((row: any) => row.clinical_record_id === recordId);
  if (!candidate) throw new BillingError('Procedimento clínico já capturado ou indisponível.', 409);
  if (candidate.candidate_status === 'needs_clinical_correction')
    throw new BillingError(
      'O procedimento clínico precisa ser corrigido antes da captura no Faturamento.',
      409,
    );
  if (candidate.candidate_status === 'needs_billing_mapping')
    throw new BillingError(
      'O vínculo do executante não possui contrato de prestador para esta execução.',
      409,
    );
  const rate = await resolveCandidateContractRate(db, unit, candidate);

  const result = await captureEvent(db, access, {
    organizationId: unit.organization_id,
    unitId: unit.id,
    patientId: candidate.patient.id,
    visitId: candidate.visit_id,
    clinical_record_id: candidate.clinical_record_id,
    regulation_request_id: candidate.regulation_request_id,
    professional_engagement_id: candidate.professional_engagement_id,
    procedure_code: candidate.procedure_code,
    procedure_name: candidate.procedure_name,
    coding_system: candidate.coding_system,
    quantity: candidate.quantity,
    performed_at: candidate.performed_at,
    competence: text(body.competence),
    reference_competence: text(body.referenceCompetence || body.competence),
    billing_type: text(body.billingType),
    payer_type: text(body.payerType) || 'SUS',
    authorization_number: text(body.authorizationNumber),
    contract_service_rate_id: rate.id,
    cnes: unit.cnes || '',
  });
  return { ...result, source: 'clinical_candidate' };
}
