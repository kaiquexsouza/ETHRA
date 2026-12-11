import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

import { accountabilityWorkspace } from './reporting.ts';

const nowIso = () => new Date().toISOString();
const money = (value: any) => Math.round(Number(value || 0) * 100) / 100;
const OPEN_TITLE_STATUSES = [
  'provisioned',
  'pending_documents',
  'ready',
  'approved',
  'partial',
  'overdue',
];
const HISTORY_TITLE_STATUSES = ['paid', 'received', 'cancelled'];
const clamp = (value: any, min: number, max: number) =>
  Math.min(max, Math.max(min, Number(value || min)));

function financialSearchText(row: any) {
  return [
    row.title_number,
    row.document_number,
    row.supplier_name,
    row.supplier_cnpj,
    row.payer_name,
    row.protocol_number,
    row.amendment_code,
    row.funding_source_name,
  ]
    .join(' ')
    .toLocaleLowerCase('pt-BR');
}

function financeSummary(rows: any[], today: string) {
  const active = rows.filter((row: any) => row.status !== 'cancelled');
  const payable = active.filter((row: any) => row.title_type === 'payable');
  const receivable = active.filter((row: any) => row.title_type === 'receivable');
  return {
    open_payable: money(
      payable.reduce((sum: number, row: any) => sum + Number(row.open_value || 0), 0),
    ),
    open_receivable: money(
      receivable.reduce((sum: number, row: any) => sum + Number(row.open_value || 0), 0),
    ),
    overdue_payable: money(
      payable
        .filter(
          (row: any) =>
            Number(row.open_value || 0) > 0 && row.due_date && String(row.due_date) < today,
        )
        .reduce((sum: number, row: any) => sum + Number(row.open_value || 0), 0),
    ),
    amendment_open: money(
      payable
        .filter((row: any) => row.amendment_id && Number(row.open_value || 0) > 0)
        .reduce((sum: number, row: any) => sum + Number(row.open_value || 0), 0),
    ),
    open_count: active.length,
  };
}

