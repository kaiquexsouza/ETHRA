import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';

const nowIso = () => new Date().toISOString();
const normalizeCode = (value) =>
  String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');

export async function createInventoryMaterialType({
  organizationId,
  code,
  name,
  description = '',
  user,
}) {
  const normalizedCode = normalizeCode(code);
  if (!normalizedCode || !String(name || '').trim())
    throw new Error('Informe código e nome do tipo de material.');
  const existing = await ethraData.InventoryMaterialType.filter({
    organization_id: organizationId,
    code: normalizedCode,
  });
  if (existing.length) throw new Error('Já existe um tipo de material com este código.');
  const row = await ethraData.InventoryMaterialType.create({
    organization_id: organizationId,
    code: normalizedCode,
    name: String(name).trim(),
    description: String(description || '').trim(),
    status: 'active',
    created_by_id: user.id,
    created_by_name: user.full_name || user.email,
    created_at: nowIso(),
  });
  await createActionSignature({
    organizationId,
    entityType: 'inventory_material_type',
    entityId: row.id,
    actionType: 'inventory_material_type_created',
    actionLabel: 'Criação de tipo de material',
    user,
    signedAt: nowIso(),
    snapshot: { id: row.id, code: row.code, name: row.name },
  });
  return row;
}

export async function createUnitOfMeasure({ organizationId, code, label, description = '', user }) {
  const normalizedCode = String(code || '')
    .trim()
    .toUpperCase();
  if (!normalizedCode || !String(label || '').trim())
    throw new Error('Informe código e descrição da unidade de medida.');
  const existing = await ethraData.UnitOfMeasure.filter({
    organization_id: organizationId,
    code: normalizedCode,
  });
  if (existing.length) throw new Error('Já existe uma unidade de medida com este código.');
  const row = await ethraData.UnitOfMeasure.create({
    organization_id: organizationId,
    code: normalizedCode,
    label: String(label).trim(),
    description: String(description || '').trim(),
    status: 'active',
    created_at: nowIso(),
  });
  await createActionSignature({
    organizationId,
    entityType: 'unit_of_measure',
    entityId: row.id,
    actionType: 'unit_of_measure_created',
    actionLabel: 'Criação de unidade de medida',
    user,
    signedAt: nowIso(),
    snapshot: { id: row.id, code: row.code, label: row.label },
  });
  return row;
}

export async function createInventoryGroup({
  organizationId,
  materialTypeId,
  code,
  name,
  description = '',
  user,
}) {
  const normalizedCode = normalizeCode(code);
  if (!materialTypeId || !normalizedCode || !String(name || '').trim())
    throw new Error('Informe Tipo de Material, código e nome do grupo.');
  const materialType = (
    await ethraData.InventoryMaterialType.filter({
      id: materialTypeId,
      organization_id: organizationId,
      status: 'active',
    })
  )[0];
  if (!materialType) throw new Error('Tipo de material inválido ou inativo.');
  const existing = await ethraData.InventoryProductGroup.filter({
    organization_id: organizationId,
    code: normalizedCode,
  });
  if (existing.length) throw new Error('Já existe um grupo com este código.');
  const group = await ethraData.InventoryProductGroup.create({
    organization_id: organizationId,
    material_type_id: materialTypeId,
    code: normalizedCode,
    name: String(name).trim(),
    description: String(description || '').trim(),
    sort_order: 0,
    status: 'active',
    created_by_id: user.id,
    created_by_name: user.full_name || user.email,
    created_at: nowIso(),
  });
  await createActionSignature({
    organizationId,
    entityType: 'inventory_product_group',
    entityId: group.id,
    actionType: 'inventory_group_created',
    actionLabel: 'Criação de grupo de produtos',
    user,
    signedAt: nowIso(),
    snapshot: {
      group_id: group.id,
      material_type_id: materialTypeId,
      code: group.code,
      name: group.name,
    },
  });
  return group;
}

export async function createInventorySubgroup({
  organizationId,
  groupId,
  code,
  name,
  description = '',
  user,
}) {
  const normalizedCode = normalizeCode(code);
  if (!groupId || !normalizedCode || !String(name || '').trim())
    throw new Error('Informe grupo, código e nome do subgrupo.');
  const group = (
    await ethraData.InventoryProductGroup.filter({
      id: groupId,
      organization_id: organizationId,
      status: 'active',
    })
  )[0];
  if (!group) throw new Error('Grupo inválido ou inativo.');
  const existing = await ethraData.InventoryProductSubgroup.filter({
    organization_id: organizationId,
    group_id: groupId,
    code: normalizedCode,
  });
  if (existing.length)
    throw new Error('Já existe um subgrupo com este código dentro do grupo selecionado.');
  const subgroup = await ethraData.InventoryProductSubgroup.create({
    organization_id: organizationId,
    group_id: groupId,
    code: normalizedCode,
    name: String(name).trim(),
    description: String(description || '').trim(),
    sort_order: 0,
    status: 'active',
    created_by_id: user.id,
    created_by_name: user.full_name || user.email,
    created_at: nowIso(),
  });
  await createActionSignature({
    organizationId,
    entityType: 'inventory_product_subgroup',
    entityId: subgroup.id,
    actionType: 'inventory_subgroup_created',
    actionLabel: 'Criação de subgrupo de produtos',
    user,
    signedAt: nowIso(),
    snapshot: {
      subgroup_id: subgroup.id,
      group_id: groupId,
      code: subgroup.code,
      name: subgroup.name,
    },
  });
  return subgroup;
}

