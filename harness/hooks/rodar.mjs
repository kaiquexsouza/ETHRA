// rodar: lançador dos scripts Python do harness. Uso: node harness/hooks/rodar.mjs <script.py> [args]
// No Windows `python` pode ser só o atalho da Microsoft Store; aqui vale o primeiro Python que executa de verdade.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Uso: node harness/hooks/rodar.mjs <script.py> [argumentos]');
  process.exit(2);
}

// `py` primeiro no Windows: testar os atalhos falsos antes custa mais de 1 s por chamada.
const CANDIDATOS =
  process.platform === 'win32'
    ? [['py', '-3'], ['python'], ['python3']]
    : [['python3'], ['python']];
const SONDA = 'import sys; print(sys.executable) if sys.version_info >= (3, 8) else sys.exit(3)';

function acharPython() {
  for (const [comando, ...extra] of CANDIDATOS) {
    const r = spawnSync(comando, [...extra, '-I', '-X', 'utf8', '-c', SONDA], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

const python = acharPython();
if (!python) {
  const aviso = `harness/${script}: nenhum Python 3.8+ funciona nesta máquina; o harness está DESLIGADO. Instale o Python e avise o dono.`;
  // Só bloqueia onde a dúvida é perigosa ou a chamada é manual. Em `diario` o código 2 apagaria a mensagem do
  // usuário, e nos hooks de fim de turno prenderia a sessão: ali só avisa.
  if (/^(lembrar|diario|cobrar|testar)\.py$/.test(script)) {
    console.log(JSON.stringify({ systemMessage: aviso }));
    process.exit(0);
  }
  console.error(aviso);
  process.exit(2);
}

const alvo = path.join(path.dirname(fileURLToPath(import.meta.url)), script);
const r = spawnSync(python, [alvo, ...args], { stdio: 'inherit', windowsHide: true });
if (r.error) console.error(`harness/${script}: ${r.error.message}`);
process.exit(r.status ?? 2);
