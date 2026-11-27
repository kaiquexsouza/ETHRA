import fs from 'node:fs';
import path from 'node:path';
// Base44 packages each gateway separately. Keep its unit/session policy identical, not divergent copies.
const source = fs.readFileSync('base44/functions/processInboxGateway/unitAccess.ts', 'utf8');
for (const gateway of [
  'inventoryWorkspaceGateway',
  'inventoryRequestGateway',
  'clinicalGateway',
  'secureProcessAction',
  'financialCoreGateway',
  'cortexGateway',
  'careOperationsGateway',
]) {
  const target = `base44/functions/${gateway}/unitAccess.ts`;
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== source)
      throw new Error(`Unit access drift: ${target}`);
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, source);
  }
}
console.log('Unit/session access policy mirrors consistent.');
