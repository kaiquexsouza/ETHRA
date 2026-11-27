import test from 'node:test';
import assert from 'node:assert/strict';
import { storage, seed, invoke } from './hospital-operations-fixture.mjs';
for (const area of ['scheduling', 'attendance', 'guides', 'beds', 'surgery'])
  test(`${area} workspace does not claim external homologation`, async () => {
    const s = storage(seed()),
      r = await invoke(s, 'care', { area, action: 'workspace' });
    assert.equal(r.status, 200);
    assert.equal(r.data.homologation, false);
    assert.equal(r.data.readiness, 'local_preparation');
  });
