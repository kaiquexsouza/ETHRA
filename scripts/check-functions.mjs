import { build } from 'esbuild';
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const functionsRoot = join(root, 'base44/functions');
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'ethra-functions-'));
let failures = 0;

try {
  const entries = readdirSync(functionsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
    .map((entry) => `${entry.name}/entry.ts`)
    .sort();
  if (entries.length === 0) throw new Error('Nenhum entrypoint backend encontrado.');

  for (const entry of entries) {
    try {
      // This resolves local imports and checks syntax/exports. It does NOT
      // execute functions, contact SUS providers or validate Deno/SDK runtime APIs.
      const result = await build({
        absWorkingDir: root,
        entryPoints: [join(functionsRoot, entry)],
        outfile: join(temporaryDirectory, entry.replace('/entry.ts', '.mjs')),
        bundle: true,
        metafile: true,
        format: 'esm',
        platform: 'neutral',
        target: 'es2022',
        external: ['npm:*', 'https:*', 'http:*', 'node:*'],
        logLevel: 'silent',
      });
      const functionDirectory = dirname(join(functionsRoot, entry));
      for (const input of Object.keys(result.metafile.inputs)) {
        const local = relative(functionDirectory, resolve(root, input));
        if (local.startsWith('..') || isAbsolute(local))
          throw new Error(
            `Import fora da pasta da função: ${input}. A plataforma exige dependências locais dentro da mesma função.`,
          );
      }
      console.log(`PASS ${entry}`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL ${entry}: ${error.message}`);
    }
  }
  console.log(`Backend: ${entries.length - failures}/${entries.length} bundles válidos.`);
  console.log('Escopo: sintaxe e imports locais; não é teste de execução nem homologação Deno.');
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
if (failures) process.exitCode = 1;
