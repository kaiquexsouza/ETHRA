import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('caracterização: comportamento atual igual a harness/caracterizacao/esperado.txt', () => {
  const run = spawnSync(process.execPath, ['harness/caracterizacao/rodar.mjs', '--verificar'], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
