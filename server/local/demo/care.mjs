export async function seedCare(c) {
  const { ensure, scope, date, instant, presenter, operators } = c;
  const notes =
    '[DEMO] Dados sintéticos para apresentação. Sem paciente, ato assistencial ou autorização real.';
  const meta = { created_by_id: presenter.id, created_at: instant() };
  const specialty = await ensure('BillingSpecialty', 'clinica', {
    organization_id: c.organizationId,
    code: 'DEMO-CLINICA',
    name: '[DEMO] Clínica de simulação',
    coding_system: 'internal',
    cbo_codes: ['225125'],
    procedure_codes: ['DEMO-CONSULTA'],
    mapping_notes: 'Catálogo didático, sem validade SIGTAP.',
    status: 'active',
  });
  await ensure('ProcedureCatalog', 'consulta', {
    organization_id: c.organizationId,
    coding_system: 'internal',
    version: 'DEMO-1',
    code: 'DEMO-CONSULTA',
    name: '[DEMO] Consulta didática',
    description: 'Procedimento fictício, sem correspondência oficial SIGTAP.',
    value: 120,
    requires_authorization: false,
    status: 'active',
  });
  const professional = await ensure('HealthProfessional', 'medica', {
    organization_id: c.organizationId,
    full_name: operators.medica.full_name,
    display_name: '[DEMO] Laura Horizonte',
    cns: '000000000000000',
    council: 'CRM',
    council_number: 'DEMO-000',
    council_uf: 'SP',
    user_id: operators.medica.id,
    status: 'active',
  });
  c.engagement = await ensure('ProfessionalEngagement', 'medica', {
    ...scope,
    professional_id: professional.id,
    supplier_id: c.suppliers[1].id,
    contract_id: c.contracts[0].id,
    specialty_id: specialty.id,
    cbo: '225125',
    cbo_name: 'Médico clínico — simulação',
    starts_on: date(-60),
    roles: ['executor', 'requester'],
    cnes_review_note: '[DEMO] Cadastro fictício, sem vínculo CNES real.',
    status: 'active',
  });
  c.patients = [];
  const names = [
    'Ana Violeta',
    'Bento Horizonte',
    'Cora Primavera',
    'Davi Luar',
    'Eva Safira',
    'Fábio Jardim',
    'Gina Sol',
    'Heitor Nuvem',
    'Iara Brisa',
    'José Cedro',
    'Lia Aurora',
    'Noah Lago',
  ];
  for (const [index, name] of names.entries())
    c.patients.push(
      await ensure('Patient', `${index}`, {
        ...scope,
        full_name: `[DEMO] ${name}`,
        medical_record_number: `DEMO-PR-${String(index + 1).padStart(3, '0')}`,
        birth_date: `${1960 + index * 3}-05-15`,
        sex: index % 2 ? 'male' : 'female',
        // Visibly fictitious CNS (zeros + sequence): never a real card number.
        cns: `0000000000000${String(index + 1).padStart(2, '0')}`,
        race_color: ['01', '03', '02', '03', '04', '01'][index % 6],
        city: '[DEMO] Vila Aurora',
        state: 'SP',
        status: 'active',
      }),
    );
  c.visits = [];
  for (let i = 0; i < 4; i++) {
    const result = await c.once(`clinical-visit-${i}`, () =>
      c.call(
        'clinicalGateway',
        {
          action: 'create_visit',
          unitId: scope.unit_id,
          patientId: c.patients[i].id,
          visit_type: 'outpatient',
          reason: notes,
          responsible_user_id: operators.medica.id,
          professional_engagement_id: c.engagement.id,
        },
        operators.medica,
      ),
    );
    c.visits.push(result.visit);
    await c.remember('ClinicalVisit', `${i}`, result.visit);
  }
  const signed = await c.once('clinical-sign-assessment', () =>
    c.call(
      'clinicalGateway',
      {
        action: 'sign_record',
        unitId: scope.unit_id,
        patientId: c.patients[0].id,
        visitId: c.visits[0].id,
        record_type: 'initial_assessment',
        professional_engagement_id: c.engagement.id,
        content: {
          text: '[DEMO] Avaliação inicial fictícia. Personagem utilizado para demonstrar registro, assinatura local e auditoria; sem diagnóstico ou conduta real.',
        },
      },
      operators.medica,
    ),
  );
  await c.remember('ClinicalRecord', 'signed', signed.record);
  // Nursing Process: the demo nurse signs as Enfermeiro (COREN + CBO 223505). Assessment and
  // diagnosis are already signed for the first patient; the presenter continues from the plan.
  const nursingSpecialty = await ensure('BillingSpecialty', 'enfermagem', {
    organization_id: c.organizationId,
    code: 'DEMO-ENFERMAGEM',
    name: '[DEMO] Enfermagem de simulação',
    coding_system: 'internal',
    cbo_codes: ['223505'],
    procedure_codes: [],
    mapping_notes: 'Catálogo didático, sem validade SIGTAP.',
    status: 'active',
  });
  const nurse = await ensure('HealthProfessional', 'enfermeiro', {
    organization_id: c.organizationId,
    full_name: operators.enfermeiro.full_name,
    display_name: operators.enfermeiro.full_name,
    cns: '000000000000000',
    council: 'COREN',
    council_number: 'DEMO-000',
    council_uf: 'SP',
    user_id: operators.enfermeiro.id,
    status: 'active',
  });
  const nurseEngagement = await ensure('ProfessionalEngagement', 'enfermeiro', {
    ...scope,
    professional_id: nurse.id,
    supplier_id: c.suppliers[1].id,
    contract_id: c.contracts[0].id,
    specialty_id: nursingSpecialty.id,
    cbo: '223505',
    cbo_name: 'Enfermeiro — simulação',
    starts_on: date(-60),
    roles: ['executor'],
    cnes_review_note: '[DEMO] Cadastro fictício, sem vínculo CNES real.',
    status: 'active',
  });
  for (const [key, recordType, content] of [
    [
      'assessment',
      'nursing_assessment',
      {
        assessment:
          '[DEMO] Avaliação de Enfermagem fictícia: consciente, deambula com auxílio, pele íntegra.',
      },
    ],
    [
      'diagnosis',
      'nursing_diagnosis',
      {
        terminology_system: 'CIPE',
        code: '',
        diagnosis: '[DEMO] Risco de queda (diagnóstico de Enfermagem fictício).',
        text: '[DEMO] Risco de queda (diagnóstico de Enfermagem fictício).',
      },
    ],
  ])
    await c.once(`nursing-${key}`, () =>
      c.call(
        'clinicalGateway',
        {
          action: 'sign_record',
          unitId: scope.unit_id,
          patientId: c.patients[0].id,
          visitId: c.visits[0].id,
          record_type: recordType,
          professional_engagement_id: nurseEngagement.id,
          content,
        },
        operators.enfermeiro,
      ),
    );
  await c.once('clinical-draft', () =>
    c.call(
      'clinicalGateway',
      {
        action: 'save_draft',
        unitId: scope.unit_id,
        patientId: c.patients[1].id,
        visitId: c.visits[1].id,
        record_type: 'medical_note',
        professional_engagement_id: c.engagement.id,
        content: {
          text: '[DEMO] Evolução em rascunho para demonstrar edição e assinatura durante a apresentação.',
        },
      },
      operators.medica,
    ),
  );
  c.resources = [];
  for (const [code, name, type] of [
    ['CONS-1', 'Consultório Aurora 1', 'consultation_room'],
    ['EX-1', 'Sala de exames', 'exam_room'],
    ['CC-1', 'Sala cirúrgica de simulação', 'operating_room'],
  ])
    c.resources.push(
      await ensure('CareResource', code, {
        ...scope,
        code: `DEMO-${code}`,
        name: `[DEMO] ${name}`,
        resource_type: type,
        status: 'active',
        ...meta,
      }),
    );
  c.appointments = [];
  for (let i = 0; i < 6; i++) {
    const start = instant(i < 3 ? 0 : 1, 13 + (i % 3)),
      end = instant(i < 3 ? 0 : 1, 14 + (i % 3));
    const slot = await ensure('CareScheduleSlot', `${i}`, {
      ...scope,
      resource_id: c.resources[0].id,
      professional_engagement_id: c.engagement.id,
      starts_at: start,
      ends_at: end,
      capacity: 1,
      status: 'open',
      ...meta,
    });
    if (i === 5) continue;
    c.appointments.push(
      await ensure('CareAppointment', `${i}`, {
        ...scope,
        patient_id: c.patients[i + 4].id,
        appointment_number: `DEMO-AG-${i + 1}`,
        appointment_type: 'consultation',
        scheduled_start: start,
        scheduled_end: end,
        status: i === 0 ? 'confirmed' : 'scheduled',
        schedule_slot_id: slot.id,
        resource_id: c.resources[0].id,
        health_professional_id: professional.id,
        professional_engagement_id: c.engagement.id,
        source: 'manual',
        ...meta,
        notes,
      }),
    );
  }
  c.authorizations = [];
  for (let i = 0; i < 3; i++)
    c.authorizations.push(
      await ensure('CareAuthorization', `${i}`, {
        ...scope,
        patient_id: c.patients[i].id,
        visit_id: c.visits[i].id,
        authorization_type: i === 2 ? 'surgery' : 'consultation',
        payer_type: 'other',
        instrument: 'other',
        status: i === 0 ? 'authorized' : 'pending',
        requested_at: instant(-1),
        requested_quantity: 1,
        authorized_quantity: i === 0 ? 1 : 0,
        ...(i === 0
          ? {
              authorized_at: instant(),
              authorization_number: 'DEMO-GUIA-001',
              valid_from: date(-1),
              valid_to: date(30),
              evidence_reference: '[DEMO] Autorização fictícia — não transmitida',
              decision_note: 'Simulação interna de análise.',
            }
          : {}),
        ...meta,
        notes,
      }),
    );
  for (let i = 0; i < 4; i++)
    await ensure('RegulationRequest', `${i}`, {
      ...scope,
      patient_id: c.patients[i + 5].id,
      request_number: `DEMO-REG-${i + 1}`,
      request_type: i === 3 ? 'exam' : 'consultation',
      specialty: '[DEMO] Clínica geral',
      priority: i === 1 ? 'urgent' : 'elective',
      clinical_summary:
        '[DEMO] Solicitação fictícia de acesso assistencial; sem informação clínica real.',
      requested_by_user_id: operators.medica.id,
      requested_at: instant(-i),
      origin_unit_id: scope.unit_id,
      destination_unit_id: i === 3 ? c.units[1].id : scope.unit_id,
      status: ['requested', 'triage', 'waiting', 'authorized'][i],
      mira_status: 'pending',
      notes,
    });
  c.beds = [];
  for (let i = 0; i < 5; i++)
    c.beds.push(
      await ensure('BedResource', `${i}`, {
        ...scope,
        department_id: c.departments['Enfermagem — Posto, Observação e Triagem'].id,
        code: `DEMO-LEITO-${i + 1}`,
        name: `[DEMO] Leito ${i + 1}`,
        bed_type: 'Observação',
        availability_status: i === 0 ? 'occupied' : i === 4 ? 'maintenance' : 'available',
        status: 'active',
        ...meta,
        notes,
      }),
    );
  const occupancy = await ensure('BedOccupancy', 'observacao', {
    ...scope,
    bed_id: c.beds[0].id,
    patient_id: c.patients[2].id,
    visit_id: c.visits[2].id,
    started_at: instant(),
    status: 'active',
    reason: notes,
    ...meta,
  });
  await c.once('clinical-bed-link', () =>
    c.db.ClinicalVisit.update(c.visits[2].id, { bed_occupancy_id: occupancy.id }),
  );
  await ensure('SurgicalCase', 'planejado', {
    ...scope,
    patient_id: c.patients[2].id,
    visit_id: c.visits[2].id,
    authorization_id: c.authorizations[2].id,
    case_number: 'DEMO-CC-001',
    procedure_code: 'DEMO-PROC',
    procedure_name: '[DEMO] Procedimento cirúrgico de simulação',
    scheduled_at: instant(1, 17),
    scheduled_end: instant(1, 18),
    room_name: c.resources[2].name,
    room_resource_id: c.resources[2].id,
    surgeon_professional_id: professional.id,
    surgeon_engagement_id: c.engagement.id,
    team_engagement_ids: [c.engagement.id],
    status: 'planned',
    ...meta,
    notes,
  });
  const queue = await ensure('QueueDefinition', 'acolhimento', {
    ...scope,
    department_id: c.departments['Recepção'].id,
    code: 'D',
    name: '[DEMO] Acolhimento',
    service_point_label: 'Guichê',
    status: 'active',
    ...meta,
  });
  const priority = await ensure('QueuePriority', 'preferencial', {
    ...scope,
    code: 'DP',
    name: '[DEMO] Preferencial',
    weight: 10,
    target_wait_minutes: 15,
    public_label: 'Preferencial',
    status: 'active',
  });
  for (let i = 0; i < 3; i++)
    await c.once(`ticket-${i}`, () =>
      c.call(
        'queueGateway',
        {
          action: 'issue_ticket',
          commandId: `demo-ticket-issue-${i}`,
          unitId: scope.unit_id,
          queueId: queue.id,
          priorityId: i === 0 ? priority.id : '',
          patientId: c.patients[i + 9].id,
          notes,
        },
        operators.recepcao,
      ),
    );
  for (let i = 0; i < 4; i++)
    await ensure('BillingEvent', `${i}`, {
      ...scope,
      patient_id: c.patients[i].id,
      visit_id: c.visits[i].id,
      procedure_code: 'DEMO-CONSULTA',
      procedure_name: '[DEMO] Consulta didática',
      coding_system: 'internal',
      performed_at: instant(),
      performed_by_user_id: operators.medica.id,
      quantity: 1,
      unit_value: 120,
      total_value: 120,
      payer_type: 'other',
      billing_type: 'other',
      competence: date().slice(0, 7),
      status: 'captured',
      validation_errors: ['[DEMO] Código interno fictício; não transmitir ao SUS.'],
      professional_id: professional.id,
      professional_engagement_id: c.engagement.id,
      professional_name: professional.full_name,
      supplier_id: c.suppliers[1].id,
      supplier_name: c.suppliers[1].legal_name,
      provider_contract_id: c.contracts[0].id,
      specialty_id: specialty.id,
      specialty_name: specialty.name,
      contract_pricing_status: 'missing_rate',
      contract_finance_status: 'pending_billing',
      ...meta,
    });
  await ensure('BillingCompetence', 'mes', {
    ...scope,
    competence: date().slice(0, 7),
    status: 'open',
    events_total: 4,
    events_ready: 0,
    events_with_issue: 4,
    gross_value: 480,
    sigtap_synced: false,
    cnes_synced: false,
    ...meta,
    notes: '[DEMO] Produção para demonstrar validação e pendências; sem transmissão oficial.',
  });
  for (let i = 0; i < 3; i++) {
    const asset = await ensure('HospitalAsset', `${i}`, {
      ...scope,
      department_id: c.departments['Manutenção Predial'].id,
      asset_code: `DEMO-PAT-${i + 1}`,
      name: `[DEMO] ${['Monitor de treinamento', 'Bomba de simulação', 'Computador da recepção'][i]}`,
      category: i === 2 ? 'Informática' : 'Equipamento de treinamento',
      serial_number: `DEMO-SERIE-${i + 1}`,
      location: '[DEMO] Hospital Aurora',
      acquisition_date: date(-180),
      warranty_end: date(90),
      status: i === 1 ? 'maintenance' : 'active',
      responsible_user_id: operators.manutencao.id,
      ...meta,
      notes,
    });
    await ensure('MaintenancePlan', `${i}`, {
      ...scope,
      asset_id: asset.id,
      name: `[DEMO] Inspeção do patrimônio ${i + 1}`,
      maintenance_type: 'inspection',
      interval_days: 30,
      next_due_on: date(i === 0 ? -2 : 15),
      blocks_use: false,
      status: 'active',
      reference_note: '[DEMO] Plano didático; não é recomendação técnica de manutenção.',
      ...meta,
    });
    if (i < 2)
      await ensure('MaintenanceWorkOrder', `${i}`, {
        ...scope,
        asset_id: asset.id,
        order_number: `DEMO-OS-${i + 1}`,
        maintenance_type: i === 0 ? 'preventive' : 'corrective',
        priority: i === 1 ? 'high' : 'normal',
        status: i === 0 ? 'open' : 'in_progress',
        problem_description:
          i === 0
            ? '[DEMO] Inspeção periódica fictícia.'
            : '[DEMO] Falha fictícia no equipamento de treinamento.',
        requested_by_id: operators.manutencao.id,
        requested_by_name: operators.manutencao.full_name,
        requested_at: instant(-1),
        created_at: instant(-1),
        assigned_to: operators.manutencao.full_name,
        due_at: instant(2),
        supplier_id: c.suppliers[3].id,
        contract_id: c.contracts[1].id,
        blocks_use: i === 1,
        notes,
      });
  }
  for (const contract of c.contracts)
    await ensure('PublicationQueue', contract.contract_number, {
      ...scope,
      partnership_id: c.partnership.id,
      source_entity_type: 'contract',
      source_entity_id: contract.id,
      title: `[DEMO] Transparência do contrato ${contract.contract_number}`,
      category: 'Contratos',
      fact_date: date(),
      due_date: date(10),
      status: 'pending_review',
      tce_status: 'not_applicable',
      sgh_status: 'not_applicable',
      // Filled at approval and publication (transparencyGateway).
      approved_by_id: '',
      published_by_id: '',
      notes: '[DEMO] Fila interna de revisão. Nenhuma publicação externa.',
    });
}
