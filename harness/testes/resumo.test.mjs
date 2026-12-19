import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';

const relator = pathToFileURL(path.resolve('harness/hooks/resumo.mjs')).href;
let pasta;

before(() => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-resumo-'));
});

after(() => {
  fs.rmSync(pasta, { recursive: true, force: true });
});

// Grava um arquivo de teste na pasta temporária e roda o relator sobre ele.
function rodar(nome, conteudo) {
  const arquivo = path.join(pasta, nome);
  fs.writeFileSync(arquivo, conteudo);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--test', `--test-reporter=${relator}`, arquivo], {
    cwd: pasta,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: r.status, saida: r.stdout, linhas: r.stdout.split('\n').filter(Boolean) };
}

const cabecalho = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n";

test('tudo passa: uma linha de contagem e saída 0', () => {
  const r = rodar(
    'passa.test.mjs',
    `${cabecalho}test('a', () => {});\ntest('b', () => {});\ntest('c', () => {});\n`,
  );
  assert.equal(r.status, 0);
  assert.equal(r.linhas.length, 1);
  assert.match(r.linhas[0], /^testes: 3 \| passam: 3 \| falham: 0 \| pulados: 0 \|/);
});

test('falha comum mostra nome, arquivo:linha e o erro', () => {
  const r = rodar(
    'falha.test.mjs',
    `${cabecalho}test('caso quebrado', () => {\n  assert.equal(1, 2, 'valor errado XYZ');\n});\n`,
  );
  assert.notEqual(r.status, 0);
  assert.match(r.saida, /falham: 1/);
  assert.match(r.saida, /FALHA caso quebrado \(falha\.test\.mjs:\d+\)/);
  assert.match(r.saida, /valor errado XYZ/);
});

test('falha de subteste aparece uma vez, sem repetir o pai', () => {
  const r = rodar(
    'sub.test.mjs',
    `${cabecalho}test('pai', async (t) => {\n  await t.test('filho', () => {\n    assert.fail('boom');\n  });\n});\n`,
  );
  assert.match(r.saida, /falham: 1/);
  assert.equal(r.linhas.filter((l) => l.startsWith('FALHA')).length, 1);
  assert.match(r.saida, /FALHA filho/);
  assert.doesNotMatch(r.saida, /FALHA pai/);
});

test('erro com linha de 300 mil caracteres sai cortado', () => {
  const r = rodar(
    'longa.test.mjs',
    `${cabecalho}test('longa', () => {\n  throw new Error('x'.repeat(300000));\n});\n`,
  );
  assert.match(r.saida, /FALHA longa/);
  assert.match(r.saida, /\[cortada\]/);
  assert.ok(r.saida.length < 5000, `saída com ${r.saida.length} caracteres`);
  for (const l of r.linhas) assert.ok(l.length < 300, `linha com ${l.length} caracteres`);
});

test('import inexistente mostra o motivo, não só "test failed"', () => {
  const r = rodar('import.test.mjs', "import './nao-existe.mjs';\n");
  assert.notEqual(r.status, 0);
  assert.match(r.saida, /ERR_MODULE_NOT_FOUND/);
});

test('40 falhas cabem em até 70 linhas, com total e aviso do que ficou fora', () => {
  const corpo = Array.from(
    { length: 40 },
    (_, i) => `test('falha ${i}', () => { assert.equal(1, 2, 'erro ${i}'); });`,
  ).join('\n');
  const r = rodar('muitas.test.mjs', `${cabecalho}${corpo}\n`);
  assert.ok(r.linhas.length <= 70, `saída com ${r.linhas.length} linhas`);
  assert.match(r.saida, /falham: 40/);
  // 6 com detalhe + 10 só com nome = 16 listadas; 24 ficam de fora.
  assert.match(r.saida, /\.\.\. e mais 24 falhas/);
});
