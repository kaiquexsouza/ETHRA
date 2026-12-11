import { unitFor, readAll } from './access.ts';
import { appendBillingAudit } from '../billingAudit.ts';
import { BillingError, text, validCompetence } from './policy.ts';
import { nowIso } from './production.ts';

const ELIGIBLE_STATUSES = new Set(['ready', 'submitted', 'accepted', 'reprocessed', 'closed']);
const money = (value: any) => Math.round(Number(value || 0) * 100) / 100;

function summarize(events: any[], contractEntries: any[]) {
  const map = new Map<string, any>();
  for (const event of events) {
    const key =
      event.contract_service_rate_id || event.contract_service_code || event.procedure_code;
    const row = map.get(key) || {
      contract_service_rate_id: event.contract_service_rate_id || '',
      code: event.contract_service_code || event.procedure_code || '',
      name: event.contract_service_name || event.procedure_name || 'Serviço contratado',
      billing_unit: event.contract_billing_unit || 'unidade',
      quantity: 0,
      contract_unit_value: Number(event.contract_unit_value || 0),
      contract_value: 0,
      reference_value: 0,
      patient_events: 0,
      aggregate_entries: 0,
    };
    row.quantity += Number(event.quantity || 0);
    row.contract_value += Number(event.contract_total_value || 0);
    row.reference_value += Number(event.reference_total_value ?? event.total_value ?? 0);
    row.patient_events += 1;
    map.set(key, row);
  }
  for (const entry of contractEntries) {
    const key = entry.service_rate_id || entry.service_code || entry.service_name;
    const row = map.get(key) || {
      contract_service_rate_id: entry.service_rate_id || '',
      code: entry.service_code || '',
      name: entry.service_name || 'Serviço contratado',
      billing_unit: entry.billing_unit || 'unidade',
      quantity: 0,
      contract_unit_value: Number(entry.unit_value || 0),
      contract_value: 0,
      reference_value: 0,
      patient_events: 0,
      aggregate_entries: 0,
    };
    row.quantity += Number(entry.quantity || 0);
    row.contract_value += Number(entry.total_value || 0);
    row.aggregate_entries += 1;
    map.set(key, row);
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      contract_value: money(row.contract_value),
      reference_value: money(row.reference_value),
    }))
    .sort((a, b) => b.contract_value - a.contract_value);
}

function summaryText(
  contract: any,
  competence: string,
  amount: number,
  ceiling: number,
  overage: number,
) {
  const month = competence.split('-').reverse().join('/');
  if (contract.financial_model === 'monthly_ceiling') {
    if (overage > 0) {
      const pct = ceiling > 0 ? (overage / ceiling) * 100 : 0;
      return `Em ${month}, a produção contratual da PJ ${contract.supplier_name} totalizou R$ ${amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. O teto de R$ ${ceiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} foi ultrapassado em R$ ${overage.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (+${pct.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%). O excedente segue para conferência financeira e não é bloqueado automaticamente.`;
    }
    return `Em ${month}, a produção contratual da PJ ${contract.supplier_name} totalizou R$ ${amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}, dentro do teto de R$ ${ceiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`;
  }
  return `Em ${month}, a produção contratual da PJ ${contract.supplier_name} totalizou R$ ${amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. O contrato é pago por produção e não possui teto mensal.`;
}

async function audit(db: any, user: any, unit: any, competence: string, obligations: any[]) {
  await appendBillingAudit(db, user, {
    organization_id: unit.organization_id,
    unit_id: unit.id,
    event_type: 'billing_contract_competence_forwarded',
    entity_type: 'billing_competence',
    entity_id: `${unit.id}:${competence}`,
    snapshot: {
      new_data: {
        unit_id: unit.id,
        competence,
        contracts: obligations.map((row) => ({
          contract_id: row.contract_id,
          reconciliation_id: row.reconciliation_id,
          finance_payment_id: row.finance_payment_id,
          amount: row.amount,
        })),
      },
    },
  });
}

