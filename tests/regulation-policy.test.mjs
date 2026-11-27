import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['base44/functions/regulationGateway/policy.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const mod = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);
const { regulationTransitionAllowed, regulationNextAction } = mod;

test('regulation permits only expected forward transitions from requested', () => {
  assert.equal(regulationTransitionAllowed('requested', 'triage'), true);
  assert.equal(regulationTransitionAllowed('requested', 'waiting'), true);
  assert.equal(regulationTransitionAllowed('requested', 'scheduled'), false);
  assert.equal(regulationTransitionAllowed('requested', 'attended'), false);
});

test('returned request can reenter analysis but not jump to attended', () => {
  assert.equal(regulationTransitionAllowed('returned', 'triage'), true);
  assert.equal(regulationTransitionAllowed('returned', 'waiting'), true);
  assert.equal(regulationTransitionAllowed('returned', 'attended'), false);
});

test('terminal regulation statuses cannot reopen silently', () => {
  assert.equal(regulationTransitionAllowed('attended', 'waiting'), false);
  assert.equal(regulationTransitionAllowed('cancelled', 'requested'), false);
});

test('same status is allowed only for metadata preparation updates', () => {
  assert.equal(regulationTransitionAllowed('waiting', 'waiting'), true);
  assert.equal(regulationTransitionAllowed('scheduled', 'scheduled'), true);
});

test('every known operational state has an explicit next-action explanation', () => {
  for (const status of [
    'requested',
    'triage',
    'waiting',
    'authorized',
    'scheduled',
    'attended',
    'returned',
    'cancelled',
  ]) {
    assert.ok(regulationNextAction(status).length > 5);
  }
});
