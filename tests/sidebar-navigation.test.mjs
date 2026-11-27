import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION } from '../src/config/navigationConfig.js';
import { visibleNavigation } from '../src/lib/workspaceUX.js';
import {
  activeNavigationPath,
  filterNavigation,
  initialCollapsedSections,
} from '../src/lib/sidebarNavigation.js';

const navigationFor = (codes = [], admin = false) =>
  visibleNavigation(APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION, admin, (code) =>
    codes.includes(code),
  );
const admin = navigationFor([], true);

test('menu opens only the current area initially, including nested contract routes', () => {
  for (const pathname of ['/compras', '/contratos/processos/test', '/contratos/financeiro']) {
    const state = initialCollapsedSections(admin, pathname);
    assert.deepEqual(
      Object.entries(state)
        .filter(([, collapsed]) => !collapsed)
        .map(([label]) => label),
      ['Operação'],
    );
  }
  assert.equal(initialCollapsedSections(admin, '/prontuario').Operação, true);
  assert.equal(initialCollapsedSections(admin, '/prontuario')['Assistência · Preparação'], false);
});
test('nested billing pages have exactly the most specific navigation destination', () => {
  assert.equal(
    activeNavigationPath(admin, '/faturamento/profissionais'),
    '/faturamento/profissionais',
  );
  assert.equal(
    activeNavigationPath(admin, '/faturamento/catalogo/registro'),
    '/faturamento/catalogo',
  );
  assert.equal(activeNavigationPath(admin, '/faturamento'), '/faturamento');
  assert.equal(activeNavigationPath(admin, '/faturamento-externo'), '');
});
test('menu search understands accents, activity keywords and multiple words', () => {
  assert.deepEqual(
    filterNavigation(admin, '  COTAÇÃO  ').flatMap((s) => s.items.map((i) => i.path)),
    ['/compras'],
  );
  assert.deepEqual(
    filterNavigation(admin, 'assistência pep').flatMap((s) => s.items.map((i) => i.path)),
    ['/prontuario'],
  );
  assert.deepEqual(
    filterNavigation(admin, 'governança fiscal').flatMap((s) => s.items.map((i) => i.path)),
    ['/regularidade'],
  );
  assert.equal(filterNavigation(admin, '   '), admin);
});
test('search and expansion never add unauthorized admin or clinical destinations', () => {
  const purchasing = navigationFor(['screen.dashboard', 'screen.purchases']);
  assert.deepEqual(filterNavigation(purchasing, 'prontuário'), []);
  assert.deepEqual(filterNavigation(purchasing, 'administração'), []);
  assert.equal(activeNavigationPath(purchasing, '/admin/usuarios'), '');
  assert.equal('Sistema' in initialCollapsedSections(purchasing, '/admin/usuarios'), false);
  assert.deepEqual(
    filterNavigation(purchasing, 'cotação').flatMap((s) => s.items.map((i) => i.path)),
    ['/compras'],
  );
});
test('request-only stock destination retains its restricted query and route selection', () => {
  const requesting = navigationFor(['screen.inventory', 'inventory.request']);
  const results = filterNavigation(requesting, 'requisição').flatMap((s) => s.items);
  assert.equal(results.length, 1);
  assert.equal(results[0].path, '/almoxarifado?tab=requests');
  assert.equal(results[0].label, 'Minhas requisições');
  assert.equal(activeNavigationPath(requesting, '/almoxarifado'), results[0].path);
});
test('unknown searches leave authorized navigation unchanged for the next query', () => {
  const before = JSON.stringify(admin);
  assert.deepEqual(filterNavigation(admin, 'tela-inexistente-000'), []);
  assert.equal(JSON.stringify(admin), before);
  assert.equal(filterNavigation(admin, '').length, admin.length);
});
