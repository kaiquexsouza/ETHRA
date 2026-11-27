import { CareError, text, scope, readAll, miniPatient, logRead } from './common.ts';
import { literalSearch } from './patientSearchPattern.ts';

export async function resourceChoices(db: any, unit: any) {
  const query = scope(unit);
  const resources = await readAll(db.CareResource, query);
  const assets = await readAll(db.HospitalAsset, query);
  const orders = await readAll(db.MaintenanceWorkOrder, query);
  const available = (asset: any) =>
    asset.status === 'active' &&
    !orders.some(
      (order) =>
        order.asset_id === asset.id &&
        !['completed', 'cancelled'].includes(order.status) &&
        (order.blocks_use === true ||
          (order.blocks_use == null &&
            ['corrective', 'calibration'].includes(order.maintenance_type))),
    );
  const providers = await readAll(db.HealthProfessional, {
    organization_id: unit.organization_id,
    status: 'active',
  });
  const engagements = await readAll(db.ProfessionalEngagement, { ...query, status: 'active' });
  return {
    resources: resources.map((row) => ({
      ...row,
      operationally_available:
        row.status === 'active' &&
        (!row.hospital_asset_id ||
          assets.some((asset) => asset.id === row.hospital_asset_id && available(asset))),
    })),
    equipment: assets.map((row) => ({
      id: row.id,
      asset_code: row.asset_code,
      name: row.name,
      available: available(row),
    })),
    professionals: engagements.flatMap((row) => {
      const provider = providers.find((person) => person.id === row.professional_id);
      return provider
        ? [
            {
              id: row.id,
              professional_id: provider.id,
              name: provider.full_name,
              cbo: row.cbo,
              starts_on: row.starts_on,
              ends_on: row.ends_on || '',
            },
          ]
        : [];
    }),
  };
}

const patientSearchFields = [
  'id',
  'organization_id',
  'unit_id',
  'status',
  'full_name',
  'social_name',
  'birth_date',
  'medical_record_number',
];
const searchableFields = ['full_name', 'social_name', 'medical_record_number'];
export async function searchPatients(db: any, access: any, unit: any, body: any) {
  if (body.query != null && typeof body.query !== 'string')
    throw new CareError('Informe nome ou número de prontuário como texto.');
  const query = text(body.query);
  if (query.length > 128) throw new CareError('Use até 128 caracteres para localizar o paciente.');
  if (query.length < 2)
    return {
      patients: [],
      more: false,
      complete: false,
      message: 'Digite ao menos dois caracteres.',
    };
  const pattern = literalSearch(query);
  const rows = await db.Patient.filter(
    {
      ...scope(unit),
      status: 'active',
      $or: searchableFields.map((field) => ({ [field]: { $regex: pattern } })),
    },
    'full_name',
    31,
    0,
    patientSearchFields,
  );
  const matcher = new RegExp(pattern, 'u');
  if (
    !Array.isArray(rows) ||
    rows.length > 31 ||
    new Set(rows.map((row) => row?.id)).size !== rows.length ||
    rows.some(
      (row) =>
        !row ||
        !text(row.id) ||
        row.organization_id !== unit.organization_id ||
        row.unit_id !== unit.id ||
        row.status !== 'active' ||
        !searchableFields.some((field) => matcher.test(String(row[field] || ''))),
    )
  )
    throw new CareError(
      'Resultado cadastral fora do contexto solicitado. Refine a busca ou tente novamente.',
      409,
    );
  const patients = rows.slice(0, 30).map(miniPatient);
  await logRead(
    db,
    access,
    unit,
    'operational_patient_search',
    patients.map((row) => row.id),
  );
  return {
    patients,
    more: rows.length > 30,
    complete: rows.length <= 30,
    message:
      rows.length > 30
        ? 'Há mais resultados. Refine a busca com nome completo ou número de prontuário.'
        : '',
  };
}
