import { sessionAccess, requireUnit, readAll, has, deny } from './unitAccess.ts';

// Read-only administrative projection: never changes clinical/financial sources.
export async function accountabilityWorkspace(db: any, user: any, body: any) {
  const access = await sessionAccess(db, user, body.previewPermissions);
  if (!has(access.permissions, 'screen.reports') && !has(access.permissions, 'screen.governance'))
    throw deny('Seu perfil não permite consultar prestação de contas.');
  const unit = requireUnit(access, body.unitId);
  const scoped = { organization_id: unit.organization_id, unit_id: unit.id };
  const org = { organization_id: unit.organization_id };
  const pick = (row: any, fields: string[]) =>
    Object.fromEntries(fields.map((key) => [key, row[key] ?? '']));
  const [
    contracts,
    payments,
    titles,
    settlements,
    reconciliations,
    partnerships,
    funding,
    allocations,
  ] = await Promise.all([
    readAll(db.Contract, scoped),
    readAll(db.ContractPayment, scoped),
    readAll(db.FinancialTitle, scoped),
    readAll(db.FinancialSettlement, scoped),
    readAll(db.ContractProductionReconciliation, scoped),
    readAll(db.Partnership, org),
    readAll(db.FundingSource, org),
    readAll(db.GovernanceAllocation, scoped),
  ]);
  const contractRows = contracts.filter((row: any) => row.contract_number !== 'DEMO-001/2026');
  const contractIds = new Set(contractRows.map((row: any) => row.id));
  const visibleTitles = titles.filter(
    (row: any) => !row.contract_id || contractIds.has(row.contract_id),
  );
  const titleIds = new Set(visibleTitles.map((row: any) => row.id));
  const posted = settlements.filter(
    (row: any) => titleIds.has(row.title_id) && row.status === 'posted',
  );
  const organizationReference = (rows: any[]) =>
    rows.filter((row) => !row.unit_id || row.unit_id === unit.id);
  return {
    complete: true,
    unit: pick(unit, ['id', 'organization_id', 'code', 'name']),
    contracts: contractRows.map((row: any) =>
      pick(row, [
        'id',
        'contract_number',
        'supplier_name',
        'status',
        'start_date',
        'signature_date',
      ]),
    ),
    payments: payments
      .filter((row: any) => contractIds.has(row.contract_id))
      .map((row: any) =>
        pick(row, [
          'id',
          'contract_id',
          'competence',
          'payment_date',
          'status',
          'invoice_value',
          'paid_value',
          'financial_title_id',
        ]),
      ),
    titles: visibleTitles.map((row: any) =>
      pick(row, [
        'id',
        'title_number',
        'title_type',
        'origin_type',
        'origin_entity_id',
        'process_id',
        'protocol_number',
        'contract_id',
        'billing_batch_id',
        'supplier_name',
        'competence',
        'net_value',
        'settled_value',
        'open_value',
        'status',
        'funding_source_id',
        'partnership_id',
        'work_plan_id',
        'goal_id',
      ]),
    ),
    settlements: posted.map((row: any) =>
      pick(row, ['id', 'title_id', 'title_type', 'settlement_date', 'amount', 'status']),
    ),
    production: reconciliations
      .filter((row: any) => contractIds.has(row.contract_id))
      .map((row: any) => ({
        ...pick(row, [
          'id',
          'contract_id',
          'supplier_name',
          'competence',
          'finance_payment_id',
          'production_value',
          'reference_value',
          'status',
        ]),
        billing_event_ids: row.billing_event_ids || [],
        contract_billing_entry_ids: row.contract_billing_entry_ids || [],
        financial_title_id:
          visibleTitles.find(
            (title: any) =>
              title.origin_type === 'contract' && title.origin_entity_id === row.finance_payment_id,
          )?.id || '',
      })),
    partnerships: organizationReference(partnerships).map((row: any) =>
      pick(row, ['id', 'instrument_number', 'status']),
    ),
    funding: organizationReference(funding).map((row: any) =>
      pick(row, ['id', 'name', 'status', 'partnership_id']),
    ),
    allocations: allocations.map((row: any) =>
      pick(row, [
        'id',
        'partnership_id',
        'work_plan_id',
        'goal_id',
        'funding_source_id',
        'source_entity_type',
        'source_entity_id',
        'reference_number',
        'allocated_value',
        'created_at',
      ]),
    ),
  };
}
