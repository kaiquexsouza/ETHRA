import fs from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';
import { format } from 'prettier';
// Base44 packages each gateway independently. Generate exact declarations from its authoritative read policy.
const root = 'base44/functions/';
const source = fs.readFileSync(root + 'careOperationsGateway/common.ts', 'utf8');
const ast = ts.createSourceFile(
  'common.ts',
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TS,
);
const names = new Set([
  'CareError',
  'text',
  'nowIso',
  'has',
  'areas',
  'readAll',
  'currentGrant',
  'accessFor',
  'unitsFor',
  'unitFor',
  'scope',
  'logRead',
]);
const selected = ast.statements.filter((node) => {
  const name =
    node.name?.text ||
    (ts.isVariableStatement(node) ? node.declarationList.declarations[0]?.name.getText(ast) : '');
  return names.has(name);
});
if (selected.length !== names.size)
  throw new Error('Care read policy declarations changed; review generation.');
const header = (text) =>
  '// Generated from careOperationsGateway by scripts/sync-care-presence.mjs; do not edit.\n// sha256: ' +
  crypto.createHash('sha256').update(text).digest('hex') +
  '\n';
const census = fs.readFileSync(root + 'careOperationsGateway/census.ts', 'utf8');
const outputs = {
  'cortexGateway/carePolicy.generated.ts':
    header(source) + selected.map((node) => node.getText(ast)).join('\n') + '\n',
  'cortexGateway/careCensus.generated.ts':
    header(census) + census.replace("'./common.ts'", "'./carePolicy.generated.ts'"),
};
for (const [file, content] of Object.entries(outputs)) {
  const formatted = await format(content, {
    ...JSON.parse(fs.readFileSync('.prettierrc.json', 'utf8')),
    parser: 'typescript',
  });
  const target = root + file;
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== formatted)
      throw new Error('Care read policy drift: ' + target);
  } else fs.writeFileSync(target, formatted);
}
console.log('Care presence read policy mirrors consistent.');
