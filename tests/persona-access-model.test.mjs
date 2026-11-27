import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PERSONA_CODES,
  PERSONAS,
  personaForProfile,
  personaPermissionMatrix,
} from '../src/modules/administration/config/personaConfig.js';
import { ALL_PERMISSION_CODES } from '../src/modules/administration/config/permissionCatalog.js';
import { APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION } from '../src/config/navigationConfig.js';
import { visibleNavigation } from '../src/lib/workspaceUX.js';

const allCodes = new Set(ALL_PERMISSION_CODES);

test('ETHRA exposes exactly the seven operational personas requested for UX validation', () => {
  assert.deepEqual(PERSONA_CODES, [
    'contracts_analyst',
    'purchases_analyst',
    'finance_analyst',
    'warehouse_assistant',
    'accountability_analyst',
    'physician',
    'billing_analyst',
  ]);
  assert.equal(Object.keys(PERSONAS).length, 7);
  for (const persona of Object.values(PERSONAS))
    assert.match(persona.testProfileName, /^TEST ONLY — /);
});

test('persona permissions use only codes from the real ETHRA permission catalog', () => {
  for (const persona of Object.values(PERSONAS)) {
    for (const permission of persona.permissions)
      assert.ok(allCodes.has(permission), persona.code + ': ' + permission);
  }
});

test('least privilege separates the operational areas', () => {
  const purchases = PERSONAS.purchases_analyst.permissions;
  assert.equal(purchases.includes('purchase.manage'), true);
  assert.equal(purchases.includes('purchase.approve'), false);
  assert.equal(purchases.includes('finance.manage'), false);
  assert.equal(purchases.includes('screen.finance'), false);

  const finance = PERSONAS.finance_analyst.permissions;
  assert.equal(finance.includes('finance.manage'), true);
  assert.equal(finance.includes('purchase.manage'), false);
  assert.equal(finance.includes('screen.purchases'), false);
  assert.equal(finance.includes('screen.clinical'), false);

  const warehouse = PERSONAS.warehouse_assistant.permissions;
  assert.equal(warehouse.includes('inventory.manage'), true);
  assert.equal(warehouse.includes('purchase.approve'), false);
  assert.equal(warehouse.includes('screen.suppliers'), false);

  const physician = PERSONAS.physician.permissions;
  assert.deepEqual(physician, ['screen.dashboard', 'screen.clinical']);

  const billing = PERSONAS.billing_analyst.permissions;
  assert.equal(billing.includes('billing.manage'), true);
  assert.equal(billing.includes('screen.clinical'), false);
  assert.equal(billing.includes('finance.manage'), false);

  const accountability = PERSONAS.accountability_analyst.permissions;
  assert.equal(accountability.includes('accountability.manage'), true);
  assert.equal(accountability.includes('screen.finance'), false);
  assert.equal(accountability.includes('screen.clinical'), false);
});

test('navigation shown to a physician contains Meu Trabalho, Clinical, tasks and read-only Cortex', () => {
  const permissions = new Set(PERSONAS.physician.permissions);
  const sections = visibleNavigation(
    APP_NAVIGATION_SECTIONS,
    NAVIGATION_PERMISSION,
    false,
    (permission) => permissions.has(permission),
  );
  const paths = sections.flatMap((section) => section.items.map((item) => item.path));
  assert.deepEqual(paths.sort(), ['/cortex', '/dashboard', '/prontuario', '/tarefas'].sort());
});

test('navigation shown to purchase analyst excludes Finance, Clinical and Inventory', () => {
  const permissions = new Set(PERSONAS.purchases_analyst.permissions);
  const paths = visibleNavigation(
    APP_NAVIGATION_SECTIONS,
    NAVIGATION_PERMISSION,
    false,
    (permission) => permissions.has(permission),
  ).flatMap((section) => section.items.map((item) => item.path));
  assert.equal(paths.includes('/compras'), true);
  assert.equal(paths.includes('/fornecedores'), true);
  assert.equal(paths.includes('/financeiro'), false);
  assert.equal(paths.includes('/prontuario'), false);
  assert.equal(paths.includes('/almoxarifado'), false);
});

test('real base profiles resolve to the matching persona experience without changing identity', () => {
  assert.equal(personaForProfile({ name: 'Usuário Contratos' })?.code, 'contracts_analyst');
  assert.equal(personaForProfile({ name: 'Usuário Compras' })?.code, 'purchases_analyst');
  assert.equal(personaForProfile({ name: 'Financeiro' })?.code, 'finance_analyst');
  assert.equal(personaForProfile({ name: 'Usuário Almoxarifado' })?.code, 'warehouse_assistant');
  assert.equal(personaForProfile({ name: 'Prestação de Contas' })?.code, 'accountability_analyst');
  assert.equal(personaForProfile({ name: 'Profissional Assistencial' })?.code, 'physician');
  assert.equal(personaForProfile({ name: 'Faturamento SUS Unificado' })?.code, 'billing_analyst');
});

test('admin simulation guards use effective authorization instead of raw admin bypass', () => {
  const permissionRoute = fs.readFileSync('src/components/PermissionRoute.jsx', 'utf8');
  const adminRoute = fs.readFileSync('src/components/AdminOnlyRoute.jsx', 'utf8');
  const auth = fs.readFileSync('src/lib/AuthContext.jsx', 'utf8');

  assert.doesNotMatch(permissionRoute, /user\?\.role === 'admin'/);
  assert.match(adminRoute, /effectiveIsAdmin/);
  assert.match(auth, /simulatedPersona/);
  assert.match(auth, /sessionStorage/);
  assert.doesNotMatch(auth, /User\.update/);
});

test('permission matrix remains deterministic for documentation and tests', () => {
  const matrix = personaPermissionMatrix();
  assert.equal(Object.keys(matrix).length, 7);
  assert.deepEqual(matrix.physician, ['screen.dashboard', 'screen.clinical']);
});
