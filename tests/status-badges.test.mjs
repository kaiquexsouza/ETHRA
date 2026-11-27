import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

// The existing shared cn module also reads window.self/top at import time.
// Supply only that browser surface; no SDK, session, storage or network is used.
globalThis.window ??= { self: null, top: null };

async function load(file) {
  const result = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    logLevel: 'silent',
    plugins: [
      {
        name: 'local-alias',
        setup(builder) {
          builder.onResolve({ filter: /^@\// }, (args) => {
            const base = path.resolve('src', args.path.slice(2));
            return {
              path: [base, base + '.js', base + '.jsx'].find(
                (f) => fs.existsSync(f) && fs.statSync(f).isFile(),
              ),
            };
          });
        },
      },
    ],
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}
const { default: StatusBadge } = await load('src/components/common/StatusBadge.jsx');
const { DEFAULT_PROFILE_TEMPLATES, ALL_PERMISSION_CODES } = await load(
  'src/modules/administration/config/permissionCatalog.js',
);
const { permissionLanding } = await load('src/config/permissionLanding.js');
for (const label of [
  'Em andamento',
  'Concluído',
  'Aguardando liberação',
  'Pré-conferido internamente',
]) {
  test(`status preserves full text without wrapping: ${label}`, () => {
    const html = renderToStaticMarkup(React.createElement(StatusBadge, null, label));
    assert.ok(html.includes(label));
    for (const token of ['inline-flex', 'whitespace-nowrap', 'shrink-0', 'max-w-none', 'w-max'])
      assert.ok(html.includes(token));
    assert.equal(html.includes('truncate'), false);
    assert.equal(html.includes('<br'), false);
    assert.match(html, /data-status-badge="true"/);
  });
}
test('callers cannot accidentally reintroduce wrapping or split inline boxes', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      StatusBadge,
      { className: 'inline whitespace-normal max-w-[40px] bg-emerald-50' },
      'Em andamento',
    ),
  );
  assert.ok(html.includes('whitespace-nowrap'));
  assert.equal(html.includes('whitespace-normal'), false);
  assert.equal(html.includes('max-w-[40px]'), false);
  assert.ok(html.includes('bg-emerald-50'));
});
test('restricted template grants only contracts and contractual payments operations', () => {
  const permissions = DEFAULT_PROFILE_TEMPLATES['Contratos e Financeiro — restrito'];
  assert.deepEqual(permissions, [
    'screen.contracts',
    'screen.finance',
    'contract.manage',
    'finance.manage',
    'document.upload',
  ]);
  assert.ok(permissions.every((p) => ALL_PERMISSION_CODES.includes(p)));
  assert.equal(permissions.includes('*'), false);
});
test('contract-only user is not redirected into a forbidden dashboard loop', () => {
  const permissions = DEFAULT_PROFILE_TEMPLATES['Contratos e Financeiro — restrito'];
  assert.equal(
    permissionLanding((p) => permissions.includes(p)),
    '/contratos/vigentes',
  );
});
test('no permissions does not invent a destination', () => {
  assert.equal(
    permissionLanding(() => false),
    '',
  );
});
test('existing dashboard permission still selects dashboard', () => {
  assert.equal(
    permissionLanding((p) => p === 'screen.dashboard'),
    '/dashboard',
  );
});