export async function setMasterDataStatus({ entity, entityName, status, user }) {
  if (!['active', 'inactive'].includes(status)) throw new Error('Status inválido.');
  const allowed = new Set(['InventoryMaterialType', 'UnitOfMeasure']);
  if (!allowed.has(entityName)) throw new Error('Cadastro mestre não suportado.');
  await ethraData[entityName].update(entity.id, { status });
  await createActionSignature({
    organizationId: entity.organization_id,
    entityType:
      entityName === 'InventoryMaterialType' ? 'inventory_material_type' : 'unit_of_measure',
    entityId: entity.id,
    actionType: 'inventory_master_data_status_changed',
    actionLabel:
      status === 'active' ? 'Reativação de cadastro mestre' : 'Inativação de cadastro mestre',
    user,
    signedAt: nowIso(),
    snapshot: { id: entity.id, status, entity_name: entityName },
  });
}

export async function setTaxonomyStatus({ entity, status, user }) {
  if (!['active', 'inactive'].includes(status)) throw new Error('Status inválido.');
  const entityName = entity.group_id ? 'InventoryProductSubgroup' : 'InventoryProductGroup';
  await ethraData[entityName].update(entity.id, { status });
  await createActionSignature({
    organizationId: entity.organization_id,
    entityType: entity.group_id ? 'inventory_product_subgroup' : 'inventory_product_group',
    entityId: entity.id,
    actionType: 'inventory_taxonomy_status_changed',
    actionLabel:
      status === 'active' ? 'Reativação de classificação' : 'Inativação de classificação',
    user,
    signedAt: nowIso(),
    snapshot: { id: entity.id, name: entity.name, status },
  });
}

export async function classifyInventoryProduct({
  product,
  groupId,
  subgroupId,
  reason = '',
  user,
}) {
  if (!product?.id || !groupId || !subgroupId) throw new Error('Selecione Grupo e Subgrupo.');
  const subgroup = (await ethraData.InventoryProductSubgroup.filter({ id: subgroupId }))[0];
  if (!subgroup || subgroup.group_id !== groupId || subgroup.status !== 'active')
    throw new Error('O subgrupo selecionado não pertence ao grupo informado ou está inativo.');
  const isReclassification = Boolean(product.group_id || product.subgroup_id);
  const changed = product.group_id !== groupId || product.subgroup_id !== subgroupId;
  if (!changed && product.classification_status === 'classified') return product;
  if (isReclassification && changed && !String(reason || '').trim())
    throw new Error('Informe o motivo / DE-PARA da reclassificação.');

  const changedAt = nowIso();
  await ethraData.InventoryProduct.update(product.id, {
    group_id: groupId,
    subgroup_id: subgroupId,
    classification_status: 'classified',
  });
  await ethraData.InventoryProductClassificationChange.create({
    organization_id: product.organization_id,
    product_id: product.id,
    from_group_id: product.group_id || '',
    from_subgroup_id: product.subgroup_id || '',
    to_group_id: groupId,
    to_subgroup_id: subgroupId,
    reason:
      String(reason || '').trim() ||
      (isReclassification ? 'Reclassificação de produto.' : 'Classificação inicial do produto.'),
    changed_by_id: user.id,
    changed_by_name: user.full_name || user.email,
    changed_at: changedAt,
  });
  await createActionSignature({
    organizationId: product.organization_id,
    entityType: 'inventory_product',
    entityId: product.id,
    actionType: 'inventory_product_classified',
    actionLabel: isReclassification ? 'Reclassificação de produto' : 'Classificação de produto',
    user,
    signedAt: changedAt,
    snapshot: {
      product_id: product.id,
      product_code: product.code,
      from_group_id: product.group_id || '',
      from_subgroup_id: product.subgroup_id || '',
      to_group_id: groupId,
      to_subgroup_id: subgroupId,
      reason: String(reason || '').trim(),
    },
  });
  return {
    ...product,
    group_id: groupId,
    subgroup_id: subgroupId,
    classification_status: 'classified',
  };
}

export async function markProductForTaxonomyReview({ product, reason = '', user }) {
  await ethraData.InventoryProduct.update(product.id, {
    classification_status: 'review',
  });
  await createActionSignature({
    organizationId: product.organization_id,
    entityType: 'inventory_product',
    entityId: product.id,
    actionType: 'inventory_product_taxonomy_review',
    actionLabel: 'Produto marcado para revisão de classificação',
    user,
    signedAt: nowIso(),
    snapshot: {
      product_id: product.id,
      product_code: product.code,
      reason: String(reason || '').trim(),
    },
  });
}

export function getSubgroupsForGroup(subgroups = [], groupId = '') {
  return subgroups.filter((item) => item.group_id === groupId && item.status === 'active');
}
