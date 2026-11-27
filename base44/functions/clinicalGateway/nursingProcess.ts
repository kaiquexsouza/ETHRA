// Processo de Enfermagem (Resolução COFEN nº 736/2024): five linked stages.
// Pure rules; the gateway loads the visit's records and the signer's professional context.

export const NURSING_STAGES = [
  { type: 'nursing_assessment', stage: 1, label: 'Avaliação de Enfermagem' },
  { type: 'nursing_diagnosis', stage: 2, label: 'Diagnóstico de Enfermagem' },
  { type: 'nursing_plan', stage: 3, label: 'Planejamento (prescrição de Enfermagem)' },
  { type: 'nursing_implementation', stage: 4, label: 'Implementação' },
  { type: 'nursing_evolution', stage: 5, label: 'Evolução de Enfermagem' },
];

// Stages that only a nurse (Enfermeiro) signs; technicians and auxiliaries take part in the
// implementation and record annotations.
export const NURSE_ONLY = new Set([
  'nursing_assessment',
  'nursing_diagnosis',
  'nursing_plan',
  'nursing_evolution',
]);

// The stage each one rests on, inside the same visit.
const PREDECESSOR: Record<string, string> = {
  nursing_diagnosis: 'nursing_assessment',
  nursing_plan: 'nursing_diagnosis',
  nursing_implementation: 'nursing_plan',
  nursing_evolution: 'nursing_plan',
};

const LABEL = Object.fromEntries(NURSING_STAGES.map((s) => [s.type, s.label]));
const OFFICIAL = new Set(['signed', 'amended']);
// Evolution is expected at least once per 24 h while a care plan is in force.
export const EVOLUTION_INTERVAL_HOURS = 24;

/** CBO 2235xx (Enfermeiros e afins) with a COREN registration. */
export function isNurse(professional: any) {
  return (
    String(professional?.council || '').toUpperCase() === 'COREN' &&
    String(professional?.cbo || '').startsWith('2235')
  );
}

/** CBO 2235xx or 3222xx (técnicos e auxiliares) with a COREN registration. */
export function isNursingTeam(professional: any) {
  const cbo = String(professional?.cbo || '');
  return (
    String(professional?.council || '').toUpperCase() === 'COREN' &&
    (cbo.startsWith('2235') || cbo.startsWith('3222'))
  );
}

const officialOf = (records: any[], type: string) =>
  records
    .filter((r) => r.record_type === type && OFFICIAL.has(r.status) && !r.amends_record_id)
    .sort((a, b) => String(b.signed_at || '').localeCompare(String(a.signed_at || '')));

/**
 * Checks who may sign a nursing stage and links it to the stage it rests on.
 * Returns { error } or { content } with `based_on_record_id` set (part of the signed hash).
 */
export function planNursingSignature({
  recordType,
  professional,
  visitRecords,
  content,
  isAmendment,
}: {
  recordType: string;
  professional: any;
  visitRecords: any[];
  content: any;
  isAmendment: boolean;
}) {
  if (!recordType.startsWith('nursing_')) return { content };
  if (NURSE_ONLY.has(recordType)) {
    if (!isNurse(professional))
      return {
        error: `${LABEL[recordType]} é privativa do Enfermeiro: selecione um vínculo profissional vigente com COREN e CBO de Enfermeiro (2235).`,
      };
  } else if (professional && !isNursingTeam(professional)) {
    return {
      error:
        'Registro de Enfermagem exige vínculo profissional da equipe de Enfermagem (COREN; CBO 2235 ou 3222).',
    };
  }
  const needs = PREDECESSOR[recordType];
  if (!needs || isAmendment) return { content };
  const candidates = officialOf(visitRecords, needs);
  const requested = String(content?.based_on_record_id || '');
  const base = requested ? candidates.find((r) => r.id === requested) : candidates[0];
  if (!base)
    return {
      error: requested
        ? `O registro de base informado não é um(a) ${LABEL[needs]} assinado(a) deste atendimento.`
        : `${LABEL[recordType]} exige ${LABEL[needs]} assinado(a) neste atendimento.`,
    };
  return { content: { ...content, based_on_record_id: base.id, based_on_record_type: needs } };
}

/** State of the Nursing Process in one visit, for the clinical screen. */
export function nursingProcessSummary(visitRecords: any[], now = new Date().toISOString()) {
  const stages = NURSING_STAGES.map(({ type, stage, label }) => {
    const latest = officialOf(visitRecords, type)[0];
    return {
      type,
      stage,
      label,
      nurse_only: NURSE_ONLY.has(type),
      done: Boolean(latest),
      count: officialOf(visitRecords, type).length,
      last_record_id: latest?.id || '',
      last_signed_at: latest?.signed_at || '',
      last_author: latest?.author_name || latest?.professional_snapshot?.professional_name || '',
    };
  });
  const byType = Object.fromEntries(stages.map((s) => [s.type, s]));
  const started = stages.some((s) => s.done);
  const next = stages.find((s) => !s.done && s.type !== 'nursing_implementation');
  const planAt = byType.nursing_plan.last_signed_at;
  const lastEvolution = byType.nursing_evolution.last_signed_at;
  const reference = lastEvolution > planAt ? lastEvolution : planAt;
  const evolutionDueAt = planAt
    ? new Date(new Date(reference).getTime() + EVOLUTION_INTERVAL_HOURS * 3600000).toISOString()
    : '';
  return {
    started,
    complete: stages.every((s) => s.done),
    next_stage: next ? next.type : '',
    next_label: next ? next.label : '',
    evolution_due_at: evolutionDueAt,
    evolution_overdue: Boolean(evolutionDueAt && now > evolutionDueAt),
    stages,
  };
}
