import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import {
  PURCHASE_PROCESS_FLOW,
  CONTRACT_PROCESS_FLOW,
  PROCESS_STAGE_LABELS,
} from '../src/modules/processes/config/processConfig.js';

const require = createRequire(import.meta.url);
globalThis.window ??= { self: null, top: null };
const result = await build({
  entryPoints: ['src/components/ethra/EthraProcessStepper.jsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  logLevel: 'silent',
  plugins: [
    {
      name: 'local-source',
      setup(builder) {
        builder.onResolve({ filter: /^react(?:\/.*)?$/ }, (args) => ({
          path: pathToFileURL(require.resolve(args.path)).href,
          external: true,
        }));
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
const { default: Stepper } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
);
const render = (stages, currentStage) =>
  renderToStaticMarkup(
    React.createElement(Stepper, { stages, currentStage, labels: PROCESS_STAGE_LABELS }),
  );

for (const [name, stages, current] of [
  ['purchase', PURCHASE_PROCESS_FLOW, 'supplier_documents'],
  ['contract', CONTRACT_PROCESS_FLOW, 'legal_review'],
]) {
  test(`${name} exposes the complete ordered flow and exactly one current step without action buttons`, () => {
    const html = render(stages, current);
    assert.equal((html.match(/<li /g) || []).length, stages.length);
    assert.equal((html.match(/aria-current="step"/g) || []).length, 1);
    assert.ok(html.includes(`Etapa ${stages.indexOf(current) + 1} de ${stages.length}`));
    for (const stage of stages) assert.ok(html.includes(PROCESS_STAGE_LABELS[stage]));
    assert.match(html, /role="region" aria-label="Consultar etapas do processo"[^>]+tabindex="0"/);
    assert.equal(html.includes('<button'), false);
    assert.equal(html.includes('<a '), false);
  });
}
test('an unknown stage does not invent a current step or a completion count', () => {
  const html = render(PURCHASE_PROCESS_FLOW, 'unknown');
  assert.equal(html.includes('aria-current="step"'), false);
  assert.ok(html.includes('Etapa atual não identificada'));
  assert.equal(html.includes('Etapa 1 de'), false);
  assert.equal(render([], ''), '');
});
