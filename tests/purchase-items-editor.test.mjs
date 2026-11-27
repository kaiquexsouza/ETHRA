import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/components/purchases/PurchaseItemsEditor.jsx', 'utf8');

test('purchase item editor never nests its own form inside the process form', () => {
  assert.doesNotMatch(source, /<form\b/);
  assert.doesNotMatch(source, /<\/form>/);
});

test('add item and add UOM are local buttons, not process-submit buttons', () => {
  assert.match(source, /type="button" onClick=\{submitAdd\}/);
  assert.match(source, /type="button" disabled=\{busy\} onClick=\{addUnit\}/);
});

test('local editor explicitly stops propagation before mutating purchase draft', () => {
  assert.match(source, /e\?\.stopPropagation\?\.\(\)/);
});
