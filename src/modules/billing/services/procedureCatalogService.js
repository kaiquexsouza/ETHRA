import { ethraData } from '@/platform/data';

async function allRows(entity, query = {}) {
  const rows = [];
  for (let skip = 0; skip < 30000; skip += 500) {
    const page = await entity.filter(query, 'id', 500, skip);
    if (!Array.isArray(page)) throw new Error('Resposta inválida ao carregar catálogo.');
    if (skip && page.length && rows.some((row) => row.id === page[0].id))
      throw new Error('Paginação não respeitada; não exibir catálogo parcial.');
    rows.push(...page);
    if (page.length < 500) return rows;
  }
  throw new Error('Catálogo excede o limite desta tela. Reduza o volume de versões.');
}
export async function loadProcedureCatalogAdministration() {
  const [organizations, rows, specialties] = await Promise.all([
    ethraData.Organization.filter({ status: 'active' }),
    allRows(ethraData.ProcedureCatalog),
    allRows(ethraData.BillingSpecialty, { status: 'active' }),
  ]);
  return { organizations, rows, specialties };
}

export async function createProcedureCatalogEntry({ form, existingRows = [] }) {
  const code = String(form.code || '').trim();
  if (
    existingRows.some(
      (row) =>
        row.organization_id === form.organization_id &&
        row.coding_system === form.coding_system &&
        row.version === form.version &&
        row.code === code,
    )
  )
    throw new Error('Este código já existe para o sistema e versão informados.');
  for (const key of ['value', 'value_sa', 'value_sh', 'value_sp'])
    if (
      form[key] !== '' &&
      form[key] !== undefined &&
      (!Number.isFinite(Number(form[key])) || Number(form[key]) < 0)
    )
      throw new Error('Valor ausente/inválido; zero deve ser informado expressamente.');
  return ethraData.ProcedureCatalog.create({
    organization_id: form.organization_id,
    coding_system: form.coding_system,
    version: String(form.version || '').trim(),
    requires_authorization: Boolean(form.requires_authorization),
    code,
    name: String(form.name || '').trim(),
    description: String(form.description || '').trim(),
    value: Number(form.value || 0),
    compatibility_rules: {
      source_transport: 'manual',
      official_provenance_verified: false,
      ...(form.coding_system === 'SIGTAP'
        ? Object.fromEntries(
            ['value_sa', 'value_sh', 'value_sp']
              .filter((k) => form[k] !== '' && form[k] !== undefined)
              .map((k) => [k, Number(form[k])]),
          )
        : {}),
    },
    valid_from: form.valid_from || undefined,
    valid_to: form.valid_to || undefined,
    status: 'active',
  });
}

export async function toggleProcedureCatalogEntry(row) {
  const status = row.status === 'active' ? 'inactive' : 'active';
  await ethraData.ProcedureCatalog.update(row.id, { status });
  return { ...row, status };
}
