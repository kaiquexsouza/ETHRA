// Runner da caracterização: empacota o motor, roda com limite de tempo e compara com esperado.txt.
// Uso: node harness/caracterizacao/rodar.mjs [--verificar]   (--verificar: não cria esperado.txt se faltar)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const PASTA = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(PASTA, '..', '..');
const BUILD = join(PASTA, '.build');
const PACOTE = join(BUILD, 'motor.bundle.mjs');
const LOG = join(BUILD, 'compilacao.log');
const ATUAL = join(BUILD, 'atual.txt');
const ESPERADO = join(PASTA, 'esperado.txt');
const LIMITE_MS = 30_000;
const verificar = process.argv.includes('--verificar');

const linhas = (texto) => texto.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');

mkdirSync(BUILD, { recursive: true });

try {
  const resultado = await build({
    entryPoints: [join(PASTA, 'motor.mjs')],
    outfile: PACOTE,
    bundle: true,
    platform: 'node',
    format: 'esm',
    alias: { '@': join(RAIZ, 'src') },
    loader: { '.js': 'jsx' },
    logLevel: 'silent',
  });
  writeFileSync(LOG, resultado.warnings.map((w) => `aviso: ${w.text}`).join('\n') + '\nOK\n');
} catch (erro) {
  const texto = (erro.errors || [{ text: String(erro) }])
    .map((e) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ''}${e.text}`)
    .join('\n');
  writeFileSync(LOG, texto + '\n');
  console.log('NAO COMPILOU');
  console.log(linhas(texto).slice(0, 10).join('\n'));
  process.exit(1);
}

const execucao = spawnSync(process.execPath, [PACOTE], {
  cwd: RAIZ,
  encoding: 'utf8',
  timeout: LIMITE_MS,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, TZ: 'America/Sao_Paulo' },
});
if (execucao.error || execucao.status !== 0) {
  const motivo = execucao.error?.code === 'ETIMEDOUT' ? `TEMPO ESGOTADO (${LIMITE_MS} ms)` : `FALHOU (código ${execucao.status})`;
  console.log(`MOTOR ${motivo}`);
  console.log(linhas(execucao.stderr || '').slice(0, 10).join('\n'));
  process.exit(1);
}

const atual = linhas(execucao.stdout);
writeFileSync(ATUAL, atual.join('\n') + '\n');

if (!existsSync(ESPERADO)) {
  if (verificar) {
    console.log('SEM ESPERADO: rode `npm run caracterizar` para criar harness/caracterizacao/esperado.txt');
    process.exit(1);
  }
  writeFileSync(ESPERADO, atual.join('\n') + '\n');
  console.log(`ESPERADO CRIADO (${atual.length} casos): revise harness/caracterizacao/esperado.txt antes de commitar`);
  process.exit(0);
}

const esperado = linhas(readFileSync(ESPERADO, 'utf8'));
const diferencas = [];
for (let i = 0; i < Math.max(esperado.length, atual.length); i += 1) {
  if (esperado[i] === atual[i]) continue;
  if (esperado[i] !== undefined) diferencas.push(`- ${esperado[i]}`);
  if (atual[i] !== undefined) diferencas.push(`+ ${atual[i]}`);
}
if (diferencas.length) {
  console.log(`DIFERENÇA em relação a esperado.txt (saída atual em ${ATUAL}):`);
  console.log(diferencas.slice(0, 40).join('\n'));
  console.log('Mudança pedida: apague esperado.txt, rode de novo e revise o diff. Regressão: conserte o código. Nunca edite esperado.txt.');
  process.exit(1);
}
console.log(`OK: ${atual.length} casos sem diferença`);