export async function forwardContractCompetence(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const competence = text(body.competence);
  if (!validCompetence(competence)) throw new BillingError('Competência inválida.');
  const [all, allContractEntries] = await Promise.all([
    readAll(db.BillingEvent, {
      organization_id: unit.organization_id,
      unit_id: unit.id,
      competence,
    }),
    readAll(db.ContractBillingEntry, {
      organization_id: unit.organization_id,
      unit_id: unit.id,
      competence,
    }),
  ]);
  const contractualEvents = all.filter(
    (event: any) => event.provider_contract_id && !['rejected', 'glosa'].includes(event.status),
  );
  const blockedEvents = contractualEvents.filter(
    (event: any) =>
      !ELIGIBLE_STATUSES.has(event.status) || Boolean(event.validation_errors?.length),
  );
  if (blockedEvents.length)
    throw new BillingError(
      `${blockedEvents.length} lançamento(s) contratual(is) ainda estão em validação ou com pendências. A competência deve ser encaminhada integralmente ao Financeiro.`,
      409,
    );
  const events = contractualEvents;
  const contractEntries = allContractEntries.filter((entry: any) =>
    ['ready', 'sent_to_finance', 'paid'].includes(entry.status),
  );
  if (!events.length && !contractEntries.length)
    throw new BillingError(
      'Não há produção contratual pronta nesta competência. Revise os lançamentos primeiro.',
      409,
    );
  const unresolved = events.filter(
    (event: any) =>
      event.contract_pricing_status !== 'resolved' ||
      !event.contract_service_rate_id ||
      !Number.isFinite(Number(event.contract_total_value)),
  );
  if (unresolved.length)
    throw new BillingError(
      `${unresolved.length} lançamento(s) ainda não possuem preço contratual resolvido. Corrija antes de enviar ao Financeiro.`,
      409,
    );

  const grouped = new Map<string, { events: any[]; entries: any[] }>();
  for (const event of events) {
    const group = grouped.get(event.provider_contract_id) || { events: [], entries: [] };
    group.events.push(event);
    grouped.set(event.provider_contract_id, group);
  }
  for (const entry of contractEntries) {
    const group = grouped.get(entry.contract_id) || { events: [], entries: [] };
    group.entries.push(entry);
    grouped.set(entry.contract_id, group);
  }

  const obligations: any[] = [];
  for (const [contractId, group] of grouped) {
    const contractEvents = group.events;
    const aggregateEntries = group.entries;
    const contract = (
      await db.Contract.filter({
        id: contractId,
        organization_id: unit.organization_id,
      })
    )[0];
    if (
      !contract ||
      contract.unit_id !== unit.id ||
      !['active', 'renewal'].includes(contract.status)
    )
      throw new BillingError('Há lançamento vinculado a contrato inativo ou incompatível.', 409);

    if (
      [...contractEvents, ...aggregateEntries].some(
        (row: any) => row.supplier_id && row.supplier_id !== contract.supplier_id,
      )
    )
      throw new BillingError(
        'A PJ do contrato difere do snapshot da produção. Concilie a origem antes de encaminhar ao Financeiro.',
        409,
      );

    const breakdown = summarize(contractEvents, aggregateEntries);
    const amount = money(
      contractEvents.reduce(
        (sum: number, event: any) => sum + Number(event.contract_total_value || 0),
        0,
      ) +
        aggregateEntries.reduce(
          (sum: number, entry: any) => sum + Number(entry.total_value || 0),
          0,
        ),
    );
    const referenceValue = money(
      contractEvents.reduce(
        (sum: number, event: any) =>
          sum + Number(event.reference_total_value ?? event.total_value ?? 0),
        0,
      ),
    );
    const quantity =
      contractEvents.reduce((sum: number, event: any) => sum + Number(event.quantity || 0), 0) +
      aggregateEntries.reduce((sum: number, entry: any) => sum + Number(entry.quantity || 0), 0);
    const monthlyLimit =
      contract.financial_model === 'monthly_ceiling'
        ? (
            await db.ContractMonthlyLimit.filter({
              contract_id: contract.id,
              competence,
              status: 'active',
            })
          )[0] || null
        : null;
    const ceiling =
      contract.financial_model === 'monthly_ceiling'
        ? money(monthlyLimit?.ceiling_amount ?? contract.monthly_ceiling)
        : 0;
    const overage =
      contract.financial_model === 'monthly_ceiling' ? money(Math.max(0, amount - ceiling)) : 0;
    const overagePercent = ceiling > 0 ? money((overage / ceiling) * 100) : 0;
    const textSummary = summaryText(contract, competence, amount, ceiling, overage);

    const existingReconciliation = (
      await db.ContractProductionReconciliation.filter({
        contract_id: contract.id,
        competence,
      })
    )[0];
    let existingPayment = (
      await db.ContractPayment.filter({
        contract_id: contract.id,
        competence,
      })
    ).find((row: any) => row.status !== 'cancelled');

    if (existingPayment?.status === 'paid' && money(existingPayment.invoice_value) !== amount)
      throw new BillingError(
        `O contrato ${contract.contract_number} já foi pago nesta competência por valor diferente. Não é permitido alterar produção após pagamento.`,
        409,
      );
    if (existingPayment?.status === 'partial' && money(existingPayment.paid_value) > amount)
      throw new BillingError(
        `A nova produção do contrato ${contract.contract_number} ficou abaixo do valor já pago parcialmente. Revise a competência antes de reenviar.`,
        409,
      );

    const reconciliationPayload = {
      organization_id: contract.organization_id,
      unit_id: contract.unit_id,
      contract_id: contract.id,
      supplier_id: contract.supplier_id,
      supplier_name: contract.supplier_name,
      competence,
      source: 'billing',
      billing_event_ids: contractEvents.map((event: any) => event.id),
      contract_billing_entry_ids: aggregateEntries.map((entry: any) => entry.id),
      procedure_count: quantity,
      production_value: amount,
      reference_value: referenceValue,
      contract_limit_mode:
        contract.financial_model === 'monthly_ceiling' ? 'monthly_ceiling' : 'unlimited_production',
      monthly_ceiling: ceiling,
      monthly_limit_id: monthlyLimit?.id || '',
      overage_value: overage,
      overage_percent: overagePercent,
      status: existingPayment?.status === 'paid' ? 'paid' : 'sent_to_finance',
      reviewed_by_id: access.user.id,
      reviewed_by_name: access.user.full_name || access.user.email,
      reviewed_at: nowIso(),
      finance_payment_id: existingPayment?.id || '',
      summary: textSummary,
      procedure_breakdown: breakdown,
      is_estimated: false,
    };
    const reconciliation = existingReconciliation
      ? (await db.ContractProductionReconciliation.update(
          existingReconciliation.id,
          reconciliationPayload,
        ),
        { ...existingReconciliation, ...reconciliationPayload })
      : await db.ContractProductionReconciliation.create(reconciliationPayload);

    const paymentPayload = {
      organization_id: contract.organization_id,
      unit_id: contract.unit_id,
      contract_id: contract.id,
      process_id: contract.process_id || '',
      funding_source_id: contract.funding_source_id || '',
      parliamentary_amendment_id: contract.parliamentary_amendment_id || '',
      funding_destination_confirmed: Boolean(contract.funding_destination_confirmed),
      competence,
      invoice_number: existingPayment?.invoice_number || '',
      invoice_value: amount,
      paid_value: ['paid', 'partial'].includes(existingPayment?.status)
        ? Number(existingPayment.paid_value || 0)
        : 0,
      payment_date: existingPayment?.payment_date || undefined,
      status:
        existingPayment?.status === 'paid'
          ? 'paid'
          : existingPayment?.status === 'partial'
            ? 'partial'
            : 'pending',
      production_reconciliation_id: reconciliation.id,
      production_quantity: quantity,
      production_value: amount,
      ceiling_value: ceiling,
      overage_value: overage,
      source_type: 'billing_reconciliation',
      billing_event_ids: contractEvents.map((event: any) => event.id),
      contract_billing_entry_ids: aggregateEntries.map((entry: any) => entry.id),
      contract_service_breakdown: breakdown,
      finance_ready_at: existingPayment?.finance_ready_at || nowIso(),
      finance_ready_by_id: existingPayment?.finance_ready_by_id || access.user.id,
      finance_ready_by_name:
        existingPayment?.finance_ready_by_name || access.user.full_name || access.user.email,
      created_by_id: existingPayment?.created_by_id || access.user.id,
      created_by_name:
        existingPayment?.created_by_name || access.user.full_name || access.user.email,
      created_at: existingPayment?.created_at || nowIso(),
      notes: textSummary,
      is_estimated: false,
    };
    if (existingPayment) {
      await db.ContractPayment.update(existingPayment.id, paymentPayload);
      existingPayment = { ...existingPayment, ...paymentPayload };
    } else existingPayment = await db.ContractPayment.create(paymentPayload);

    if (reconciliation.finance_payment_id !== existingPayment.id)
      await db.ContractProductionReconciliation.update(reconciliation.id, {
        finance_payment_id: existingPayment.id,
      });

    for (const event of contractEvents)
      await db.BillingEvent.update(event.id, {
        contract_reconciliation_id: reconciliation.id,
        finance_payment_id: existingPayment.id,
        contract_finance_status: existingPayment.status === 'paid' ? 'paid' : 'sent_to_finance',
      });
    for (const entry of aggregateEntries)
      await db.ContractBillingEntry.update(entry.id, {
        reconciliation_id: reconciliation.id,
        finance_payment_id: existingPayment.id,
        status: existingPayment.status === 'paid' ? 'paid' : 'sent_to_finance',
      });

    obligations.push({
      contract_id: contract.id,
      contract_number: contract.contract_number,
      supplier_name: contract.supplier_name,
      reconciliation_id: reconciliation.id,
      finance_payment_id: existingPayment.id,
      amount,
      reference_value: referenceValue,
      ceiling,
      overage,
      overage_percent: overagePercent,
      status: existingPayment.status,
    });
  }

  await audit(db, access.user, unit, competence, obligations);
  return {
    ok: true,
    unit_id: unit.id,
    competence,
    obligations,
    total_contract_value: money(obligations.reduce((sum, row) => sum + row.amount, 0)),
    total_reference_value: money(
      obligations.reduce((sum, row) => sum + Number(row.reference_value || 0), 0),
    ),
  };
}
