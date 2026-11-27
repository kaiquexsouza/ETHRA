export const CLINICAL_ROLE_OPTIONS = [
  ['registration', 'Cadastro / Recepção'],
  ['physician', 'Médico'],
  ['nurse', 'Enfermagem'],
  ['allied_health', 'Equipe multiprofissional'],
  ['pharmacy', 'Farmácia clínica'],
  ['billing', 'Faturamento'],
  ['regulation', 'Regulação'],
  ['auditor', 'Auditoria clínica'],
];

export const CLINICAL_SCOPE_OPTIONS = [
  ['registration', 'Cadastro do paciente'],
  ['care_team', 'Equipe assistencial'],
  ['unit', 'Unidade assistencial'],
  ['billing', 'Faturamento'],
  ['regulation', 'Regulação'],
  ['audit', 'Auditoria'],
];

export const CLINICAL_ROLE_LABELS = Object.fromEntries(CLINICAL_ROLE_OPTIONS);
export const CLINICAL_SCOPE_LABELS = Object.fromEntries(CLINICAL_SCOPE_OPTIONS);
export const CLINICAL_VISIT_STATUS_LABELS = {
  open: 'Episódio aberto',
  in_progress: 'Em atendimento',
  completed: 'Encerrado',
  closed: 'Encerrado',
  cancelled: 'Cancelado',
};

export const CLINICAL_RECORD_TYPES = [
  ['initial_assessment', 'Avaliação inicial'],
  ['triage', 'Triagem assistencial'],
  ['medical_note', 'Evolução médica'],
  ['nursing_note', 'Registro de enfermagem (legado)'],
  ['nursing_assessment', 'Enfermagem • Avaliação'],
  ['nursing_diagnosis', 'Enfermagem • Diagnóstico'],
  ['nursing_plan', 'Enfermagem • Planejamento / prescrição'],
  ['nursing_implementation', 'Enfermagem • Implementação / checagem'],
  ['nursing_evolution', 'Enfermagem • Evolução'],
  ['nursing_annotation', 'Enfermagem • Anotação'],
  ['allied_health_note', 'Evolução multiprofissional'],
  ['diagnosis', 'Diagnóstico'],
  ['allergy', 'Alergia'],
  ['vital_signs', 'Sinais vitais'],
  ['procedure', 'Procedimento'],
  ['prescription', 'Prescrição'],
  ['medication_administration', 'Administração de medicamento'],
  ['order', 'Solicitação / pedido'],
  ['result', 'Resultado'],
  ['discharge', 'Alta'],
  ['addendum', 'Adendo'],
  ['other', 'Outro'],
];
