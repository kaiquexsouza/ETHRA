const deny = (message: string) => Object.assign(new Error(message), { status: 403 });

export async function supplierAccess(db: any, user: any) {
  if (!user?.id || user.status !== 'active') throw deny('Usuário ativo necessário.');
  if (user.role === 'admin') return { permissions: ['*'], scope: {} };
  if (!user.organization_id || !user.access_profile_id)
    throw deny('Organização e perfil ativo necessários.');
  const [organizations, profiles] = await Promise.all([
    db.Organization.filter({ id: user.organization_id, status: 'active' }),
    db.AccessProfile.filter({
      id: user.access_profile_id,
      organization_id: user.organization_id,
      status: 'active',
    }),
  ]);
  if (!organizations[0] || !profiles[0]) throw deny('Organização ou perfil indisponível.');
  return {
    permissions: Array.isArray(profiles[0].permissions) ? profiles[0].permissions : [],
    scope: { organization_id: user.organization_id },
  };
}

export async function scopedActiveSuppliers(db: any, scope: any) {
  const rows = [];
  for (let skip = 0; skip <= 50000; skip += 250) {
    const page = await db.Supplier.filter({ status: 'active', ...scope }, 'id', 250, skip);
    if (rows.length + page.length > 50000)
      throw Object.assign(new Error('Divida a atualização fiscal em lotes menores.'), {
        status: 413,
      });
    rows.push(...page);
    if (page.length < 250) return rows;
  }
  throw new Error('Não foi possível concluir a leitura de fornecedores.');
}
