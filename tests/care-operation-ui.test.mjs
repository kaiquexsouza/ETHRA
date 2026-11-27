import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const stubs = {
  hook: 'export default function useCareOperations(){return {...globalThis.__careUi.state,setError(){},load(){}}}',
  auth: 'export const useAuth=()=>({hasPermission:code=>globalThis.__careUi.manage || code.startsWith("screen."),isExperienceSimulation:globalThis.__careUi.simulation});',
  active: 'export const useActiveUnit=()=>globalThis.__careUi.active;',
  summary: 'export default function Summary(){return null}',
  drawer: 'export default function Drawer({open,children}){return open?children:null}',
  router:
    'import React from "react";export const Link=({to,children,...props})=>React.createElement("a",{href:to,...props},children);',
  service:
    'export const careOperation=()=>{throw new Error("UI test cannot call backend")}; export const searchCarePatients=careOperation;',
};
const result = await build({
  entryPoints: ['src/modules/clinical/components/CareOperationsPage.jsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  logLevel: 'silent',
  plugins: [
    {
      name: 'isolated-operational-ui',
      setup(b) {
        b.onLoad({ filter: /src[\\/]lib[\\/]utils\.js$/ }, (args) => ({
          contents: fs
            .readFileSync(args.path, 'utf8')
            .replace('window.self !== window.top', 'false'),
          loader: 'js',
        }));
        b.onResolve({ filter: /useCareOperations/ }, () => ({ path: 'hook', namespace: 'stub' }));
        b.onResolve({ filter: /AuthContext/ }, () => ({ path: 'auth', namespace: 'stub' }));
        b.onResolve({ filter: /ActiveUnitContext/ }, () => ({ path: 'active', namespace: 'stub' }));
        b.onResolve({ filter: /ActiveUnitSummary/ }, () => ({
          path: 'summary',
          namespace: 'stub',
        }));
        b.onResolve({ filter: /TaskDrawer/ }, () => ({ path: 'drawer', namespace: 'stub' }));
        b.onResolve({ filter: /careOperationsService/ }, () => ({
          path: 'service',
          namespace: 'stub',
        }));
        b.onResolve({ filter: /^react-router-dom$/ }, () => ({
          path: 'router',
          namespace: 'stub',
        }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
          contents: stubs[args.path],
          loader: 'js',
        }));
        b.onResolve({ filter: /^react(?:\/.*)?$/ }, (args) => ({
          path: pathToFileURL(require.resolve(args.path)).href,
          external: true,
        }));
        b.onResolve({ filter: /^@\// }, (args) => {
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
const { default: Page } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')
);
const workspace = {
  area: 'scheduling',
  unit: { id: 'TEST-UNIT', code: 'TEST' },
  complete: true,
  appointments: [],
  resources: [],
  slots: [],
};
function render(patch = {}, flags = {}) {
  globalThis.__careUi = {
    manage: true,
    simulation: false,
    active: { scopeKey: 'TEST-SCOPE', hasScope: true, unitId: 'TEST-UNIT' },
    state: {
      unitId: 'TEST-UNIT',
      units: [workspace.unit],
      workspace,
      loading: false,
      error: '',
      ...patch,
    },
    ...flags,
  };
  return renderToStaticMarkup(React.createElement(Page, { area: 'scheduling' }));
}
function newButton(html) {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].find((m) =>
    m[2].includes('Novo agendamento'),
  );
}
for (const [label, patch, flags] of [
  ['unavailable workspace', { workspace: null }],
  ['no selected unit', { unitId: '' }],
  ['another unit', { workspace: { ...workspace, unit: { id: 'OTHER-UNIT' } } }],
  ['another area', { workspace: { ...workspace, area: 'beds' } }],
  ['partial workspace', { workspace: { ...workspace, complete: false } }],
  ['missing completion evidence', { workspace: { ...workspace, complete: undefined } }],
  ['refresh pending', { loading: true }],
  ['permission denied without workspace', { workspace: null, error: 'TEST ACCESS DENIED' }],
  ['simulated persona', {}, { simulation: true }],
  [
    'revoked active scope',
    {},
    { active: { scopeKey: 'TEST-SCOPE', unitId: 'TEST-UNIT', hasScope: false } },
  ],
])
  test(`new operation disabled for ${label}`, () => {
    const html = render(patch, flags),
      button = newButton(html);
    assert.ok(button, 'action remains discoverable');
    assert.match(button[1], /(?:^|\s)disabled(?:=|\s|$)/);
  });
test('authorized complete workspace enables creation', () => {
  const button = newButton(render());
  assert.ok(button);
  assert.doesNotMatch(button[1], /(?:^|\s)disabled(?:=|\s|$)/);
});
test('read-only role has no creation control', () => {
  assert.equal(newButton(render({}, { manage: false })), undefined);
});
test('unavailable context is not presented as a valid empty clinical worklist', () => {
  const html = render({ workspace: null, error: '' });
  assert.doesNotMatch(html, /Nenhum registro neste recorte/);
  assert.match(html, /indispon[ií]ve/i);
});
test('local preparation is distinct from external homologation', () => {
  const html = render();
  assert.match(html, /Preparação local/);
  assert.doesNotMatch(html, /Operação hospitalar • Homologação|Fluxo interno em homologação/);
  assert.match(html, /valida|homologa/i);
});
test('mismatched workspace cannot render patient identity before an effect clears it', () => {
  const html = render({
    workspace: {
      ...workspace,
      unit: { id: 'OTHER-UNIT' },
      appointments: [
        {
          id: 'A',
          patient_id: 'P',
          patient: { full_name: 'PRIVATE PATIENT' },
          scheduled_start: '2026-09-24T10:00:00Z',
          status: 'scheduled',
        },
      ],
    },
  });
  assert.doesNotMatch(html, /PRIVATE PATIENT/);
});
for (const [label, update] of [
  ['persona or permission scope', (a) => ({ ...a, scopeKey: 'OTHER-PERSONA' })],
  ['unit', (a) => ({ ...a, unitId: 'OTHER-UNIT' })],
])
  test(`context boundary replaces draft subtree on ${label} change`, () => {
    render();
    const previous = Page({ area: 'scheduling' });
    globalThis.__careUi.active = update(globalThis.__careUi.active);
    const current = Page({ area: 'scheduling' });
    assert.notEqual(current.key, previous.key);
    assert.equal(current.type, previous.type);
  });
test('area change replaces draft subtree, same context preserves it', () => {
  render();
  assert.equal(Page({ area: 'scheduling' }).key, Page({ area: 'scheduling' }).key);
  assert.notEqual(Page({ area: 'scheduling' }).key, Page({ area: 'beds' }).key);
});
