import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = resolve(root, 'local-package');
const paths = [];
const allowedExtensions = new Set([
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
  '.woff2',
]);
async function collect(directory) {
  for (const item of await readdir(resolve(root, directory), { withFileTypes: true })) {
    if (item.isSymbolicLink())
      throw new Error(`Link não permitido no pacote: ${directory}/${item.name}`);
    if (item.name.startsWith('.')) continue;
    const name = `${directory}/${item.name}`;
    if (item.isDirectory()) await collect(name);
    else if (allowedExtensions.has(extname(item.name))) paths.push(name);
  }
}
for (const directory of [
  'src',
  'base44/functions',
  'base44/entities',
  'base44/auth',
  'server',
  'scripts',
  'tests',
  'docs',
  'migration',
  'public',
  'dist-local',
])
  await collect(directory);
paths.push(
  'LEIA-ME-PRIMEIRO.md',
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'package.json',
  'package-lock.json',
  'index.html',
  'vite.config.js',
  'eslint.config.js',
  'tailwind.config.js',
  'postcss.config.js',
  'jsconfig.json',
  'components.json',
  '.gitignore',
  '.prettierrc.json',
  '.prettierignore',
  '.env.example',
  '.env.local-server.example',
  'base44/config.jsonc',
  'INICIAR-ETHRA.cmd',
  'INICIAR-DEMONSTRACAO.cmd',
);
const zip = new JSZip();
const files = [];
for (const name of paths.sort()) {
  const content = await readFile(resolve(root, name));
  if (
    !['.png', '.jpg', '.jpeg', '.webp', '.ico', '.woff2'].includes(extname(name)) &&
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk_live_|ghp_|github_pat_)[A-Za-z0-9_]{20,}/.test(
      content.toString('utf8'),
    )
  )
    throw new Error(`Possível segredo em ${name}; revisão necessária.`);
  zip.file(`ETHRA/${name}`, content);
  files.push({
    path: name,
    bytes: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
  });
}
const originPath = ['ORIGIN-MANIFEST.json', 'MANIFEST.json'].find((name) =>
  existsSync(resolve(root, name)),
);
if (!originPath) throw new Error('Manifesto de origem ausente. Preserve ORIGIN-MANIFEST.json.');
const original = await readFile(resolve(root, originPath));
zip.file('ETHRA/ORIGIN-MANIFEST.json', original);
files.push({
  path: 'ORIGIN-MANIFEST.json',
  bytes: original.length,
  sha256: createHash('sha256').update(original).digest('hex'),
});
const manifest = {
  product: 'ETHRA Hospital OS',
  edition: 'local-development',
  date: new Date().toISOString(),
  source: {
    appId: '6a9ff99e32235f3b1cc25f96',
    snapshot: '2026-09-28',
    originManifest: 'ORIGIN-MANIFEST.json',
  },
  includes: ['source', 'local-server', 'local-frontend-build', 'schemas', 'tests', 'documentation'],
  excludes: [
    'hospital-database',
    'private-documents',
    'credentials',
    'node_modules',
    'git-history',
    'local-instance-data',
  ],
  productionApproved: false,
  files,
};
zip.file('ETHRA/EXPORT-MANIFEST.json', JSON.stringify(manifest, null, 2));
await writeFile(resolve(root, 'EXPORT-MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n');
await mkdir(target, { recursive: true });
const basename = `ETHRA-local-dev-${new Date().toISOString().slice(0, 10)}`;
const bytes = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 6 },
});
await writeFile(resolve(target, `${basename}.zip`), bytes);
await writeFile(
  resolve(target, `${basename}.sha256`),
  `${createHash('sha256').update(bytes).digest('hex')}  ${basename}.zip\n`,
);
console.log(
  `Pacote local privado: ${resolve(target, basename + '.zip')} (${files.length} arquivos + manifesto).`,
);
