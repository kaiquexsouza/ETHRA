import { appendLedgerEvent } from './auditLedger.generated.ts';
import { clinicalVisitReferences } from './visitReferences.ts';
import { sha256, verifyRecordIntegrity, QUALIFIED_SIGNATURE } from './integrity.ts';
import { SIGNATURE_PROVIDERS, providerSummary } from './signatureProviders.ts';
import {
  clinicalEntryContext,
  assertPatientIdentifierAvailable,
  clinicalReference,
} from './entryAccess.ts';
import { searchClinicalPatients } from './patientSearch.ts';
import {
  clinicalRecordReadContext,
  readAuthorizedClinicalRecords,
  readAuthorizedClinicalSignatures,
  CLINICAL_HISTORY_LIMIT,
} from './recordReadAccess.ts';
import { clinicalRecordWriteGrants, clinicalRecordWriteType } from './recordWriteAccess.ts';
import { cortexWorklist } from './cortexRead.ts';
import { clinicalHome } from './physicianHome.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { syncClosedAppointment } from './careEpisodeLinks.ts';
import { buildClinicalSummary, buildClinicalTimeline } from './clinicalSummary.ts';
import { professionalChoicesForUser, resolveProfessionalChoice } from './professionalContext.ts';
import { nursingProcessSummary, planNursingSignature } from './nursingProcess.ts';
import { SES_GO, buildFhirDocument, validateFhirDocument } from './fhirDocument.ts';

const nowIso = () => new Date().toISOString();
const addHours = (iso: string, h: number) =>
  new Date(new Date(iso).getTime() + h * 3600000).toISOString();
