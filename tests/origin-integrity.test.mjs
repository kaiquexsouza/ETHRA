import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');

test('new Contract schema requires a Process origin', () => {
  const schema = JSON.parse(read('base44/entities/Contract.jsonc'));
  assert.ok(schema.required.includes('process_id'));
});

test('new Supplier creation paths require a real Process origin without breaking legacy records', () => {
  const schema = JSON.parse(read('base44/entities/Supplier.jsonc'));
  assert.equal(schema.required.includes('created_from_process_id'), false);

  const supplierService = read('src/modules/suppliers/services/supplierService.js');
  assert.match(supplierService, /created_from_process_id:\s*process\.id/);
  assert.match(
    supplierService,
    /Supplier\.create\(\{[\s\S]*created_from_process_id:\s*process\.id/,
  );
});

test('supplier maintenance service refuses standalone creation', () => {
  const source = read('src/modules/suppliers/services/supplierService.js');
  assert.match(source, /Novos fornecedores devem nascer de uma Compra ou Contratação/);
  assert.doesNotMatch(
    source,
    /Supplier\.create\(\{\s*\.\.\.payload,\s*created_from_module:\s*['"]manual['"]/,
  );
});

test('contract registry supplier creation inherits the validated protocol id', () => {
  const source = read('src/modules/contracts/services/contractRegistryService.js');
  assert.match(source, /created_from_process_id:\s*form\.process_id/);
});
