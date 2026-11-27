import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assertDataPort,
  assertRepository,
  ETHRA_DATA_METHODS,
} from '../src/platform/data/contracts/dataPortContract.js';

const repository = () => ({
  list() {},
  filter() {},
  get() {},
  create() {},
  update() {},
  bulkCreate() {},
  delete() {},
});

test('ETHRA Data Port defines the minimum repository contract owned by the product', () => {
  assert.deepEqual(ETHRA_DATA_METHODS, [
    'list',
    'filter',
    'get',
    'create',
    'update',
    'bulkCreate',
    'delete',
  ]);
  assert.equal(assertRepository(repository(), 'TestEntity').create instanceof Function, true);
  assert.equal(
    assertDataPort({ repository: () => repository() }).repository instanceof Function,
    true,
  );
});

test('incomplete repositories fail fast before business services use them', () => {
  const broken = repository();
  delete broken.update;
  assert.throws(
    () => assertRepository(broken, 'BrokenEntity'),
    /sem operações obrigatórias: update/i,
  );
});

test('business modules no longer access runtime.entities directly', () => {
  const files = fs
    .readdirSync('src/modules', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const stack = ['src/modules/' + entry.name];
      const output = [];
      while (stack.length) {
        const dir = stack.pop();
        for (const child of fs.readdirSync(dir, { withFileTypes: true })) {
          const next = dir + '/' + child.name;
          if (child.isDirectory()) stack.push(next);
          else if (/\.(?:js|jsx|ts|tsx)$/.test(child.name)) output.push(next);
        }
      }
      return output;
    });

  const offenders = files.filter((file) =>
    fs.readFileSync(file, 'utf8').includes('ethraRuntime.entities'),
  );
  assert.deepEqual(offenders, []);
});
