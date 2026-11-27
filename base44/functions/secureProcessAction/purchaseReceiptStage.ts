// The receiving stages of a purchase follow what was actually received: no posted
// receipt line → it cannot leave "awaiting_delivery"; everything received →
// "awaiting_attestation"; otherwise "receiving". Revalidated on every stage change.
const qty = (value: any) => Math.round(Number(value || 0) * 1000000) / 1000000;

export async function expectedReceivingStage(db: any, processId: string) {
  const [items, lines] = await Promise.all([
    db.PurchaseItem.filter({ process_id: processId }),
    db.InventoryPurchaseReceiptLine.filter({ purchase_process_id: processId, status: 'posted' }),
  ]);
  if (!lines.length) return '';
  const active = items.filter((item: any) => (item.status || 'active') === 'active');
  const received: Record<string, number> = {};
  for (const line of lines)
    received[line.purchase_item_id] = qty(
      (received[line.purchase_item_id] || 0) + Number(line.quantity_received || 0),
    );
  const complete =
    active.length > 0 &&
    active.every((item: any) => qty(item.quantity) - (received[item.id] || 0) <= 0.000001);
  return complete ? 'awaiting_attestation' : 'receiving';
}
