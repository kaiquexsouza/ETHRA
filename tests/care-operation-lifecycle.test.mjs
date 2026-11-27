import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
// Exercise the real async hook against controlled service promises and lifecycle cleanup.
// This is a hook boundary harness, not a React/browser concurrency benchmark.
const source = readFileSync('src/modules/clinical/hooks/useCareOperations.js', 'utf8')
  .replace(/import[\s\S]*?from\s+['"][^'"]+['"];\s*/g, '')
  .replace('export default function', 'function');
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
function mount({ units, workspace } = {}) {
  const changes = [],
    effects = [],
    calls = [];
  const workspaceStarted = deferred();
  const sandbox = {
    useRef: (value) => ({ current: value }),
    useState: (value) => [value, (next) => changes.push(next)],
    useEffect: (effect) => effects.push(effect),
    useAuth: () => ({ user: { id: 'TEST-USER' } }),
    useActiveUnit: () => ({
      unitId: 'TEST-UNIT',
      scopeKey: 'TEST-SCOPE',
      hasScope: false,
      loading: false,
    }),
    loadCareUnits: () => {
      calls.push('units');
      return units?.promise || Promise.resolve([{ id: 'TEST-UNIT' }]);
    },
    loadCareWorkspace: () => {
      calls.push('workspace');
      workspaceStarted.resolve();
      return workspace?.promise || Promise.resolve({ unit: { id: 'TEST-UNIT' }, complete: true });
    },
  };
  vm.runInNewContext(source + '\nthis.useCareOperations=useCareOperations;', sandbox);
  const hook = sandbox.useCareOperations('scheduling'),
    cleanups = effects.map((effect) => effect());
  changes.length = 0;
  return {
    hook,
    workspaceStarted: workspaceStarted.promise,
    calls,
    changes,
    unmount() {
      for (const cleanup of cleanups) cleanup?.();
      changes.length = 0;
    },
  };
}
test('late command completion cannot start a workspace reload after unmount', async () => {
  const h = mount();
  h.unmount();
  await h.hook.load();
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.changes, []);
});
test('late unit listing cannot fetch workspace or update the old context', async () => {
  const units = deferred(),
    h = mount({ units }),
    pending = h.hook.load();
  h.unmount();
  units.resolve([{ id: 'TEST-UNIT' }]);
  await pending;
  assert.deepEqual(h.calls, ['units']);
  assert.deepEqual(h.changes, []);
});
for (const outcome of ['resolve', 'reject'])
  test(`late workspace ${outcome} cannot restore old data or errors`, async () => {
    const workspace = deferred(),
      h = mount({ workspace }),
      pending = h.hook.load();
    await h.workspaceStarted;
    assert.deepEqual(h.calls, ['units', 'workspace']);
    h.unmount();
    workspace[outcome](outcome === 'resolve' ? { private: 'OLD CONTEXT' } : new Error('OLD ERROR'));
    await pending;
    assert.deepEqual(h.changes, []);
  });
test('mounted context still receives an authorized workspace', async () => {
  const h = mount();
  await h.hook.load();
  assert.deepEqual(h.calls, ['units', 'workspace']);
  assert.ok(h.changes.some((value) => value?.complete === true));
  assert.equal(h.changes.at(-1), false);
});
