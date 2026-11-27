import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('../', import.meta.url));
const filename =
  process.argv[2] ||
  (await readdir(resolve(root, 'local-package')))
    .filter((name) => /^ETHRA-local-dev-.*\.zip$/.test(name))
    .sort()
    .at(-1);
assert(filename, 'Gere o pacote com npm run local:package primeiro.');
const path = process.argv[2] ? resolve(filename) : resolve(root, 'local-package', filename);
const bytes = await readFile(path);
const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
const manifestFile = zip.file('ETHRA/EXPORT-MANIFEST.json');
assert(manifestFile, 'Manifesto da entrega ausente.');
const manifest = JSON.parse(await manifestFile.async('string'));
const expected = new Map(manifest.files.map((file) => [file.path, file]));
assert.equal(expected.size, manifest.files.length, 'Manifesto contém caminhos duplicados.');
let verified = 0;
for (const [name, entry] of Object.entries(zip.files)) {
  assert.equal(entry.unsafeOriginalName || name, name, `Caminho inseguro: ${name}`);
  assert(
    name.startsWith('ETHRA/') && !name.includes('\\') && !name.includes(':'),
    `Caminho inesperado: ${name}`,
  );
  assert(!name.split('/').some((part) => part === '..'), `Travessia de diretório: ${name}`);
  assert(
    !/(?:^|\/)(?:node_modules|\.git|\.ethra-local[^/]*|local-package)(?:\/|$)/.test(name),
    `Diretório privado: ${name}`,
  );
  assert(!/\.(?:sqlite(?:-wal|-shm)?|db|pem|key)$/i.test(name), `Dados ou credenciais: ${name}`);
  assert(!/(?:^|\/)ACESSO[^/]*\.txt$/i.test(name), `Credenciais: ${name}`);
  assert(
    !/(?:^|\/)\.env(?:[^/]*)$/.test(name) || name.endsWith('.example'),
    `Ambiente privado: ${name}`,
  );
  if (entry.dir || name === 'ETHRA/EXPORT-MANIFEST.json') continue;
  const record = expected.get(name.slice('ETHRA/'.length));
  assert(record, `Arquivo não inventariado: ${name}`);
  const content = await entry.async('nodebuffer');
  assert.equal(content.length, record.bytes, `Tamanho incorreto: ${name}`);
  assert.equal(
    createHash('sha256').update(content).digest('hex'),
    record.sha256,
    `Hash incorreto: ${name}`,
  );
  verified++;
}
assert.equal(verified, expected.size, 'Manifesto referencia arquivos ausentes.');
for (const required of [
  'ORIGIN-MANIFEST.json',
  'package-lock.json',
  'server/local/server.mjs',
  'dist-local/index.html',
  'docs/REVIEW_2026-09-28.md',
])
  assert(expected.has(required), `Entrega incompleta: ${required}`);
console.log(
  JSON.stringify(
    {
      package: path,
      files_verified: verified,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      integrity: 'ok',
      private_paths: 'absent',
    },
    null,
    2,
  ),
);
