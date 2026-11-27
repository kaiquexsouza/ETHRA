import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// This module has no imports or side effects. Transpile the project's actual
// TypeScript utility module in memory; do not call any DB/provider/gateway.
const source = fs.readFileSync(
  new URL('../base44/functions/susBillingGateway/modules/common.ts', import.meta.url),
  'utf8',
);
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const utils = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));

for (const [value, expected] of [
  ['1.234,56', 1234.56],
  ['1,234.56', 1234.56],
  ['1234,56', 1234.56],
  ['1234.56', 1234.56],
  ['1.234.567,89', 1234567.89],
  ['1.234.567', 1234567],
  ['-1.234,56', -1234.56],
  [' 1 234,56 ', 1234.56],
  [12.5, 12.5],
  ['0', 0],
  ['', 0],
  ['invalid', 0],
]) {
  test(`numberValue(${JSON.stringify(value)})`, () => {
    assert.equal(utils.numberValue(value), expected);
  });
}
test('canonicalRow copies only explicitly mapped columns', () => {
  assert.deepEqual(
    utils.canonicalRow({ code: 'DEMO', ignored: 'not imported' }, { procedure_code: 'code' }),
    { procedure_code: 'DEMO' },
  );
});
test('stableJson normalizes object key order for hashing', () => {
  assert.equal(utils.stableJson({ b: 2, a: 1 }), utils.stableJson({ a: 1, b: 2 }));
});
