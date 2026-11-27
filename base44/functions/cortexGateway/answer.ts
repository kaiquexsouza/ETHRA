export function answer(title, domain, target = null) {
  return {
    title,
    domain,
    target,
    status: 'answered',
    facts: [],
    tables: [],
    sources: [],
    limitations: [],
    actions: [],
  };
}
export function addSources(result, adapter, entity, rows, fields = []) {
  const refs = rows.map((row) => adapter.ref(entity, row, fields));
  for (const ref of refs)
    if (!result.sources.some((item) => item.key === ref.key)) result.sources.push(ref);
  return refs.map((ref) => ref.key);
}
export function fact(result, text, evidenceKeys = [], kind = 'fact', metrics = []) {
  result.facts.push({
    id: `fact-${result.facts.length + 1}`,
    text,
    kind,
    evidenceKeys: [...new Set(evidenceKeys)],
    metrics,
  });
}
export function table(result, title, columns, rows) {
  result.tables.push({ title, columns, rows });
}
export function datasetEvidence(result, adapter, label = 'Metadados do recorte') {
  const key = `dataset:${adapter.context.scopeKey}`;
  if (!result.sources.some((row) => row.key === key))
    result.sources.push({
      key,
      entity: 'DatasetMetadata',
      id: adapter.context.datasetVersion,
      label,
      unitId: adapter.context.unitId,
      asOf: adapter.context.asOf,
      datasetVersion: adapter.context.datasetVersion,
      origin: 'ethra_live',
      fields: ['coverage', 'asOf', 'scope'],
      route: null,
    });
  return [key];
}
export function unknown(title, domain, message) {
  const result = answer(title, domain);
  result.status = 'insufficient';
  result.limitations.push(message);
  return result;
}
export const routeAction = (label, entity, id) => ({
  label,
  kind: 'open_record',
  reference: { entity, id },
});
export function resolveProductAnswer(adapter, args, reference) {
  const matches = adapter.resolveProduct(
    args.query || '',
    args.productId
      ? { entity: 'InventoryProduct', id: args.productId }
      : !args.query && reference?.entity === 'InventoryProduct'
        ? reference
        : null,
  );
  if (matches.length === 1) return { product: matches[0] };
  const result = unknown(
    'Identificar o produto',
    'inventory',
    matches.length
      ? 'Há mais de uma apresentação. Selecione o produto antes de somar quantidades ou calcular cobertura.'
      : 'Não localizei um produto compatível no recorte autorizado. Informe código, apresentação ou abra o produto no ETHRA.',
  );
  result.status = matches.length ? 'clarification' : 'insufficient';
  for (const row of matches) {
    addSources(result, adapter, 'InventoryProduct', [row], ['description', 'unit']);
    result.actions.push({
      label: `${row.description} (${row.code})`,
      kind: 'clarify',
      reference: { entity: 'InventoryProduct', id: row.id },
      prompt: 'Analise o estoque e o consumo deste produto.',
    });
  }
  return { result };
}
export const DEPARTMENT_LABELS = {
  purchasing: 'Compras',
  inventory: 'Almoxarifado',
  contracts: 'Contratos',
  finance: 'Financeiro',
  clinical: 'Assistência',
  privacy: 'Privacidade',
  direction: 'Diretoria',
};
export const STAGE_LABELS = {
  request: 'Solicitação',
  coordinator_approval: 'Liberação do setor de origem',
  department_analysis: 'Análise do setor',
  quotations: 'Cotação',
  supplier_documents: 'Documentação do fornecedor',
  purchase_completed: 'Pedido formalizado',
  finance_processing: 'Análise financeira',
  awaiting_delivery: 'Aguardando entrega',
  receiving: 'Recebimento',
  awaiting_attestation: 'Aguardando ateste',
  finance_payment: 'Pagamento',
  paid: 'Encerrado',
  draft: 'Minuta',
  legal_review: 'Análise jurídica',
  formalization: 'Formalização',
  active_contract: 'Contrato vigente',
  closed: 'Encerrado',
};
