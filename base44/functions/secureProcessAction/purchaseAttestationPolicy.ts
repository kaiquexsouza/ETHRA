// Canonical read-only predicates used by the process command and Cortex diagnostics.
export const PURCHASE_ATTESTATION_RULES = Object.freeze({
  map: {
    message: 'A Compra não possui Mapa de Cotação aprovado com fornecedor vencedor.',
    nextStep: 'Abra o processo → Cotação e confira a aprovação do mapa e a seleção do vencedor.',
  },
  quotation: {
    message: 'A cotação vencedora não está disponível para projeção financeira.',
    nextStep:
      'Abra o processo → Cotação e confira a cotação vinculada ao mapa aprovado e seu status.',
  },
  receipt: {
    message: 'A Compra ainda não possui recebimento postado para gerar obrigação financeira.',
    nextStep:
      'Abra o processo → Recebimento e confira se a conferência física e fiscal foi concluída pelo responsável.',
  },
  fiscal: {
    message:
      'O ateste está bloqueado por divergência fiscal pendente. Revise e libere a Nota Fiscal antes de encaminhar ao Financeiro.',
    nextStep:
      'Abra o processo → Conferência fiscal; a divergência exige revisão justificada por uma pessoa autorizada.',
  },
});
export const selectedPurchaseMap = (maps) =>
  [...maps].sort((a, b) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0))[0];
export const hasPurchaseWinner = (map) => Boolean(map?.selected_quotation_id);
export const isSelectedPurchaseQuotation = (quotation) =>
  Boolean(quotation && quotation.status === 'selected');
export const hasPostedPurchaseReceipt = (receipts) => receipts.length > 0;
// Callers supply only posted receipts; status filtering remains at the repository boundary.
export const blockingPurchaseReceipts = (receipts) =>
  receipts.filter(
    (receipt) => receipt.match_status === 'divergent' && receipt.review_status !== 'accepted',
  );
