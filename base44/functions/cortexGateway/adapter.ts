import { selectedPurchaseMap } from './generatedKnowledge.ts';
import { CortexError, has, normalize, SAFE_UNAVAILABLE } from './policy.ts';
import { sameScope, canRoute } from './access.ts';
import { readAll } from './unitAccess.ts';
import { dependenciesFor } from './dependencies.ts';
import { CORTEX_RELATIONS } from './knowledge.ts';

export const FIELDS = {
  Department: ['name', 'status'],
  Partnership: ['instrument_number', 'subject', 'status', 'start_date', 'end_date', 'total_value'],
  GovernanceAllocation: [
    'partnership_id',
    'source_entity_type',
    'source_entity_id',
    'allocated_value',
  ],
  InstitutionalDocument: ['name', 'status', 'expiry_date'],
  Process: [
    'requester_user_id',
    'coordinator_user_id',
    'participant_user_ids',
    'current_responsible_user_id',
    'participant_department_ids',
    'requester_department_id',
    'target_department_id',
    'protocol_number',
    'process_type',
    'subject',
    'status',
    'current_stage',
    'current_department_id',
    'opened_at',
    'last_movement_at',
  ],
  InventoryProduct: [
    'code',
    'description',
    'unit',
    'lot_control',
    'expiration_control',
    'minimum_stock',
    'reorder_point',
  ],
  InventoryLocation: ['name', 'status'],
  InventoryBalance: ['product_id', 'location_id', 'quantity', 'last_movement_at'],
  InventoryBatch: [
    'product_id',
    'location_id',
    'lot_number',
    'quantity',
    'expiration_date',
    'status',
  ],
  InventoryMovement: [
    'product_id',
    'quantity',
    'movement_type',
    'occurred_at',
    'status',
    'signature_id',
  ],
  Contract: [
    'contract_number',
    'subject',
    'process_id',
    'supplier_id',
    'status',
    'start_date',
    'end_date',
    'current_value',
    'monthly_value',
    'financial_model',
    'monthly_ceiling',
  ],
  ContractPayment: ['contract_id', 'competence', 'invoice_value', 'paid_value', 'status'],
  CortexQueryAudit: [
    'resolver_category',
    'resolver_outcome',
    'resolution_report',
    'escalation_reason',
    'duration_ms',
    'occurred_at',
  ],
  FinancialTitle: [
    'title_number',
    'process_id',
    'contract_id',
    'supplier_name',
    'status',
    'title_type',
    'due_date',
    'open_value',
    'net_value',
    'competence',
    'approval_status',
    'amendment_id',
    'funding_destination_confirmed',
    'origin_type',
    'funding_source_id',
  ],
  BillingEvent: [
    'visit_id',
    'procedure_code',
    'procedure_name',
    'status',
    'competence',
    'quantity',
    'billing_type',
    'validation_errors',
    'contract_finance_status',
  ],
  Supplier: ['legal_name', 'trade_name', 'status', 'fiscal_regularity_status'],
  SupplierComplianceCertificate: [
    'supplier_id',
    'certificate_type',
    'regularity_status',
    'expiry_date',
    'status',
  ],
  ClinicalVisit: [
    'patient_id',
    'visit_number',
    'status',
    'visit_type',
    'started_at',
    'ended_at',
    'department_id',
    'responsible_user_id',
    'care_team_user_ids',
    'regulation_request_id',
    'appointment_id',
  ],
  ClinicalRecord: [
    'patient_id',
    'visit_id',
    'record_type',
    'author_name',
    'professional_id',
    'professional_engagement_id',
    'provider_contract_id',
    'cbo',
    'event_occurred_at',
    'recorded_at',
    'signed_at',
    'is_retroactive',
    'status',
    'amends_record_id',
    'payload_hash',
  ],
  CareAppointment: [
    'patient_id',
    'visit_id',
    'appointment_number',
    'scheduled_start',
    'status',
    'appointment_type',
    'procedure_code',
    'procedure_name',
  ],
  CareAuthorization: [
    'visit_id',
    'authorization_number',
    'procedure_code',
    'procedure_name',
    'status',
    'requested_quantity',
    'authorized_quantity',
    'instrument',
  ],
  BedResource: ['code', 'name', 'availability_status', 'status'],
  SurgicalCase: [
    'case_number',
    'status',
    'room_name',
    'scheduled_at',
    'procedure_code',
    'procedure_name',
    'equipment_asset_ids',
  ],
  HospitalAsset: ['asset_code', 'name', 'location', 'status', 'serial_number'],
  MaintenanceWorkOrder: [
    'asset_id',
    'order_number',
    'status',
    'priority',
    'blocks_use',
    'maintenance_type',
    'problem_description',
    'requested_at',
    'due_at',
  ],
  QueueTicket: ['ticket_code', 'status', 'issued_at', 'visit_id', 'appointment_id'],
  RegulationRequest: [
    'request_number',
    'request_type',
    'specialty',
    'procedure_code',
    'priority',
    'status',
    'mira_status',
    'scheduled_at',
  ],
  AccountabilityCycle: ['competence', 'status', 'due_date', 'submitted_at'],
  ProcessingActivity: ['name', 'status', 'risk_level', 'next_review_date'],
  IntegrationJob: [
    'integration_type',
    'status',
    'last_attempt_at',
    'response_code',
    'response_summary',
    'created_at',
  ],
  Patient: ['full_name', 'medical_record_number', 'birth_date'],
};

