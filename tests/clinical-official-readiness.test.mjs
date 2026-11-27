import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import {
  OFFICIAL_CLINICAL_GATES,
  PAPERLESS_MODE,
  clinicalOfficialReadiness,
} from '../src/modules/clinical/config/officialClinicalReadiness.js';

const require = createRequire(import.meta.url);
const result = await build({
  entryPoints: ['src/modules/clinical/components/OfficialClinicalReadiness.jsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  logLevel: 'silent',
  plugins: [
    {
      name: 'shared-react',
      setup(builder) {
        builder.onResolve({ filter: /^react(?:\/.*)?$/ }, (args) => ({
          path: pathToFileURL(require.resolve(args.path)).href,
          external: true,
        }));
      },
    },
  ],
});
const { default: Panel } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
);
const render = (compact = false) => renderToStaticMarkup(React.createElement(Panel, { compact }));

test('existing local components do not assert software completeness or external authorization', () => {
  const state = clinicalOfficialReadiness();
  assert.equal(state.softwareReady, false);
  assert.equal(state.completedBlocking, 0);
  assert.equal(state.readyToStartHomologation, false);
  assert.equal(state.homologated, false);
  assert.equal(state.productionAuthorized, false);
  assert.equal(state.paperlessEligible, false);
  assert.equal(PAPERLESS_MODE.enabled, false);
  assert.equal(state.review.stage, 'local_preparation');
});

test('internal gaps are not hidden among external dependencies, and cryptography includes internal work', () => {
  const state = clinicalOfficialReadiness();
  assert.ok(state.internalBlockers.some((gate) => gate.id === 'fhir-ready'));
  assert.ok(state.internalBlockers.some((gate) => gate.id === 'qualified-signature-provider'));
  assert.ok(state.externalBlockers.some((gate) => gate.id === 'rnds-credentialing'));
  assert.equal(
    state.internalBlockers.length + state.externalBlockers.length + state.completedBlocking,
    state.totalBlocking,
  );
  assert.equal(
    new Set([...state.internalBlockers, ...state.externalBlockers].map((gate) => gate.id)).size,
    state.totalBlocking,
  );
  assert.ok(state.optionalReviews.some((gate) => gate.id === 'sbis-audit'));
});

test('readiness cannot be enabled by mutating returned catalog entries or evidence arrays', () => {
  const state = clinicalOfficialReadiness();
  assert.throws(() => {
    state.internalBlockers[0].verification = 'verified';
  }, TypeError);
  assert.throws(() => {
    state.internalBlockers[0].testRefs.push('invented');
  }, TypeError);
  assert.throws(() => {
    PAPERLESS_MODE.enabled = true;
  }, TypeError);
  state.internalBlockers.length = 0;
  assert.equal(clinicalOfficialReadiness().softwareReady, false);
});

test('every pending requirement has a next step and local evidence references resolve to files', () => {
  assert.equal(
    new Set(OFFICIAL_CLINICAL_GATES.map((gate) => gate.id)).size,
    OFFICIAL_CLINICAL_GATES.length,
  );
  for (const gate of OFFICIAL_CLINICAL_GATES) {
    assert.ok(gate.evidence.length > 20, gate.id);
    assert.ok(gate.nextStep.length > 20, gate.id);
    if (gate.area === 'internal') assert.ok(gate.evidenceRefs.length > 0, gate.id);
    if (gate.status === 'local_partial') assert.ok(gate.testRefs.length > 0, gate.id);
    for (const ref of [...gate.evidenceRefs, ...gate.testRefs]) assert.ok(fs.existsSync(ref), ref);
  }
});

test('full panel exposes internal and external gaps without an activation action', () => {
  const html = render();
  assert.match(html, /Preparação local/);
  assert.match(html, /Validações internas pendentes/);
  assert.match(html, /Dependências externas obrigatórias/);
  assert.match(html, /PAPERLESS BLOQUEADO/);
  assert.match(html, /não está homologado/);
  assert.match(html, /perfis oficiais e transmissão ainda não homologados/);
  assert.match(html, /não equivale a assinatura digital qualificada/);
  assert.equal((html.match(/<summary /g) || []).length, 3);
  assert.equal((html.match(/<li /g) || []).length, OFFICIAL_CLINICAL_GATES.length);
  assert.equal(html.includes('<button'), false);
  assert.equal(html.includes('<input'), false);
  assert.equal(html.includes('Liberado'), false);
});

test('compact panel still communicates the actual limitations and does not claim homologation', () => {
  const html = render(true);
  assert.match(html, /PAPERLESS BLOQUEADO/);
  assert.match(html, /validações internas/);
  assert.match(html, /não está homologado/);
  assert.equal(html.includes('<summary'), false);
});
