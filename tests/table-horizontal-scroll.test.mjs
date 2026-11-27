import test from 'node:test';
import assert from 'node:assert/strict';
import { isScrollableTableContainer, visibleTableScore } from '../src/lib/tableHorizontalScroll.js';

test('floating table scrollbar only activates for horizontally overflowing table containers', () => {
  assert.equal(
    isScrollableTableContainer({
      scrollWidth: 1400,
      clientWidth: 900,
      querySelector: (selector) => (selector === 'table' ? {} : null),
    }),
    true,
  );
  assert.equal(
    isScrollableTableContainer({
      scrollWidth: 900,
      clientWidth: 900,
      querySelector: () => ({}),
    }),
    false,
  );
  assert.equal(
    isScrollableTableContainer({
      scrollWidth: 1400,
      clientWidth: 900,
      querySelector: () => null,
    }),
    false,
  );
});

test('visible table score ignores tables outside the viewport', () => {
  assert.equal(visibleTableScore({ top: 900, bottom: 1200, width: 900, height: 300 }, 800), 0);
  assert.equal(
    visibleTableScore({ top: 100, bottom: 500, width: 900, height: 400 }, 800) > 0,
    true,
  );
});

test('visible table score prefers the table occupying more of the current viewport', () => {
  const large = visibleTableScore({ top: 80, bottom: 700, width: 1000, height: 620 }, 800);
  const small = visibleTableScore({ top: 500, bottom: 650, width: 1000, height: 150 }, 800);
  assert.ok(large > small);
});
