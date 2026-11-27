import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { createDataStore } from '../server/local/data.mjs';
import { createAuthStore } from '../server/local/auth.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
if (Number(process.versions.node.split('.')[0]) !== 24)
  throw new Error('Use Node.js 24 LTS para o ambiente local validado do ETHRA.');
const environment = resolve(root, '.env.local-server');
if (existsSync(environment)) loadEnvFile(environment);
const directory = resolve(root, process.env.ETHRA_LOCAL_DATA_DIR || '.ethra-local');
const command = process.argv[2] || 'start';
const option = (key) => {
  const index = process.argv.indexOf(key);
  return index === -1 ? undefined : process.argv[index + 1];
};

async function buildLocal() {
  process.env.VITE_ETHRA_RUNTIME = 'local';
  const { build } = await import('vite');
  await build({ configLoader: 'native', mode: 'selfhost', build: { outDir: 'dist-local' } });
}

async function accounts(callback) {
  await mkdir(directory, { recursive: true });
  const store = createDataStore({
    filename: resolve(directory, 'data.sqlite'),
    schemasDirectory: resolve(root, 'base44/entities'),
  });
  const auth = createAuthStore(resolve(directory, 'auth.sqlite'));
  try {
    await callback(store, auth);
  } finally {
    auth.close();
    store.close();
  }
}

if (command === 'build') {
  await buildLocal();
} else if (command === 'setup') {
  await buildLocal();
  await accounts(async (store, auth) => {
    const result = await initializeLocal({ store, auth, directory });
    console.log(
      result.created
        ? 'Ambiente inicializado com organização/unidade [DEMO].'
        : 'Instalação local existente preservada.',
    );
    console.log(
      'Acesso inicial: .ethra-local/ACESSO-LOCAL.txt (arquivo privado desta instalação).',
    );
  });
  console.log('Próximo passo: npm run local:start');
} else if (command === 'user') {
  const email = String(option('--email') || '')
    .trim()
    .toLowerCase();
  if (!email)
    throw new Error('Informe --email. Exemplo: npm run local:user -- --email dev@exemplo.local');
  await accounts(async (store, auth) => {
    const internal = store.entitiesFor(null, { serviceRole: true });
    let user = (await internal.User.filter({ email }, 'id', 2))[0];
    if (!user) {
      const organization = (await internal.Organization.list('created_date', 1))[0];
      if (!organization) throw new Error('Execute local:setup antes de criar contas.');
      const role = option('--role') || 'user';
      if (!['user', 'admin'].includes(role)) throw new Error('--role deve ser user ou admin.');
      user = await internal.User.create({
        email,
        full_name: option('--name') || '[DEMO] Desenvolvedor local',
        role,
        status: 'active',
        organization_id: organization.id,
      });
    }
    const password = randomBytes(18).toString('base64url');
    await auth.setPassword(user.id, email, password);
    const filename = resolve(directory, `ACESSO-${user.id}.txt`);
    await writeFile(
      filename,
      `ETHRA local\nE-mail: ${email}\nSenha: ${password}\n\nAtribua perfil e unidades no ETHRA para contas comuns.\n`,
      { mode: 0o600 },
    );
    console.log(`Senha gerada; sessões anteriores encerradas. Acesso em ${filename}`);
  });
} else if (command === 'start' || command === 'dev') {
  const development = command === 'dev';
  if (!development && !existsSync(resolve(root, 'dist-local/index.html')))
    throw new Error('Execute npm run local:setup primeiro.');
  if (
    process.env.CORTEX_AI_PROVIDER &&
    !['deterministic', 'openai'].includes(process.env.CORTEX_AI_PROVIDER)
  )
    throw new Error('CORTEX_AI_PROVIDER local deve ser deterministic ou openai.');
  if (
    process.env.CORTEX_AI_PROVIDER === 'openai' &&
    (!process.env.OPENAI_API_KEY || !process.env.CORTEX_AI_MODEL)
  )
    throw new Error(
      'Configure OPENAI_API_KEY e CORTEX_AI_MODEL no arquivo privado .env.local-server.',
    );
  const { createLocalServer } = await import('../server/local/server.mjs');
  if (development) {
    await accounts((store, auth) => initializeLocal({ store, auth, directory }));
  }
  const app = await createLocalServer({ directory, development });
  if (!app.auth.hasUsers()) {
    await app.close();
    throw new Error('Execute npm run local:setup primeiro.');
  }
  const origin = await app.listen(Number(process.env.ETHRA_LOCAL_PORT || 4173));
  console.log(
    `ETHRA local: ${origin}\n${app.gateways.names.length} gateways; dados e arquivos locais. ${development ? 'Edição de telas com atualização automática.' : 'Ambiente de desenvolvimento e demonstração.'}`,
  );
  console.log(
    'Pressione Ctrl+C para encerrar. Compartilhe o pacote de código, nunca a pasta .ethra-local.',
  );
  const close = async () => {
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} else {
  throw new Error('Comando desconhecido. Use setup, build, start, dev ou user.');
}
