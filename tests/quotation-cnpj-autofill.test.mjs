import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const hook = fs.readFileSync('src/modules/suppliers/hooks/useQuotationCnpjAutofill.js', 'utf8');
const contract = fs.readFileSync('src/components/contracts/ContractQuotationManager.jsx', 'utf8');
const purchase = fs.readFileSync('src/components/purchases/PurchaseQuotationManager.jsx', 'utf8');

test('quotation CNPJ autofill uses the existing ETHRA CNPJ lookup service', () => {
  assert.match(hook, /lookupOfficialCnpj\(normalized\)/);
  assert.match(hook, /window\.setTimeout/);
  assert.match(hook, /isValidCnpj\(normalized\)/);
});

test('contract market research enables automatic CNPJ autofill', () => {
  assert.match(contract, /useQuotationCnpjAutofill/);
  assert.match(contract, /supplier_name:\s*legalName/);
  assert.match(contract, /matchedSupplier\?\.id/);
  assert.match(hook, /Consultando CNPJ/);
});

test('purchase market research uses the same automatic CNPJ autofill', () => {
  assert.match(purchase, /useQuotationCnpjAutofill/);
  assert.match(purchase, /supplier_name:\s*legalName/);
  assert.match(purchase, /matchedSupplier\?\.id/);
});
