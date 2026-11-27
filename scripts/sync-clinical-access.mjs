import fs from 'node:fs';
// Base44 packages gateways separately. Reception reuses the clinical authorization source.
for (const name of ['readPolicy.ts', 'clinicalGrantPolicy.ts', 'patientSearchPattern.ts']) {
  const source = fs.readFileSync(`base44/functions/clinicalGateway/${name}`, 'utf8');
  const target = `base44/functions/careOperationsGateway/${name}`;
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== source)
      throw new Error(`Clinical access policy drift: ${target}`);
  } else fs.writeFileSync(target, source);
}
console.log('Clinical access policy mirrors consistent.');
