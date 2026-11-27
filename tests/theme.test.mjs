import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ETHRA_THEME_STORAGE_KEY,
  normalizeTheme,
  resolveTheme,
  nextTheme,
} from '../src/lib/theme.js';

test('theme storage key is stable and product-scoped', () => {
  assert.equal(ETHRA_THEME_STORAGE_KEY, 'ethra_theme');
});

test('unknown appearance values fail safely to system', () => {
  assert.equal(normalizeTheme('neon'), 'system');
  assert.equal(normalizeTheme(undefined), 'system');
});

test('system appearance follows OS preference while explicit modes do not', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
});

test('appearance control cycles Light Dark System without reload semantics', () => {
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(nextTheme('dark'), 'system');
  assert.equal(nextTheme('system'), 'light');
});
