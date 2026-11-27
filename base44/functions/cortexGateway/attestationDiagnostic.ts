import { escalationGate } from './supportPolicy.ts';
import { fact, addSources } from './answer.ts';
import {
  PURCHASE_ATTESTATION_RULES,
  hasPurchaseWinner,
  isSelectedPurchaseQuotation,
  hasPostedPurchaseReceipt,
  blockingPurchaseReceipts,
} from './generatedKnowledge.ts';

export function explainPurchaseAttestation(
  result,
  adapter,
  process,
  diagnostic,
  rules,
  scope,
  resolver,
) {
  const processRefs = ['Process:' + process.id];
  if (diagnostic.complete !== true) {
    result.status = 'partial';
    resolver.outcome = 'needs_context';
    result.limitations.push(
      'A leitura dos requisitos do atesto não foi concluída. Não foi presumida ausência de recebimento, cotação ou divergência fiscal.',
    );
    return;
  }
  const source = (entity, rows, fields) => {
    const keys = addSources(result, adapter, entity, rows, fields);
    // These subrecords are reviewed within the authorized process, not via unsupported standalone pages.
    for (const item of result.sources.filter((row) => keys.includes(row.key)))
      item.route = { entity: 'Process', id: process.id };
    return keys;
  };
  const steps = [];
  const report = (rule, evidence) => {
    fact(result, rule.message, [...rules, ...evidence]);
    steps.push(rule.nextStep);
  };
  const receipts = diagnostic.receipts || [];
  const blocked = blockingPurchaseReceipts(receipts);
  if (blocked.length) {
    report(
      PURCHASE_ATTESTATION_RULES.fiscal,
      source('InventoryPurchaseReceipt', blocked, ['match_status', 'review_status']),
    );
    if (escalationGate('human_approval', true)) {
      resolver.reason = 'human_approval';
      resolver.outcome = 'requires_human';
    }
  }
  if (!hasPostedPurchaseReceipt(receipts))
    report(PURCHASE_ATTESTATION_RULES.receipt, [...processRefs, ...scope]);
  if (diagnostic.mapComplete !== true) {
    result.status = 'partial';
    result.limitations.push(
      'Há mapas aprovados com datas ausentes, inválidas ou empatadas. Não foi escolhido um vencedor por suposição; confira o mapa vigente na Cotação.',
    );
  } else if (!hasPurchaseWinner(diagnostic.map)) {
    report(
      PURCHASE_ATTESTATION_RULES.map,
      diagnostic.map
        ? source('QuotationMap', [diagnostic.map], ['status', 'selected_quotation_id'])
        : [...processRefs, ...scope],
    );
  } else {
    const mapRefs = source(
      'QuotationMap',
      [diagnostic.map],
      ['status', 'selected_quotation_id', 'generated_at'],
    );
    if (!diagnostic.quotation) {
      result.status = 'partial';
      fact(
        result,
        'A cotação vinculada ao mapa aprovado não foi localizada no recorte autorizado deste processo. Não é possível confirmar sua disponibilidade para projeção financeira.',
        [...mapRefs, ...scope],
      );
      steps.push(PURCHASE_ATTESTATION_RULES.quotation.nextStep);
    } else if (!isSelectedPurchaseQuotation(diagnostic.quotation)) {
      report(
        PURCHASE_ATTESTATION_RULES.quotation,
        source('Quotation', [diagnostic.quotation], ['status']),
      );
    } else {
      source('Quotation', [diagnostic.quotation], ['status']);
    }
  }
  for (const step of [...new Set(steps)]) fact(result, step, rules, 'guidance');
  if (!steps.length && diagnostic.mapComplete === true)
    fact(
      result,
      'O recorte tem mapa aprovado com cotação selecionada e recebimento postado, sem divergência fiscal pendente identificada.',
      [
        ...processRefs,
        ...scope,
        ...result.sources
          .filter((row) => ['QuotationMap', 'Quotation'].includes(row.entity))
          .map((row) => row.key),
        ...source('InventoryPurchaseReceipt', receipts, [
          'status',
          'match_status',
          'review_status',
        ]),
      ],
    );
  resolver.checks.push(
    'receipt_fiscal_gate',
    'posted_receipt',
    'approved_quotation_map',
    'selected_quotation',
  );
  result.limitations.push(
    'Diagnóstico somente leitura do atesto para o Financeiro. Valores, integridade da origem, permissão da ação e assinatura ainda são revalidados pelo comando; nenhuma aprovação ou liberação foi executada.',
  );
}