const ORG_WIDE = new Set([
  'Department',
  'InventoryProduct',
  'Supplier',
  'SupplierComplianceCertificate',
  'ProcessingActivity',
]);

// Organization-wide entities (e.g. Department) have no unit_id column; asking for it fails.
const projection = (entity, fields) => [
  'id',
  'organization_id',
  ...(ORG_WIDE.has(entity) ? [] : ['unit_id']),
  ...fields,
];

const pick = (row, fields) =>
  Object.fromEntries(
    ['id', 'organization_id', 'unit_id', ...fields]
      .filter((key) => row?.[key] !== undefined)
      .map((key) => [key, structuredClone(row[key])]),
  );

const sourceLabel = (entity, row) =>
  row.protocol_number ||
  row.contract_number ||
  row.title_number ||
  row.order_number ||
  row.appointment_number ||
  row.visit_number ||
  row.record_type ||
  row.case_number ||
  row.asset_code ||
  row.ticket_code ||
  row.request_number ||
  row.code ||
  row.name ||
  row.trade_name ||
  row.legal_name ||
  row.description ||
  `${entity} ${row.id}`;

const entityPermission = {
  Department: ['process.route'],
  Partnership: ['governance.read'],
  GovernanceAllocation: ['governance.read'],
  InstitutionalDocument: ['expirations.read'],
  InventoryProduct: ['inventory.read', 'purchase.read'],
  InventoryLocation: ['inventory.read'],
  InventoryBalance: ['inventory.read'],
  InventoryBatch: ['inventory.read'],
  InventoryMovement: ['inventory.read'],
  Contract: ['contracts.read'],
  ContractPayment: ['contracts.read'],
  CortexQueryAudit: ['support.metrics'],
  FinancialTitle: ['finance.read'],
  BillingEvent: ['billing.read'],
  Supplier: ['supplier.read'],
  SupplierComplianceCertificate: ['supplier.read'],
  HospitalAsset: ['assets.read'],
  MaintenanceWorkOrder: ['maintenance.read'],
  AccountabilityCycle: ['governance.read'],
  ProcessingActivity: ['privacy.read'],
  IntegrationJob: ['integrations.read'],
  ClinicalVisit: ['clinical.own'],
  ClinicalRecord: ['clinical.own'],
  CareAppointment: ['care.agenda', 'care.own'],
  BedResource: ['care.beds'],
  SurgicalCase: ['care.surgery'],
  QueueTicket: ['care.queues'],
  RegulationRequest: ['care.regulation'],
  CareAuthorization: ['care.guides', 'billing.read'],
};

