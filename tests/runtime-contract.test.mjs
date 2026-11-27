import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertEthraRuntime,
  ETHRA_RUNTIME_REQUIRED_CAPABILITIES,
} from '../src/platform/contracts/runtimeContract.js';

const validRuntime = () => ({
  auth: {},
  app: {},
  entities: {},
  functions: { invoke() {} },
  integrations: {},
});

test('ETHRA runtime contract exposes the provider-neutral capabilities required by the app', () => {
  assert.deepEqual(ETHRA_RUNTIME_REQUIRED_CAPABILITIES, [
    'auth',
    'app',
    'entities',
    'functions',
    'integrations',
  ]);
  assert.equal(
    assertEthraRuntime(validRuntime(), 'test').functions.invoke instanceof Function,
    true,
  );
});

test('ETHRA runtime contract fails fast when an adapter is incomplete', () => {
  const runtime = validRuntime();
  delete runtime.entities;
  assert.throws(
    () => assertEthraRuntime(runtime, 'broken'),
    /sem capacidades obrigatórias: entities/i,
  );
});

test('ETHRA runtime contract requires a callable gateway boundary', () => {
  const runtime = validRuntime();
  runtime.functions = {};
  assert.throws(() => assertEthraRuntime(runtime, 'broken'), /sem functions\.invoke/i);
});
