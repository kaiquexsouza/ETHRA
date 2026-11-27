// OFFLINE UI FIXTURE. No credentials, network client or persistent records.
const scope = { organization_id: 'ux-org', unit_id: 'ux-unit', status: 'active' };
export const actor = {
  id: 'ux-user',
  organization_id: 'ux-org',
  department_id: 'ux-dept',
  full_name: 'Revisão UX · cenário fictício',
  role: 'admin',
  status: 'active',
};
const now = new Date();
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i + 1));
const catalogue = many(60, (i) => ({
  ...scope,
  id: `catalog-${i}`,
  code: `030101${String(i).padStart(4, '0')}`,
  name: `[DEMO UX] Procedimento de conferência ${i}`,
  coding_system: 'SIGTAP',
  version: month,
  value: 10,
  compatibility_rules: {
    value_sa: 10,
    value_sh: 0,
    value_sp: 0,
    allowed_cbos: ['225125'],
    cbo_names: { 225125: 'Médico clínico' },
    registration_names: ['BPA (Individualizado)'],
    group_code: '03',
    group_name: 'Procedimentos clínicos',
    subgroup_code: '0301',
    subgroup_name: 'Consultas',
    source_transport: 'fixture',
    official_provenance_verified: false,
  },
}));
const fixture = {
  Organization: [{ id: 'ux-org', name: 'Instituição [DEMO UX]', status: 'active' }],
  Unit: [
    {
      ...scope,
      id: 'ux-unit',
      code: 'DEMO',
      name: 'Unidade fictícia de revisão de interface',
      cnes: '0000000',
    },
    { ...scope, id: 'ux-unit-2', code: 'DEMO 2', name: 'Outra unidade fictícia', cnes: '0000001' },
  ],
  Department: [{ ...scope, id: 'ux-dept', name: 'Setor de demonstração', approval_mode: 'none' }],
  User: [actor],
  Supplier: many(40, (i) => ({
    ...scope,
    id: 'supplier-' + i,
    legal_name: `[DEMO UX] Prestador ${i}`,
    cnpj: '00000000000000',
    business_scopes: ['purchase', 'contracting'],
    registry_lookup_status: 'pending',
  })),
  Contract: many(28, (i) => ({
    ...scope,
    id: 'contract-' + i,
    contract_number: `DEMO-UX-${i}`,
    subject: 'Contrato fictício para revisão visual',
    supplier_id: 'supplier-1',
    supplier_name: '[DEMO UX] Prestador 1',
    supplier_cnpj: '00000000000000',
    start_date: '2026-01-01',
    end_date: '2099-12-31',
    signature_date: '2026-01-01',
    original_value: 12000,
    current_value: 12000,
    monthly_value: 1000,
    payment_frequency: 'monthly',
    process_id: 'process-1',
  })),
  ContractPayment: many(27, (i) => ({
    ...scope,
    id: 'payment-' + i,
    contract_id: 'contract-1',
    competence: month,
    invoice_value: 10,
    paid_value: 0,
    status: 'pending',
    created_at: '2026-09-15T12:00:00Z',
    created_by_name: '[DEMO UX]',
  })),
  ContractAddendum: many(12, (i) => ({
    ...scope,
    id: 'addendum-' + i,
    contract_id: 'contract-1',
    addendum_number: `[DEMO UX] ${i}º termo`,
    addendum_type: 'term',
    signature_date: '2026-09-01',
    status: 'active',
  })),
  Process: many(35, (i) => ({
    ...scope,
    id: 'process-' + i,
    protocol_number: `DEMO-UX-${i}`,
    subject: `[DEMO UX] Solicitação de compra ${i}`,
    description:
      'Necessidade fictícia usada exclusivamente para validar apresentação da interface.',
    requester_name: '[DEMO UX] Solicitante',
    requester_user_id: actor.id,
    requester_department_id: 'ux-dept',
    target_department_id: 'ux-dept',
    current_department_id: 'ux-dept',
    current_responsible_user_id: actor.id,
    coordinator_name: '[DEMO UX] Chefia',
    coordinator_user_id: actor.id,
    coordinator_approval_status: 'approved',
    process_type: 'purchase',
    year: now.getFullYear(),
    current_stage: 'closed',
    status: i === 2 ? 'in_progress' : i === 3 ? 'pending_coordinator_approval' : 'completed',
    priority: 'normal',
    opened_at: '2026-09-01T12:00:00Z',
    last_movement_at: '2026-09-15T12:00:00Z',
  })),
  ProcessMovement: many(24, (i) => ({
    ...scope,
    id: 'movement-' + i,
    process_id: 'process-1',
    movement_type: 'created',
    occurred_at: '2026-09-15T12:00:00Z',
    user_name: '[DEMO UX]',
    note: 'Andamento fictício de revisão visual.',
  })),
  Patient: [
    {
      ...scope,
      id: 'patient-1',
      full_name: 'Paciente FICTÍCIO de revisão UX',
      medical_record_number: 'DEMO-UX-001',
      birth_date: '2000-01-01',
      cns: '000000000000000',
    },
  ],
  ClinicalVisit: [
    {
      ...scope,
      id: 'visit-1',
      patient_id: 'patient-1',
      visit_number: 'DEMO-ATD-001',
      visit_type: 'outpatient',
      status: 'in_progress',
      started_at: '2026-09-15T12:00:00Z',
      reason: 'Cenário fictício',
    },
  ],
  ClinicalRecord: many(24, (i) => ({
    ...scope,
    id: 'record-' + i,
    patient_id: 'patient-1',
    visit_id: 'visit-1',
    record_type: i === 1 ? 'allergy' : 'medical_note',
    content:
      i === 1
        ? { substance: 'ALERGIA FICTÍCIA DE TESTE', text: 'Não usar clinicamente' }
        : { text: 'Registro fictício exclusivamente para revisão visual.' },
    author_name: '[DEMO UX]',
    signed_at: '2026-09-15T12:00:00Z',
    payload_hash: 'TESTE_SEM_ASSINATURA_REAL',
  })),
  BillingEvent: many(28, (i) => ({
    ...scope,
    id: 'event-' + i,
    procedure_code: catalogue[i % 60].code,
    procedure_name: catalogue[i % 60].name,
    coding_system: 'SIGTAP',
    billing_type: 'BPA_I',
    payer_type: 'SUS',
    competence: month,
    reference_competence: month,
    quantity: 1,
    unit_value: 10,
    total_value: 10,
    status: 'ready',
    professional_id: 'professional-1',
    professional_name: 'Profissional FICTÍCIO',
    supplier_id: 'supplier-1',
    supplier_name: '[DEMO UX] Prestador 1',
    specialty_id: 'specialty-1',
    specialty_name: 'Clínica',
    validation_errors: [],
    batch_id: '',
  })),
  BillingBatch: many(14, (i) => ({
    ...scope,
    id: 'batch-' + i,
    batch_number: `DEMO-FAT-${i}`,
    competence: month,
    billing_type: 'BPA_I',
    payer_type: 'SUS',
    status: 'validation',
    assembly_status: 'complete',
    gross_value: 100,
    total_events: 10,
  })),
  ProcedureCatalog: catalogue,
  BillingSpecialty: [
    {
      ...scope,
      id: 'specialty-1',
      name: 'Clínica',
      coding_system: 'SIGTAP',
      cbo_codes: ['225125'],
      procedure_codes: [],
    },
  ],
  RegulationRequest: many(25, (i) => ({
    ...scope,
    id: 'reg-' + i,
    request_number: `DEMO-REG-${i}`,
    request_type: 'consultation',
    specialty: 'Clínica',
    priority: i === 1 ? 'urgent' : 'elective',
    status: 'waiting',
    mira_status: 'pending',
    requested_at: '2026-09-15T12:00:00Z',
    clinical_summary: 'Solicitação fictícia, sem dados clínicos reais.',
  })),
  InventoryLocation: [
    {
      ...scope,
      id: 'stock-1',
      code: 'DEMO',
      name: 'Almoxarifado fictício',
      location_type: 'central',
    },
  ],
  InventoryProduct: many(50, (i) => ({
    ...scope,
    id: 'product-' + i,
    code: 'DEMO-' + i,
    description: '[DEMO UX] Material ' + i,
    unit: 'UN',
  })),
  InventoryMovement: many(42, (i) => ({
    ...scope,
    id: 'stockmove-' + i,
    product_id: 'product-1',
    movement_type: 'receipt',
    destination_location_id: 'stock-1',
    quantity: 2,
    total_value: 20,
    occurred_at: '2026-09-15T12:00:00Z',
    performed_by_name: '[DEMO UX]',
  })),
  UnitOfMeasure: [{ ...scope, id: 'uom-1', code: 'UN', name: 'Unidade' }],
};
const clone = (x) => JSON.parse(JSON.stringify(x));
function matches(row, q) {
  return Object.entries(q || {}).every(([k, v]) =>
    k === '$and'
      ? v.every((x) => matches(row, x))
      : k === '$or'
        ? v.some((x) => matches(row, x))
        : v && typeof v === 'object'
          ? '$in' in v
            ? v.$in.includes(row[k])
            : '$nin' in v
              ? !v.$nin.includes(row[k])
              : true
          : row[k] === v,
  );
}
const rejectWrite = () => {
  globalThis.__uxWrites = (globalThis.__uxWrites || 0) + 1;
  throw new Error('Escrita desabilitada no teste visual isolado.');
};
export const base44 = {
  entities: new Proxy(
    {},
    {
      get: (_, entity) => ({
        list: async (_sort, limit = 999, skip = 0) =>
          clone((fixture[entity] || []).slice(skip, skip + limit)),
        filter: async (q, _sort, limit = 999, skip = 0) =>
          clone((fixture[entity] || []).filter((r) => matches(r, q)).slice(skip, skip + limit)),
        create: rejectWrite,
        update: rejectWrite,
        delete: rejectWrite,
        bulkCreate: rejectWrite,
      }),
    },
  ),
  auth: { me: async () => actor, isAuthenticated: async () => true, logout: () => {} },
  functions: {
    invoke: async (name, body = {}) => {
      const a = body.action;
      globalThis.__uxCalls ??= [];
      globalThis.__uxCalls.push(name + ':' + a);
      let data = {};
      if (name === 'cnpjLookup') data = { configured: false };
      else if (a === 'list_units') data = { units: fixture.Unit };
      else if (a === 'list_events') data = { events: fixture.BillingEvent };
      else if (a === 'list_batches') data = { batches: fixture.BillingBatch };
      else if (a === 'list_catalogue')
        data = { procedures: catalogue.map((r) => ({ ...r, estimated_value: 10 })) };
      else if (a === 'professional_choices')
        data = { choices: [], specialties: fixture.BillingSpecialty, unavailable: 0 };
      else if (a === 'finance_dashboard' && name === 'contractFinanceGateway')
        data = {
          competence: month,
          units: fixture.Unit,
          contracts: fixture.Contract.map((c, i) => ({
            ...c,
            financial_model: i % 2 ? 'monthly_ceiling' : 'production_no_ceiling',
            monthly_ceiling: i % 2 ? 800 : 0,
            billing_reconciliation_enabled: true,
          })),
          payments: [],
          reconciliations: fixture.Contract.slice(0, 8).map((c, i) => ({
            id: `recon-${i}`,
            contract_id: c.id,
            supplier_name: c.supplier_name,
            competence: month,
            procedure_count: 20 + i,
            production_value: 500 + i * 80,
            monthly_ceiling: i % 2 ? 800 : 0,
            overage_value: i % 2 && 500 + i * 80 > 800 ? 500 + i * 80 - 800 : 0,
            status: 'reconciled',
            summary: `[DEMO UX] Competência conciliada com produção fictícia para validar o painel financeiro.`,
          })),
        };
      else if (a === 'preflight')
        data = {
          purpose: 'CONFERENCIA_INTERNA_NAO_TRANSMITIR',
          events: 28,
          eligible: 28,
          errors: 0,
          estimated_value: 280,
          instruments: [
            {
              instrument: 'BPA_I',
              events: 28,
              with_issues: 0,
              in_batches: 0,
              estimated_value: 280,
            },
          ],
          references: [{ type: 'SIGTAP', competence: month, loaded: true }],
          issues: [],
          reported_accepted_value: 0,
          reported_denied_value: 0,
        };
      else if (a === 'cockpit')
        data = {
          sources: [],
          issues: [],
          imports: [],
          references: [],
          transmissions: [],
          profiles: [],
          competences: [],
          competence: null,
          summary: {},
        };
      else if (a === 'search_patients') data = { patients: fixture.Patient };
      else if (a === 'get_patient') data = { patient: fixture.Patient[0] };
      else if (a === 'list_visits') data = { visits: fixture.ClinicalVisit };
      else if (a === 'list_records') data = { records: fixture.ClinicalRecord };
      else if (a === 'list' && name === 'regulationGateway')
        data = { requests: fixture.RegulationRequest };
      else if (a === 'list' && name === 'privacyGateway')
        data = { activities: [], cases: [], incidents: [], policies: [] };
      else if (a === 'professional_workspace')
        data = {
          professionals: [],
          engagements: [],
          specialties: fixture.BillingSpecialty,
          units: fixture.Unit,
          suppliers: fixture.Supplier,
          contracts: fixture.Contract,
          users: [actor],
        };
      else throw new Error('Ação não permitida pelo fixture visual: ' + name + ':' + a);
      return { data: clone(data) };
    },
  },
  integrations: { Core: new Proxy({}, { get: () => rejectWrite }) },
};