const allowed = (context, entity) =>
  entity === 'Process' ||
  (entityPermission[entity] || []).some((permission) => has(context, permission));

function visibleClinicalVisit(context, row) {
  if (!sameScope(context, row) || !has(context, 'clinical.own') || !context.clinicalGrant)
    return false;
  const scope = context.clinicalGrant.access_scope;
  if (scope === 'unit' || scope === 'audit') return true;
  return (
    scope === 'care_team' &&
    [row.responsible_user_id, ...(row.care_team_user_ids || [])].includes(context.userId)
  );
}

function sixMonthsBefore(asOf) {
  const date = new Date(asOf);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 6, 1))
    .toISOString()
    .slice(0, 10);
}

export async function createHostAdapter(db, context, { invoke } = {}) {
  const raw = {};
  const readLog = [];

  const load = async (entity, force = false) => {
    if (raw[entity]) return raw[entity];
    if (
      (!force && !allowed(context, entity)) ||
      (entity === 'Process' && !has(context, 'process.route'))
    ) {
      raw[entity] = [];
      return raw[entity];
    }
    if (entity === 'ClinicalRecord') throw new CortexError('Narrativa clínica desativada.', 403);
    if (entity === 'Process') {
      if (!invoke) throw new CortexError('Gateway de processos obrigatório.', 503);
      const response = await invoke('processInboxGateway', { action: 'list_protocols' });
      const data = response?.data || response;
      if (data.error || data.complete !== true)
        throw new CortexError('Protocolos indisponíveis.', 503);
      raw.Process = (data.processes || []).filter((row) => sameScope(context, row));
      return raw.Process;
    }
    if (
      entity === 'ClinicalVisit' ||
      (entity === 'CareAppointment' && !has(context, 'care.agenda'))
    ) {
      if (!invoke || !context.clinicalGrant)
        throw new CortexError('Gateway clínico autorizado obrigatório.', 403);
      const response = await invoke('clinicalGateway', {
        action: 'cortex_worklist',
        purpose: 'care_coordination',
      });
      const data = response?.data || response;
      if (data.error || data.complete !== true)
        throw new CortexError(data.error || 'Fila clínica indisponível.', 503);
      raw.ClinicalVisit = (data.visits || [])
        .filter((row) => sameScope(context, row))
        .map((row) => pick(row, FIELDS.ClinicalVisit));
      const patientIds = new Set(raw.ClinicalVisit.map((row) => row.patient_id));
      raw.Patient = (data.patients || [])
        .filter((row) => row.organization_id === context.organizationId && patientIds.has(row.id))
        .map((row) => pick(row, FIELDS.Patient));
      if (!has(context, 'care.agenda'))
        raw.CareAppointment = (data.appointments || [])
          .filter((row) => sameScope(context, row))
          .map((row) => pick(row, FIELDS.CareAppointment));
      return raw[entity] || [];
    }
    const projections = {
      BillingEvent: ['billingGateway', {}],
      RegulationRequest: ['regulationGateway', {}],
      CareAppointment: [
        'careOperationsGateway',
        {
          area:
            context.rawPermissions.includes('screen.attendance') &&
            !context.rawPermissions.includes('screen.scheduling')
              ? 'attendance'
              : 'scheduling',
        },
      ],
      BedResource: ['careOperationsGateway', { area: 'beds' }],
      SurgicalCase: ['careOperationsGateway', { area: 'surgery' }],
      CareAuthorization: ['careOperationsGateway', { area: 'guides' }],
    };
    if (projections[entity]) {
      if (!invoke) throw new CortexError('Gateway de domínio obrigatório.', 503);
      const [gateway, payload] = projections[entity];
      const response = await invoke(gateway, { action: 'cortex_projection', ...payload });
      const data = response?.data || response;
      if (data.error || data.complete !== true)
        throw new CortexError(data.error || 'Domínio indisponível.', 503);
      raw[entity] = (data.rows || [])
        .filter((row) => sameScope(context, row))
        .map((row) => pick(row, FIELDS[entity]));
      return raw[entity];
    }
    if (entity === 'Patient') return raw.Patient || [];
    const query = ORG_WIDE.has(entity)
      ? { organization_id: context.organizationId }
      : { organization_id: context.organizationId, unit_id: context.unitId };
    if (['PurchaseItem', 'ProcessMovement'].includes(entity)) {
      await load('Process');
      query['process_id'] = { $in: (raw.Process || []).map((row) => row.id) };
      if (!query['process_id'].$in.length) {
        raw[entity] = [];
        return [];
      }
    }
    if (['InventoryPurchaseReceipt', 'InventoryPurchaseReceiptLine'].includes(entity)) {
      await load('Process');
      query['purchase_process_id'] = { $in: (raw.Process || []).map((row) => row.id) };
      if (!query['purchase_process_id'].$in.length) {
        raw[entity] = [];
        return [];
      }
    }
    const extra = {
      PurchaseItem: ['process_id', 'product_id', 'description', 'quantity', 'unit', 'status'],
      ProcessMovement: [
        'process_id',
        'to_stage',
        'from_stage',
        'occurred_at',
        'signature_id',
        'from_department_id',
        'to_department_id',
      ],
      InventoryPurchaseReceipt: [
        'purchase_process_id',
        'status',
        'received_at',
        'invoice_total',
        'invoice_number',
      ],
      InventoryPurchaseReceiptLine: [
        'receipt_id',
        'purchase_process_id',
        'purchase_item_id',
        'product_id',
        'quantity_received',
        'status',
      ],
    };
    if (
      ['PurchaseItem', 'InventoryPurchaseReceipt', 'InventoryPurchaseReceiptLine'].includes(
        entity,
      ) &&
      !has(context, 'purchase.read')
    )
      throw new CortexError('Compras fora do perfil.', 403);
    const fields = FIELDS[entity] || extra[entity];
    if (!fields) throw new CortexError('Leitura fora do catálogo.', 403);
    const rows = await readAll(db[entity], query, 'id', projection(entity, fields), 2000);
    raw[entity] = rows.filter((row) => sameScope(context, row, ORG_WIDE.has(entity)));

    return raw[entity];
  };

  let processes = [];
  let workflowDiagnostic = {};
  let presenceSnapshots = [];
  const pending = new Map();
  const references = new Map();
  const prepareReference = async (reference) => {
    if (!reference) return;
    if (
      !FIELDS[reference.entity] ||
      reference.entity === 'Patient' ||
      reference.entity === 'ClinicalRecord'
    )
      throw new CortexError('Referência não disponível nesta fase.', 403, 'reference_denied');
    if (!allowed(context, reference.entity))
      throw new CortexError('Referência fora do perfil.', 403);
    // Context/preview reads fetch a single scoped row. Full tools retain their own complete dataset.
    const throughGateway = [
      'Process',
      'InventoryProduct',
      'ClinicalVisit',
      'CareAppointment',
      'BillingEvent',
      'RegulationRequest',
      'BedResource',
      'SurgicalCase',
      'CareAuthorization',
    ];
    if (throughGateway.includes(reference.entity)) {
      await prepareEntities([reference.entity]);
      return;
    }
    const key = reference.entity + ':' + reference.id;
    if (references.has(key) || raw[reference.entity]) return;
    const query = {
      id: reference.id,
      organization_id: context.organizationId,
      ...(ORG_WIDE.has(reference.entity) ? {} : { unit_id: context.unitId }),
    };
    const rows = await readAll(
      db[reference.entity],
      query,
      'id',
      projection(reference.entity, FIELDS[reference.entity]),
      1,
    );
    references.set(
      key,
      rows.find((row) => sameScope(context, row, ORG_WIDE.has(reference.entity))) || null,
    );
  };
  const prepareEntities = async (entities) => {
    for (const entity of entities) {
      if (raw[entity]) continue;
      if (!pending.has(entity))
        pending.set(
          entity,
          load(
            entity,
            [
              'PurchaseItem',
              'InventoryPurchaseReceipt',
              'InventoryPurchaseReceiptLine',
              'ProcessMovement',
            ].includes(entity),
          ),
        );
      await pending.get(entity);
    }
    processes = raw.Process || [];
  };
  const prepare = async (tool, args = {}, reference = null) => {
    if (tool === 'care.presence') {
      if (!has(context, 'care.presence') || !invoke)
        throw new CortexError('Consulta de presença exige acesso a Atendimento ou Leitos.', 403);
      if (context.preview)
        throw new CortexError(
          'Encerre a simulação de perfil para consultar presença assistencial com seu acesso real.',
          403,
        );
      const areas = ['attendance', 'beds'].filter(
        (area) => !args.presenceArea || args.presenceArea === 'all' || args.presenceArea === area,
      );
      presenceSnapshots = await Promise.all(
        areas.map(async (area) => {
          const permitted =
            (context.admin && !context.preview) ||
            context.rawPermissions.includes('*') ||
            context.rawPermissions.includes('screen.' + area);
          if (!permitted)
            return {
              area,
              complete: false,
              error:
                (area === 'beds' ? 'Leitos' : 'Atendimento') +
                ': fora do perfil atual; esta área não foi consultada.',
              restricted: true,
            };
          let data;
          try {
            const response = await invoke('careOperationsGateway', {
              action: 'cortex_census',
              area,
              purpose: 'operational_presence',
            });
            data = response?.data || response;
          } catch (error) {
            const status = Number(error?.status || error?.response?.status);
            const reason = error?.data?.error || error?.response?.data?.error;
            return {
              area,
              complete: false,
              restricted: status === 403,
              error:
                (area === 'beds' ? 'Leitos' : 'Atendimento') +
                (reason === 'Ação não suportada.'
                  ? ': a versão chamada do gateway ainda não oferece esta consulta.'
                  : status === 403
                    ? ': acesso operacional não autorizado. Verifique o vínculo e a concessão vigente da unidade.'
                    : ': leitura indisponível no momento' +
                      (status ? ' (HTTP ' + status + ')' : '') +
                      '. Nenhum total foi presumido para esta área.'),
            };
          }
          if (data.error)
            return {
              area,
              complete: false,
              error: (area === 'beds' ? 'Leitos' : 'Atendimento') + ': ' + data.error,
            };
          const expected =
            area === 'beds' ? ['BedOccupancy'] : ['ClinicalVisit', 'CareAppointment'];
          if (
            data.complete !== true ||
            data.organizationId !== context.organizationId ||
            data.unitId !== context.unitId ||
            data.area !== area ||
            !Array.isArray(data.metrics) ||
            data.metrics.length !== expected.length ||
            expected.some(
              (entity) => data.metrics.filter((row) => row.entity === entity).length !== 1,
            ) ||
            data.metrics.some(
              (row) =>
                ![row.count, row.uncertain].every(
                  (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2000,
                ),
            )
          )
            throw new CortexError('Contagem assistencial incompleta ou fora do escopo.', 503);
          return {
            area,
            complete: true,
            asOf: data.asOf,
            metrics: data.metrics.map(({ entity, label, count, uncertain }) => ({
              entity,
              label,
              count,
              uncertain,
            })),
          };
        }),
      );
      return;
    }
    await prepareEntities(dependenciesFor(tool, context));
    if (reference) await prepareReference(reference);
    if (
      tool === 'system.support' &&
      reference?.entity === 'Process' &&
      has(context, 'purchase.read')
    ) {
      const process = (raw.Process || []).find((row) => row.id === reference.id);
      if (!process || process.process_type !== 'purchase') return;
      const common = { organization_id: context.organizationId, unit_id: context.unitId };
      if (process.current_stage === 'supplier_documents') {
        const documents = await readAll(
          db.ProcessDocument,
          { ...common, process_id: process.id, category: 'purchase_supplier_document' },
          'id',
          [
            'id',
            'organization_id',
            'unit_id',
            'process_id',
            'document_type',
            'status',
            'expiry_date',
          ],
          200,
        );
        workflowDiagnostic = {
          complete: true,
          documents: documents.filter((row) => sameScope(context, row)),
        };
        readLog.push('ProcessDocument');
      }
      if (process.current_stage === 'awaiting_attestation') {
        const [receiptRows, mapRows] = await Promise.all([
          readAll(
            db.InventoryPurchaseReceipt,
            { ...common, purchase_process_id: process.id, status: 'posted' },
            'id',
            [
              'id',
              'organization_id',
              'unit_id',
              'purchase_process_id',
              'status',
              'match_status',
              'review_status',
            ],
            200,
          ),
          readAll(
            db.QuotationMap,
            { ...common, process_id: process.id, process_type: 'purchase', status: 'approved' },
            'id',
            [
              'id',
              'organization_id',
              'unit_id',
              'process_id',
              'status',
              'selected_quotation_id',
              'generated_at',
            ],
            200,
          ),
        ]);
        const receipts = receiptRows
          .filter(
            (row) =>
              sameScope(context, row) &&
              row.purchase_process_id === process.id &&
              row.status === 'posted',
          )
          .map((row) =>
            pick(row, ['purchase_process_id', 'status', 'match_status', 'review_status']),
          );
        const maps = mapRows
          .filter(
            (row) =>
              sameScope(context, row) && row.process_id === process.id && row.status === 'approved',
          )
          .map((row) =>
            pick(row, ['process_id', 'status', 'selected_quotation_id', 'generated_at']),
          );
        const dates = maps.map((row) => Date.parse(row.generated_at || ''));
        const mapComplete =
          maps.length <= 1 ||
          (dates.every(Number.isFinite) &&
            dates.filter((date) => date === Math.max(...dates)).length === 1);
        const map = mapComplete ? selectedPurchaseMap(maps) || null : null;
        let quotation = null;
        if (map?.selected_quotation_id) {
          const quotations = await readAll(
            db.Quotation,
            { ...common, id: map.selected_quotation_id, process_id: process.id },
            'id',
            ['id', 'organization_id', 'unit_id', 'process_id', 'status'],
            1,
          );
          const row = quotations.find(
            (item) =>
              sameScope(context, item) &&
              item.id === map.selected_quotation_id &&
              item.process_id === process.id,
          );
          quotation = row ? pick(row, ['process_id', 'status']) : null;
          readLog.push('Quotation');
        }
        workflowDiagnostic = { complete: true, mapComplete, map, quotation, receipts };
        readLog.push('InventoryPurchaseReceipt', 'QuotationMap');
      }
    }
  };

  const buildMeta = () => {
    const movements = raw.InventoryMovement || [];
    const movementDates = movements
      .map((row) => String(row.occurred_at || '').slice(0, 10))
      .filter(Boolean)
      .sort();
    const historyStart = {};
    for (const row of movements) {
      if (!row.product_id || !row.occurred_at) continue;
      const day = String(row.occurred_at).slice(0, 10);
      if (!historyStart[row.product_id] || day < historyStart[row.product_id])
        historyStart[row.product_id] = day;
    }
    const windowStart = movementDates[0] || context.asOf.slice(0, 10);
    return Object.freeze({
      asOf: context.asOf,
      windowStart,
      historyStart,
      missingMonths: [],
      complete: movementDates.length > 0 && windowStart <= sixMonthsBefore(context.asOf),
      source: 'ethra_live',
    });
  };

  const read = (entity) => {
    if (!FIELDS[entity]) throw new CortexError('Consulta não cadastrada.', 403, 'tool_not_allowed');
    if (!allowed(context, entity) && entity !== 'Patient')
      throw new CortexError('Consulta fora do seu perfil.', 403, 'permission_denied');
    readLog.push(entity);
    return (raw[entity] || []).map((row) => pick(row, FIELDS[entity]));
  };

  const get = (entity, id) => {
    if (entity === 'Patient')
      throw new CortexError(
        'Paciente não pode ser aberto diretamente pelo Cortex sem episódio assistencial autorizado.',
        403,
        'clinical_context_required',
      );
    if (references.has(entity + ':' + id) && !raw[entity]) {
      if (!allowed(context, entity)) throw new CortexError('Consulta fora do perfil.', 403);
      readLog.push(entity);
      const row = references.get(entity + ':' + id);
      return row ? pick(row, FIELDS[entity]) : null;
    }
    return read(entity).find((row) => row.id === id) || null;
  };

  const catalog = () => {
    if (!has(context, 'inventory.read') && !has(context, 'purchase.read'))
      throw new CortexError(
        'Catálogo de suprimentos fora do seu perfil.',
        403,
        'permission_denied',
      );
    return (raw.InventoryProduct || []).map((row) => pick(row, FIELDS.InventoryProduct));
  };

  const procurement = (productId) => {
    if (!has(context, 'purchase.read') && !has(context, 'inventory.read'))
      throw new CortexError('Dados de suprimentos fora do seu perfil.', 403, 'permission_denied');
    const receiptLines = (raw.InventoryPurchaseReceiptLine || []).filter(
      (row) => row.product_id === productId && row.status === 'posted',
    );
    const linkedItemIds = new Set(receiptLines.map((row) => row.purchase_item_id).filter(Boolean));
    const items = (raw.PurchaseItem || [])
      .filter((row) => linkedItemIds.has(row.id) && row.status === 'active')
      .map((row) => pick(row, ['process_id', 'description', 'quantity', 'unit', 'status']));
    const links = items.map((row) => ({
      product_id: productId,
      purchase_item_id: row.id,
      factor: 1,
      unit: row.unit,
      status: 'verified',
    }));
    const processIds = new Set(items.map((row) => row.process_id));
    const visibleProcesses = processes
      .filter((row) => processIds.has(row.id))
      .map((row) => pick(row, FIELDS.Process));
    const visibleIds = new Set(visibleProcesses.map((row) => row.id));
    return {
      items: items.filter((row) => visibleIds.has(row.process_id)),
      links,
      processes: visibleProcesses,
      movements: (raw.ProcessMovement || [])
        .filter(
          (row) =>
            visibleIds.has(row.process_id) &&
            row.signature_id &&
            row.organization_id === context.organizationId &&
            row.unit_id === context.unitId,
        )
        .map((row) =>
          pick(row, [
            'process_id',
            'to_stage',
            'from_stage',
            'occurred_at',
            'signature_id',
            'from_department_id',
            'to_department_id',
          ]),
        ),
      receipts: (raw.InventoryPurchaseReceipt || [])
        .filter((row) => visibleIds.has(row.purchase_process_id) && row.status === 'posted')
        .map((row) => pick(row, ['purchase_process_id', 'status', 'received_at'])),
      receiptLines: receiptLines
        .filter((row) => visibleIds.has(row.purchase_process_id))
        .map((row) =>
          pick(row, [
            'receipt_id',
            'purchase_process_id',
            'purchase_item_id',
            'product_id',
            'quantity_received',
            'status',
          ]),
        ),
      linkageComplete: false,
    };
  };

  const processLinks = (processId) => {
    const process = processes.find((row) => row.id === processId);
    if (!process) throw new CortexError(SAFE_UNAVAILABLE, 404, 'not_visible');
    const movements = (raw.ProcessMovement || [])
      .filter(
        (row) =>
          row.process_id === processId &&
          row.organization_id === context.organizationId &&
          row.unit_id === context.unitId &&
          row.signature_id,
      )
      .map((row) =>
        pick(row, [
          'process_id',
          'from_department_id',
          'to_department_id',
          'from_stage',
          'to_stage',
          'occurred_at',
          'signature_id',
        ]),
      );
    const contracts = has(context, 'contracts.read')
      ? (raw.Contract || [])
          .filter((row) => row.process_id === processId)
          .map((row) => pick(row, FIELDS.Contract))
      : [];
    const finance = has(context, 'finance.read')
      ? (raw.FinancialTitle || [])
          .filter((row) => row.process_id === processId)
          .map((row) => pick(row, FIELDS.FinancialTitle))
      : [];
    return {
      process: pick(process, FIELDS.Process),
      movements,
      contracts,
      finance,
      maySeeContracts: has(context, 'contracts.read'),
      maySeeFinance: has(context, 'finance.read'),
    };
  };

  const patientIdentity = (visit) => {
    const visitId = visit?.visit_id || visit?.id;
    const visibleVisit = (raw.ClinicalVisit || []).find((row) => row.id === visitId);
    const visibleAppointment = (raw.CareAppointment || []).find((row) => row.id === visit?.id);
    const patientId = visibleVisit?.patient_id || visibleAppointment?.patient_id;
    if (!patientId) return null;
    const row = (raw.Patient || []).find((patient) => patient.id === patientId);
    return row ? pick(row, FIELDS.Patient) : null;
  };

  const ref = (entity, row, fields = []) => ({
    key: `${entity}:${row.id}`,
    entity,
    id: row.id,
    label: sourceLabel(entity, row),
    unitId: row.unit_id || context.unitId,
    asOf: context.asOf,
    datasetVersion: context.datasetVersion,
    fields,
    origin: 'ethra_live',
    route: { entity, id: row.id },
  });

  return Object.freeze({
    mode: 'host',
    context,
    get meta() {
      return buildMeta();
    },
    prepare,
    prepareReference,
    read,
    get,
    catalog,
    procurement,
    processLinks,
    patientIdentity,
    ref,
    readLog,
    workflowDiagnostic: () => structuredClone(workflowDiagnostic),
    presence: () => {
      if (!has(context, 'care.presence')) throw new CortexError('Consulta fora do perfil.', 403);
      presenceSnapshots
        .filter((row) => row.complete)
        .forEach((row) => row.metrics.forEach((metric) => readLog.push(metric.entity)));
      return structuredClone(presenceSnapshots);
    },
    graphLinks(sources = []) {
      const keys = new Set(sources.map((row) => row.entity + ':' + row.id));
      const links = [];
      for (const [entity, field, target] of CORTEX_RELATIONS) {
        for (const source of sources.filter((row) => row.entity === entity)) {
          const row =
            (raw[entity] || []).find((row) => row.id === source.id) ||
            references.get(entity + ':' + source.id);
          if (row && typeof row[field] === 'string' && keys.has(target + ':' + row[field]))
            links.push({ from: entity + ':' + row.id, field, to: target + ':' + row[field] });
        }
      }
      return links.slice(0, 200);
    },
    clinicalAuditRows(sources = []) {
      const patientIds = new Set(
        sources.filter((source) => source.entity === 'Patient').map((source) => source.id),
      );
      return [...patientIds].map((patientId) => {
        const visit = (raw.ClinicalVisit || []).find((row) => row.patient_id === patientId);
        return { patient_id: patientId, visit_id: visit?.id || '' };
      });
    },
    resolveProduct(query, reference) {
      const rows = catalog();
      if (reference?.entity === 'InventoryProduct')
        return rows.filter((row) => row.id === reference.id);
      const q = normalize(query);
      if (!q) return [];
      const exact = rows.filter(
        (row) => normalize(row.code) === q || normalize(row.description) === q || row.id === query,
      );
      if (exact.length) return exact;
      return rows.filter((row) => {
        const name = normalize(`${row.code} ${row.description}`);
        return q
          .split(/\s+/)
          .filter(Boolean)
          .every((part) => name.includes(part));
      });
    },
  });
}
