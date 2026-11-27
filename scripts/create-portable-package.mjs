import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const name = `ethra-hospital-os-${packageJson.version}-portable-${new Date()
  .toISOString()
  .replace(/[:.]/g, '-')}`;
const output = path.join(root, 'portable-package');
const destination = path.join(output, name);
const retired = new Set(
  JSON.parse(fs.readFileSync(path.join(root, 'scripts/retired-artifacts.json'), 'utf8')),
);
const extensions = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.sql',
  '.md',
  '.css',
  '.html',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.ico',
]);
const files = new Set([
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'package.json',
  'package-lock.json',
  'jsconfig.json',
  'eslint.config.js',
  'vite.config.js',
  'tailwind.config.js',
  'postcss.config.js',
  'components.json',
  'index.html',
  '.env.example',
  '.env.local-server.example',
  'INICIAR-ETHRA.cmd',
  '.gitignore',
  '.prettierrc.json',
  '.prettierignore',
  'base44/config.jsonc',
]);
function collect(relative) {
  if (!fs.existsSync(path.join(root, relative))) return;
  for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
    if (entry.isSymbolicLink())
      throw new Error(`Link simbólico não exportado: ${relative}/${entry.name}`);
    if (entry.name.startsWith('.')) continue;
    const file = `${relative}/${entry.name}`;
    if (entry.isDirectory()) collect(file);
    else if (extensions.has(path.extname(file))) files.add(file);
  }
}
for (const dir of [
  'src',
  'server',
  'base44/functions',
  'base44/entities',
  'base44/auth',
  'scripts',
  'tests',
  'docs',
  'migration',
  'public',
])
  collect(dir);
const selected = [...files]
  .filter((file) => fs.existsSync(path.join(root, file)) && !retired.has(file))
  .sort();
const secretPatterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:sk_live_|ghp_|github_pat_)[A-Za-z0-9_]{20,}/,
  /https?:\/\/[^\s/:"']+:[^\s/@"']+@/,
  /(?:api[_-]?key|client[_-]?secret|consumer[_-]?secret|access[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_\-./+=]{20,}["']/i,
];
const manifest = [];
for (const file of selected) {
  const bytes = fs.readFileSync(path.join(root, file));
  if (
    !['.png', '.jpg', '.jpeg', '.webp', '.ico'].includes(path.extname(file)) &&
    secretPatterns.some((pattern) => pattern.test(bytes.toString('utf8')))
  ) {
    throw new Error(`Possível credencial em ${file}; valor omitido, revisão manual exigida.`);
  }
  manifest.push({
    path: file,
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  });
}
fs.mkdirSync(output, { recursive: true });
fs.mkdirSync(destination); // Refuse collisions; never overwrite an earlier package.
for (const file of selected) {
  const target = path.join(destination, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, file), target);
}
const hash = crypto
  .createHash('sha256')
  .update(manifest.map((row) => `${row.path}\0${row.sha256}\n`).join(''))
  .digest('hex');
fs.writeFileSync(
  path.join(destination, 'MANIFEST.json'),
  JSON.stringify(
    {
      product: 'ETHRA Hospital OS',
      package_name: packageJson.name,
      version: packageJson.version,
      purpose:
        'Pacote portátil de código e arquitetura; não inclui banco de dados, credenciais nem instalação de produção.',
      generated_at: new Date().toISOString(),
      source_sha256: hash,
      default_runtime: 'base44',
      runtime_boundary: 'src/platform/runtime.js',
      frontend_provider_adapter: 'src/platform/adapters/base44/',
      backend_provider_adapter: 'base44/functions/<gateway>/runtime.ts',
      data_export_included: false,
      secrets_included: false,
      provider_specific_paths: [
        'src/platform/adapters/base44/',
        'base44/functions/*/runtime.ts',
        'base44/entities/',
        'base44/auth/',
      ],
      files: manifest,
      excludes: [
        'Banco de dados',
        'Credenciais e .env reais',
        'node_modules',
        '.git',
        'logs',
        'builds',
        'fontes binárias',
        'Artefatos legados listados em scripts/retired-artifacts.json',
      ],
      security_note:
        'Varredura preventiva de padrões; não substitui auditoria de segredos/segurança.',
      migration_note:
        'A troca do runtime e a migração dos dados são etapas explícitas; o pacote preserva o adapter Base44 atual como referência de implementação.',
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `Pasta: ${path.relative(root, destination)}\nArquivos: ${selected.length}\nSHA-256: ${hash}`,
);
const archive = path.join(output, `${name}.tar.gz`);
const result = spawnSync('tar', ['-czf', archive, '-C', output, name], { encoding: 'utf8' });
if (result.error || result.status !== 0) {
  console.error(
    'Pasta criada; tar indisponível ou com falha. Compacte a pasta usando sua ferramenta local.',
  );
  process.exitCode = 1;
} else console.log(`Pacote: ${path.relative(root, archive)}`);
