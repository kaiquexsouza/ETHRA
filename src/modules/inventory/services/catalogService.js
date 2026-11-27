import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';
import {
  normalizeStockParameters,
  validateInventoryHierarchy,
} from '@/modules/inventory/config/inventoryMasterPolicy';

const nowIso = () => new Date().toISOString();

export async function createInventoryLocation({
  organizationId,
  unitId,
  code,
  name,
  departmentId = '',
  parentLocationId = '',
  locationType = 'sector',
  allowNegative = false,
  notes = '',
  user,
}) {
  const normalizedCode = String(code || '')
    .trim()
    .toUpperCase();
  if (!normalizedCode || !String(name || '').trim())
    throw new Error('Informe código e nome do estoque.');
  if (locationType === 'substock' && !parentLocationId)
    throw new Error('Subestoques precisam estar vinculados a um estoque pai.');
  const existing = await ethraData.InventoryLocation.filter({
    unit_id: unitId,
    code: normalizedCode,
  });
  if (existing.length) throw new Error('Já existe um estoque com esse código nesta unidade.');
  if (parentLocationId) {
    const parent = (
      await ethraData.InventoryLocation.filter({
        id: parentLocationId,
        status: 'active',
      })
    )[0];
    if (!parent || parent.unit_id !== unitId || parent.location_type === 'substock')
      throw new Error('Estoque pai inválido.');
  }
  const location = await ethraData.InventoryLocation.create({
    organization_id: organizationId,
    unit_id: unitId,
    department_id: departmentId || '',
    parent_location_id: locationType === 'substock' ? parentLocationId : '',
    code: normalizedCode,
    name: String(name).trim(),
    location_type: locationType,
    allow_negative: Boolean(allowNegative),
    notes: String(notes || '').trim(),
    status: 'active',
  });
  await createActionSignature({
    organizationId,
    unitId,
    entityType: 'inventory_location',
    entityId: location.id,
    actionType: 'inventory_location_created',
    actionLabel: 'Criação de estoque / subestoque',
    user,
    signedAt: nowIso(),
    snapshot: {
      location_id: location.id,
      code: location.code,
      name: location.name,
      location_type: location.location_type,
      department_id: location.department_id,
      parent_location_id: location.parent_location_id,
    },
  });
  return location;
}

export async function createInventoryProduct({ organizationId, data, user }) {
  const code = String(data.code || '')
    .trim()
    .toUpperCase();
  const description = String(data.description || '').trim();
  if (!code || !description || !data.material_type_id || !data.unit)
    throw new Error('Informe código, descrição, Tipo de Material e unidade.');
  const { minimumStock, maximumStock, reorderPoint } = normalizeStockParameters({
    minimumStock: data.minimum_stock,
    maximumStock: data.maximum_stock,
    reorderPoint: data.reorder_point,
  });
  const duplicateCode = await ethraData.InventoryProduct.filter({
    organization_id: organizationId,
    code,
  });
  if (duplicateCode.length) throw new Error('Código de produto já cadastrado.');
  const [materialType, group, subgroup, uom] = await Promise.all([
    ethraData.InventoryMaterialType.filter({
      id: data.material_type_id,
      organization_id: organizationId,
      status: 'active',
    }).then((rows) => rows[0]),
    ethraData.InventoryProductGroup.filter({
      id: data.group_id,
      organization_id: organizationId,
      status: 'active',
    }).then((rows) => rows[0]),
    ethraData.InventoryProductSubgroup.filter({
      id: data.subgroup_id,
      organization_id: organizationId,
      status: 'active',
    }).then((rows) => rows[0]),
    ethraData.UnitOfMeasure.filter({
      organization_id: organizationId,
      code: String(data.unit).trim().toUpperCase(),
      status: 'active',
    }).then((rows) => rows[0]),
  ]);
  validateInventoryHierarchy({ materialType, group, subgroup, uom });
  const product = await ethraData.InventoryProduct.create({
    organization_id: organizationId,
    code,
    description,
    specification: String(data.specification || '').trim(),
    category: '',
    material_type_id: materialType.id,
    group_id: data.group_id,
    subgroup_id: data.subgroup_id,
    classification_status: 'classified',
    unit: String(data.unit).trim().toUpperCase(),
    barcode: String(data.barcode || '').trim(),
    manufacturer: String(data.manufacturer || '').trim(),
    minimum_stock: minimumStock,
    maximum_stock: maximumStock,
    reorder_point: reorderPoint,
    lot_control: Boolean(data.lot_control),
    expiration_control: Boolean(data.expiration_control),
    notes: String(data.notes || '').trim(),
    status: 'active',
  });
  await ethraData.InventoryProductClassificationChange.create({
    organization_id: organizationId,
    product_id: product.id,
    from_group_id: '',
    from_subgroup_id: '',
    to_group_id: data.group_id,
    to_subgroup_id: data.subgroup_id,
    reason: 'Classificação inicial obrigatória no cadastro do produto.',
    changed_by_id: user.id,
    changed_by_name: user.full_name || user.email,
    changed_at: nowIso(),
  });
  await createActionSignature({
    organizationId,
    entityType: 'inventory_product',
    entityId: product.id,
    actionType: 'inventory_product_created',
    actionLabel: 'Cadastro de produto no Almoxarifado',
    user,
    signedAt: nowIso(),
    snapshot: {
      product_id: product.id,
      code: product.code,
      description: product.description,
      material_type_id: product.material_type_id,
      group_id: product.group_id,
      subgroup_id: product.subgroup_id,
      unit: product.unit,
      lot_control: product.lot_control,
      expiration_control: product.expiration_control,
    },
  });
  return product;
}

export async function setInventoryProductStatus({ product, status, reason = '', user }) {
  if (!product?.id || !['active', 'inactive'].includes(status))
    throw new Error('Produto ou status inválido.');
  if (status === 'inactive' && !String(reason || '').trim())
    throw new Error('Informe o motivo da inativação.');
  await ethraData.InventoryProduct.update(product.id, { status });
  await createActionSignature({
    organizationId: product.organization_id,
    entityType: 'inventory_product',
    entityId: product.id,
    actionType:
      status === 'active' ? 'inventory_product_reactivated' : 'inventory_product_inactivated',
    actionLabel: status === 'active' ? 'Reativação de produto' : 'Inativação de produto',
    user,
    signedAt: nowIso(),
    snapshot: {
      product_id: product.id,
      code: product.code,
      description: product.description,
      status,
      reason: String(reason || '').trim(),
    },
  });
  return { ...product, status };
}
