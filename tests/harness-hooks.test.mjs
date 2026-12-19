import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Cada hook é chamado como o .claude/settings.json chama, com evento fabricado e num repositório temporário:
// o diário e os relatórios de verdade não são tocados.
const LANCADOR = path.resolve('harness/hooks/rodar.mjs');
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-harness-'));
const git = (...args) => {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const gravar = (relativo, texto) => {
  const alvo = path.join(repo, relativo);
  fs.mkdirSync(path.dirname(alvo), { recursive: true });
  fs.writeFileSync(alvo, texto);
  return alvo;
};
git('init', '-q', '-b', 'trabalho');
git('config', 'user.email', 'teste@example.com');
git('config', 'user.name', 'Teste');
git('config', 'core.autocrlf', 'false');
gravar('leia.md', 'base\n');
gravar('harness/aprendizado/INDICE.md', '# Lições\n- lição de exemplo\n');
git('add', '.');
git('commit', '-q', '-m', 'base');
test.after(() => fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));

function rodar(script, evento, { args = [], env = {}, raiz = repo } = {}) {
  return new Promise((resolve, reject) => {
    const filho = spawn(process.execPath, [LANCADOR, script, ...args], {
      cwd: raiz,
      env: { ...process.env, CLAUDE_PROJECT_DIR: raiz, ...env },
    });
    let saida = '';
    let erro = '';
    filho.stdout.on('data', (d) => (saida += d));
    filho.stderr.on('data', (d) => (erro += d));
    filho.on('error', reject);
    filho.on('close', (codigo) => resolve({ codigo, saida, erro }));
    filho.stdin.on('error', () => {});
    filho.stdin.end(JSON.stringify(evento ?? {}));
  });
}

const semPython = (await rodar('lembrar.py')).saida.includes('DESLIGADO');
const opcoes = { skip: semPython && 'sem Python nesta máquina' };
const comando = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const arquivo = (file_path) => ({ tool_name: 'Write', tool_input: { file_path } });

test('lembrar mostra o índice e confirma que o guardião está vivo', opcoes, async () => {
  const r = await rodar('lembrar.py');
  assert.equal(r.codigo, 0);
  assert.match(r.saida, /lição de exemplo/);
  assert.doesNotMatch(r.saida, /ATENÇÃO/);
});

test('guarda barra o proibido e deixa passar o comum', opcoes, async () => {
  const barrados = [
    comando('git push origin x'),
    comando('git commit --no-verify -m x'),
    arquivo('migration/postgres/0001_ethra_schema.sql'),
    arquivo('harness/caracterizacao/esperado.txt'),
  ];
  const livres = [comando('git status'), comando('npm test'), arquivo('src/lib/utils.js')];
  const rs = await Promise.all([...barrados, ...livres].map((e) => rodar('guarda.py', e)));
  rs.forEach((r, i) => assert.equal(r.codigo, i < barrados.length ? 2 : 0, `caso ${i}: ${r.erro}`));
});

test('verificar barra BOM e segredo em arquivo novo', opcoes, async () => {
  const casos = [
    [gravar('bom.md', '\ufeffoi\n'), /BOM/],
    [gravar('chave.md', `x = "${'AKIA' + 'ABCDEFGHIJKLMNOP'}"\n`), /item 3/],
  ];
  for (const [alvo, motivo] of casos) {
    const r = await rodar('verificar.py', arquivo(alvo));
    assert.equal(r.codigo, 2);
    assert.match(r.erro, motivo);
    fs.rmSync(alvo);
  }
  assert.equal((await rodar('verificar.py', arquivo(path.join(repo, 'leia.md')))).codigo, 0);
});

test('diario registra correção e cobrar impede encerrar até ela ser lida', opcoes, async () => {
  assert.equal((await rodar('cobrar.py')).codigo, 0);
  await rodar('diario.py', { prompt: 'qual é o próximo bloco?' });
  assert.equal((await rodar('cobrar.py')).codigo, 0);
  await rodar('diario.py', { prompt: 'isso está errado' });
  const r = await rodar('cobrar.py');
  assert.equal(r.codigo, 2);
  assert.match(r.erro, /aprendiz/);
  assert.equal((await rodar('cobrar.py', { stop_hook_active: true })).codigo, 0);
  fs.rmSync(path.join(repo, 'harness/aprendizado/diario'), { recursive: true });
});

test('sem Python, o guardião bloqueia e os demais só avisam', async () => {
  // Nenhum executável no PATH: nem `py`, nem `python`.
  const env = { PATH: repo, Path: repo };
  const guarda = await rodar('guarda.py', comando('git status'), { env });
  assert.equal(guarda.codigo, 2);
  assert.match(guarda.erro, /DESLIGADO/);
  const diario = await rodar('diario.py', { prompt: 'errado' }, { env });
  assert.equal(diario.codigo, 0);
  assert.match(diario.saida, /systemMessage/);
});
