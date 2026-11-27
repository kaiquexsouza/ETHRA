import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, relative, basename, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { loadEnvFile } from 'node:process';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';
import { seedDemo } from '../server/local/demo/seed.mjs';
import { findSigtapPackage } from '../server/local/demo/susProduction.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
if (Number(process.versions.node.split('.')[0]) !== 24) throw new Error('Use Node.js 24 LTS.');
if (existsSync(resolve(root, '.env.local-server'))) loadEnvFile(resolve(root, '.env.local-server'));
const directory = resolve(root, process.env.ETHRA_LOCAL_DATA_DIR || '.ethra-local');
function checked(path) {
  const absolute = resolve(path);
  const rel = relative(root, absolute);
  if (
    !rel ||
    rel.startsWith('..') ||
    isAbsolute(rel) ||
    dirname(absolute) !== resolve(root) ||
    !basename(absolute).startsWith('.ethra-local')
  )
    throw new Error(
      'A carga de demonstração só trabalha em uma pasta .ethra-local dentro deste projeto.',
    );
  return absolute;
}
checked(directory);
// --fresh rebuilds the presentation from an empty base (new protocols, new dates),
// keeping the previous installation as a backup folder. It needs --confirm.
const fresh = process.argv.includes('--fresh');
if (fresh && !process.argv.includes('--confirm')) {
  console.error(
    'Reinício da demonstração: todos os registros feitos nesta instalação sairão de uso (a pasta atual é preservada como cópia de segurança). Use REINICIAR-DEMONSTRACAO.cmd ou acrescente --confirm.',
  );
  process.exit(1);
}
const portGuard = createServer((socket) => socket.destroy());
let app;
try {
  // Hold the configured port throughout preparation and replacement, so a second
  // normal local server cannot open the database halfway through the operation.
  await new Promise((ok, reject) => {
    portGuard.once('error', reject);
    portGuard.listen(Number(process.env.ETHRA_LOCAL_PORT || 4173), '127.0.0.1', ok);
  });
  if (existsSync(directory) && (await fs.lstat(directory)).isSymbolicLink())
    throw new Error('A pasta de dados não pode ser um link.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const stage = checked(resolve(root, `.ethra-local-demo-stage-${randomUUID()}`));
  const backup = checked(resolve(root, `.ethra-local-backup-demonstracao-${stamp}`));
  if (existsSync(directory) && !fresh)
    await fs.cp(directory, stage, { recursive: true, errorOnExist: true, force: false });
  else await fs.mkdir(stage);
  if (fresh) console.log('Recriando a demonstração a partir de uma base vazia...');
  app = await createLocalServer({ directory: stage, env: { CORTEX_AI_PROVIDER: 'deterministic' } });
  await initializeLocal({ store: app.store, auth: app.auth, directory: stage });
  const { report } = await seedDemo(app, stage, {
    progress: (name) => console.log(`Preparando: ${name}...`),
    sigtapPackage: findSigtapPackage(root),
  });
  await app.close();
  app = null;
  let moved = false;
  if (existsSync(directory)) {
    await fs.rename(checked(directory), checked(backup));
    moved = true;
  }
  try {
    await fs.rename(checked(stage), checked(directory));
  } catch (error) {
    if (moved) await fs.rename(checked(backup), checked(directory));
    throw error;
  }
  console.log(
    `Demonstração pronta: ${report.counts.Department} setores, ${report.counts.OrganizationalPosition} cargos, ${report.counts.Patient} pacientes fictícios.`,
  );
  console.log(`Acesso: ${resolve(directory, 'ACESSO-APRESENTACAO.txt')}`);
  if (moved) console.log(`Cópia anterior preservada: ${backup}`);
  console.log('Inicie com npm run local:start. Repetir a carga preserva os cenários já editados.');
} catch (error) {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'Feche o ETHRA local antes de preparar a demonstração (Ctrl+C na janela do servidor).'
      : `A demonstração não foi aplicada: ${error.message}`,
  );
  process.exitCode = 1;
} finally {
  await app?.close();
  if (portGuard.listening) await new Promise((ok) => portGuard.close(ok));
}