function stableJson(value: any) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => stableJson(item)).join(',') + ']';
  return (
    '{' +
    Object.keys(value)
      .sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => JSON.stringify(key) + ':' + stableJson(value[key]))
      .join(',') +
    '}'
  );
}
async function sha256(value: any) {
  const bytes = new TextEncoder().encode(stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
async function auditSettlement(
  db: any,
  user: any,
  title: any,
  settlement: any,
  status: string,
  commandId = '',
) {
  const signedAt = nowIso();
  const snapshot = {
    financial_title_id: title.id,
    title_number: title.title_number,
    title_type: title.title_type,
    origin_type: title.origin_type,
    origin_entity_id: title.origin_entity_id,
    amount: settlement.amount,
    settlement_date: settlement.settlement_date,
    financial_account_id: settlement.financial_account_id || '',
    payment_method: settlement.payment_method || '',
    resulting_status: status,
    amendment_id: title.amendment_id || '',
    funding_source_id: title.funding_source_id || '',
  };
  const payloadHash = await sha256(snapshot);
  const signature = await db.ActionSignature.create({
    organization_id: title.organization_id,
    unit_id: title.unit_id,
    entity_type: 'financial',
    entity_id: title.id,
    process_id: title.process_id || '',
    movement_id: '',
    action_type:
      title.title_type === 'payable' ? 'financial_payment_settled' : 'financial_receipt_settled',
    action_label:
      title.title_type === 'payable' ? 'Baixa de conta a pagar' : 'Baixa de conta a receber',
    user_id: user.id,
    user_name: user.full_name || user.email,
    user_email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement:
      'Baixa financeira registrada por ' +
      (user.full_name || user.email) +
      ' em sessão autenticada na Plataforma ETHRA.',
    payload_hash: payloadHash,
    snapshot,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const event = {
    organization_id: title.organization_id,
    unit_id: title.unit_id,
    event_type:
      title.title_type === 'payable' ? 'financial_payment_settled' : 'financial_receipt_settled',
    entity_type: 'financial_title',
    entity_id: title.id,
    process_id: title.process_id || '',
    command_id: commandId,
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    actor_email: user.email || '',
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: title.title_type === 'payable' ? 'Baixa de conta a pagar' : 'Baixa de conta a receber',
    snapshot,
  };
  await appendLedgerEvent(db, event);
  return signature;
}

async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({
      id: user.access_profile_id,
      organization_id: user.organization_id,
      status: 'active',
    })
  )[0];
  return profile?.permissions || [];
}
const has = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);

async function allowedUnitIds(db: any, user: any) {
  if (user.role === 'admin') return null;
  const links = await db.UserUnit.filter({
    user_id: user.id,
    organization_id: user.organization_id,
    status: 'active',
  });
  return new Set(links.map((row: any) => row.unit_id));
}

async function resolveOrganization(db: any, user: any, unitId = '') {
  if (unitId) {
    const unit = (await db.Unit.filter({ id: unitId, status: 'active' }))[0];
    if (!unit) throw new Error('Unidade não localizada.');
    if (user.role !== 'admin') {
      const allowed = await allowedUnitIds(db, user);
      if (user.organization_id !== unit.organization_id || !allowed?.has(unit.id))
        throw Object.assign(new Error('Sem acesso à unidade selecionada.'), { status: 403 });
    }
    return { organizationId: unit.organization_id, unit };
  }
  if (user.organization_id) return { organizationId: user.organization_id, unit: null };
  const unit = (await db.Unit.filter({ status: 'active' }))[0];
  return { organizationId: unit?.organization_id || '', unit: null };
}

function normalizeTitleStatus(
  openValue: number,
  settled: number,
  titleType: string,
  sourceStatus = '',
) {
  if (sourceStatus === 'cancelled') return 'cancelled';
  if (openValue <= 0) return titleType === 'receivable' ? 'received' : 'paid';
  if (settled > 0) return 'partial';
  return 'ready';
}

function allocationReferenceDate(payment: any) {
  if (payment?.competence && /^\d{4}-\d{2}$/.test(payment.competence))
    return `${payment.competence}-01`;
  if (payment?.reference_date) return String(payment.reference_date).slice(0, 10);
  if (payment?.payment_date) return String(payment.payment_date).slice(0, 10);
  if (payment?.created_at) return String(payment.created_at).slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function allocationForDate(allocations: any[], contractId: string, date: string) {
  return (
    allocations
      .filter(
        (row: any) =>
          row.contract_id === contractId &&
          row.status === 'active' &&
          row.effective_from <= date &&
          (!row.effective_to || row.effective_to >= date),
      )
      .sort((a: any, b: any) =>
        String(b.effective_from).localeCompare(String(a.effective_from)),
      )[0] || null
  );
}

function previousDay(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

async function auditFundingAllocation(
  db: any,
  user: any,
  contract: any,
  allocation: any,
  commandId: string,
) {
  const signedAt = nowIso();
  const snapshot = {
    contract_id: contract.id,
    contract_number: contract.contract_number,
    funding_allocation_id: allocation.id,
    funding_source_id: allocation.funding_source_id,
    parliamentary_amendment_id: allocation.parliamentary_amendment_id || '',
    financial_account_id: allocation.financial_account_id || '',
    effective_from: allocation.effective_from,
    effective_to: allocation.effective_to || '',
    reason: allocation.reason || '',
  };
  const payloadHash = await sha256(snapshot);
  const signature = await db.ActionSignature.create({
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    entity_type: 'financial',
    entity_id: allocation.id,
    process_id: contract.process_id || '',
    movement_id: '',
    action_type: 'contract_funding_allocation_changed',
    action_label: 'Alteração da fonte de pagamento do contrato',
    user_id: user.id,
    user_name: user.full_name || user.email,
    user_email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement:
      'Vinculação financeira registrada por ' +
      (user.full_name || user.email) +
      ' em sessão autenticada na Plataforma ETHRA.',
    payload_hash: payloadHash,
    snapshot,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledger = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: 'contract_funding_allocation_changed',
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    command_id: commandId,
    actor_user_id: user.id,
    actor_name: user.full_name || user.email,
    actor_email: user.email || '',
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: 'Alteração da fonte de pagamento do contrato',
    snapshot,
  };
  await appendLedgerEvent(db, ledger);
  return signature;
}

async function fundingSnapshot(
  db: any,
  process: any,
  contract: any = null,
  financialSource: any = null,
  existingTitle: any = null,
  allocation: any = null,
  lockFinancialSource = false,
  fundingById: Map<string, any> | null = null,
  amendmentById: Map<string, any> | null = null,
) {
  const fundingSourceId = lockFinancialSource
    ? (existingTitle?.funding_source_id ?? financialSource?.funding_source_id ?? '')
    : allocation?.funding_source_id ||
      financialSource?.funding_source_id ||
      contract?.funding_source_id ||
      process?.funding_source_id ||
      '';
  const amendmentId = lockFinancialSource
    ? (existingTitle?.amendment_id ?? financialSource?.parliamentary_amendment_id ?? '')
    : allocation?.parliamentary_amendment_id ||
      financialSource?.parliamentary_amendment_id ||
      contract?.parliamentary_amendment_id ||
      process?.parliamentary_amendment_id ||
      '';
  const funding = fundingSourceId
    ? fundingById?.get(fundingSourceId) ||
      (await db.FundingSource.filter({ id: fundingSourceId }))[0]
    : null;
  const effectiveAmendmentId = amendmentId || funding?.parliamentary_amendment_id || '';
  const amendment = effectiveAmendmentId
    ? amendmentById?.get(effectiveAmendmentId) ||
      (await db.ParliamentaryAmendment.filter({ id: effectiveAmendmentId }))[0]
    : null;
  return {
    funding_source_id: funding?.id || fundingSourceId,
    funding_source_name: funding?.name || '',
    amendment_id: amendment?.id || amendmentId,
    amendment_code: amendment?.code || '',
    amendment_purpose: amendment?.purpose || '',
    funding_destination_confirmed: lockFinancialSource
      ? Boolean(
          existingTitle?.funding_destination_confirmed ??
            financialSource?.funding_destination_confirmed ??
            false,
        )
      : Boolean(
          allocation?.funding_destination_confirmed ||
            financialSource?.funding_destination_confirmed ||
            existingTitle?.funding_destination_confirmed ||
            contract?.funding_destination_confirmed ||
            process?.funding_destination_confirmed,
        ),
    funding_destination_note: lockFinancialSource
      ? (existingTitle?.funding_destination_note ?? financialSource?.funding_destination_note ?? '')
      : allocation?.funding_destination_note ||
        existingTitle?.funding_destination_note ||
        contract?.funding_destination_note ||
        process?.funding_destination_note ||
        '',
    partnership_id: contract?.partnership_id || process?.partnership_id || '',
    work_plan_id: contract?.work_plan_id || process?.work_plan_id || '',
    goal_id: contract?.goal_id || process?.goal_id || '',
  };
}

async function upsertTitle(db: any, payload: any, knownExisting: any = undefined) {
  const existing =
    knownExisting === undefined
      ? (
          await db.FinancialTitle.filter({
            origin_type: payload.origin_type,
            origin_entity_id: payload.origin_entity_id,
            title_type: payload.title_type,
          })
        )[0]
      : knownExisting;
  if (existing) {
    await db.FinancialTitle.update(existing.id, {
      ...payload,
      updated_at: nowIso(),
      created_at: existing.created_at,
      created_by_id: existing.created_by_id,
      created_by_name: existing.created_by_name,
    });
    return { ...existing, ...payload, updated_at: nowIso() };
  }
  return db.FinancialTitle.create({
    ...payload,
    created_at: nowIso(),
    updated_at: nowIso(),
  });
}

async function syncTitles(db: any, user: any, organizationId: string, unitId = '') {
  const allowed = await allowedUnitIds(db, user);
  const scopedQuery = unitId
    ? { organization_id: organizationId, unit_id: unitId }
    : { organization_id: organizationId };

  let contractPayments = await db.ContractPayment.filter(scopedQuery);
  let purchasePayments = await db.PurchasePayment.filter(scopedQuery);
  const billingBatches = await db.BillingBatch.filter(scopedQuery);
  const contracts = await db.Contract.filter(scopedQuery);
  const contractFundingAllocations = await db.ContractFundingAllocation.filter(scopedQuery);
  const processes = await db.Process.filter(scopedQuery);
  const financialTitles = await db.FinancialTitle.filter(scopedQuery);
  const financialSettlements = await db.FinancialSettlement.filter({
    ...scopedQuery,
    status: 'posted',
  });
  const fundingSources = await db.FundingSource.filter({ organization_id: organizationId });
  const amendments = await db.ParliamentaryAmendment.filter({ organization_id: organizationId });
  const suppliers = await db.Supplier.filter({ organization_id: organizationId });

  const purchaseProcesses = processes.filter(
    (row: any) =>
      row.process_type === 'purchase' &&
      row.current_stage === 'finance_payment' &&
      (!allowed || allowed.has(row.unit_id)),
  );
  const purchaseReceipts = purchaseProcesses.length
    ? await db.InventoryPurchaseReceipt.filter(scopedQuery)
    : [];
  const quotationMaps = purchaseProcesses.length
    ? await db.QuotationMap.filter({ ...scopedQuery, process_type: 'purchase' })
    : [];
  const quotations = purchaseProcesses.length ? await db.Quotation.filter(scopedQuery) : [];
  const contractMap = new Map(contracts.map((row: any) => [row.id, row]));
  const processMap = new Map(processes.map((row: any) => [row.id, row]));
  const supplierMap = new Map(suppliers.map((row: any) => [row.id, row]));
  const fundingById = new Map(fundingSources.map((row: any) => [row.id, row]));
  const amendmentById = new Map(amendments.map((row: any) => [row.id, row]));
  const financialTitleMap = new Map(
    financialTitles.map((row: any) => [
      `${row.origin_type}:${row.origin_entity_id}:${row.title_type}`,
      row,
    ]),
  );
  const settlementTotalByTitle = new Map<string, number>();
  for (const settlement of financialSettlements) {
    settlementTotalByTitle.set(
      settlement.title_id,
      money(
        (settlementTotalByTitle.get(settlement.title_id) || 0) + Number(settlement.amount || 0),
      ),
    );
  }
  let synced = 0;

  for (const process of purchaseProcesses) {
    const map = quotationMaps
      .filter((row: any) => row.process_id === process.id && row.status === 'approved')
      .sort(
        (a: any, b: any) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0),
      )[0];
    const quotation = quotations.find(
      (row: any) => row.id === map?.selected_quotation_id && row.status === 'selected',
    );
    if (!quotation) continue;

    const legacyPayment = purchasePayments.find(
      (row: any) =>
        row.process_id === process.id && !row.purchase_receipt_id && row.status !== 'cancelled',
    );
    if (legacyPayment) continue;

    const receipts = purchaseReceipts.filter(
      (row: any) => row.purchase_process_id === process.id && row.status === 'posted',
    );
    const structuredReceipts = receipts.filter(
      (row: any) => row.match_status || Number(row.invoice_total_value || 0) > 0,
    );

    if (structuredReceipts.length) {
      for (const receipt of structuredReceipts) {
        const released =
          receipt.match_status !== 'divergent' || receipt.review_status === 'accepted';
        if (!released) continue;

        const existing = purchasePayments.find(
          (row: any) => row.purchase_receipt_id === receipt.id && row.status !== 'cancelled',
        );
        if (existing) continue;

        const payableValue = money(
          receipt.invoice_total_value || receipt.received_total_value || 0,
        );
        if (!(payableValue > 0)) continue;

        const created = await db.PurchasePayment.create({
          organization_id: process.organization_id,
          unit_id: process.unit_id,
          process_id: process.id,
          protocol_number: process.protocol_number,
          supplier_id:
            quotation.supplier_id || map?.selected_supplier_id || receipt.supplier_id || '',
          supplier_name: quotation.supplier_name || map?.selected_supplier_name || '',
          supplier_cnpj: quotation.supplier_cnpj || '',
          quotation_map_id: map?.id || '',
          quotation_id: quotation.id,
          competence: receipt.invoice_date?.slice(0, 7) || new Date().toISOString().slice(0, 7),
          invoice_number: receipt.invoice_number || '',
          invoice_date: receipt.invoice_date || '',
          purchase_receipt_id: receipt.id,
          invoice_file_uri: receipt.invoice_file_uri || '',
          invoice_file_name: receipt.invoice_file_name || '',
          payable_value: payableValue,
          paid_value: 0,
          status: 'pending',
          proof_file_uri: '',
          proof_file_name: '',
          created_by_id: user.id,
          created_by_name: user.full_name || user.email,
          created_at: nowIso(),
          funding_source_id: process.funding_source_id || '',
          parliamentary_amendment_id: process.parliamentary_amendment_id || '',
          funding_destination_confirmed: Boolean(process.funding_destination_confirmed),
          notes:
            receipt.match_status === 'divergent'
              ? 'Obrigação criada a partir de NF recebida e divergência fiscal liberada com justificativa.'
              : 'Obrigação criada a partir da Nota Fiscal conferida no recebimento.',
        });
        purchasePayments = [...purchasePayments, created];
      }
      continue;
    }

    const existing = purchasePayments.find(
      (row: any) => row.process_id === process.id && row.status !== 'cancelled',
    );
    if (existing || !(Number(quotation.total_value || 0) > 0)) continue;

    const created = await db.PurchasePayment.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      process_id: process.id,
      protocol_number: process.protocol_number,
      supplier_id: quotation.supplier_id || map?.selected_supplier_id || '',
      supplier_name: quotation.supplier_name || map?.selected_supplier_name || '',
      supplier_cnpj: quotation.supplier_cnpj || '',
      quotation_map_id: map?.id || '',
      quotation_id: quotation.id,
      competence: new Date().toISOString().slice(0, 7),
      invoice_number: '',
      payable_value: Number(quotation.total_value || 0),
      paid_value: 0,
      status: 'pending',
      proof_file_uri: '',
      proof_file_name: '',
      created_by_id: user.id,
      created_by_name: user.full_name || user.email,
      created_at: nowIso(),
      funding_source_id: process.funding_source_id || '',
      parliamentary_amendment_id: process.parliamentary_amendment_id || '',
      funding_destination_confirmed: Boolean(process.funding_destination_confirmed),
      notes: 'Obrigação legada criada automaticamente a partir da cotação aprovada.',
    });
    purchasePayments = [...purchasePayments, created];
  }

  for (const payment of contractPayments) {
    if (payment.status === 'cancelled') continue;
    if (unitId && payment.unit_id !== unitId) continue;
    if (allowed && !allowed.has(payment.unit_id)) continue;
    const contract = contractMap.get(payment.contract_id);
    if (!contract) continue;
    const process = processMap.get(payment.process_id || contract.process_id || '');
    const supplier =
      supplierMap.get(contract.supplier_id) ||
      suppliers.find((row: any) => row.cnpj && row.cnpj === contract.supplier_cnpj);
    const existingTitle = financialTitleMap.get(`contract:${payment.id}:payable`);
    const allocationDate = allocationReferenceDate(payment);
    const settledAlready =
      Number(payment.paid_value || 0) > 0 || Number(existingTitle?.settled_value || 0) > 0;
    const allocation = settledAlready
      ? null
      : allocationForDate(contractFundingAllocations, contract.id, allocationDate);
    const funding = await fundingSnapshot(
      db,
      process,
      contract,
      payment,
      existingTitle,
      allocation,
      settledAlready,
      fundingById,
      amendmentById,
    );
    if (
      allocation &&
      !settledAlready &&
      (payment.funding_source_id !== funding.funding_source_id ||
        payment.parliamentary_amendment_id !== funding.amendment_id ||
        Boolean(payment.funding_destination_confirmed) !==
          Boolean(funding.funding_destination_confirmed))
    ) {
      await db.ContractPayment.update(payment.id, {
        funding_source_id: funding.funding_source_id,
        parliamentary_amendment_id: funding.amendment_id,
        funding_destination_confirmed: funding.funding_destination_confirmed,
      });
      payment.funding_source_id = funding.funding_source_id;
      payment.parliamentary_amendment_id = funding.amendment_id;
      payment.funding_destination_confirmed = funding.funding_destination_confirmed;
    }
    const gross = money(payment.invoice_value);
    const settled = money(payment.paid_value);
    const open = money(Math.max(0, gross - settled));
    const title = await upsertTitle(
      db,
      {
        organization_id: organizationId,
        unit_id: payment.unit_id,
        title_type: 'payable',
        origin_type: 'contract',
        origin_entity_id: payment.id,
        process_id: payment.process_id || contract.process_id || '',
        protocol_number: process?.protocol_number || '',
        contract_id: contract.id,
        billing_batch_id: '',
        supplier_id: contract.supplier_id || '',
        supplier_name: contract.supplier_name || '',
        supplier_cnpj: contract.supplier_cnpj || supplier?.cnpj || '',
        payer_name: '',
        title_number: `CTR-${contract.contract_number}-${payment.competence || 'SEM-COMP'}`,
        document_type: 'NF/Contrato',
        document_number: payment.invoice_number || '',
        competence: payment.competence || '',
        issue_date: payment.reference_date || '',
        due_date: payment.payment_date || '',
        gross_value: gross,
        discount_value: 0,
        addition_value: 0,
        withheld_tax_value: 0,
        net_value: gross,
        settled_value: settled,
        open_value: open,
        status: normalizeTitleStatus(open, settled, 'payable', payment.status),
        cost_center_code: '',
        cost_center_name: '',
        financial_group: contract.category || 'Contratos',
        ...funding,
        regularity_status_snapshot: supplier?.fiscal_regularity_status || 'pending',
        approval_status: 'approved',
        approved_by_id: payment.finance_ready_by_id || payment.created_by_id || '',
        approved_by_name: payment.finance_ready_by_name || payment.created_by_name || '',
        approved_at: payment.finance_ready_at || payment.created_at || '',
        source_snapshot: {
          source_type: payment.source_type,
          competence: payment.competence,
          funding_allocation_id: allocation?.id || '',
          funding_effective_date: allocationDate,
          invoice_value: gross,
          production_value: payment.production_value || 0,
          ceiling_value: payment.ceiling_value || 0,
          overage_value: payment.overage_value || 0,
        },
        created_by_id: payment.created_by_id || user.id,
        created_by_name: payment.created_by_name || user.full_name || user.email,
        notes: payment.notes || '',
      },
      existingTitle || null,
    );
    if (payment.financial_title_id !== title.id)
      await db.ContractPayment.update(payment.id, { financial_title_id: title.id });
    synced += 1;
  }

  for (const payment of purchasePayments) {
    if (payment.status === 'cancelled') continue;
    if (unitId && payment.unit_id !== unitId) continue;
    if (allowed && !allowed.has(payment.unit_id)) continue;
    const process = processMap.get(payment.process_id);
    const supplier =
      supplierMap.get(payment.supplier_id) ||
      suppliers.find((row: any) => row.cnpj && row.cnpj === payment.supplier_cnpj);
    const existingTitle = financialTitleMap.get(`purchase:${payment.id}:payable`);
    const purchaseSettled =
      Number(payment.paid_value || 0) > 0 || Number(existingTitle?.settled_value || 0) > 0;
    const funding = await fundingSnapshot(
      db,
      process,
      null,
      payment,
      existingTitle,
      null,
      purchaseSettled,
      fundingById,
      amendmentById,
    );
    const gross = money(payment.payable_value);
    const settled = money(payment.paid_value);
    const open = money(Math.max(0, gross - settled));
    const title = await upsertTitle(
      db,
      {
        organization_id: organizationId,
        unit_id: payment.unit_id,
        title_type: 'payable',
        origin_type: 'purchase',
        origin_entity_id: payment.id,
        process_id: payment.process_id,
        protocol_number: payment.protocol_number || process?.protocol_number || '',
        contract_id: '',
        billing_batch_id: '',
        supplier_id: payment.supplier_id || '',
        supplier_name: payment.supplier_name || '',
        supplier_cnpj: payment.supplier_cnpj || supplier?.cnpj || '',
        payer_name: '',
        title_number: `CMP-${payment.protocol_number || process?.protocol_number || payment.id.slice(-8)}-${payment.invoice_number || payment.id.slice(-6)}`,
        document_type: 'NF/Compra',
        document_number: payment.invoice_number || '',
        competence: payment.competence || '',
        issue_date: payment.invoice_date || '',
        due_date: payment.payment_date || '',
        gross_value: gross,
        discount_value: 0,
        addition_value: 0,
        withheld_tax_value: 0,
        net_value: gross,
        settled_value: settled,
        open_value: open,
        status: normalizeTitleStatus(open, settled, 'payable', payment.status),
        cost_center_code: '',
        cost_center_name: '',
        financial_group: 'Compras',
        ...funding,
        regularity_status_snapshot: supplier?.fiscal_regularity_status || 'pending',
        approval_status: 'approved',
        approved_by_id: payment.created_by_id || '',
        approved_by_name: payment.created_by_name || '',
        approved_at: payment.created_at || '',
        source_snapshot: {
          quotation_id: payment.quotation_id,
          quotation_map_id: payment.quotation_map_id,
          purchase_receipt_id: payment.purchase_receipt_id || '',
          invoice_number: payment.invoice_number || '',
          invoice_date: payment.invoice_date || '',
          invoice_file_uri: payment.invoice_file_uri || '',
          payable_value: gross,
        },
        created_by_id: payment.created_by_id || user.id,
        created_by_name: payment.created_by_name || user.full_name || user.email,
        notes: payment.notes || '',
      },
      existingTitle || null,
    );
    if (payment.financial_title_id !== title.id)
      await db.PurchasePayment.update(payment.id, { financial_title_id: title.id });
    synced += 1;
  }

  for (const batch of billingBatches) {
    if (!['processed', 'closed'].includes(batch.status)) continue;
    if (unitId && batch.unit_id !== unitId) continue;
    if (allowed && !allowed.has(batch.unit_id)) continue;
    const gross = money(batch.accepted_value || batch.gross_value || 0);
    if (!(gross > 0)) continue;
    const existingTitle = financialTitleMap.get(`billing:${batch.id}:receivable`);
    const settled = money(existingTitle ? settlementTotalByTitle.get(existingTitle.id) || 0 : 0);
    const open = money(Math.max(0, gross - settled));
    await upsertTitle(
      db,
      {
        organization_id: organizationId,
        unit_id: batch.unit_id,
        title_type: 'receivable',
        origin_type: 'billing',
        origin_entity_id: batch.id,
        process_id: '',
        protocol_number: '',
        contract_id: '',
        billing_batch_id: batch.id,
        supplier_id: '',
        supplier_name: '',
        supplier_cnpj: '',
        payer_name: batch.payer_type === 'SUS' ? 'SUS' : batch.payer_type || 'Pagador',
        title_number: `FAT-${batch.batch_number}`,
        document_type: 'Faturamento',
        ...(batch.billing_type && { billing_instrument: batch.billing_type }),
        document_number: batch.external_reference || '',
        competence: batch.competence || '',
        issue_date: batch.submitted_at?.slice(0, 10) || '',
        due_date: '',
        gross_value: gross,
        discount_value: 0,
        addition_value: 0,
        withheld_tax_value: 0,
        net_value: gross,
        settled_value: settled,
        open_value: open,
        status: normalizeTitleStatus(open, settled, 'receivable'),
        cost_center_code: '',
        cost_center_name: '',
        financial_group: 'Faturamento',
        funding_source_id: '',
        funding_source_name: '',
        amendment_id: '',
        amendment_code: '',
        amendment_purpose: '',
        funding_destination_confirmed: false,
        funding_destination_note: '',
        partnership_id: '',
        work_plan_id: '',
        goal_id: '',
        regularity_status_snapshot: '',
        approval_status: 'approved',
        approved_by_id: batch.created_by_id || '',
        approved_by_name: '',
        approved_at: batch.closed_at || batch.submitted_at || '',
        source_snapshot: {
          billing_type: batch.billing_type,
          payer_type: batch.payer_type,
          gross_value: batch.gross_value,
          accepted_value: batch.accepted_value,
          denied_value: batch.denied_value,
        },
        created_by_id: batch.created_by_id || user.id,
        created_by_name: user.full_name || user.email,
        notes: batch.notes || '',
      },
      existingTitle || null,
    );
    synced += 1;
  }

  return { synced };
}

function amendmentUsageFrom(amendments: any[], titles: any[]) {
  return amendments.map((amendment: any) => {
    const linked = titles.filter(
      (title: any) => title.amendment_id === amendment.id && title.status !== 'cancelled',
    );
    const committed = money(
      linked.reduce((sum: number, row: any) => sum + Number(row.net_value || 0), 0),
    );
    const paid = money(
      linked.reduce((sum: number, row: any) => sum + Number(row.settled_value || 0), 0),
    );
    return {
      ...amendment,
      committed_value: committed,
      paid_value: paid,
      available_value: money(Number(amendment.approved_value || 0) - committed),
      payment_open_value: money(
        linked.reduce((sum: number, row: any) => sum + Number(row.open_value || 0), 0),
      ),
      titles_count: linked.length,
    };
  });
}

async function amendmentUsage(db: any, organizationId: string) {
  const amendments = await db.ParliamentaryAmendment.filter({ organization_id: organizationId });
  const titles = await db.FinancialTitle.filter({ organization_id: organizationId });
  return amendmentUsageFrom(amendments, titles);
}

async function contractFundingHistory(db: any, contract: any) {
  const allocations = await db.ContractFundingAllocation.filter({
    organization_id: contract.organization_id,
    contract_id: contract.id,
  });
  const fundingSources = await db.FundingSource.filter({
    organization_id: contract.organization_id,
  });
  const amendments = await db.ParliamentaryAmendment.filter({
    organization_id: contract.organization_id,
  });
  const accounts = await db.FinancialAccount.filter({
    organization_id: contract.organization_id,
  });
  const fundingMap = new Map(fundingSources.map((row: any) => [row.id, row]));
  const amendmentMap = new Map(amendments.map((row: any) => [row.id, row]));
  const accountMap = new Map(accounts.map((row: any) => [row.id, row]));
  const today = new Date().toISOString().slice(0, 10);
  const rows = allocations
    .filter((row: any) => row.status !== 'cancelled')
    .sort((a: any, b: any) => String(b.effective_from).localeCompare(String(a.effective_from)))
    .map((row: any) => ({
      ...row,
      funding_source: fundingMap.get(row.funding_source_id) || null,
      amendment: amendmentMap.get(row.parliamentary_amendment_id) || null,
      financial_account: accountMap.get(row.financial_account_id) || null,
      is_current:
        row.status === 'active' &&
        row.effective_from <= today &&
        (!row.effective_to || row.effective_to >= today),
    }));
  return {
    contract: {
      id: contract.id,
      unit_id: contract.unit_id,
      contract_number: contract.contract_number,
      supplier_name: contract.supplier_name,
      current_funding_allocation_id: contract.current_funding_allocation_id || '',
    },
    allocations: rows,
    current: rows.find((row: any) => row.is_current) || null,
  };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const db = base44.asServiceRole.entities;
    if (action === 'accountability')
      return Response.json(await accountabilityWorkspace(db, user, body));
    const permissions = await permissionsFor(db, user);
    if (user.role !== 'admin' && !has(permissions, 'finance.manage'))
      return Response.json({ error: 'Sem permissão financeira.' }, { status: 403 });

    const unitId = String(body.unitId || '');
    const { organizationId } = await resolveOrganization(db, user, unitId);
    if (!organizationId)
      return Response.json({ error: 'Organização não identificada.' }, { status: 400 });

    const shouldSync =
      action === 'sync_titles' ||
      (action === 'dashboard' && body.sync !== false) ||
      (action === 'amendment_usage' && body.sync !== false);
    if (shouldSync) {
      await syncTitles(db, user, organizationId, unitId);
    }

    if (action === 'dashboard') {
      const allowed = await allowedUnitIds(db, user);
      const page = clamp(body.page, 1, 100000);
      const pageSize = clamp(body.pageSize, 10, 100);
      const titleType = String(body.titleType || '').trim();
      const originType = String(body.origin || '').trim();
      const statusFilter = String(body.status || '').trim();
      const needle = String(body.query || '')
        .trim()
        .toLocaleLowerCase('pt-BR');

      const baseQuery: any = { organization_id: organizationId };
      if (unitId) baseQuery.unit_id = unitId;
      if (titleType) baseQuery.title_type = titleType;
      if (originType) baseQuery.origin_type = originType;
      baseQuery.status = statusFilter ? statusFilter : { $in: OPEN_TITLE_STATUSES };

      const today = new Date().toISOString().slice(0, 10);
      const summaryQuery: any = {
        organization_id: organizationId,
        status: { $in: OPEN_TITLE_STATUSES },
      };
      if (unitId) summaryQuery.unit_id = unitId;

      const summaryRowsRaw = await db.FinancialTitle.filter(summaryQuery, 'due_date', 5000, 0);
      const summaryRows = summaryRowsRaw.filter((row: any) => !allowed || allowed.has(row.unit_id));

      let visible: any[] = [];
      let hasMore = false;
      let matchedCount = 0;

      if (needle) {
        const candidates = await db.FinancialTitle.filter(baseQuery, '-created_at', 500, 0);
        const filtered = candidates
          .filter((row: any) => !allowed || allowed.has(row.unit_id))
          .filter((row: any) => financialSearchText(row).includes(needle));
        matchedCount = filtered.length;
        const start = (page - 1) * pageSize;
        visible = filtered.slice(start, start + pageSize);
        hasMore = start + pageSize < filtered.length;
      } else {
        const skip = (page - 1) * pageSize;
        const candidates = await db.FinancialTitle.filter(
          baseQuery,
          'due_date',
          pageSize + 1,
          skip,
        );
        const scoped = candidates.filter((row: any) => !allowed || allowed.has(row.unit_id));
        visible = scoped.slice(0, pageSize);
        hasMore = scoped.length > pageSize;
        matchedCount = visible.length + skip + (hasMore ? 1 : 0);
      }

      const units = await db.Unit.filter({ organization_id: organizationId, status: 'active' });

      return Response.json({
        titles: visible,
        summary: financeSummary(summaryRows, today),
        units: units.filter((row: any) => !allowed || allowed.has(row.id)),
        pagination: {
          page,
          page_size: pageSize,
          has_more: hasMore,
          matched_count: matchedCount,
          default_scope: statusFilter ? 'status_filter' : 'open_worklist',
        },
      });
    }

    if (action === 'reference_data') {
      const allowed = await allowedUnitIds(db, user);
      const accounts = await db.FinancialAccount.filter({ organization_id: organizationId });
      const rawAmendments = await db.ParliamentaryAmendment.filter({
        organization_id: organizationId,
      });
      const funding = await db.FundingSource.filter({ organization_id: organizationId });
      const contracts = await db.Contract.filter({ organization_id: organizationId });
      const openTitles = await db.FinancialTitle.filter(
        {
          organization_id: organizationId,
          status: { $in: OPEN_TITLE_STATUSES },
        },
        '-created_at',
        5000,
        0,
      );
      const amendments = amendmentUsageFrom(rawAmendments, openTitles);
      const inScope = (row: any) =>
        (!unitId || !row.unit_id || row.unit_id === unitId) &&
        (!allowed || !row.unit_id || allowed.has(row.unit_id));
      return Response.json({
        accounts: accounts.filter((row: any) => inScope(row) && row.status === 'active'),
        amendments: amendments.filter(inScope),
        funding: funding.filter(inScope),
        contracts: contracts.filter(
          (row: any) =>
            row.status !== 'terminated' &&
            (!unitId || row.unit_id === unitId) &&
            (!allowed || allowed.has(row.unit_id)),
        ),
      });
    }

    if (action === 'sync_titles')
      return Response.json({ ok: true, ...(await syncTitles(db, user, organizationId, unitId)) });

    if (action === 'amendment_usage') {
      const allowed = await allowedUnitIds(db, user);
      const amendments = await amendmentUsage(db, organizationId);
      return Response.json({
        amendments: amendments.filter(
          (row: any) =>
            (!unitId || !row.unit_id || row.unit_id === unitId) &&
            (!allowed || !row.unit_id || allowed.has(row.unit_id)),
        ),
      });
    }

    if (action === 'contract_funding_history') {
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract || contract.organization_id !== organizationId)
        return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      const allowed = await allowedUnitIds(db, user);
      if (allowed && !allowed.has(contract.unit_id))
        return Response.json({ error: 'Sem acesso à unidade do contrato.' }, { status: 403 });
      return Response.json(await contractFundingHistory(db, contract));
    }

    if (action === 'set_contract_funding') {
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract || contract.organization_id !== organizationId)
        return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      const allowed = await allowedUnitIds(db, user);
      if (allowed && !allowed.has(contract.unit_id))
        return Response.json({ error: 'Sem acesso à unidade do contrato.' }, { status: 403 });

      const commandId = String(body.commandId || '').trim();
      const effectiveFrom = String(body.effectiveFrom || '').trim();
      const reason = String(body.reason || '').trim();
      let fundingSourceId = String(body.fundingSourceId || '').trim();
      const amendmentId = String(body.amendmentId || '').trim();
      const accountId = String(body.financialAccountId || '').trim();
      const confirmed = Boolean(body.confirmed);
      const destinationNote = String(body.note || '').trim();

      if (!commandId)
        return Response.json({ error: 'Identificador idempotente obrigatório.' }, { status: 400 });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom))
        return Response.json({ error: 'Informe a data inicial da nova fonte.' }, { status: 400 });
      if (reason.length < 10)
        return Response.json(
          { error: 'Informe o motivo da alteração da fonte de pagamento.' },
          { status: 400 },
        );

      const completed = (
        await db.CommandExecution.filter(
          {
            command_id: commandId,
            command_type: 'contract_funding_allocation',
            actor_user_id: user.id,
            entity_id: contract.id,
          },
          '-created_at',
          1,
        )
      )[0];
      if (completed?.status === 'completed')
        return Response.json({
          ...(completed.result || { ok: true }),
          idempotent: true,
        });
      if (completed?.status === 'processing')
        return Response.json(
          { error: 'Esta alteração de fonte já está em processamento.' },
          { status: 409 },
        );

      let execution = completed;
      if (!execution)
        execution = await db.CommandExecution.create({
          organization_id: organizationId,
          command_id: commandId,
          command_type: 'contract_funding_allocation',
          actor_user_id: user.id,
          actor_name: user.full_name || user.email,
          entity_type: 'contract',
          entity_id: contract.id,
          status: 'processing',
          result: {},
          created_at: nowIso(),
        });
      else
        await db.CommandExecution.update(execution.id, {
          status: 'processing',
          error_message: '',
          completed_at: null,
        });

      try {
        let funding = fundingSourceId
          ? (await db.FundingSource.filter({ id: fundingSourceId }))[0]
          : null;
        const amendment = amendmentId
          ? (await db.ParliamentaryAmendment.filter({ id: amendmentId }))[0]
          : null;
        if (amendmentId && (!amendment || amendment.organization_id !== organizationId))
          throw Object.assign(new Error('Emenda não localizada.'), { status: 404 });
        if (amendment?.funding_source_id) {
          if (fundingSourceId && fundingSourceId !== amendment.funding_source_id)
            throw Object.assign(
              new Error('A fonte selecionada não corresponde à fonte vinculada à emenda.'),
              { status: 409 },
            );
          fundingSourceId = amendment.funding_source_id;
          funding = (await db.FundingSource.filter({ id: fundingSourceId }))[0];
        }
        if (!fundingSourceId || !funding || funding.organization_id !== organizationId)
          throw Object.assign(new Error('Selecione uma fonte de recurso válida.'), {
            status: 404,
          });
        if (funding.status !== 'active')
          throw Object.assign(new Error('A fonte de recurso selecionada não está ativa.'), {
            status: 409,
          });
        if (funding.unit_id && funding.unit_id !== contract.unit_id)
          throw Object.assign(new Error('A fonte de recurso pertence a outra unidade.'), {
            status: 409,
          });
        if (amendment?.unit_id && amendment.unit_id !== contract.unit_id)
          throw Object.assign(new Error('A emenda pertence a outra unidade.'), { status: 409 });
        if (amendment && ['closed', 'cancelled', 'suspended'].includes(amendment.status))
          throw Object.assign(new Error('A emenda não está disponível para novas despesas.'), {
            status: 409,
          });
        if (amendmentId && !confirmed)
          throw Object.assign(
            new Error(
              'Confirme que os pagamentos futuros deste contrato são compatíveis com a destinação da emenda.',
            ),
            { status: 409 },
          );

        const account = accountId
          ? (await db.FinancialAccount.filter({ id: accountId, status: 'active' }))[0]
          : null;
        if (accountId && (!account || account.organization_id !== organizationId))
          throw Object.assign(new Error('Conta financeira não localizada.'), { status: 404 });
        if (account?.unit_id && account.unit_id !== contract.unit_id)
          throw Object.assign(new Error('A conta financeira pertence a outra unidade.'), {
            status: 409,
          });
        if (account?.funding_source_id && account.funding_source_id !== fundingSourceId)
          throw Object.assign(
            new Error('A conta financeira não corresponde à fonte selecionada.'),
            { status: 409 },
          );
        if (amendment?.specific_bank_account && (!account || account.amendment_id !== amendment.id))
          throw Object.assign(
            new Error('Esta emenda exige a conta bancária específica vinculada a ela.'),
            { status: 409 },
          );
        if (account?.amendment_id && amendmentId && account.amendment_id !== amendmentId)
          throw Object.assign(new Error('A conta pertence a outra emenda.'), { status: 409 });

        const payments = await db.ContractPayment.filter({
          organization_id: organizationId,
          contract_id: contract.id,
        });
        const lockedPayments = payments.filter(
          (payment: any) =>
            payment.status !== 'cancelled' &&
            Number(payment.paid_value || 0) > 0 &&
            allocationReferenceDate(payment) >= effectiveFrom,
        );
        if (lockedPayments.length)
          throw Object.assign(
            new Error(
              'Existem pagamentos já postados a partir desta data. Use um fluxo de correção/estorno; o ETHRA não reclassifica o histórico silenciosamente.',
            ),
            { status: 409 },
          );

        const allocations = await db.ContractFundingAllocation.filter({
          organization_id: organizationId,
          contract_id: contract.id,
        });
        const existingByCommand = allocations.find(
          (row: any) => row.command_id === commandId && row.status !== 'cancelled',
        );
        if (existingByCommand) {
          const history = await contractFundingHistory(db, contract);
          const result = { ok: true, allocation: existingByCommand, history, idempotent: true };
          await db.CommandExecution.update(execution.id, {
            status: 'completed',
            result,
            completed_at: nowIso(),
          });
          return Response.json(result);
        }
        if (
          allocations.some(
            (row: any) => row.status === 'active' && row.effective_from === effectiveFrom,
          )
        )
          throw Object.assign(
            new Error('Já existe uma fonte de pagamento iniciando nesta mesma data.'),
            { status: 409 },
          );

        const future = allocations
          .filter((row: any) => row.status === 'active' && row.effective_from > effectiveFrom)
          .sort((a: any, b: any) =>
            String(a.effective_from).localeCompare(String(b.effective_from)),
          )[0];
        const previous = allocations
          .filter(
            (row: any) =>
              row.status === 'active' &&
              row.effective_from < effectiveFrom &&
              (!row.effective_to || row.effective_to >= effectiveFrom),
          )
          .sort((a: any, b: any) =>
            String(b.effective_from).localeCompare(String(a.effective_from)),
          )[0];

        const allocation = await db.ContractFundingAllocation.create({
          organization_id: organizationId,
          unit_id: contract.unit_id,
          contract_id: contract.id,
          command_id: commandId,
          funding_source_id: fundingSourceId,
          parliamentary_amendment_id: amendment?.id || '',
          financial_account_id: account?.id || '',
          funding_destination_confirmed: confirmed,
          funding_destination_note: destinationNote,
          effective_from: effectiveFrom,
          effective_to: future ? previousDay(future.effective_from) : undefined,
          reason,
          created_by_id: user.id,
          created_by_name: user.full_name || user.email,
          created_at: nowIso(),
          status: 'active',
          notes: String(body.notes || '').trim(),
        });

        if (previous)
          await db.ContractFundingAllocation.update(previous.id, {
            effective_to: previousDay(effectiveFrom),
          });

        const refreshed = [
          ...allocations.filter((row: any) => row.id !== previous?.id),
          ...(previous ? [{ ...previous, effective_to: previousDay(effectiveFrom) }] : []),
          allocation,
        ];
        const today = new Date().toISOString().slice(0, 10);
        const current = allocationForDate(refreshed, contract.id, today);
        if (current) {
          await db.Contract.update(contract.id, {
            funding_source_id: current.funding_source_id,
            parliamentary_amendment_id: current.parliamentary_amendment_id || '',
            funding_destination_confirmed: Boolean(current.funding_destination_confirmed),
            funding_destination_note: current.funding_destination_note || '',
            current_funding_allocation_id: current.id,
            current_financial_account_id: current.financial_account_id || '',
          });
        }

        const signature = await auditFundingAllocation(db, user, contract, allocation, commandId);
        const history = await contractFundingHistory(db, {
          ...contract,
          funding_source_id: current?.funding_source_id || contract.funding_source_id,
          parliamentary_amendment_id:
            current?.parliamentary_amendment_id || contract.parliamentary_amendment_id,
          current_funding_allocation_id: current?.id || contract.current_funding_allocation_id,
        });
        const result = { ok: true, allocation, signature, history };
        await db.CommandExecution.update(execution.id, {
          status: 'completed',
          result,
          completed_at: nowIso(),
        });
        return Response.json(result);
      } catch (error) {
        await db.CommandExecution.update(execution.id, {
          status: 'failed',
          error_message: error?.message || 'Falha na alteração da fonte.',
          completed_at: nowIso(),
        }).catch(() => {});
        throw error;
      }
    }

    if (action === 'create_account') {
      const payload = body.account || {};
      const code = String(payload.code || '').trim();
      const name = String(payload.name || '').trim();
      if (!name || !code)
        return Response.json(
          { error: 'Informe código e nome da conta financeira.' },
          { status: 400 },
        );

      const fundingSourceId = String(payload.funding_source_id || '');
      const amendmentId = String(payload.amendment_id || '');
      const funding = fundingSourceId
        ? (await db.FundingSource.filter({ id: fundingSourceId }))[0]
        : null;
      const amendment = amendmentId
        ? (await db.ParliamentaryAmendment.filter({ id: amendmentId }))[0]
        : null;
      if (fundingSourceId && (!funding || funding.organization_id !== organizationId))
        return Response.json({ error: 'Fonte de recurso não localizada.' }, { status: 404 });
      if (amendmentId && (!amendment || amendment.organization_id !== organizationId))
        return Response.json({ error: 'Emenda não localizada.' }, { status: 404 });
      if (funding && funding.status !== 'active')
        return Response.json(
          { error: 'A fonte de recurso selecionada não está ativa.' },
          { status: 409 },
        );
      if (amendment && ['closed', 'cancelled', 'suspended'].includes(amendment.status))
        return Response.json(
          { error: 'A emenda selecionada não está disponível para novas contas.' },
          { status: 409 },
        );
      if (
        amendment?.funding_source_id &&
        fundingSourceId &&
        amendment.funding_source_id !== fundingSourceId
      )
        return Response.json(
          { error: 'A fonte selecionada não corresponde à fonte vinculada à emenda.' },
          { status: 409 },
        );

      const effectiveFundingId =
        funding?.id || amendment?.funding_source_id || String(payload.funding_source_id || '');
      const effectiveFunding =
        funding ||
        (effectiveFundingId
          ? (await db.FundingSource.filter({ id: effectiveFundingId }))[0]
          : null);
      const accountUnitId = String(
        payload.unit_id || unitId || amendment?.unit_id || effectiveFunding?.unit_id || '',
      );
      const allowed = await allowedUnitIds(db, user);
      if (!accountUnitId && user.role !== 'admin')
        return Response.json(
          { error: 'Selecione uma unidade para cadastrar a conta financeira.' },
          { status: 409 },
        );
      if (accountUnitId) {
        const accountUnit = (await db.Unit.filter({ id: accountUnitId, status: 'active' }))[0];
        if (!accountUnit || accountUnit.organization_id !== organizationId)
          return Response.json({ error: 'Unidade da conta não localizada.' }, { status: 404 });
        if (allowed && !allowed.has(accountUnitId))
          return Response.json({ error: 'Sem acesso à unidade da conta.' }, { status: 403 });
      }
      if (effectiveFunding?.unit_id && accountUnitId && effectiveFunding.unit_id !== accountUnitId)
        return Response.json(
          { error: 'A fonte de recurso pertence a outra unidade.' },
          { status: 409 },
        );
      if (amendment?.unit_id && accountUnitId && amendment.unit_id !== accountUnitId)
        return Response.json({ error: 'A emenda pertence a outra unidade.' }, { status: 409 });

      const duplicate = await db.FinancialAccount.filter({
        organization_id: organizationId,
        code,
      });
      if (
        duplicate.some(
          (row: any) => row.status !== 'closed' && String(row.unit_id || '') === accountUnitId,
        )
      )
        return Response.json(
          { error: 'Já existe uma conta financeira ativa com este código nesta unidade.' },
          { status: 409 },
        );

      const row = await db.FinancialAccount.create({
        organization_id: organizationId,
        unit_id: accountUnitId,
        code,
        name,
        account_type: payload.account_type || 'checking',
        bank_code: String(payload.bank_code || '').trim(),
        bank_name: String(payload.bank_name || '').trim(),
        agency: String(payload.agency || '').trim(),
        account_number: String(payload.account_number || '').trim(),
        funding_source_id: effectiveFundingId,
        amendment_id: amendment?.id || '',
        opening_balance: money(payload.opening_balance || 0),
        status: 'active',
        responsible_user_id: user.id,
        created_at: nowIso(),
        notes: String(payload.notes || '').trim(),
      });
      return Response.json({ account: row });
    }

    if (action === 'update_title_funding') {
      const title = (await db.FinancialTitle.filter({ id: body.titleId }))[0];
      if (!title || title.organization_id !== organizationId)
        return Response.json({ error: 'Título não localizado.' }, { status: 404 });
      const allowed = await allowedUnitIds(db, user);
      if (allowed && !allowed.has(title.unit_id))
        return Response.json({ error: 'Sem acesso à unidade do título.' }, { status: 403 });

      const amendmentId = String(body.amendmentId || '');
      const fundingSourceId = String(body.fundingSourceId || '');
      const amendment = amendmentId
        ? (await db.ParliamentaryAmendment.filter({ id: amendmentId }))[0]
        : null;
      const funding = fundingSourceId
        ? (await db.FundingSource.filter({ id: fundingSourceId }))[0]
        : null;
      if (amendmentId && (!amendment || amendment.organization_id !== organizationId))
        return Response.json({ error: 'Emenda não localizada.' }, { status: 404 });
      if (fundingSourceId && (!funding || funding.organization_id !== organizationId))
        return Response.json({ error: 'Fonte de recurso não localizada.' }, { status: 404 });
      if (amendment?.unit_id && amendment.unit_id !== title.unit_id)
        return Response.json({ error: 'A emenda pertence a outra unidade.' }, { status: 409 });
      if (funding?.unit_id && funding.unit_id !== title.unit_id)
        return Response.json(
          { error: 'A fonte de recurso pertence a outra unidade.' },
          { status: 409 },
        );
      if (
        amendment?.funding_source_id &&
        fundingSourceId &&
        amendment.funding_source_id !== fundingSourceId
      )
        return Response.json(
          { error: 'A fonte selecionada não corresponde à fonte vinculada à emenda.' },
          { status: 409 },
        );
      const effectiveFundingId = funding?.id || amendment?.funding_source_id || '';
      const effectiveFunding =
        funding ||
        (effectiveFundingId
          ? (await db.FundingSource.filter({ id: effectiveFundingId }))[0]
          : null);
      if (
        effectiveFundingId &&
        (!effectiveFunding || effectiveFunding.organization_id !== organizationId)
      )
        return Response.json(
          { error: 'Fonte vinculada à emenda não localizada.' },
          { status: 404 },
        );
      if (effectiveFunding && effectiveFunding.status !== 'active')
        return Response.json(
          { error: 'A fonte de recurso selecionada não está ativa.' },
          { status: 409 },
        );

      if (amendment && ['closed', 'cancelled', 'suspended'].includes(amendment.status))
        return Response.json(
          { error: 'A emenda selecionada não está disponível para novas despesas.' },
          { status: 409 },
        );
      if (amendment) {
        const linked = await db.FinancialTitle.filter({
          organization_id: organizationId,
          amendment_id: amendment.id,
        });
        const committedOther = money(
          linked
            .filter((row: any) => row.id !== title.id && row.status !== 'cancelled')
            .reduce((sum: number, row: any) => sum + Number(row.net_value || 0), 0),
        );
        const resultingCommitment = money(committedOther + Number(title.net_value || 0));
        if (resultingCommitment > Number(amendment.approved_value || 0))
          return Response.json(
            {
              error: `A vinculação ultrapassaria o valor aprovado da emenda em R$ ${money(
                resultingCommitment - Number(amendment.approved_value || 0),
              ).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
            },
            { status: 409 },
          );
      }
      const confirmed = Boolean(body.confirmed);
      if (amendmentId && !confirmed)
        return Response.json(
          {
            error: 'Confirme expressamente que a despesa é compatível com a destinação da emenda.',
          },
          { status: 409 },
        );
      const patch = {
        funding_source_id: effectiveFunding?.id || effectiveFundingId,
        funding_source_name: effectiveFunding?.name || '',
        amendment_id: amendment?.id || amendmentId,
        amendment_code: amendment?.code || '',
        amendment_purpose: amendment?.purpose || '',
        funding_destination_confirmed: confirmed,
        funding_destination_note: String(body.note || '').trim(),
        updated_at: nowIso(),
      };
      await db.FinancialTitle.update(title.id, patch);
      if (title.origin_type === 'purchase') {
        await db.PurchasePayment.update(title.origin_entity_id, {
          funding_source_id: patch.funding_source_id,
          parliamentary_amendment_id: patch.amendment_id,
          funding_destination_confirmed: confirmed,
        });
      }
      if (title.origin_type === 'contract') {
        await db.ContractPayment.update(title.origin_entity_id, {
          funding_source_id: patch.funding_source_id,
          parliamentary_amendment_id: patch.amendment_id,
          funding_destination_confirmed: confirmed,
        });
      }
      return Response.json({ title: { ...title, ...patch } });
    }

    if (action === 'settle') {
      const title = (await db.FinancialTitle.filter({ id: body.titleId }))[0];
      if (!title || title.organization_id !== organizationId)
        return Response.json({ error: 'Título não localizado.' }, { status: 404 });
      const allowed = await allowedUnitIds(db, user);
      if (allowed && !allowed.has(title.unit_id))
        return Response.json({ error: 'Sem acesso à unidade do título.' }, { status: 403 });

      const commandId = String(body.commandId || '').trim();
      if (!commandId)
        return Response.json({ error: 'Identificador da baixa não informado.' }, { status: 400 });
      const existingExecution = (
        await db.CommandExecution.filter(
          {
            command_id: commandId,
            command_type: 'financial_settlement',
            actor_user_id: user.id,
            entity_id: title.id,
          },
          '-created_at',
          1,
        )
      )[0];
      if (existingExecution?.status === 'completed')
        return Response.json({
          ...(existingExecution.result || { ok: true }),
          idempotent: true,
        });
      if (existingExecution?.status === 'processing')
        return Response.json({ error: 'Esta baixa já está em processamento.' }, { status: 409 });

      if (['cancelled', 'paid', 'received'].includes(title.status))
        return Response.json({ ok: true, title, idempotent: true });
      const amount = money(body.amount);
      if (!(amount > 0) || amount > money(title.open_value))
        return Response.json({ error: 'Valor da baixa inválido.' }, { status: 400 });
      const date = String(body.settlementDate || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
        return Response.json({ error: 'Informe a data da baixa.' }, { status: 400 });

      const account = body.financialAccountId
        ? (await db.FinancialAccount.filter({ id: body.financialAccountId, status: 'active' }))[0]
        : null;
      if (body.financialAccountId && (!account || account.organization_id !== organizationId))
        return Response.json({ error: 'Conta financeira não localizada.' }, { status: 404 });
      if (account?.unit_id && account.unit_id !== title.unit_id)
        return Response.json(
          { error: 'A conta financeira selecionada pertence a outra unidade.' },
          { status: 409 },
        );
      if (
        title.funding_source_id &&
        account?.funding_source_id &&
        account.funding_source_id !== title.funding_source_id
      )
        return Response.json(
          { error: 'A conta financeira está vinculada a outra fonte de recurso.' },
          { status: 409 },
        );
      if (
        title.amendment_id &&
        account?.amendment_id &&
        account.amendment_id !== title.amendment_id
      )
        return Response.json(
          { error: 'A conta bancária selecionada está vinculada a outra emenda.' },
          { status: 409 },
        );

      const [titleAmendment, titleFunding] = await Promise.all([
        title.amendment_id
          ? db.ParliamentaryAmendment.filter({ id: title.amendment_id }).then(
              (rows: any[]) => rows[0],
            )
          : Promise.resolve(null),
        title.funding_source_id
          ? db.FundingSource.filter({ id: title.funding_source_id }).then((rows: any[]) => rows[0])
          : Promise.resolve(null),
      ]);
      if (
        titleFunding &&
        (titleFunding.organization_id !== organizationId || titleFunding.status !== 'active')
      )
        return Response.json(
          {
            error: 'A fonte de recurso vinculada ao título não está disponível para movimentação.',
          },
          { status: 409 },
        );
      if (
        titleAmendment &&
        (titleAmendment.organization_id !== organizationId ||
          ['closed', 'cancelled', 'suspended'].includes(titleAmendment.status))
      )
        return Response.json(
          { error: 'A emenda vinculada ao título não está disponível para movimentação.' },
          { status: 409 },
        );
      if (
        titleAmendment &&
        titleAmendment.specific_bank_account &&
        (!account || account.amendment_id !== title.amendment_id)
      )
        return Response.json(
          { error: 'Esta emenda exige pagamento pela conta bancária específica vinculada a ela.' },
          { status: 409 },
        );
      if (title.amendment_id && !title.funding_destination_confirmed)
        return Response.json(
          {
            error:
              'Confirme a compatibilidade da despesa com a destinação da emenda antes do pagamento.',
          },
          { status: 409 },
        );

      let execution = existingExecution;
      if (!execution)
        execution = await db.CommandExecution.create({
          organization_id: organizationId,
          command_id: commandId,
          command_type: 'financial_settlement',
          actor_user_id: user.id,
          actor_name: user.full_name || user.email,
          entity_type: 'financial_title',
          entity_id: title.id,
          status: 'processing',
          result: {},
          created_at: nowIso(),
        });
      else
        await db.CommandExecution.update(execution.id, {
          status: 'processing',
          error_message: '',
        });

      try {
        const settlement = await db.FinancialSettlement.create({
          organization_id: organizationId,
          unit_id: title.unit_id,
          title_id: title.id,
          title_type: title.title_type,
          settlement_date: date,
          amount,
          financial_account_id: account?.id || '',
          financial_account_name: account?.name || '',
          payment_method: body.paymentMethod || 'bank_transfer',
          bank_reference: String(body.bankReference || '').trim(),
          proof_file_uri: String(body.proofFileUri || ''),
          proof_file_name: String(body.proofFileName || ''),
          invoice_file_uri: String(body.invoiceFileUri || ''),
          invoice_file_name: String(body.invoiceFileName || ''),
          created_by_id: user.id,
          created_by_name: user.full_name || user.email,
          created_at: nowIso(),
          status: 'posted',
          notes: String(body.notes || '').trim(),
        });
        const settledValue = money(Number(title.settled_value || 0) + amount);
        const openValue = money(Math.max(0, Number(title.net_value || 0) - settledValue));
        const status =
          openValue <= 0 ? (title.title_type === 'receivable' ? 'received' : 'paid') : 'partial';
        await db.FinancialTitle.update(title.id, {
          settled_value: settledValue,
          open_value: openValue,
          status,
          document_number: String(body.documentNumber || title.document_number || ''),
          due_date: title.due_date || date,
          updated_at: nowIso(),
        });

        if (title.origin_type === 'contract') {
          const source = (await db.ContractPayment.filter({ id: title.origin_entity_id }))[0];
          if (source) {
            await db.ContractPayment.update(source.id, {
              paid_value: settledValue,
              status: openValue <= 0 ? 'paid' : 'partial',
              payment_date: date,
              invoice_number: String(body.documentNumber || source.invoice_number || ''),
              proof_file_uri: String(body.proofFileUri || source.proof_file_uri || ''),
              proof_file_name: String(body.proofFileName || source.proof_file_name || ''),
              invoice_file_uri: String(body.invoiceFileUri || source.invoice_file_uri || ''),
              invoice_file_name: String(body.invoiceFileName || source.invoice_file_name || ''),
              paid_by_id: user.id,
              paid_by_name: user.full_name || user.email,
              paid_at: nowIso(),
            });
            if (source.production_reconciliation_id)
              await db.ContractProductionReconciliation.update(
                source.production_reconciliation_id,
                {
                  status: openValue <= 0 ? 'paid' : 'sent_to_finance',
                  finance_payment_id: source.id,
                },
              );
            for (const eventId of source.billing_event_ids || [])
              await db.BillingEvent.update(eventId, {
                finance_payment_id: source.id,
                contract_finance_status: openValue <= 0 ? 'paid' : 'sent_to_finance',
              });
            for (const entryId of source.contract_billing_entry_ids || [])
              await db.ContractBillingEntry.update(entryId, {
                finance_payment_id: source.id,
                status: openValue <= 0 ? 'paid' : 'sent_to_finance',
              });
          }
        }

        if (title.origin_type === 'purchase') {
          const source = (await db.PurchasePayment.filter({ id: title.origin_entity_id }))[0];
          if (source) {
            await db.PurchasePayment.update(source.id, {
              paid_value: settledValue,
              status: openValue <= 0 ? 'paid' : 'partial',
              payment_date: date,
              invoice_number: String(body.documentNumber || source.invoice_number || ''),
              proof_file_uri: String(body.proofFileUri || source.proof_file_uri || ''),
              proof_file_name: String(body.proofFileName || source.proof_file_name || ''),
              paid_by_id: user.id,
              paid_by_name: user.full_name || user.email,
              paid_at: nowIso(),
            });
            if (openValue <= 0 && source.process_id) {
              const siblings = await db.PurchasePayment.filter({ process_id: source.process_id });
              const otherOpenPayments = siblings.filter(
                (row: any) =>
                  row.id !== source.id && row.status !== 'cancelled' && row.status !== 'paid',
              );
              if (!otherOpenPayments.length) {
                const process = (await db.Process.filter({ id: source.process_id }))[0];
                if (process && process.current_stage !== 'paid') {
                  const movement = await db.ProcessMovement.create({
                    organization_id: process.organization_id,
                    unit_id: process.unit_id,
                    process_id: process.id,
                    movement_type: 'stage_changed',
                    from_stage: process.current_stage,
                    to_stage: 'paid',
                    from_department_id: process.current_department_id || '',
                    to_department_id: process.current_department_id || '',
                    user_id: user.id,
                    user_name: user.full_name || user.email,
                    user_email: user.email || '',
                    department_id: user.department_id || '',
                    note: 'Todas as obrigações fiscais da compra foram integralmente pagas. Processo concluído.',
                    occurred_at: nowIso(),
                    snapshot: {
                      financial_title_id: title.id,
                      settlement_id: settlement.id,
                      purchase_payment_id: source.id,
                      purchase_receipt_id: source.purchase_receipt_id || '',
                      paid_value: settledValue,
                      amendment_id: title.amendment_id || '',
                      funding_source_id: title.funding_source_id || '',
                      obligations_count: siblings.filter((row: any) => row.status !== 'cancelled')
                        .length,
                    },
                  });
                  await db.Process.update(source.process_id, {
                    current_stage: 'paid',
                    status: 'completed',
                    closed_at: nowIso(),
                    last_movement_at: nowIso(),
                  });
                  settlement.process_movement_id = movement.id;
                }
              }
            }
          }
        }

        const signature = await auditSettlement(
          db,
          user,
          {
            ...title,
            settled_value: settledValue,
            open_value: openValue,
            status,
          },
          settlement,
          status,
          commandId,
        );
        const result = {
          ok: true,
          settlement,
          signature,
          title: { ...title, settled_value: settledValue, open_value: openValue, status },
        };
        await db.CommandExecution.update(execution.id, {
          status: 'completed',
          result,
          completed_at: nowIso(),
        });
        return Response.json(result);
      } catch (error) {
        await db.CommandExecution.update(execution.id, {
          status: 'failed',
          error_message: error?.message || 'Falha ao registrar baixa financeira.',
          completed_at: nowIso(),
        }).catch(() => {});
        throw error;
      }
    }

    return Response.json({ error: 'Ação financeira não suportada.' }, { status: 400 });
  } catch (error) {
    const status = Number(error?.status || 500);
    if (status >= 500) console.error('financialCoreGateway', error);
    return Response.json({ error: error?.message || 'Falha no núcleo financeiro.' }, { status });
  }
});
