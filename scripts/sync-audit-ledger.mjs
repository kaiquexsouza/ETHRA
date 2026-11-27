import fs from 'node:fs';
import crypto from 'node:crypto';
import { format } from 'prettier';
// Base44 packages each gateway independently: the audit ledger append protocol lives in
// secureAudit/auditLedger.ts and is copied to every gateway that imports the generated module.
// --check also rejects any direct AuditLedgerEvent.create outside the protocol.
const root = 'base44/functions/';
const canonical = 'secureAudit/auditLedger.ts';
const source = fs.readFileSync(root + canonical, 'utf8');
const header =
  '// Generated from secureAudit/auditLedger.ts by scripts/sync-audit-ledger.mjs; do not edit.\n// sha256: ' +
  crypto.createHash('sha256').update(source).digest('hex') +
  '\n';
const prettierConfig = JSON.parse(fs.readFileSync('.prettierrc.json', 'utf8'));
const content = await format(header + source, { ...prettierConfig, parser: 'typescript' });
const check = process.argv.includes('--check');
const gateways = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
  .map((entry) => entry.name);
const sources = (gateway) =>
  fs
    .readdirSync(root + gateway, { recursive: true })
    .filter((file) => String(file).endsWith('.ts'))
    .map((file) => [
      `${gateway}/${String(file).replace(/\\/g, '/')}`,
      fs.readFileSync(`${root}${gateway}/${file}`, 'utf8'),
    ]);
const problems = [];
let copies = 0;
for (const gateway of gateways) {
  const files = sources(gateway);
  for (const [file, text] of files) {
    if (file === canonical || file.endsWith('/auditLedger.generated.ts')) continue;
    if (/AuditLedgerEvent\.create\(/.test(text))
      problems.push(`${file}: grava o livro de auditoria fora de appendLedgerEvent`);
  }
  if (gateway === 'secureAudit') continue;
  const target = `${root}${gateway}/auditLedger.generated.ts`;
  const imports = files.some(([, text]) => text.includes("'./auditLedger.generated.ts'"));
  if (!imports) {
    if (fs.existsSync(target)) problems.push(`${target}: cópia sem uso`);
    continue;
  }
  copies++;
  if (check) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content)
      problems.push('Audit ledger drift: ' + target);
  } else fs.writeFileSync(target, content);
}
if (problems.length) throw new Error(problems.join('\n'));
console.log(`Audit ledger protocol consistent (${copies} gateway copies).`);
