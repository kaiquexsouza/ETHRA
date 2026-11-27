import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require.resolve(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
} catch {
  throw new Error(
    'Instale Playwright para a revisão opcional ou informe ETHRA_PLAYWRIGHT_MODULE. Consulte docs/UX_SIMPLIFICATION.md.',
  );
}
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-ui-offline-'));
const site = path.join(output, 'site');
fs.mkdirSync(site);
const fixtures = path.join(root, 'tests/ui-offline');
// The test bundle never imports the real SDK client or authenticates to Base44.
await build({
  entryPoints: [path.join(fixtures, 'entry.jsx')],
  outfile: path.join(site, 'ui.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  nodePaths: [path.join(root, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"development"' },
  logLevel: 'silent',
  plugins: [
    {
      name: 'offline-boundary',
      setup(builder) {
        builder.onResolve({ filter: /AuthContext/ }, () => ({
          path: path.join(fixtures, 'mock-auth.jsx'),
        }));
        builder.onResolve({ filter: /base44Client/ }, () => ({
          path: path.join(fixtures, 'mock-api.js'),
        }));
        builder.onResolve({ filter: /^@\// }, (args) => {
          const base = path.join(root, 'src', args.path.slice(2));
          const match = [base, base + '.js', base + '.jsx'].find(
            (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
          );
          if (!match) throw new Error('Import local não resolvido: ' + args.path);
          return { path: match };
        });
      },
    },
  ],
});
fs.writeFileSync(
  path.join(site, 'index.html'),
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ETHRA · revisão isolada de interface</title><link rel="stylesheet" href="/ui.css"></head><body><div id="root"></div><script src="/ui.js"></script></body></html>',
);
execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules/tailwindcss/lib/cli.js'),
    '-i',
    path.join(root, 'src/index.css'),
    '-o',
    path.join(site, 'ui.css'),
    '--minify',
  ],
  { cwd: root, stdio: 'pipe', timeout: 60000 },
);
// External font loading is irrelevant to this isolated test; no remote requests allowed.
const css = fs
  .readFileSync(path.join(site, 'ui.css'), 'utf8')
  .replace(/@import\s+url\([^)]*\)\s*;/g, '');
fs.writeFileSync(path.join(site, 'ui.css'), css);
const env = {
  ...process.env,
  ETHRA_PLAYWRIGHT_MODULE: playwright,
  ETHRA_UX_SITE: site,
  ETHRA_UX_OUTPUT: output,
};
for (const script of ['inspect.cjs', 'interactions.cjs', 'status-badges.cjs']) {
  execFileSync(process.execPath, [path.join(fixtures, script)], {
    cwd: root,
    env,
    stdio: 'inherit',
    timeout: 150000,
  });
}
console.log(`Relatórios e capturas fictícias locais: ${output}`);
console.log(
  'Escopo: componentes reais com fixtures e APIs em memória. Sem dados institucionais, autenticação real ou homologação de backend.',
);
