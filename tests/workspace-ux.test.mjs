import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSearch,
  matchesSearch,
  paginateRows,
  routeBelongsTo,
  visibleNavigation,
} from '../src/lib/workspaceUX.js';
import { isSafeInternalPath } from '../src/lib/internalNavigation.js';

for (const [input, expected] of [
  [' Clínica MÉDICA ', 'clinica medica'],
  ['Convênio', 'convenio'],
  ['Regulação', 'regulacao'],
  [undefined, ''],
])
  test(`busca acessível normaliza ${JSON.stringify(input)}`, () =>
    assert.equal(normalizeSearch(input), expected));
for (const [label, query, expected] of [
  ['Prestadores e profissionais', 'profissionais prestadores', true],
  ['Regulação assistencial', 'regulacao', true],
  ['Compras e cotações', 'compras contratos', false],
  ['Catálogo de procedimentos', '', true],
])
  test(`busca por palavras: ${label} / ${query}`, () =>
    assert.equal(matchesSearch(label, query), expected));
const rows = Array.from({ length: 23 }, (_, id) => ({ id }));
test('paginação não remove itens da fonte', () => {
  const before = JSON.stringify(rows);
  const p = paginateRows(rows, 2, 10);
  assert.equal(p.from, 11);
  assert.equal(p.to, 20);
  assert.equal(p.total, 23);
  assert.deepEqual(
    p.rows.map((r) => r.id),
    [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  );
  assert.equal(JSON.stringify(rows), before);
});
test('última página contém o restante exato', () => {
  const p = paginateRows(rows, 3, 10);
  assert.equal(p.rows.length, 3);
  assert.equal(p.pages, 3);
});
test('página inválida é limitada ao intervalo existente', () => {
  assert.equal(paginateRows(rows, -4).page, 1);
  assert.equal(paginateRows(rows, 99).page, 3);
});
test('zero resultados tem contagem explícita e nenhuma linha inventada', () =>
  assert.deepEqual(paginateRows([], 8, 10), {
    rows: [],
    page: 1,
    pages: 1,
    size: 10,
    total: 0,
    from: 0,
    to: 0,
  }));
test('redução da lista após filtro nunca deixa página vazia artificial', () => {
  const p = paginateRows(rows.slice(0, 2), 3, 10);
  assert.equal(p.page, 1);
  assert.equal(p.rows.length, 2);
});
test('limite por página não permite valores negativos ou infinitos', () => {
  assert.equal(paginateRows(rows, 1, -4).size, 1);
  assert.equal(paginateRows(rows, 1, 999).size, 100);
});
for (const [pathname, path, expected] of [
  ['/contratos/vigentes/1', '/contratos', true],
  ['/contratos', '/contratos', true],
  ['/contratos-antigos', '/contratos', false],
  ['/', '/', true],
  ['/compras', '/', false],
])
  test(`navegação de ${path} em ${pathname}`, () =>
    assert.equal(routeBelongsTo(pathname, path), expected));
test('retorno contextual aceita apenas rotas internas seguras', () => {
  assert.equal(isSafeInternalPath('/fornecedores?page=5'), true);
  assert.equal(isSafeInternalPath('/regularidade#cnds'), true);
  assert.equal(isSafeInternalPath('https://example.com'), false);
  assert.equal(isSafeInternalPath('//example.com'), false);
  assert.equal(isSafeInternalPath(''), false);
});
const sections = [
  {
    label: 'Operação',
    items: [{ path: '/compras' }, { path: '/contratos' }, { path: '/desconhecida' }],
  },
  { label: 'Sistema', adminOnly: true, items: [{ path: '/admin' }] },
];
const map = { '/compras': 'screen.purchases', '/contratos': 'screen.contracts' };
test('busca/menu não expõem telas sem permissão', () =>
  assert.deepEqual(
    visibleNavigation(sections, map, false, (p) => p === 'screen.purchases'),
    [{ label: 'Operação', items: [{ path: '/compras' }] }],
  ));
test('nenhuma concessão resulta em navegação vazia', () =>
  assert.deepEqual(
    visibleNavigation(sections, map, false, () => false),
    [],
  ));
test('administrador vê áreas administrativas sem alterar as configurações originais', () => {
  const before = JSON.stringify(sections);
  assert.equal(visibleNavigation(sections, map, true, () => false).length, 2);
  assert.equal(JSON.stringify(sections), before);
});
