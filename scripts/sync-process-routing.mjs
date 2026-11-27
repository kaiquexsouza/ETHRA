import fs from 'node:fs';
const source = fs.readFileSync('src/modules/processes/config/processRouting.js', 'utf8');
const target = 'base44/functions/secureProcessAction/processRouting.ts';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target, 'utf8') !== source) throw new Error('Process routing mirror drift');
} else fs.writeFileSync(target, source);
console.log('Process routing rules consistent.');