const addYearsDate = (iso: string, y: number) => {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + y);
  return d.toISOString().slice(0, 10);
};
async function logAccess(
  db: any,
  user: any,
  patient: any,
  accessType: string,
  entityType = '',
  entityId = '',
  visitId = '',
  purpose = '',
  breakGlassId = '',
) {
  return db.ClinicalAccessLog.create({
    organization_id: patient.organization_id,
    unit_id: patient.unit_id,
    patient_id: patient.id,
    visit_id: visitId,
    user_id: user.id,
    user_name: user.full_name || user.email,
    access_type: accessType,
    entity_type: entityType,
    entity_id: entityId,
    purpose,
    occurred_at: nowIso(),
    break_glass_id: breakGlassId,
  });
}
async function appendAudit(
  db: any,
  user: any,
  orgId: string,
  unitId: string,
  entityType: string,
  entityId: string,
  actionType: string,
  actionLabel: string,
  snapshot: any,
) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    role: user.role || '',
  };
  const sigSnap = {
    entity_type: entityType,
    entity_id: entityId,
    action_type: actionType,
    action_label: actionLabel,
    signed_at: signedAt,
    actor,
    data: snapshot,
  };
  const payloadHash = await sha256(sigSnap);
  const signature = await db.ActionSignature.create({
    organization_id: orgId,
    unit_id: unitId,
    entity_type: 'clinical',
    entity_id: entityId,
    process_id: '',
    movement_id: '',
    action_type: actionType,
    action_label: actionLabel,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    assurance_level: 'session',
    signature_standard: '',
    certificate_subject: '',
    certificate_issuer: '',
    certificate_serial: '',
    certificate_chain_status: 'not_checked',
    revocation_status: 'not_checked',
    timestamp_status: 'not_checked',
    validation_status: 'not_applicable',
    external_signature_reference: '',
    paperless_eligible: false,
    statement: `Ação clínica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA. Esta assinatura de sessão não equivale a assinatura qualificada ICP-Brasil/NGS2.`,
    payload_hash: payloadHash,
    snapshot: sigSnap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const lp = {
    organization_id: orgId,
    unit_id: unitId,
    event_type: actionType,
    entity_type: entityType,
    entity_id: entityId,
    process_id: '',
    command_id: '',
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: actionLabel,
    snapshot: sigSnap,
  };
  await appendLedgerEvent(db, lp);
  return signature;
}
// Qualified signature over the record payload hash: stored as one more clinical ActionSignature
// (certificate fields filled), its snapshot holding the signature value, and chained in the
// audit ledger like every signature.
async function appendQualifiedSignature(
  db: any,
  user: any,
  record: any,
  provider: any,
  signed: any,
) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    role: user.role || '',
  };
  const snapshot = {
    entity_type: 'clinical_record',
    entity_id: record.id,
    action_type: QUALIFIED_SIGNATURE,
    action_label: 'Registro clínico assinado com certificado',
    signed_at: signedAt,
    actor,
    data: {
      patient_id: record.patient_id,
      visit_id: record.visit_id,
      record_type: record.record_type,
      payload_hash: record.payload_hash,
      session_signature_id: record.signature_id,
      provider: provider.id,
      assurance: provider.assurance,
      standard: signed.standard,
      signature_algorithm: signed.signature_algorithm,
      signature_value: signed.signature_value,
      public_key_jwk: signed.public_key_jwk || null,
      cms_base64: signed.cms_base64 || '',
      certificate: signed.certificate,
      reference: signed.reference,
    },
  };
  const payloadHash = await sha256(snapshot);
  const qualified = provider.assurance === 'qualified';
  const signature = await db.ActionSignature.create({
    organization_id: record.organization_id,
    unit_id: record.unit_id,
    entity_type: 'clinical',
    entity_id: record.id,
    process_id: '',
    movement_id: '',
    action_type: QUALIFIED_SIGNATURE,
    action_label: snapshot.action_label,
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: qualified ? 'icp_brasil_cades' : 'simulated_certificate',
    assurance_level: qualified ? 'ngs2' : 'simulated',
    signature_standard: signed.standard,
    certificate_subject: signed.certificate.subject,
    certificate_issuer: signed.certificate.issuer,
    certificate_serial: signed.certificate.serial,
    certificate_valid_from: signed.certificate.valid_from,
    certificate_valid_to: signed.certificate.valid_to,
    // Chain, revocation and timestamp are validated only by a real ICP-Brasil adapter.
    certificate_chain_status: 'not_checked',
    revocation_status: 'not_checked',
    timestamp_status: 'not_checked',
    validation_status: qualified ? 'pending' : 'not_applicable',
    external_signature_reference: signed.reference,
    paperless_eligible: false,
    statement: qualified
      ? `Registro clínico assinado por ${actor.name} com certificado ICP-Brasil (${signed.certificate.subject}).`
      : `Assinatura com certificado SIMULADO por ${actor.name}: demonstração do fluxo, sem validade jurídica.`,
    payload_hash: payloadHash,
    snapshot,
  });
  await appendLedgerEvent(db, {
    organization_id: record.organization_id,
    unit_id: record.unit_id,
    event_type: QUALIFIED_SIGNATURE,
    entity_type: 'clinical_record',
    entity_id: record.id,
    process_id: '',
    command_id: '',
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: snapshot.action_label,
    snapshot,
  });
  return signature;
}
// Self-declared race/colour, BPA layout codes (DATASUS): 01..05; blank = not informed.
function raceColor(value: any) {
  const code = String(value ?? '').trim();
  if (code && !/^0[1-5]$/.test(code))
    throw Object.assign(new Error('Raça/cor inválida. Use 01 a 05 ou deixe sem informação.'), {
      status: 400,
    });
  return code;
}
const limitedPatient = (p: any) => ({
  id: p.id,
  medical_record_number: p.medical_record_number,
  full_name: p.full_name,
  social_name: p.social_name,
  birth_date: p.birth_date,
  sex: p.sex,
  race_color: p.race_color || '',
  cns: p.cns,
  cpf: p.cpf,
  mother_name: p.mother_name,
  phone: p.phone,
  email: p.email,
  address: p.address,
  city: p.city,
  state: p.state,
  zip_code: p.zip_code,
  preferred_contact: p.preferred_contact,
  status: p.status,
  unit_id: p.unit_id,
  organization_id: p.organization_id,
});

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    const body = await req.json();
    const action = body?.action || '';
    const db = base44.asServiceRole.entities;
    if (action === 'cortex_worklist') return Response.json(await cortexWorklist(db, user, body));
    if (action === 'create_patient') {
      const { unitId, patient } = body;
      const { unit } = await clinicalEntryContext(db, user, body);
      if (!patient?.full_name || !patient?.birth_date)
        return Response.json(
          { error: 'Nome e data de nascimento são obrigatórios.' },
          { status: 400 },
        );
      const orgId = unit.organization_id;
      await assertPatientIdentifierAvailable(
        db,
        orgId,
        'cpf',
        String(patient.cpf || '').replace(/\D/g, ''),
      );
      await assertPatientIdentifierAvailable(
        db,
        orgId,
        'cns',
        String(patient.cns || '').replace(/\D/g, ''),
      );
      const medicalRecordNumber =
        String(patient.medical_record_number || '').trim() || clinicalReference('MR');
      await assertPatientIdentifierAvailable(
        db,
        orgId,
        'medical_record_number',
        medicalRecordNumber,
      );
      const created = await db.Patient.create({
        organization_id: orgId,
        unit_id: unitId,
        medical_record_number: medicalRecordNumber,
        full_name: String(patient.full_name).trim(),
        social_name: String(patient.social_name || '').trim(),
        birth_date: patient.birth_date,
        sex: patient.sex || '',
        race_color: raceColor(patient.race_color),
        cpf: String(patient.cpf || '').replace(/\D/g, ''),
        cns: String(patient.cns || '').replace(/\D/g, ''),
        mother_name: String(patient.mother_name || '').trim(),
        phone: String(patient.phone || '').trim(),
        email: String(patient.email || '').trim(),
        address: String(patient.address || '').trim(),
        city: String(patient.city || '').trim(),
        state: String(patient.state || '').trim(),
        zip_code: String(patient.zip_code || '').replace(/\D/g, ''),
        preferred_contact: patient.preferred_contact || '',
        deceased: false,
        status: 'active',
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      await logAccess(
        db,
        user,
        created,
        'create_record',
        'patient',
        created.id,
        '',
        'Cadastro do paciente',
      );
      await appendAudit(
        db,
        user,
        orgId,
        unitId,
        'patient',
        created.id,
        'patient_created',
        'Cadastro de paciente',
        { medical_record_number: created.medical_record_number },
      );
      return Response.json({ patient: limitedPatient(created) });
    }
    if (action === 'update_patient') {
      const context = await clinicalEntryContext(db, user, body);
      const rows = await db.Patient.filter(
        {
          id: context.patient.id,
          organization_id: context.unit.organization_id,
          unit_id: context.unit.id,
        },
        'id',
        2,
      );
      const current = rows.length === 1 ? rows[0] : null;
      if (!current)
        return Response.json(
          { error: 'Cadastro mudou de contexto. Atualize a consulta.' },
          { status: 409 },
        );

      const input = body.patient || {};
      const fullName = String(input.full_name ?? current.full_name ?? '').trim();
      const birthDate = String(input.birth_date ?? current.birth_date ?? '').trim();
      if (!fullName || !birthDate)
        return Response.json(
          { error: 'Nome e data de nascimento são obrigatórios.' },
          { status: 400 },
        );

      const cpf = String(input.cpf ?? current.cpf ?? '').replace(/\D/g, '');
      const cns = String(input.cns ?? current.cns ?? '').replace(/\D/g, '');
      await assertPatientIdentifierAvailable(db, current.organization_id, 'cpf', cpf, current.id);
      await assertPatientIdentifierAvailable(db, current.organization_id, 'cns', cns, current.id);

      const patch = {
        full_name: fullName,
        social_name: String(input.social_name ?? current.social_name ?? '').trim(),
        birth_date: birthDate,
        sex: String(input.sex ?? current.sex ?? '').trim(),
        race_color: raceColor(input.race_color ?? current.race_color ?? ''),
        cpf,
        cns,
        mother_name: String(input.mother_name ?? current.mother_name ?? '').trim(),
        phone: String(input.phone ?? current.phone ?? '').trim(),
        email: String(input.email ?? current.email ?? '').trim(),
        address: String(input.address ?? current.address ?? '').trim(),
        city: String(input.city ?? current.city ?? '').trim(),
        state: String(input.state ?? current.state ?? '')
          .trim()
          .toUpperCase(),
        zip_code: String(input.zip_code ?? current.zip_code ?? '').replace(/\D/g, ''),
        preferred_contact: String(
          input.preferred_contact ?? current.preferred_contact ?? '',
        ).trim(),
        updated_at: nowIso(),
      };
      const previous = {
        full_name: current.full_name || '',
        social_name: current.social_name || '',
        birth_date: current.birth_date || '',
        sex: current.sex || '',
        race_color: current.race_color || '',
        cpf: current.cpf || '',
        cns: current.cns || '',
        mother_name: current.mother_name || '',
        phone: current.phone || '',
        email: current.email || '',
        address: current.address || '',
        city: current.city || '',
        state: current.state || '',
        zip_code: current.zip_code || '',
        preferred_contact: current.preferred_contact || '',
      };
      const updated = await db.Patient.update(current.id, patch);
      await logAccess(
        db,
        user,
        updated,
        'create_record',
        'patient',
        updated.id,
        '',
        'Atualização cadastral do paciente',
      );
      await appendAudit(
        db,
        user,
        current.organization_id,
        current.unit_id,
        'patient',
        current.id,
        'patient_updated',
        'Atualização cadastral do paciente',
        { previous, current: patch },
      );
      return Response.json({ patient: limitedPatient(updated) });
    }
    if (action === 'get_patient') {
      const context = await clinicalRecordReadContext(db, user, body, true);
      const { patient } = context;
      await logAccess(
        db,
        user,
        patient,
        'view_patient',
        'patient',
        patient.id,
        body.visitId || '',
        context.purpose,
        context.breakGlassId,
      );
      return Response.json({ patient: limitedPatient(patient), restricted: context.restricted });
    }
    if (action === 'search_patients')
      return Response.json(await searchClinicalPatients(db, user, body));
    if (action === 'create_visit') {
      const context = await clinicalEntryContext(db, user, body);
      const { patient } = context;
      const references = await clinicalVisitReferences(db, user, body, context);
      const visit = await db.ClinicalVisit.create({
        organization_id: patient.organization_id,
        unit_id: patient.unit_id,
        patient_id: patient.id,
        visit_number: clinicalReference('ATD'),
        visit_type: body.visit_type || 'outpatient',
        ...references,
        started_at: nowIso(),
        reason: String(body.reason || '').trim(),
        created_by_id: user.id,
        created_at: nowIso(),
      });
      await logAccess(
        db,
        user,
        patient,
        'create_record',
        'clinical_visit',
        visit.id,
        visit.id,
        'Abertura de atendimento',
      );
      await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical_visit',
        visit.id,
        'clinical_visit_created',
        'Abertura de atendimento',
        { patient_id: patient.id, visit_number: visit.visit_number, visit_type: visit.visit_type },
      );
      return Response.json({ visit });
    }
    if (action === 'list_visits') {
      const context = await clinicalRecordReadContext(db, user, body, true);
      await logAccess(
        db,
        user,
        context.patient,
        'view_patient',
        'clinical_visit',
        '',
        body.visitId || '',
        context.purpose,
        context.breakGlassId,
      );
      return Response.json({
        visits: context.visits,
        restricted: context.restricted,
        complete: true,
        history_scope: context.historyScope,
      });
    }
    if (action === 'clinical_home') return Response.json(await clinicalHome(db, user, body));
    if (action === 'professional_context') {
      const { unit } = await clinicalEntryContext(db, user, body);
      const choices = await professionalChoicesForUser(
        db,
        user,
        unit.organization_id,
        unit.id,
        body.at || nowIso(),
      );
      return Response.json({ choices });
    }
    if (action === 'patient_summary') {
      const context = await clinicalRecordReadContext(db, user, body);
      const { patient, visits } = context;
      const records = await readAuthorizedClinicalRecords(db, context, action);

      const currentVisit =
        visits.find((visit: any) => visit.id === body.visitId) ||
        visits.find((visit: any) => visit.status === 'in_progress') ||
        visits[0] ||
        null;
      const timeline = buildClinicalTimeline(records, visits);
      const summary = buildClinicalSummary({ records, visits, currentVisit });
      let regulationContext = null;
      if (currentVisit?.regulation_request_id) {
        const regulation = (
          await db.RegulationRequest.filter({
            id: currentVisit.regulation_request_id,
            organization_id: patient.organization_id,
            unit_id: patient.unit_id,
            patient_id: patient.id,
          })
        )[0];
        if (regulation)
          regulationContext = {
            id: regulation.id,
            request_number: regulation.request_number,
            request_type: regulation.request_type,
            specialty: regulation.specialty || '',
            procedure_code: regulation.procedure_code || '',
            priority: regulation.priority,
            status: regulation.status,
            authorization_number: regulation.authorization_number || '',
            scheduled_at: regulation.scheduled_at || '',
            attended_at: regulation.attended_at || '',
            external_system: regulation.external_system || '',
            external_id: regulation.external_id || '',
          };
      }
      const professionalChoices = currentVisit
        ? await professionalChoicesForUser(
            db,
            user,
            patient.organization_id,
            currentVisit.unit_id,
            nowIso(),
          )
        : [];
      await logAccess(
        db,
        user,
        patient,
        'view_record',
        'clinical_summary',
        '',
        currentVisit?.id || '',
        context.purpose,
        context.breakGlassId,
      );
      return Response.json({
        patient: limitedPatient(patient),
        visits,
        summary,
        timeline: timeline.slice(0, 200),
        timeline_complete: timeline.length <= 200,
        history_complete: true,
        history_read_limit: CLINICAL_HISTORY_LIMIT,
        history_scope: context.historyScope,
        regulation_context: regulationContext,
        professional_choices: professionalChoices,
        nursing_process: currentVisit
          ? nursingProcessSummary(
              records.filter((record: any) => record.visit_id === currentVisit.id),
            )
          : null,
      });
    }
    if (action === 'export_fhir') {
      // FHIR R4 document of one encounter, validated before it leaves the server. Never sent.
      const context = await clinicalRecordReadContext(db, user, body);
      const { patient, unit, visits } = context;
      const visit =
        visits.find((v: any) => v.id === body.visitId) ||
        visits.find((v: any) => v.status === 'in_progress') ||
        visits[0];
      if (!visit || !unit)
        return Response.json(
          { error: 'Selecione um atendimento para gerar o documento FHIR.' },
          { status: 400 },
        );
      const records = (await readAuthorizedClinicalRecords(db, context, action)).filter(
        (record: any) => record.visit_id === visit.id,
      );
      const signatures = await readAuthorizedClinicalSignatures(db, context, records);
      const generatedAt = nowIso();
      const document = await buildFhirDocument({
        patient,
        unit,
        visit,
        records,
        signatures,
        generatedAt,
        author: user.full_name || user.email,
      });
      const validation = validateFhirDocument(document.bundle);
      if (!validation.valid)
        return Response.json(
          {
            error: 'O documento FHIR gerado não passou na validação estrutural.',
            validation,
          },
          { status: 422 },
        );
      const bundleHash = await sha256(document.bundle);
      await logAccess(
        db,
        user,
        patient,
        'export',
        'fhir_document',
        visit.id,
        visit.id,
        context.purpose,
        context.breakGlassId,
      );
      await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'patient_record_export',
        patient.id,
        'clinical_fhir_document_exported',
        'Documento FHIR R4 gerado',
        {
          patient_id: patient.id,
          visit_id: visit.id,
          generated_at: generatedAt,
          resources: document.bundle.entry.length,
          profiles: document.profiles,
          bundle_hash: bundleHash,
        },
      );
      return Response.json({
        bundle: document.bundle,
        manifest: {
          fhir_version: '4.0.1',
          bundle_hash: bundleHash,
          resources: document.bundle.entry.length,
          profiles: document.profiles,
          warnings: [...document.warnings, ...validation.warnings],
          validation:
            'Estrutura FHIR R4 conferida no servidor (elementos, cardinalidades, referências e formatos).',
          implementation_guide: `SES-GO Core ${SES_GO.version} (${SES_GO.status})`,
          transmitted: false,
          limits:
            'Não validado pelo validador oficial HL7 nem por servidor SES-GO/RNDS; não transmitido. Assinatura de sessão, sem assinatura digital interoperável.',
        },
      });
    }
    if (action === 'export_record') {
      const context = await clinicalRecordReadContext(db, user, body);
      const { patient, unit, visits } = context;
      const records = (await readAuthorizedClinicalRecords(db, context, action)).filter(
        (record: any) =>
          ['signed', 'amended', 'entered_in_error'].includes(String(record.status || '')),
      );
      const signatures = await readAuthorizedClinicalSignatures(db, context, records);
      const exportedAt = nowIso();
      const payload = {
        schema_version: 'ethra-clinical-export-1',
        generated_at: exportedAt,
        source_system: 'ETHRA Clinical',
        patient: limitedPatient(patient),
        facility: unit
          ? {
              id: unit.id,
              code: unit.code || '',
              name: unit.name || '',
              cnes: unit.cnes || '',
              organization_id: unit.organization_id || '',
            }
          : null,
        visits,
        history_scope: context.historyScope,
        records,
        signatures: signatures.map((signature: any) => ({
          id: signature.id,
          entity_id: signature.entity_id,
          action_type: signature.action_type,
          action_label: signature.action_label,
          user_id: signature.user_id,
          user_name: signature.user_name,
          signed_at: signature.signed_at,
          signature_method: signature.signature_method,
          assurance_level: signature.assurance_level || 'session',
          signature_standard: signature.signature_standard || '',
          certificate_subject: signature.certificate_subject || '',
          certificate_issuer: signature.certificate_issuer || '',
          certificate_serial: signature.certificate_serial || '',
          certificate_chain_status: signature.certificate_chain_status || 'not_checked',
          revocation_status: signature.revocation_status || 'not_checked',
          timestamp_status: signature.timestamp_status || 'not_checked',
          validation_status: signature.validation_status || 'not_applicable',
          paperless_eligible: Boolean(signature.paperless_eligible),
          payload_hash: signature.payload_hash || '',
        })),
      };
      const exportHash = await sha256(payload);
      await logAccess(
        db,
        user,
        patient,
        'export',
        'patient_record',
        patient.id,
        body.visitId || '',
        context.purpose,
        context.breakGlassId,
      );
      await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'patient_record_export',
        patient.id,
        'clinical_record_exported',
        'Pacote clínico exportado',
        {
          patient_id: patient.id,
          generated_at: exportedAt,
          visit_count: visits.length,
          record_count: records.length,
          signature_count: signatures.length,
          export_hash: exportHash,
        },
      );
      return Response.json({
        export: payload,
        manifest: {
          export_hash: exportHash,
          visits: visits.length,
          records: records.length,
          signatures: signatures.length,
          complete: true,
          scope: context.historyScope,
          scope_description:
            'Pacote limitado à unidade e aos episódios autorizados nesta consulta; não certifica a completude de prontuários externos ou de outras unidades.',
        },
      });
    }
    if (action === 'signature_providers')
      return Response.json({ providers: providerSummary(), paperless_eligible: false });
    if (action === 'qualified_sign_record') {
      const provider = SIGNATURE_PROVIDERS[String(body.provider || '')];
      if (!provider)
        return Response.json({ error: 'Provedor de assinatura desconhecido.' }, { status: 400 });
      if (!provider.available())
        return Response.json({ error: provider.unavailableReason }, { status: 409 });
      const record = (await db.ClinicalRecord.filter({ id: body.recordId }))[0];
      if (!record)
        return Response.json({ error: 'Registro clínico não localizado.' }, { status: 404 });
      if (!['signed', 'amended'].includes(String(record.status || '')))
        return Response.json(
          { error: 'Somente registro clínico assinado e ativo recebe assinatura com certificado.' },
          { status: 409 },
        );
      const patient = (await db.Patient.filter({ id: record.patient_id }))[0];
      const visit = (
        await db.ClinicalVisit.filter({ id: record.visit_id, patient_id: record.patient_id })
      )[0];
      if (
        !patient ||
        !visit ||
        record.organization_id !== patient.organization_id ||
        record.unit_id !== patient.unit_id ||
        visit.organization_id !== patient.organization_id ||
        visit.unit_id !== patient.unit_id
      )
        return Response.json(
          {
            error: 'Registro, paciente e atendimento não pertencem ao mesmo contexto assistencial.',
          },
          { status: 409 },
        );
      if (record.author_user_id !== user.id)
        return Response.json(
          { error: 'Somente o autor pode assinar o próprio registro com seu certificado.' },
          { status: 403 },
        );
      const grants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      await clinicalRecordWriteType(db, grants, patient, visit, record.record_type, record);
      const signatures = await db.ActionSignature.filter({
        organization_id: record.organization_id,
        entity_type: 'clinical',
        entity_id: record.id,
      });
      const existing = signatures.find((row: any) => row.action_type === QUALIFIED_SIGNATURE);
      if (existing) return Response.json({ signature: existing, idempotent: true });
      // Never certify content that no longer matches what was signed.
      const integrity = await verifyRecordIntegrity(
        db,
        record,
        signatures,
        new Set([record.id, record.amends_record_id].filter(Boolean)),
      );
      if (
        integrity.checks.some(
          (check: any) => ['content', 'signature', 'ledger'].includes(check.id) && !check.ok,
        )
      )
        return Response.json(
          {
            error:
              'O registro não passou na verificação de integridade; a assinatura com certificado foi recusada.',
            integrity,
          },
          { status: 409 },
        );
      const signed = await provider.sign({ hashHex: record.payload_hash, user });
      const signature = await appendQualifiedSignature(db, user, record, provider, signed);
      return Response.json({
        signature,
        provider: { id: provider.id, assurance: provider.assurance, notice: provider.notice },
        paperless_eligible: false,
      });
    }
    if (action === 'verify_record_integrity') {
      const context = await clinicalRecordReadContext(db, user, body);
      const { patient } = context;
      const wanted =
        Array.isArray(body.recordIds) && body.recordIds.length
          ? new Set(body.recordIds.map(String))
          : null;
      // Authorization comes from the records the user may read; signatures follow them.
      const official = (await readAuthorizedClinicalRecords(db, context, 'export_record')).filter(
        (record: any) =>
          ['signed', 'amended', 'entered_in_error'].includes(String(record.status || '')),
      );
      const records = official.filter((record: any) => !wanted || wanted.has(record.id));
      // Every clinical signature about these records: the original and any inactivation.
      const signatures = records.length
        ? await db.ActionSignature.filter({
            organization_id: patient.organization_id,
            entity_type: 'clinical',
            entity_id: { $in: records.map((record: any) => record.id) },
          })
        : [];
      const patientRecordIds = new Set(official.map((record: any) => record.id));
      const results = [];
      for (const record of records)
        results.push(
          await verifyRecordIntegrity(
            db,
            record,
            signatures.filter((row: any) => row.entity_id === record.id),
            patientRecordIds,
          ),
        );
      await logAccess(
        db,
        user,
        patient,
        'view_record',
        'clinical_record',
        '',
        body.visitId || '',
        'Verificação de integridade',
        context.breakGlassId,
      );
      return Response.json({
        verified_at: nowIso(),
        total: results.length,
        intact: results.filter((row) => row.status === 'intact').length,
        divergent: results.filter((row) => row.status !== 'intact').length,
        results,
        notice:
          'Verificação de integridade sobre assinatura de sessão: prova que o conteúdo não mudou desde a assinatura. Não equivale a assinatura qualificada ICP-Brasil.',
      });
    }
    if (action === 'list_records') {
      const context = await clinicalRecordReadContext(db, user, body);
      const { patient } = context;
      const records = await readAuthorizedClinicalRecords(db, context, action);
      await logAccess(
        db,
        user,
        patient,
        'view_record',
        'clinical_record',
        '',
        body.visitId || '',
        context.purpose,
        context.breakGlassId,
      );
      const official = records
        .filter((record: any) => ['signed', 'amended'].includes(record.status))
        .sort((a: any, b: any) =>
          String(b.signed_at || b.authored_at || '').localeCompare(
            String(a.signed_at || a.authored_at || ''),
          ),
        );
      const drafts = records
        .filter((record: any) => record.status === 'draft' && record.author_user_id === user.id)
        .sort((a: any, b: any) =>
          String(b.draft_saved_at || b.updated_at || b.authored_at || '').localeCompare(
            String(a.draft_saved_at || a.updated_at || a.authored_at || ''),
          ),
        );
      const invalidated = records
        .filter((record: any) => record.status === 'entered_in_error')
        .sort((a: any, b: any) =>
          String(b.entered_in_error_at || b.updated_at || b.signed_at || '').localeCompare(
            String(a.entered_in_error_at || a.updated_at || a.signed_at || ''),
          ),
        )
        .map((record: any) => ({
          id: record.id,
          patient_id: record.patient_id,
          visit_id: record.visit_id,
          record_type: record.record_type,
          author_user_id: record.author_user_id,
          author_name: record.author_name,
          authored_at: record.authored_at || '',
          signed_at: record.signed_at || '',
          event_occurred_at: record.event_occurred_at || '',
          recorded_at: record.recorded_at || '',
          entered_in_error_at: record.entered_in_error_at || '',
          entered_in_error_reason: record.entered_in_error_reason || '',
          inactivation_signature_id: record.inactivation_signature_id || '',
          amends_record_id: record.amends_record_id || '',
          version: Number(record.version || 0),
        }));
      return Response.json({
        records: official,
        drafts,
        invalidated,
        history_complete: true,
        history_scope: context.historyScope,
        history_read_limit: CLINICAL_HISTORY_LIMIT,
      });
    }
    if (action === 'save_draft') {
      const patient = (await db.Patient.filter({ id: body.patientId }))[0];
      const visit = (
        await db.ClinicalVisit.filter({ id: body.visitId, patient_id: body.patientId })
      )[0];
      if (
        !patient ||
        !visit ||
        visit.organization_id !== patient.organization_id ||
        visit.unit_id !== patient.unit_id
      )
        return Response.json(
          { error: 'Paciente ou atendimento não localizado no mesmo contexto assistencial.' },
          { status: 404 },
        );
      if (['completed', 'closed', 'cancelled'].includes(String(visit.status || '')))
        return Response.json(
          { error: 'Atendimento encerrado não aceita novos rascunhos.' },
          { status: 409 },
        );
      const writeGrants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      const savedAt = nowIso();
      const content = body.content || {};
      const requestedOccurredAt = String(body.event_occurred_at || '').trim();
      if (requestedOccurredAt && !Number.isFinite(Date.parse(requestedOccurredAt)))
        return Response.json({ error: 'Data/hora do evento clínico inválida.' }, { status: 400 });
      if (requestedOccurredAt && Date.parse(requestedOccurredAt) > Date.parse(savedAt))
        return Response.json(
          { error: 'O momento do evento clínico não pode estar no futuro.' },
          { status: 400 },
        );
      const professionalChoice = body.professional_engagement_id
        ? await resolveProfessionalChoice(
            db,
            user,
            patient.organization_id,
            patient.unit_id,
            savedAt,
            String(body.professional_engagement_id || ''),
          )
        : null;

      let draft: any = null;
      if (body.draft_id) {
        draft = (
          await db.ClinicalRecord.filter({
            id: body.draft_id,
            patient_id: patient.id,
            visit_id: visit.id,
          })
        )[0];
        if (!draft) return Response.json({ error: 'Rascunho não localizado.' }, { status: 404 });
        if (draft.status !== 'draft' || draft.author_user_id !== user.id)
          return Response.json(
            { error: 'Somente o autor pode alterar um rascunho ainda não assinado.' },
            { status: 403 },
          );
      } else {
        draft =
          (
            await db.ClinicalRecord.filter({
              patient_id: patient.id,
              visit_id: visit.id,
              status: 'draft',
              author_user_id: user.id,
            })
          )[0] || null;
      }

      const recordType = String(body.record_type || draft?.record_type || 'medical_note');
      await clinicalRecordWriteType(
        db,
        writeGrants,
        patient,
        visit,
        recordType,
        draft,
        String(body.amends_record_id || draft?.amends_record_id || ''),
      );
      const payload = {
        record_type: recordType,
        content,
        professional_id: professionalChoice?.professional_id || draft?.professional_id || '',
        professional_engagement_id:
          professionalChoice?.engagement_id || draft?.professional_engagement_id || '',
        supplier_id: professionalChoice?.supplier_id || draft?.supplier_id || '',
        provider_contract_id: professionalChoice?.contract_id || draft?.provider_contract_id || '',
        specialty_id: professionalChoice?.specialty_id || draft?.specialty_id || '',
        cbo: professionalChoice?.cbo || draft?.cbo || '',
        professional_snapshot: professionalChoice || draft?.professional_snapshot || {},
        regulation_request_id: visit.regulation_request_id || '',
        event_occurred_at: requestedOccurredAt || draft?.event_occurred_at || savedAt,
        recorded_at: savedAt,
        is_retroactive: Boolean(requestedOccurredAt || draft?.is_retroactive),
        retroactive_reason: String(
          body.retroactive_reason || draft?.retroactive_reason || '',
        ).trim(),
        draft_saved_at: savedAt,
        updated_at: savedAt,
        version: Number(draft?.version || 0) + 1,
        amends_record_id: String(body.amends_record_id || draft?.amends_record_id || ''),
        status: 'draft',
      };

      const saved = draft
        ? await db.ClinicalRecord.update(draft.id, payload)
        : await db.ClinicalRecord.create({
            organization_id: patient.organization_id,
            unit_id: patient.unit_id,
            patient_id: patient.id,
            visit_id: visit.id,
            ...payload,
            author_user_id: user.id,
            author_name: user.full_name || user.email,
            authored_at: savedAt,
            signed_at: '',
            signature_id: '',
            payload_hash: '',
            supersedes_record_id: '',
            retention_until: addYearsDate(savedAt, 20),
            fhir_resource_type: String(body.fhir_resource_type || ''),
            fhir_resource_id: String(body.fhir_resource_id || ''),
          });

      await logAccess(
        db,
        user,
        patient,
        'create_record',
        'clinical_record',
        saved.id,
        visit.id,
        'Salvamento de rascunho clínico',
      );
      return Response.json({ draft: saved });
    }
    if (action === 'discard_draft') {
      const draft = (await db.ClinicalRecord.filter({ id: body.draftId }))[0];
      if (!draft) return Response.json({ error: 'Rascunho não localizado.' }, { status: 404 });
      if (draft.status !== 'draft' || draft.author_user_id !== user.id)
        return Response.json(
          { error: 'Somente o autor pode descartar seu próprio rascunho.' },
          { status: 403 },
        );
      const patient = (await db.Patient.filter({ id: draft.patient_id }))[0];
      if (!patient) return Response.json({ error: 'Paciente não localizado.' }, { status: 404 });
      const visit = (
        await db.ClinicalVisit.filter({ id: draft.visit_id, patient_id: patient.id }, 'id', 2)
      )[0];
      if (!visit) return Response.json({ error: 'Atendimento não localizado.' }, { status: 404 });
      const grants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      await clinicalRecordWriteType(db, grants, patient, visit, draft.record_type, draft);
      const discardedAt = nowIso();
      const cancelled = await db.ClinicalRecord.update(draft.id, {
        status: 'cancelled',
        updated_at: discardedAt,
        version: Number(draft.version || 0) + 1,
      });
      await logAccess(
        db,
        user,
        patient,
        'create_record',
        'clinical_record',
        draft.id,
        draft.visit_id,
        'Descarte de rascunho clínico',
      );
      return Response.json({ draft: cancelled });
    }
    if (action === 'mark_record_error') {
      const record = (await db.ClinicalRecord.filter({ id: body.recordId }))[0];
      if (!record)
        return Response.json({ error: 'Registro clínico não localizado.' }, { status: 404 });
      if (!['signed', 'amended'].includes(String(record.status || '')))
        return Response.json(
          { error: 'Somente registro clínico assinado pode ser marcado como lançado em erro.' },
          { status: 409 },
        );
      if (record.legal_hold && body.delete === true)
        return Response.json(
          { error: 'Registro sob legal hold não admite operação de eliminação.' },
          { status: 409 },
        );
      const patient = (await db.Patient.filter({ id: record.patient_id }))[0];
      const visit = (
        await db.ClinicalVisit.filter({ id: record.visit_id, patient_id: record.patient_id })
      )[0];
      if (
        !patient ||
        !visit ||
        record.organization_id !== patient.organization_id ||
        record.unit_id !== patient.unit_id ||
        visit.organization_id !== patient.organization_id ||
        visit.unit_id !== patient.unit_id
      )
        return Response.json(
          {
            error: 'Registro, paciente e atendimento não pertencem ao mesmo contexto assistencial.',
          },
          { status: 409 },
        );
      if (record.author_user_id !== user.id)
        return Response.json(
          {
            error:
              'Somente o autor pode marcar seu registro como lançado em erro. Correções por terceiros exigem um fluxo institucional específico.',
          },
          { status: 403 },
        );
      const grants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      await clinicalRecordWriteType(db, grants, patient, visit, record.record_type, record);
      const reason = String(body.reason || '').trim();
      if (reason.length < 10)
        return Response.json(
          { error: 'Informe justificativa com pelo menos 10 caracteres.' },
          { status: 400 },
        );
      const invalidatedAt = nowIso();
      await db.ClinicalRecord.update(record.id, {
        status: 'entered_in_error',
        entered_in_error_at: invalidatedAt,
        entered_in_error_reason: reason,
        updated_at: invalidatedAt,
        version: Number(record.version || 0) + 1,
      });
      const signature = await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical_record',
        record.id,
        'clinical_record_entered_in_error',
        'Registro clínico marcado como lançado em erro',
        {
          patient_id: patient.id,
          visit_id: visit.id,
          record_type: record.record_type,
          original_payload_hash: record.payload_hash || '',
          original_signature_id: record.signature_id || '',
          reason,
          entered_in_error_at: invalidatedAt,
        },
      );
      const finalized = await db.ClinicalRecord.update(record.id, {
        inactivation_signature_id: signature.id,
      });
      await logAccess(
        db,
        user,
        patient,
        'create_record',
        'clinical_record',
        record.id,
        visit.id,
        'Inativação lógica de registro lançado em erro',
      );
      return Response.json({
        record: finalized,
        signature,
        preserved: true,
        deleted: false,
      });
    }
    if (action === 'sign_record') {
      const patient = (await db.Patient.filter({ id: body.patientId }))[0];
      const visit = (
        await db.ClinicalVisit.filter({ id: body.visitId, patient_id: body.patientId })
      )[0];
      if (
        !patient ||
        !visit ||
        visit.organization_id !== patient.organization_id ||
        visit.unit_id !== patient.unit_id
      )
        return Response.json(
          { error: 'Paciente ou atendimento não localizado no mesmo contexto assistencial.' },
          { status: 404 },
        );
      if (['completed', 'closed', 'cancelled'].includes(String(visit.status || '')))
        return Response.json(
          {
            error:
              'Este atendimento está encerrado e não aceita novos registros. Use um novo atendimento quando necessário.',
          },
          { status: 409 },
        );
      const writeGrants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      let draft: any = null;
      if (body.draft_id) {
        draft = (
          await db.ClinicalRecord.filter({
            id: body.draft_id,
            patient_id: patient.id,
            visit_id: visit.id,
          })
        )[0];
        if (!draft) return Response.json({ error: 'Rascunho não localizado.' }, { status: 404 });
        if (draft.status !== 'draft' || draft.author_user_id !== user.id)
          return Response.json(
            { error: 'Somente o autor pode assinar seu próprio rascunho.' },
            { status: 403 },
          );
      }

      const signedAt = nowIso();
      const recordType = String(body.record_type || draft?.record_type || 'medical_note');
      const content = body.content || draft?.content || {};
      const grant = await clinicalRecordWriteType(
        db,
        writeGrants,
        patient,
        visit,
        recordType,
        draft,
        String(body.amends_record_id || draft?.amends_record_id || ''),
      );
      const requestedOccurredAt = String(
        body.event_occurred_at || (draft?.is_retroactive ? draft?.event_occurred_at : '') || '',
      ).trim();
      const retroactiveReason = String(
        body.retroactive_reason || (draft?.is_retroactive ? draft?.retroactive_reason : '') || '',
      ).trim();
      if (requestedOccurredAt && !Number.isFinite(Date.parse(requestedOccurredAt)))
        return Response.json({ error: 'Data/hora do evento clínico inválida.' }, { status: 400 });
      if (requestedOccurredAt && Date.parse(requestedOccurredAt) > Date.parse(signedAt))
        return Response.json(
          { error: 'O momento do evento clínico não pode estar no futuro.' },
          { status: 400 },
        );
      const isRetroactive = Boolean(requestedOccurredAt);
      if (isRetroactive && retroactiveReason.length < 10)
        return Response.json(
          {
            error:
              'Registro retroativo exige justificativa com pelo menos 10 caracteres, preservando o momento real do evento e do lançamento.',
          },
          { status: 400 },
        );
      const eventOccurredAt = requestedOccurredAt || signedAt;
      const professionalChoice = await resolveProfessionalChoice(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        signedAt,
        String(body.professional_engagement_id || draft?.professional_engagement_id || ''),
      );
      if (recordType === 'triage') {
        if (!['physician', 'nurse'].includes(String(grant?.clinical_role || '')))
          return Response.json(
            {
              error:
                'Triagem só pode ser assinada por profissional médico ou de enfermagem autorizado.',
            },
            { status: 403 },
          );
        if (
          content.computed_priority ||
          content.recommended_priority ||
          content.algorithmic_priority
        )
          return Response.json(
            {
              error:
                'O ETHRA registra a classificação informada pela equipe; prioridade clínica algorítmica não é aceita neste fluxo.',
            },
            { status: 400 },
          );
        const hasTriage = [content.chief_complaint, content.priority_label, content.text].some(
          (value) => String(value || '').trim(),
        );
        if (!hasTriage)
          return Response.json(
            { error: 'Triagem precisa conter informação clínica registrada pela equipe.' },
            { status: 400 },
          );
        if (
          content.pain_score !== null &&
          content.pain_score !== undefined &&
          content.pain_score !== '' &&
          (!Number.isFinite(Number(content.pain_score)) ||
            Number(content.pain_score) < 0 ||
            Number(content.pain_score) > 10)
        )
          return Response.json(
            { error: 'Escala de dor deve estar entre 0 e 10.' },
            { status: 400 },
          );
        content.source = 'human_recorded';
      }
      if (recordType === 'nursing_assessment') {
        if (!String(content.assessment || content.text || '').trim())
          return Response.json(
            { error: 'Avaliação de Enfermagem precisa conter informação registrada.' },
            { status: 400 },
          );
      }
      if (recordType === 'nursing_diagnosis') {
        if (!String(content.diagnosis || '').trim())
          return Response.json(
            { error: 'Diagnóstico de Enfermagem precisa ser informado pelo enfermeiro.' },
            { status: 400 },
          );
      }
      if (recordType === 'nursing_plan') {
        if (
          !String(content.goals || '').trim() &&
          !String(content.interventions || '').trim() &&
          !String(content.text || '').trim()
        )
          return Response.json(
            { error: 'Planejamento de Enfermagem precisa conter objetivos ou intervenções.' },
            { status: 400 },
          );
      }
      if (recordType === 'nursing_implementation') {
        if (!String(content.implementation || content.text || '').trim())
          return Response.json(
            { error: 'Implementação de Enfermagem precisa registrar o cuidado executado.' },
            { status: 400 },
          );
      }
      if (recordType === 'nursing_evolution') {
        if (!String(content.outcomes || content.text || '').trim())
          return Response.json(
            { error: 'Evolução de Enfermagem precisa registrar resultados ou evolução.' },
            { status: 400 },
          );
      }
      if (recordType === 'nursing_annotation' && !String(content.text || '').trim())
        return Response.json(
          { error: 'Anotação de Enfermagem não pode ser vazia.' },
          { status: 400 },
        );
      if (recordType.startsWith('nursing_')) {
        // Nurse-only stages and the link to the stage each one rests on (COFEN 736/2024).
        const nursing = planNursingSignature({
          recordType,
          professional: professionalChoice,
          visitRecords: await db.ClinicalRecord.filter(
            { patient_id: patient.id, visit_id: visit.id },
            '-signed_at',
            500,
          ),
          content,
          isAmendment: Boolean(body.amends_record_id || draft?.amends_record_id),
        });
        if (nursing.error) return Response.json({ error: nursing.error }, { status: 409 });
        Object.assign(content, nursing.content);
      }
      if (recordType === 'initial_assessment') {
        const hasAssessment = [
          content.chief_complaint,
          content.history,
          content.current_medications,
          content.risks,
          content.devices,
          content.plan,
          content.text,
        ].some((value) => String(value || '').trim());
        if (!hasAssessment)
          return Response.json(
            { error: 'Avaliação inicial precisa conter informação clínica para assinatura.' },
            { status: 400 },
          );
      }
      if (recordType === 'procedure') {
        if (
          !String(content.procedure_code || '').trim() ||
          !String(content.procedure_name || '').trim()
        )
          return Response.json(
            { error: 'Procedimento exige código e descrição estruturados.' },
            { status: 400 },
          );
        if (!(Number(content.quantity || 0) > 0))
          return Response.json(
            { error: 'Quantidade do procedimento deve ser maior que zero.' },
            { status: 400 },
          );
        if (!professionalChoice)
          return Response.json(
            {
              error:
                'Procedimento exige vínculo profissional/PJ vigente do executante nesta unidade.',
            },
            { status: 409 },
          );
      }
      const payloadHash = await sha256({
        patient_id: patient.id,
        visit_id: visit.id,
        record_type: recordType,
        content,
        author_user_id: user.id,
        event_occurred_at: eventOccurredAt,
        recorded_at: signedAt,
        is_retroactive: isRetroactive,
        retroactive_reason: retroactiveReason,
        signed_at: signedAt,
      });
      const officialPayload = {
        record_type: recordType,
        content,
        professional_id: professionalChoice?.professional_id || draft?.professional_id || '',
        professional_engagement_id:
          professionalChoice?.engagement_id || draft?.professional_engagement_id || '',
        supplier_id: professionalChoice?.supplier_id || draft?.supplier_id || '',
        provider_contract_id: professionalChoice?.contract_id || draft?.provider_contract_id || '',
        specialty_id: professionalChoice?.specialty_id || draft?.specialty_id || '',
        cbo: professionalChoice?.cbo || draft?.cbo || '',
        professional_snapshot: professionalChoice || draft?.professional_snapshot || {},
        regulation_request_id: visit.regulation_request_id || '',
        event_occurred_at: eventOccurredAt,
        recorded_at: signedAt,
        is_retroactive: isRetroactive,
        retroactive_reason: retroactiveReason,
        signed_at: signedAt,
        updated_at: signedAt,
        payload_hash: payloadHash,
        amends_record_id: body.amends_record_id || draft?.amends_record_id || '',
        status: body.amends_record_id || draft?.amends_record_id ? 'amended' : 'signed',
        retention_until: addYearsDate(signedAt, 20),
        fhir_resource_type: body.fhir_resource_type || draft?.fhir_resource_type || '',
        fhir_resource_id: body.fhir_resource_id || draft?.fhir_resource_id || '',
        version: Number(draft?.version || 0) + 1,
      };
      const record = draft
        ? await db.ClinicalRecord.update(draft.id, officialPayload)
        : await db.ClinicalRecord.create({
            organization_id: patient.organization_id,
            unit_id: patient.unit_id,
            patient_id: patient.id,
            visit_id: visit.id,
            ...officialPayload,
            author_user_id: user.id,
            author_name: user.full_name || user.email,
            authored_at: signedAt,
            draft_saved_at: '',
            signature_id: '',
            supersedes_record_id: '',
          });
      const signature = await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical_record',
        record.id,
        'clinical_record_signed',
        'Registro clínico assinado',
        {
          patient_id: patient.id,
          visit_id: visit.id,
          record_type: record.record_type,
          payload_hash: payloadHash,
          amends_record_id: record.amends_record_id,
          professional_id: record.professional_id || '',
          professional_engagement_id: record.professional_engagement_id || '',
          provider_contract_id: record.provider_contract_id || '',
          cbo: record.cbo || '',
          regulation_request_id: record.regulation_request_id || '',
          event_occurred_at: record.event_occurred_at || '',
          recorded_at: record.recorded_at || '',
          is_retroactive: Boolean(record.is_retroactive),
          retroactive_reason: record.retroactive_reason || '',
        },
      );
      await db.ClinicalRecord.update(record.id, { signature_id: signature.id });
      await db.ClinicalAccessLog.create({
        organization_id: patient.organization_id,
        unit_id: patient.unit_id,
        patient_id: patient.id,
        visit_id: visit.id,
        user_id: user.id,
        user_name: user.full_name || user.email,
        access_type: 'create_record',
        entity_type: 'clinical_record',
        entity_id: record.id,
        purpose: 'Registro assistencial',
        occurred_at: signedAt,
      });
      return Response.json({
        record: { ...record, signature_id: signature.id },
        signature,
        billing_candidate:
          record.record_type === 'procedure'
            ? {
                eligible: Boolean(record.professional_engagement_id && content.procedure_code),
                clinical_record_id: record.id,
                procedure_code: content.procedure_code || '',
                procedure_name: content.procedure_name || '',
                professional_engagement_id: record.professional_engagement_id || '',
                regulation_request_id: record.regulation_request_id || '',
                status: 'pending_billing_validation',
              }
            : null,
      });
    }
    if (action === 'close_visit') {
      const patient = (await db.Patient.filter({ id: body.patientId }))[0];
      const visit = (
        await db.ClinicalVisit.filter({ id: body.visitId, patient_id: body.patientId })
      )[0];
      if (
        !patient ||
        !visit ||
        visit.organization_id !== patient.organization_id ||
        visit.unit_id !== patient.unit_id
      )
        return Response.json(
          { error: 'Paciente ou atendimento não localizado no mesmo contexto assistencial.' },
          { status: 404 },
        );
      const grants = await clinicalRecordWriteGrants(
        db,
        user,
        patient,
        visit,
        body.preview === true,
      );
      if (
        !grants.some((grant: any) =>
          ['physician', 'nurse', 'allied_health'].includes(grant.clinical_role),
        )
      )
        return Response.json(
          { error: 'Seu papel clínico não pode encerrar este atendimento.' },
          { status: 403 },
        );
      if (['completed', 'closed', 'cancelled'].includes(String(visit.status || '')))
        return Response.json({
          visit,
          already_closed: true,
          care_projection: await syncClosedAppointment(db, user, visit).catch(() => ({
            status: 'review_required',
            message: 'Episódio encerrado; projeção na agenda requer revisão.',
          })),
        });
      const activeDrafts = await db.ClinicalRecord.filter({
        patient_id: patient.id,
        visit_id: visit.id,
        status: 'draft',
      });
      if (activeDrafts.length)
        return Response.json(
          {
            error:
              'Existem rascunhos clínicos ativos neste atendimento. Assine ou descarte os rascunhos antes de encerrar.',
          },
          { status: 409 },
        );
      const summary = String(body.summary || '').trim();
      if (summary.length < 10)
        return Response.json(
          { error: 'Informe um resumo de encerramento com pelo menos 10 caracteres.' },
          { status: 400 },
        );
      const signedAt = nowIso();
      const content = {
        text: summary,
        disposition: String(body.disposition || 'completed').trim() || 'completed',
      };
      const payloadHash = await sha256({
        patient_id: patient.id,
        visit_id: visit.id,
        record_type: 'discharge',
        content,
        author_user_id: user.id,
        event_occurred_at: signedAt,
        recorded_at: signedAt,
        is_retroactive: false,
        retroactive_reason: '',
        signed_at: signedAt,
      });
      const record = await db.ClinicalRecord.create({
        organization_id: patient.organization_id,
        unit_id: patient.unit_id,
        patient_id: patient.id,
        visit_id: visit.id,
        record_type: 'discharge',
        content,
        author_user_id: user.id,
        author_name: user.full_name || user.email,
        authored_at: signedAt,
        event_occurred_at: signedAt,
        recorded_at: signedAt,
        is_retroactive: false,
        retroactive_reason: '',
        signed_at: signedAt,
        payload_hash: payloadHash,
        supersedes_record_id: '',
        amends_record_id: '',
        status: 'signed',
        retention_until: addYearsDate(signedAt, 20),
        fhir_resource_type: '',
        fhir_resource_id: '',
      });
      const signature = await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical_record',
        record.id,
        'clinical_record_signed',
        'Resumo de encerramento do atendimento assinado',
        {
          patient_id: patient.id,
          visit_id: visit.id,
          record_type: 'discharge',
          payload_hash: payloadHash,
          event_occurred_at: signedAt,
          recorded_at: signedAt,
          is_retroactive: false,
        },
      );
      await db.ClinicalRecord.update(record.id, { signature_id: signature.id });
      await db.ClinicalVisit.update(visit.id, { status: 'completed', ended_at: signedAt });
      await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical_visit',
        visit.id,
        'clinical_visit_closed',
        'Encerramento de atendimento',
        {
          patient_id: patient.id,
          visit_number: visit.visit_number,
          summary_record_id: record.id,
          ended_at: signedAt,
        },
      );
      await logAccess(
        db,
        user,
        patient,
        'create_record',
        'clinical_record',
        record.id,
        visit.id,
        'Encerramento do atendimento',
      );
      return Response.json({
        care_projection: await syncClosedAppointment(db, user, {
          ...visit,
          status: 'completed',
        }).catch(() => ({
          status: 'review_required',
          message: 'Encerramento preservado; atualização da agenda requer revisão.',
        })),
        visit: { ...visit, status: 'completed', ended_at: signedAt },
        record: { ...record, signature_id: signature.id },
      });
    }
    if (action === 'break_glass') {
      const { patient } = await clinicalEntryContext(db, user, body);
      const justification = String(body.justification || '').trim();
      if (justification.length < 10)
        return Response.json(
          { error: 'Justifique detalhadamente o acesso excepcional.' },
          { status: 400 },
        );
      const requestedAt = nowIso();
      const access = await db.BreakGlassAccess.create({
        organization_id: patient.organization_id,
        unit_id: patient.unit_id,
        patient_id: patient.id,
        user_id: user.id,
        user_name: user.full_name || user.email,
        justification,
        requested_at: requestedAt,
        expires_at: addHours(requestedAt, 2),
        review_status: 'pending',
        status: 'active',
      });
      await logAccess(
        db,
        user,
        patient,
        'break_glass',
        'patient',
        patient.id,
        '',
        'Acesso excepcional solicitado explicitamente pelo usuário',
        access.id,
      );
      await appendAudit(
        db,
        user,
        patient.organization_id,
        patient.unit_id,
        'clinical',
        access.id,
        'clinical_break_glass',
        'Acesso excepcional ao prontuário',
        {
          patient_id: patient.id,
          exception_id: access.id,
          review_status: access.review_status,
          expires_at: access.expires_at,
        },
      );
      return Response.json({ access });
    }
    return Response.json({ error: 'Ação clínica não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('clinicalGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no gateway clínico.' },
      { status: Number(error?.status || 500) },
    );
  }
});
