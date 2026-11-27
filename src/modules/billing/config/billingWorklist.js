const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const errorsText = (event) => normalize((event.validation_errors || []).join(' '));

export const BILLING_EXCEPTION_FILTERS = [
  { key: 'all', label: 'Produção' },
  { key: 'clinical', label: 'Candidatas clínicas' },
  { key: 'identity', label: 'Cadastro / vínculo' },
  { key: 'contract', label: 'Contrato / tabela' },
  { key: 'authorization', label: 'Autorização' },
  { key: 'reference', label: 'Referência SUS' },
  { key: 'ready', label: 'Prontas' },
  { key: 'batched', label: 'Em lote' },
  { key: 'rejected', label: 'Rejeitadas / glosas' },
];

export function billingEventMatchesFilter(event, filter) {
  if (!event) return false;
  const text = errorsText(event);
  if (filter === 'all') return true;
  if (filter === 'identity')
    return (
      !event.professional_engagement_id ||
      !event.cbo ||
      !event.professional_cns ||
      /profissional|cns|cbo|cnes|vinculo/.test(text)
    );
  if (filter === 'contract')
    return (
      !event.provider_contract_id ||
      ['missing_contract', 'missing_rate'].includes(event.contract_pricing_status) ||
      /contrato|contratual|tabela/.test(text)
    );
  if (filter === 'authorization') return !event.authorization_number && /autoriz/.test(text);
  if (filter === 'reference')
    return /sigtap|catalog|competencia|referencia|instrumento|periodo/.test(text);
  if (filter === 'ready')
    return (
      !(event.validation_errors || []).length &&
      ['ready', 'submitted', 'accepted', 'reprocessed', 'closed'].includes(event.status)
    );
  if (filter === 'batched') return Boolean(event.batch_id);
  if (filter === 'rejected') return ['rejected', 'glosa'].includes(event.status);
  return true;
}

export function buildBillingWorklistSummary(events = [], clinicalCandidates = []) {
  const count = (filter) =>
    events.filter((event) => billingEventMatchesFilter(event, filter)).length;
  return {
    all: events.length,
    clinical: clinicalCandidates.length,
    identity: count('identity'),
    contract: count('contract'),
    authorization: count('authorization'),
    reference: count('reference'),
    ready: count('ready'),
    batched: count('batched'),
    rejected: count('rejected'),
  };
}
