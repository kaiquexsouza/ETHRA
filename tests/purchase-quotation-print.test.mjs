import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPurchaseQuotationPrintHtml } from '../src/modules/purchases/print/purchaseQuotationPrint.js';

function fixture(itemCount, supplierCount) {
  const items = Array.from({ length: itemCount }, (_, index) => ({
    id: 'item-' + (index + 1),
    sequence: index + 1,
    description: 'TEST ONLY Item ' + (index + 1),
    specification: 'TEST ONLY specification ' + (index + 1),
    quantity: index + 1,
    unit: 'UN',
  }));
  const quotations = Array.from({ length: supplierCount }, (_, supplierIndex) => ({
    id: 'quote-' + (supplierIndex + 1),
    supplier_name: 'TEST ONLY Supplier ' + (supplierIndex + 1),
    supplier_cnpj: '00000000000' + String(supplierIndex + 1).padStart(3, '0'),
    total_value: items.reduce((sum, item) => sum + item.quantity * (100 + supplierIndex), 0),
    items: items.map((item) => ({
      purchase_item_id: item.id,
      unit_price: 100 + supplierIndex,
      total_price: item.quantity * (100 + supplierIndex),
    })),
  }));
  return {
    map_number: 'MC-TEST',
    generated_at: '2026-09-22T08:00:00.000Z',
    recommended_quotation_id: quotations[0].id,
    snapshot: {
      protocol_number: 'HMIAB-2026-TEST',
      unit_code: 'HMIAB',
      subject: 'TEST ONLY Purchase',
      items,
      quotations,
    },
  };
}

for (const [items, suppliers] of [
  [1, 3],
  [10, 3],
  [30, 5],
]) {
  test(`quotation print remains institutional for ${items}x${suppliers}`, () => {
    const html = buildPurchaseQuotationPrintHtml(fixture(items, suppliers));
    assert.match(html, /@page \{ size: A4 landscape; margin: 8mm; \}/);
    assert.match(html, /\.sheet \{ width: 281mm;/);
    assert.match(html, /thead \{ display: table-header-group; \}/);
    assert.doesNotMatch(html, /transform\s*:\s*scale/i);
    assert.match(html, /ETHRA Hospital OS/);
    assert.equal((html.match(/TEST ONLY Item/g) || []).length, items);
    assert.equal((html.match(/class="supplier-name"/g) || []).length, suppliers);
  });
}
