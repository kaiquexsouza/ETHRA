export async function seedGovernance(c) {
  const { ensure, scope, date, instant, presenter, operators } = c;
  const notes =
    '[DEMO] Cenário inteiramente fictício para apresentação; sem validade administrativa.';
  c.partnership = await ensure('Partnership', 'aurora', {
    ...scope,
    legal_regime: 'OSS',
    instrument_type: 'management_contract',
    instrument_number: 'DEMO-GESTAO-2026',
    supervising_body: '[DEMO] Secretaria de Vila Aurora',
    subject: '[DEMO] Gestão hospitalar integrada',
    start_date: date(-90),
    end_date: date(275),
    total_value: 2400000,
    status: 'active',
    responsible_user_id: operators.governanca.id,
    transparency_required: true,
    tcehub_required: false,
    notes,
  });
  c.workPlan = await ensure('WorkPlan', 'aurora', {
    ...scope,
    partnership_id: c.partnership.id,
    code: 'DEMO-PLANO',
    title: '[DEMO] Plano assistencial Aurora',
    version: '1.0',
    start_date: date(-90),
    end_date: date(275),
    approved_value: 2400000,
    status: 'active',
    responsible_user_id: operators.governanca.id,
    notes,
  });
  c.goals = [];
  for (const [i, title, indicator, target, dept] of [
    [1, 'Consultas ambulatoriais', 'Consultas realizadas no mês', 240, 'Consultórios'],
    [2, 'Abastecimento assistencial', 'Pedidos entregues no prazo (%)', 95, 'Almoxarifado'],
    [3, 'Manutenção preventiva', 'Equipamentos revisados (%)', 90, 'Manutenção Predial'],
  ]) {
    c.goals.push(
      await ensure('WorkPlanGoal', `${i}`, {
        ...scope,
        work_plan_id: c.workPlan.id,
        code: `DEMO-M${i}`,
        title: `[DEMO] ${title}`,
        indicator,
        target_value: target,
        unit_measure: i === 1 ? 'consultas' : '%',
        periodicity: 'monthly',
        responsible_department_id: c.departments[dept].id,
        responsible_user_id: c.people[dept].id,
        status: 'active',
        notes,
      }),
    );
  }
  c.funding = await ensure('FundingSource', 'operacional', {
    ...scope,
    partnership_id: c.partnership.id,
    code: 'DEMO-CUSTEIO',
    name: '[DEMO] Custeio municipal Aurora',
    source_type: 'municipal',
    approved_value: 2400000,
    status: 'active',
    responsible_user_id: operators.financeiro.id,
    notes,
  });
  c.financialAccount = await ensure('FinancialAccount', 'operacional', {
    ...scope,
    code: 'DEMO-CAIXA',
    name: '[DEMO] Caixa de simulação',
    account_type: 'cash',
    opening_balance: 150000,
    funding_source_id: c.funding.id,
    responsible_user_id: operators.financeiro.id,
    created_at: instant(-30),
    status: 'active',
    notes,
  });
  const amendment = await ensure('ParliamentaryAmendment', 'equipamentos', {
    ...scope,
    partnership_id: c.partnership.id,
    work_plan_id: c.workPlan.id,
    code: 'DEMO-EMENDA-001',
    year: Number(date().slice(0, 4)),
    government_level: 'municipal',
    amendment_type: 'other',
    transfer_modality: 'other',
    author_name: '[DEMO] Representante de Vila Aurora',
    granting_body: '[DEMO] Administração fictícia',
    beneficiary_name: '[DEMO] Rede Hospitalar Aurora',
    purpose: '[DEMO] Modernização de equipamentos de treinamento',
    approved_value: 100000,
    transferred_value: 0,
    status: 'planning',
    responsible_user_id: operators.governanca.id,
    responsible_user_name: operators.governanca.full_name,
    created_at: instant(),
    notes,
  });
  await ensure('FundingSource', 'emenda', {
    ...scope,
    partnership_id: c.partnership.id,
    parliamentary_amendment_id: amendment.id,
    code: 'DEMO-INVEST',
    name: '[DEMO] Investimento planejado',
    source_type: 'amendment',
    approved_value: 100000,
    status: 'active',
    notes,
  });
  const requirement = await ensure('LegalComplianceRequirement', 'interno', {
    organization_id: c.organizationId,
    jurisdiction: 'internal',
    domain: 'other',
    reference: 'DEMO-CHECKLIST-001',
    title: '[DEMO] Revisão de documentos da apresentação',
    requirement: 'Conferir marcação DEMO e ausência de dados reais nos anexos de treinamento.',
    status: 'under_review',
    responsible_user_id: operators.governanca.id,
    responsible_area: '[DEMO] Prestação de Contas',
    evidence_module: 'Governança',
    evidence_notes: 'Requisito interno fictício; não reproduz obrigação legal.',
    created_at: instant(),
  });
  await ensure('ComplianceEvidence', 'plano', {
    organization_id: c.organizationId,
    requirement_id: requirement.id,
    entity_type: 'WorkPlan',
    entity_id: c.workPlan.id,
    reference: '[DEMO] Plano de apresentação',
    captured_at: instant(),
    captured_by_id: operators.governanca.id,
    status: 'valid',
    notes,
  });
  await ensure('AccountabilityCycle', 'mes', {
    ...scope,
    partnership_id: c.partnership.id,
    work_plan_id: c.workPlan.id,
    competence: date().slice(0, 7),
    period_start: `${date().slice(0, 7)}-01`,
    period_end: date(),
    due_date: date(15),
    status: 'preparation',
    responsible_user_id: operators.governanca.id,
    reviewer_user_id: c.people['Superintendência'].id,
    notes,
  });
  for (const [i, category, title, expiry, status, renewal] of [
    [1, 'permit', 'Alvará institucional', -3, 'expired', 'filed'],
    [2, 'license', 'Licença de operação', 7, 'critical', 'preparation'],
    [3, 'certificate', 'Certificado de treinamento', 30, 'attention', 'not_started'],
    [4, 'accreditation', 'Acreditação de simulação', 150, 'regular', 'not_started'],
  ]) {
    const file = await c.document(
      `documento-institucional-${i}`,
      `${title}\nDocumento didático sem emissor real. Vencimento: ${date(expiry)}`,
      presenter,
    );
    await ensure('InstitutionalDocument', `${i}`, {
      ...scope,
      category,
      // Free-text field shown to people (e.g. on the dashboard): never an internal code.
      document_type: {
        permit: 'Alvará de funcionamento',
        license: 'Licença sanitária',
        certificate: 'Certificado',
        accreditation: 'Acreditação',
      }[category],
      name: `[DEMO] ${title}`,
      number: `DEMO-DOC-${i}`,
      issuer: '[DEMO] Emissor fictício',
      issue_date: date(-180),
      expiry_date: date(expiry),
      responsible_user_id: operators.governanca.id,
      renewal_responsible_user_id: operators.governanca.id,
      status,
      renewal_status: renewal,
      file_uri: file.file_uri,
      file_name: file.file_name,
      uploaded_by_id: presenter.id,
      uploaded_by_name: presenter.full_name,
      uploaded_at: instant(),
      notes,
    });
  }
  await ensure('ProcessingActivity', 'acolhimento', {
    ...scope,
    name: '[DEMO] Cadastro e acolhimento assistencial',
    purpose: 'Simular registro de pacientes fictícios e controle de acesso por função.',
    data_categories: ['Identificação fictícia', 'Registro assistencial fictício'],
    data_subjects: ['Pacientes fictícios'],
    sensitive_data: true,
    legal_basis: 'Cenário didático — base legal a validar antes de uso real',
    controller: '[DEMO] Rede Hospitalar Aurora',
    security_controls: ['Perfis por função', 'Concessões clínicas', 'Auditoria'],
    risk_level: 'medium',
    responsible_user_id: operators.privacidade.id,
    status: 'draft',
    next_review_date: date(30),
    notes,
  });
  await ensure('DataProtectionCase', 'acesso', {
    ...scope,
    case_number: 'DEMO-LGPD-001',
    case_type: 'data_subject_request',
    title: '[DEMO] Solicitação de acesso aos próprios dados',
    description: 'Personagem fictício solicita cópia do cadastro de demonstração.',
    opened_at: instant(-2),
    due_date: date(10),
    risk_level: 'low',
    contains_sensitive_data: true,
    responsible_user_id: operators.privacidade.id,
    created_by_id: presenter.id,
    status: 'triage',
    notes,
  });
  await ensure('DataRetentionPolicy', 'prontuario', {
    ...scope,
    data_domain: 'clinical',
    record_type: '[DEMO] Prontuário sintético',
    retention_rule: 'Rascunho didático: política institucional ainda não aprovada.',
    // The legal minimum for clinical records; the draft status is what awaits approval.
    retention_years: 20,
    trigger_event: 'Último registro no prontuário',
    disposal_method: 'Avaliação da comissão de revisão de prontuários',
    responsible_user_id: operators.privacidade.id,
    status: 'draft',
    legal_hold_supported: true,
    review_date: date(30),
    notes,
  });
  await ensure('SecurityIncident', 'simulado', {
    ...scope,
    incident_number: 'DEMO-INC-001',
    title: '[DEMO] Exercício de tratamento de incidente',
    description: 'Exercício fictício. Nenhum vazamento ocorreu.',
    detected_at: instant(-1),
    risk_level: 'low',
    contains_personal_data: false,
    contains_sensitive_data: false,
    affected_subjects_estimate: 0,
    anpd_notification_required: false,
    data_subject_notification_required: false,
    containment_actions: 'Simulação de bloqueio de uma conta de teste.',
    responsible_user_id: operators.privacidade.id,
    created_by_id: presenter.id,
    status: 'contained',
  });
  // Incident already contained and assessed through the gateway, with the ANPD deadline running
  // (3 business days from detection), so the presenter records the protocol live.
  const officer = operators.privacidade;
  const privacy = (key, action, payload) =>
    c.once(`privacy-${key}`, () =>
      c.call(
        'privacyGateway',
        { action, commandId: `demo-privacy-${key}`, organizationId: c.organizationId, payload },
        officer,
      ),
    );
  await privacy('incident-2', 'create_incident', {
    incident_number: 'DEMO-INC-002',
    title: '[DEMO] Planilha de agenda enviada a destinatário errado',
    description:
      '[DEMO] Exercício fictício: e-mail com lista de pacientes fictícios enviado a um endereço externo.',
    detected_at: new Date(Date.now() - 2 * 3600000).toISOString(),
    risk_level: 'high',
    contains_personal_data: true,
    contains_sensitive_data: true,
    affected_subjects_estimate: 12,
  });
  const incident = (
    await c.db.SecurityIncident.filter({
      organization_id: c.organizationId,
      incident_number: 'DEMO-INC-002',
    })
  )[0];
  await privacy('incident-2-contain', 'advance_incident', {
    id: incident.id,
    step: 'contain',
    containment_actions: '[DEMO] Destinatário confirmou a exclusão; envio externo bloqueado.',
  });
  await privacy('incident-2-assess', 'advance_incident', {
    id: incident.id,
    step: 'assess',
    risk_level: 'high',
    affected_subjects_estimate: 12,
    contains_personal_data: true,
    contains_sensitive_data: true,
    anpd_notification_required: true,
    data_subject_notification_required: true,
    assessment_rationale:
      '[DEMO] Dado de saúde fictício de 12 titulares fora da instituição; risco relevante presumido no exercício.',
  });
}
