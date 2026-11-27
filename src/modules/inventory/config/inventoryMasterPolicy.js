export function normalizeStockParameters({
  minimumStock = 0,
  maximumStock = 0,
  reorderPoint = 0,
} = {}) {
  const minimum = Number(minimumStock || 0);
  const maximum = Number(maximumStock || 0);
  const reorder = Number(reorderPoint || 0);
  if ([minimum, maximum, reorder].some((value) => !Number.isFinite(value) || value < 0))
    throw new Error(
      'Mínimo, máximo e ponto de reposição devem ser valores válidos e não negativos.',
    );
  if (maximum > 0 && minimum > maximum)
    throw new Error('O estoque mínimo não pode ser maior que o estoque máximo.');
  if (maximum > 0 && reorder > maximum)
    throw new Error('O ponto de reposição não pode ser maior que o estoque máximo.');
  return { minimumStock: minimum, maximumStock: maximum, reorderPoint: reorder };
}

export function validateInventoryHierarchy({ materialType, group, subgroup, uom }) {
  if (!materialType?.id || materialType.status !== 'active')
    throw new Error('Tipo de Material inválido ou inativo.');
  if (!group?.id || group.status !== 'active') throw new Error('Grupo inválido ou inativo.');
  if (!subgroup?.id || subgroup.status !== 'active' || subgroup.group_id !== group.id)
    throw new Error('Todo novo produto deve possuir Grupo e Subgrupo compatíveis.');
  if (group.material_type_id && group.material_type_id !== materialType.id)
    throw new Error('O Grupo selecionado pertence a outro Tipo de Material.');
  if (!uom?.id || uom.status !== 'active')
    throw new Error('Unidade de medida não cadastrada ou inativa.');
  return true;
}
