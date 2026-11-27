import fs from 'node:fs';
import { basename, resolve } from 'node:path';

// Official "Tabela Unificada" packages are public DATASUS files. They are not versioned in
// Git: the presenter downloads the competence from the DATASUS FTP into referencias/sigtap/.
export const SIGTAP_DOWNLOADS = 'ftp://ftp2.datasus.gov.br/pub/sistemas/tup/downloads/';
const PACKAGE_NAME = /^TabelaUnificada_(\d{4})(\d{2})_v\d+\.zip$/;
// Real SIGTAP procedure (BPA individualizado, CBO 225125 allowed, no authorization).
const DEMO_PROCEDURE = '0301010072';
// Visibly fictitious establishment code: all zeros never matches a real CNES.
const DEMO_CNES = '0000000';

export function findSigtapPackage(root) {
  const folder = resolve(root, 'referencias', 'sigtap');
  if (!fs.existsSync(folder)) return '';
  const names = fs
    .readdirSync(folder)
    .filter((name) => PACKAGE_NAME.test(name))
    .sort();
  return names.length ? resolve(folder, names.at(-1)) : '';
}

const saoPauloMonth = (iso) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(iso));
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}`;
};

/**
 * Loads the official SIGTAP package through the SUS billing gateway and, when the package
 * covers the month of the demonstration, captures fictitious SUS consultations with the
 * real code and value, assembles a BPA-I batch and checks it ("pronto"), all through the
 * same gateways a user would use. Nothing is transmitted and no BPA file is generated here.
 */
export async function seedSusProduction(c, packagePath) {
  if (!packagePath)
    return {
      status: 'skipped',
      reason: `Pacote SIGTAP oficial ausente. Baixe TabelaUnificada_AAAAMM_v*.zip de ${SIGTAP_DOWNLOADS} para referencias/sigtap/.`,
    };
  const name = basename(packagePath);
  const match = name.match(PACKAGE_NAME);
  if (!match) throw new Error(`Nome de pacote SIGTAP inesperado: ${name}`);
  const competence = `${match[1]}-${match[2]}`;
  const { operators, scope } = c;
  const loaded = await c.once(`sigtap-import:${name}`, async () => {
    const result = await c.call(
      'susBillingGateway',
      {
        action: 'import_sigtap_package',
        organizationId: c.organizationId,
        competence,
        packageName: name,
        packageBase64: fs.readFileSync(packagePath).toString('base64'),
        sourceUrl: `${SIGTAP_DOWNLOADS}${name}`,
      },
      operators.faturamento,
    );
    return { records: result.records, sha256: result.sha256 };
  });
  const summary = {
    package: name,
    competence,
    source: `${SIGTAP_DOWNLOADS}${name}`,
    procedures: loaded.records,
    sha256: loaded.sha256,
  };
  // Attendances happen minutes before the scenario start, in the São Paulo calendar.
  const start = new Date(c.state.started_at).getTime();
  const performedAt = (i) => new Date(start - (4 - i) * 15 * 60000).toISOString();
  const month = saoPauloMonth(performedAt(0));
  if (month !== competence || saoPauloMonth(performedAt(3)) !== competence)
    return {
      ...summary,
      status: 'catalogue_only',
      reason: `Os atendimentos da demonstração são de ${month}; carregue o pacote dessa competência para montar o lote BPA-I.`,
    };
  const [procedure] = await c.db.ProcedureCatalog.filter(
    {
      organization_id: c.organizationId,
      coding_system: 'SIGTAP',
      version: competence,
      code: DEMO_PROCEDURE,
      status: 'active',
    },
    'id',
    1,
  );
  if (!procedure)
    return {
      ...summary,
      status: 'catalogue_only',
      reason: `Procedimento ${DEMO_PROCEDURE} ausente na competência ${competence}.`,
    };

  // The executor snapshot takes the CNES from the unit record.
  await c.once('sus-unit-cnes', async () => {
    const unit = await c.db.Unit.get(scope.unit_id);
    if (!unit.cnes) await c.db.Unit.update(unit.id, { cnes: DEMO_CNES });
  });
  // What the hospital pays the contracted company is a contract matter, separate from the
  // SUS reference value of the procedure. Fictitious price, visibly marked.
  const rate = await c.ensure('ContractServiceRate', 'sus-consulta', {
    ...scope,
    contract_id: c.engagement.contract_id,
    service_code: 'DEMO-CONS-ESP',
    coding_system: 'SIGTAP',
    procedure_codes: [DEMO_PROCEDURE],
    rate_kind: 'consultation',
    requires_patient: true,
    service_name: '[DEMO] Consulta médica especializada (item contratual fictício)',
    billing_unit: 'consulta',
    unit_price: 45,
    effective_from: c.date(-60),
    source_instrument: '[DEMO] Tabela contratual de apresentação',
    notes: '[DEMO] Valor contratual fictício; não corresponde a contrato real.',
    status: 'active',
  });
  for (let i = 0; i < 4; i++) {
    const patient = c.patients[4 + i];
    const { visit } = await c.once(`sus-visit-${i}`, () =>
      c.call(
        'clinicalGateway',
        {
          action: 'create_visit',
          unitId: scope.unit_id,
          patientId: patient.id,
          visit_type: 'outpatient',
          reason:
            '[DEMO] Consulta especializada fictícia para demonstrar produção SUS (BPA-I). Sem ato assistencial real.',
          responsible_user_id: operators.medica.id,
          professional_engagement_id: c.engagement.id,
        },
        operators.medica,
      ),
    );
    await c.remember('ClinicalVisit', `sus-${i}`, visit);
    const { event } = await c.once(`sus-capture-${i}`, () =>
      c.call(
        'billingGateway',
        {
          action: 'capture',
          organizationId: c.organizationId,
          unitId: scope.unit_id,
          visitId: visit.id,
          patientId: patient.id,
          procedure_catalog_id: procedure.id,
          procedure_code: DEMO_PROCEDURE,
          coding_system: 'SIGTAP',
          quantity: 1,
          performed_at: performedAt(i),
          competence,
          billing_type: 'BPA_I',
          payer_type: 'SUS',
          cnes: DEMO_CNES,
          professional_engagement_id: c.engagement.id,
          contract_service_rate_id: rate.id,
        },
        operators.faturamento,
      ),
    );
    if (event.status !== 'ready')
      throw new Error(
        `Lançamento SUS da demonstração com pendência: ${(event.validation_errors || []).join(' ')}`,
      );
    await c.remember('BillingEvent', `sus-${i}`, event);
  }
  const { batch } = await c.once('sus-batch', () =>
    c.call(
      'billingGateway',
      {
        action: 'create_batch',
        organizationId: c.organizationId,
        unitId: scope.unit_id,
        competence,
        payer_type: 'SUS',
        billing_type: 'BPA_I',
        request_key: `demo-sus-bpai-${competence}`,
        notes:
          '[DEMO] Lote SUS BPA-I fictício para conferência e geração de arquivo; não é remessa oficial.',
      },
      operators.faturamento,
    ),
  );
  await c.once('sus-batch-ready', () =>
    c.call(
      'billingGateway',
      { action: 'batch_status', unitId: scope.unit_id, batchId: batch.id, status: 'ready' },
      operators.faturamento,
    ),
  );
  await c.remember('BillingBatch', 'sus-bpa-i', batch);
  return {
    ...summary,
    status: 'batch_ready',
    procedure: `${procedure.code} ${procedure.name}`,
    batch_number: batch.batch_number,
    events: 4,
  };
}
