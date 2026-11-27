const serviceDay = (value, timeZone = 'America/Sao_Paulo') => {
  const date = new Date(value);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const activeOn = (row, day) =>
  row?.status === 'active' &&
  row.starts_on &&
  row.starts_on <= day &&
  (!row.ends_on || row.ends_on >= day);

export async function professionalChoicesForUser(
  db,
  user,
  organizationId,
  unitId,
  at,
  timeZone = 'America/Sao_Paulo',
) {
  if (!user?.id || !organizationId || !unitId) return [];
  const professionals = await db.HealthProfessional.filter({
    organization_id: organizationId,
    user_id: user.id,
    status: 'active',
  });
  if (professionals.length !== 1) return [];
  const professional = professionals[0];

  const day = serviceDay(at || new Date().toISOString(), timeZone);
  const engagements = (
    await db.ProfessionalEngagement.filter({
      organization_id: organizationId,
      unit_id: unitId,
      professional_id: professional.id,
      status: 'active',
    })
  ).filter((row) => activeOn(row, day) && (row.roles || []).includes('executor'));

  const [suppliers, contracts, specialties] = await Promise.all([
    db.Supplier.filter({ organization_id: organizationId, status: 'active' }),
    db.Contract.filter({ organization_id: organizationId }),
    db.BillingSpecialty.filter({ organization_id: organizationId, status: 'active' }),
  ]);
  const supplierMap = new Map(suppliers.map((row) => [row.id, row]));
  const contractMap = new Map(contracts.map((row) => [row.id, row]));
  const specialtyMap = new Map(specialties.map((row) => [row.id, row]));

  return engagements.flatMap((engagement) => {
    const supplier = supplierMap.get(engagement.supplier_id);
    const contract = contractMap.get(engagement.contract_id);
    const specialty = specialtyMap.get(engagement.specialty_id);
    if (!supplier || !specialty) return [];
    if (
      engagement.contract_id &&
      (!contract ||
        contract.unit_id !== unitId ||
        contract.supplier_id !== supplier.id ||
        !['active', 'renewal'].includes(contract.status) ||
        (contract.start_date && contract.start_date > day) ||
        (contract.end_date && contract.end_date < day))
    )
      return [];
    return [
      {
        professional_id: professional.id,
        professional_name: professional.full_name,
        cns: professional.cns,
        council: professional.council,
        council_number: professional.council_number,
        council_uf: professional.council_uf,
        engagement_id: engagement.id,
        supplier_id: engagement.supplier_id,
        supplier_name: supplier.legal_name || supplier.trade_name || '',
        contract_id: engagement.contract_id || '',
        contract_number: contract?.contract_number || '',
        specialty_id: engagement.specialty_id,
        specialty_name: specialty.name || '',
        cbo: engagement.cbo,
        cbo_name: engagement.cbo_name || '',
        starts_on: engagement.starts_on,
        ends_on: engagement.ends_on || '',
      },
    ];
  });
}

export async function resolveProfessionalChoice(
  db,
  user,
  organizationId,
  unitId,
  at,
  engagementId = '',
) {
  const choices = await professionalChoicesForUser(db, user, organizationId, unitId, at);
  if (!choices.length) return null;
  if (engagementId) return choices.find((choice) => choice.engagement_id === engagementId) || null;
  return choices.length === 1 ? choices[0] : null;
}
