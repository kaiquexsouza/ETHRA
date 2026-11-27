// Structural checks for the internal pilot. This is NOT the official SIA/SIH validator.
export class BillingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export const SUS_INSTRUMENTS = ['BPA_C', 'BPA_I', 'APAC', 'AIH'];
export const INSTRUMENTS = [...SUS_INSTRUMENTS, 'TISS', 'other'];
export const EDITABLE_EVENT_STATUSES = ['captured', 'validation', 'ready'];
export const validCompetence = (value: any) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
export const text = (value: any) => String(value ?? '').trim();
export const digits = (value: any) => text(value).replace(/\D/g, '');
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function workflowFor(type: string) {
  return ['BPA_C', 'BPA_I', 'APAC'].includes(type) ? 'SIA' : type === 'AIH' ? 'SIH' : 'OTHER';
}
export function productionCompetence(performedAt: any) {
  const value = text(performedAt);
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year')?.value}-${parts.find((p) => p.type === 'month')?.value}`;
}
export function referenceCompetence(event: any) {
  if (text(event.reference_competence)) return text(event.reference_competence);
  // BPA distinguishes presentation competence from month of attendance.
  // APAC/AIH reference rules still require a workflow-specific official adapter.
  return ['BPA_C', 'BPA_I'].includes(event.billing_type)
    ? productionCompetence(event.performed_at)
    : text(event.competence);
}
export function catalogueMatches(event: any, catalogue: any) {
  return Boolean(
    catalogue &&
      catalogue.status === 'active' &&
      catalogue.organization_id === event.organization_id &&
      catalogue.code === event.procedure_code &&
      catalogue.coding_system === event.coding_system &&
      (event.coding_system !== 'SIGTAP' || catalogue.version === referenceCompetence(event)),
  );
}
export function estimateUnitValue(catalogue: any, type: string) {
  if (!catalogue) return 0;
  const rules = catalogue.compatibility_rules || {};
  if (
    type === 'AIH' &&
    rules.value_sh !== undefined &&
    rules.value_sh !== null &&
    rules.value_sh !== '' &&
    rules.value_sp !== undefined &&
    rules.value_sp !== null &&
    rules.value_sp !== ''
  )
    return roundMoney(Number(rules.value_sh) + Number(rules.value_sp));
  if (
    ['BPA_C', 'BPA_I', 'APAC'].includes(type) &&
    rules.value_sa !== undefined &&
    rules.value_sa !== null &&
    rules.value_sa !== ''
  )
    return Number(rules.value_sa); // zero is a legitimate ambulatory reference value.
  // Missing SUS components are unknown, never a silent fallback to another modality.
  if (catalogue.coding_system === 'SIGTAP') return Number.NaN;
  return Number(catalogue.value || 0);
}
export function instrumentCompatibility(catalogue: any, type: string) {
  const names = catalogue?.compatibility_rules?.registration_names;
  if (!Array.isArray(names) || !names.length) return null;
  const patterns: Record<string, RegExp> = {
    BPA_C: /BPA.*consolid/i,
    BPA_I: /BPA.*individual/i,
    APAC: /APAC/i,
    AIH: /AIH/i,
  };
  if (!patterns[type]) return null;
  // The BPA manual permits procedures eligible for consolidated BPA to be
  // presented individually. Do not reject BPA-I solely because only BPA-C is listed.
  return names.some(
    (name: any) =>
      patterns[type].test(String(name)) || (type === 'BPA_I' && patterns.BPA_C.test(String(name))),
  );
}
export function assessEvent(event: any, catalogue: any, unit: any = null) {
  const issues: any[] = [];
  const add = (code: string, message: string, severity = 'error') =>
    issues.push({ code, message, severity });
  // The current capture model is individual. Consolidated BPA capture will use its own model.
  if (!event.patient_id || !event.visit_id)
    add('EPISODE_REQUIRED', 'Vínculo de paciente/atendimento ausente no modelo individual atual.');
  if (!text(event.procedure_code)) add('PROCEDURE_REQUIRED', 'Código de procedimento ausente.');
  if (!productionCompetence(event.performed_at))
    add('PERFORMED_AT_INVALID', 'Data de execução ausente ou inválida.');
  if (!validCompetence(event.competence))
    add('COMPETENCE_INVALID', 'Competência de apresentação inválida.');
  if (!Number.isFinite(Number(event.quantity)) || Number(event.quantity) <= 0)
    add('QUANTITY_INVALID', 'Quantidade deve ser positiva e finita.');
  if (!Number.isFinite(Number(event.unit_value)) || Number(event.unit_value) < 0)
    add('VALUE_INVALID', 'Valor unitário inválido.');
  if (!INSTRUMENTS.includes(event.billing_type))
    add('INSTRUMENT_INVALID', 'Instrumento de registro não reconhecido.');
  if (event.payer_type !== 'SUS') return issues;
  if (!SUS_INSTRUMENTS.includes(event.billing_type))
    add('SUS_INSTRUMENT_INVALID', 'Selecione BPA-C, BPA-I, APAC ou AIH para SUS.');
  if (!Number.isInteger(Number(event.quantity)))
    add('SUS_QUANTITY_INTEGER', 'A quantidade SUS deve ser inteira.');
  if (!/^\d{7}$/.test(text(event.cnes))) add('CNES_INVALID', 'CNES deve conter sete dígitos.');
  if (unit?.cnes && digits(unit.cnes) !== digits(event.cnes))
    add('CNES_UNIT_MISMATCH', 'CNES do lançamento difere da unidade selecionada.');
  if (event.coding_system !== 'SIGTAP')
    add('SIGTAP_REQUIRED', 'Produção SUS deve indicar o catálogo SIGTAP.');
  if (!/^\d{10}$/.test(text(event.procedure_code)))
    add('SIGTAP_CODE_INVALID', 'Código SIGTAP deve conter dez dígitos.');
  if (!validCompetence(referenceCompetence(event)))
    add('REFERENCE_COMPETENCE_INVALID', 'Informe a competência da referência.');
  if (!catalogueMatches(event, catalogue))
    add(
      'CATALOGUE_EXACT_VERSION',
      'Procedimento ativo não localizado no catálogo da competência de referência. Outra versão não será usada como substituta.',
    );
  if (
    ['BPA_C', 'BPA_I'].includes(event.billing_type) &&
    referenceCompetence(event) !== productionCompetence(event.performed_at)
  )
    add(
      'BPA_REFERENCE_MONTH',
      'No piloto BPA, a referência deve corresponder ao mês do atendimento, não ao mês de apresentação.',
    );
  if (productionCompetence(event.performed_at) > text(event.competence))
    add('PERIOD_ORDER', 'Atendimento posterior à competência de apresentação.');
  if (
    (catalogue?.requires_authorization || ['APAC', 'AIH'].includes(event.billing_type)) &&
    !text(event.authorization_number)
  )
    add('AUTHORIZATION_REQUIRED', 'Informe a autorização de APAC/AIH ou a exigida pelo catálogo.');
  if (event.billing_type === 'BPA_I' && !/^\d{15}$/.test(text(event.professional_cns)))
    add(
      'PROFESSIONAL_CNS',
      'Informe o CNS do profissional executante (15 dígitos). Esta checagem de formato não valida o vínculo CNES.',
    );
  const details = catalogue?.compatibility_rules?.detail_codes || [];
  const cboOptional = event.billing_type === 'BPA_C' && details.includes('021');
  if (!cboOptional && !/^[0-9A-Z]{6}$/.test(text(event.cbo).toUpperCase()))
    add(
      'CBO_REQUIRED',
      'Informe um CBO com seis caracteres ou carregue a regra de dispensa aplicável.',
    );
  const cbos = catalogue?.compatibility_rules?.allowed_cbos;
  if (!Array.isArray(cbos))
    add(
      'CBO_REFERENCE_UNVERIFIED',
      'Relações oficiais CBO→procedimento não carregadas; compatibilidade profissional pendente.',
      'warning',
    );
  if (event.cbo && Array.isArray(cbos) && cbos.length && !cbos.includes(event.cbo))
    add('CBO_INCOMPATIBLE', 'CBO não permitido na referência carregada.');
  const compatible = instrumentCompatibility(catalogue, event.billing_type);
  if (compatible === false)
    add(
      'INSTRUMENT_INCOMPATIBLE',
      'Instrumento incompatível com o cadastro carregado do procedimento.',
    );
  if (compatible === null)
    add(
      'INSTRUMENT_UNVERIFIED',
      'Instrumentos de registro não carregados; conferir no SIGTAP.',
      'warning',
    );
  if (['AIH', 'APAC'].includes(event.billing_type))
    add(
      'SPECIALIZED_ACCOUNT_PENDING',
      'Regras completas de conta AIH/APAC ainda dependem do adaptador homologado.',
      'warning',
    );
  return issues;
}
export function bpaConflictIds(events: any[]) {
  const groups = new Map<string, any[]>();
  for (const event of events.filter(
    (e) => e.payer_type === 'SUS' && ['BPA_C', 'BPA_I'].includes(e.billing_type),
  )) {
    const key = [
      event.organization_id,
      event.unit_id,
      event.cnes,
      event.competence,
      event.procedure_code,
    ].join('|');
    groups.set(key, [...(groups.get(key) || []), event]);
  }
  return new Set(
    [...groups.values()]
      .filter((g) => new Set(g.map((e) => e.billing_type)).size > 1)
      .flatMap((g) => g.map((e) => e.id)),
  );
}
export function selectBatchCandidates(events: any[], selection: any) {
  if (
    !selection.unit_id ||
    !validCompetence(selection.competence) ||
    !INSTRUMENTS.includes(selection.billing_type)
  )
    throw new BillingError(
      'Escolha uma unidade, uma competência e um único instrumento. Lotes mistos estão bloqueados.',
    );
  if (!['SUS', 'private_insurance', 'self_pay', 'other'].includes(selection.payer_type))
    throw new BillingError('Escolha uma fonte pagadora.');
  return events.filter(
    (event) =>
      event.organization_id === selection.organization_id &&
      event.unit_id === selection.unit_id &&
      event.competence === selection.competence &&
      event.billing_type === selection.billing_type &&
      event.payer_type === selection.payer_type &&
      event.status === 'ready' &&
      !event.batch_id,
  );
}
