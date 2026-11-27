// Generated from careOperationsGateway by scripts/sync-care-presence.mjs; do not edit.
// sha256: 56fd344cfcc7b68449df9f6499affcdbdbe74966cd081bfd9371e03a4ccc024a
import { CareError, scope, logRead } from './carePolicy.generated.ts';
const configs = {
  attendance: [
    {
      entity: 'ClinicalVisit',
      statuses: ['open', 'in_progress'],
      start: 'started_at',
      end: 'ended_at',
      label: 'Episódios em aberto',
    },
    {
      entity: 'CareAppointment',
      statuses: ['arrived', 'in_service'],
      start: 'checked_in_at',
      end: null,
      label: 'Comparecimentos ainda em atendimento',
    },
  ],
  beds: [
    {
      entity: 'BedOccupancy',
      statuses: ['active'],
      start: 'started_at',
      end: 'ended_at',
      label: 'Ocupações de leito ativas',
    },
  ],
};
export async function operationalCensus(db, access, unit, body, asOf = new Date().toISOString()) {
  if (body.purpose !== 'operational_presence' || !configs[access.area])
    throw new CareError('Finalidade ou área incompatível com a consulta de presença.', 403);
  // A simulated persona cannot borrow the administrator's real clinical/operational entitlement.
  if (body.previewPermissions !== undefined && body.previewPermissions !== null)
    throw new CareError(
      'Consulta assistencial agregada disponível somente no perfil real. Encerre a simulação para verificar seu acesso efetivo.',
      403,
    );
  const metrics = [];
  for (const config of configs[access.area]) {
    let count = 0,
      uncertain = 0,
      seen = 0,
      complete = false;
    for (let skip = 0; skip <= 2000; skip += 250) {
      const fields = [
        'organization_id',
        'unit_id',
        'status',
        config.start,
        ...(config.end ? [config.end] : []),
      ];
      const page = await db[config.entity].filter(
        { ...scope(unit), status: { $in: config.statuses } },
        'id',
        250,
        skip,
        fields,
      );
      if (!Array.isArray(page) || seen + page.length > 2000)
        throw new CareError(
          'Presença indisponível: recorte excede 2.000 registros ativos. Nenhum total parcial foi apresentado.',
          413,
        );
      seen += page.length;
      for (const row of page) {
        if (
          row.organization_id !== unit.organization_id ||
          row.unit_id !== unit.id ||
          !config.statuses.includes(row.status)
        )
          continue;
        if (config.end && row[config.end]) continue;
        const start = Date.parse(row[config.start]);
        if (!Number.isFinite(start)) {
          uncertain++;
          continue;
        }
        if (start <= Date.parse(asOf)) count++;
      }
      if (page.length < 250) {
        complete = true;
        break;
      }
    }
    if (!complete) throw new CareError('A paginação não foi concluída.', 503);
    metrics.push({ entity: config.entity, label: config.label, count, uncertain });
  }
  // Audit succeeds before aggregate leaves the gateway; no patient identity or narrative is logged.
  await logRead(db, access, unit, 'cortex_operational_presence', []);
  return {
    organizationId: unit.organization_id,
    unitId: unit.id,
    area: access.area,
    asOf,
    metrics,
    complete: true,
  };
}
