import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeStockParameters,
  validateInventoryHierarchy,
} from '../src/modules/inventory/config/inventoryMasterPolicy.js';

test('inventory stock parameters reject negative and inconsistent limits', () => {
  assert.throws(
    () => normalizeStockParameters({ minimumStock: -1, maximumStock: 10, reorderPoint: 5 }),
    /não negativos/i,
  );
  assert.throws(
    () => normalizeStockParameters({ minimumStock: 20, maximumStock: 10, reorderPoint: 5 }),
    /mínimo não pode ser maior/i,
  );
  assert.throws(
    () => normalizeStockParameters({ minimumStock: 5, maximumStock: 10, reorderPoint: 11 }),
    /reposição não pode ser maior/i,
  );
});

test('inventory stock parameters preserve valid zero and configured values', () => {
  assert.deepEqual(
    normalizeStockParameters({ minimumStock: 5, maximumStock: 20, reorderPoint: 10 }),
    { minimumStock: 5, maximumStock: 20, reorderPoint: 10 },
  );
  assert.deepEqual(normalizeStockParameters({}), {
    minimumStock: 0,
    maximumStock: 0,
    reorderPoint: 0,
  });
});

test('new inventory item requires compatible material type group subgroup and UOM', () => {
  const materialType = { id: 'type-a', status: 'active' };
  const group = { id: 'group-a', material_type_id: 'type-a', status: 'active' };
  const subgroup = { id: 'sub-a', group_id: 'group-a', status: 'active' };
  const uom = { id: 'uom-a', status: 'active' };
  assert.equal(validateInventoryHierarchy({ materialType, group, subgroup, uom }), true);
  assert.throws(
    () =>
      validateInventoryHierarchy({
        materialType,
        group,
        subgroup: { ...subgroup, group_id: 'other-group' },
        uom,
      }),
    /Grupo e Subgrupo compatíveis/i,
  );
  assert.throws(
    () =>
      validateInventoryHierarchy({
        materialType: { id: 'type-b', status: 'active' },
        group,
        subgroup,
        uom,
      }),
    /outro Tipo de Material/i,
  );
});

test('legacy group without material type remains classifiable during gradual cleanup', () => {
  assert.equal(
    validateInventoryHierarchy({
      materialType: { id: 'type-a', status: 'active' },
      group: { id: 'group-legacy', material_type_id: '', status: 'active' },
      subgroup: { id: 'sub-legacy', group_id: 'group-legacy', status: 'active' },
      uom: { id: 'uom-a', status: 'active' },
    }),
    true,
  );
});
