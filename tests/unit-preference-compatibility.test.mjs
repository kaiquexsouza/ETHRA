import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readUnitPreference,
  resolveUnitSelection,
} from '../src/platform/policies/activeUnitPolicy.js';

test('legacy concrete unit takes precedence over a stale consolidated mode', () => {
  const data = new Map([
    ['ethra_unit_owner', 'me'],
    ['ethra_unit', 'new-unit'],
    ['ethra_unit_mode', 'all'],
  ]);
  const storage = { getItem: (key) => data.get(key) || null };
  assert.equal(readUnitPreference(storage, 'me'), 'new-unit');
  assert.equal(readUnitPreference(storage, 'another-user'), '');
  assert.equal(resolveUnitSelection([], readUnitPreference(storage, 'me')).hasScope, false);
});
