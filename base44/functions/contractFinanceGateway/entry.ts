import { appendLedgerEvent } from './auditLedger.generated.ts';
import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();
function stableJson(value: any) {
  const seen = new WeakSet();
  const n = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(n);
    return Object.keys(v)
      .sort()
      .reduce((a: any, k) => {
        if (v[k] !== undefined) a[k] = n(v[k]);
        return a;
      }, {});
  };
  return JSON.stringify(n(value));
}
async function sha256(value: any) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' })
  )[0];
  return profile?.permissions || [];
}
const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);
const BILLING_RECONCILIATION_STATUSES = ['ready', 'submitted', 'accepted', 'reprocessed', 'closed'];
const money = (value: any) => Math.round(Number(value || 0) * 100) / 100;
async function assertUnitScope(db: any, user: any, contract: any) {
  if (user.role === 'admin') return;
  if (user.organization_id && user.organization_id !== contract.organization_id)
    throw new Error('Contrato fora da sua organização.');
  const links = await db.UserUnit.filter({
    user_id: user.id,
    unit_id: contract.unit_id,
    status: 'active',
  });
  if (!links.length) throw new Error('Contrato fora das unidades autorizadas para este usuário.');
}
function summarizeProduction(events: any[]) {
  const byProcedure = new Map<string, any>();
  for (const event of events) {
    const key = String(
      event.contract_service_rate_id ||
        event.contract_service_code ||
        event.procedure_code ||
        event.procedure_name ||
        'SEM_CODIGO',
    );
    const row = byProcedure.get(key) || {
      contract_service_rate_id: event.contract_service_rate_id || '',
      code: event.contract_service_code || event.procedure_code || '',
      name: event.contract_service_name || event.procedure_name || 'Serviço contratado',
      quantity: 0,
      value: 0,
      reference_value: 0,
    };
    row.quantity += Number(event.quantity || 0);
    row.value += Number(event.contract_total_value || 0);
    row.reference_value += Number(event.reference_total_value ?? event.total_value ?? 0);
    byProcedure.set(key, row);
  }
  return [...byProcedure.values()]
    .map((row) => ({
      ...row,
      value: money(row.value),
      reference_value: money(row.reference_value),
    }))
    .sort((a, b) => b.value - a.value);
}
function reconciliationSummary(
  contract: any,
  competence: string,
  quantity: number,
  productionValue: number,
  ceiling: number,
  overage: number,
  breakdown: any[],
) {
  const month = competence?.split('-').reverse().join('/') || competence;
  const main = breakdown[0];
  const productionText = main
    ? `${quantity} procedimento(s); maior grupo: ${main.name} (${main.quantity})`
    : `${quantity} procedimento(s)`;
  if (contract.financial_model === 'monthly_ceiling') {
    if (overage > 0) {
      const overagePercent = ceiling > 0 ? (overage / ceiling) * 100 : 0;
      return `Em ${month}, ${contract.supplier_name} registrou ${productionText}, totalizando R$ ${productionValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. O teto mensal de R$ ${ceiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} foi ultrapassado em R$ ${overage.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (+${overagePercent.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%). O excedente fica sinalizado para conferência; não é bloqueado automaticamente.`;
    }
    const remaining = Math.max(0, ceiling - productionValue);
    return `Em ${month}, ${contract.supplier_name} registrou ${productionText}, totalizando R$ ${productionValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. Restam R$ ${remaining.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} até o teto mensal informado.`;
  }
  return `Em ${month}, ${contract.supplier_name} registrou ${productionText}, totalizando R$ ${productionValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. Este contrato é pago por produção e não possui teto mensal no ETHRA.`;
}
async function appendAudit(db: any, user: any, contract: any, payment: any, commandId: string) {
  const signedAt = nowIso();
  const actor = {
    id: user.id,
    name: user.full_name || user.email,
    email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
  };
  const snapshot = {
    contract_id: contract.id,
    contract_number: contract.contract_number,
    payment_id: payment.id,
    competence: payment.competence,
    invoice_number: payment.invoice_number,
    invoice_value: payment.invoice_value,
    paid_value: payment.paid_value,
    status: payment.status,
  };
  const sigSnap = {
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    action_type: 'contract_payment_registered',
    action_label: 'Pagamento de obrigação contratual',
    signed_at: signedAt,
    actor,
    data: snapshot,
  };
  const payloadHash = await sha256(sigSnap);
  const signature = await db.ActionSignature.create({
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    movement_id: '',
    action_type: 'contract_payment_registered',
    action_label: 'Pagamento de obrigação contratual',
    user_id: actor.id,
    user_name: actor.name,
    user_email: actor.email,
    department_id: actor.department_id,
    access_profile_id: actor.access_profile_id,
    signed_at: signedAt,
    signature_method: 'authenticated_session',
    statement: `Ação eletrônica registrada por ${actor.name} em sessão autenticada na Plataforma ETHRA.`,
    payload_hash: payloadHash,
    snapshot: sigSnap,
  });
  // sequence and previous_hash are assigned by the append protocol.
  const ledgerPayload = {
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    event_type: 'contract_payment_registered',
    entity_type: 'contract',
    entity_id: contract.id,
    process_id: contract.process_id || '',
    command_id: commandId,
    actor_user_id: actor.id,
    actor_name: actor.name,
    actor_email: actor.email,
    occurred_at: signedAt,
    payload_hash: payloadHash,
    summary: 'Registro de competência / pagamento contratual',
    snapshot: sigSnap,
  };
  await appendLedgerEvent(db, ledgerPayload);
  return signature;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const action = body?.action || '';
    const db = base44.asServiceRole.entities;
    const perms = await permissionsFor(db, user);
    if (user.role !== 'admin' && !has(perms, 'finance.manage'))
      return Response.json(
        { error: 'Seu perfil não possui permissão financeira para contratos.' },
        { status: 403 },
      );
    if (action === 'ensure_fixed_obligations') {
      const competence = String(body.competence || '').trim();
      const requestedUnitId = String(body.unitId || '').trim();
      if (!/^\d{4}-\d{2}$/.test(competence))
        return Response.json({ error: 'Competência inválida.' }, { status: 400 });
      if (!requestedUnitId) return Response.json({ ok: true, created: 0, skipped: true });
      const unit = (await db.Unit.filter({ id: requestedUnitId, status: 'active' }))[0];
      if (!unit) return Response.json({ error: 'Unidade não localizada.' }, { status: 404 });
      if (user.role !== 'admin') {
        if (user.organization_id !== unit.organization_id)
          return Response.json({ error: 'Unidade fora da sua organização.' }, { status: 403 });
        const links = await db.UserUnit.filter({
          user_id: user.id,
          unit_id: unit.id,
          status: 'active',
        });
        if (!links.length)
          return Response.json({ error: 'Unidade fora do seu acesso.' }, { status: 403 });
      }
      const monthStart = `${competence}-01`;
      const monthEnd = `${competence}-31`;
      const contracts = (
        await db.Contract.filter({
          organization_id: unit.organization_id,
          unit_id: unit.id,
        })
      ).filter(
        (contract: any) =>
          ['active', 'renewal'].includes(contract.status) &&
          contract.billing_reconciliation_enabled === false &&
          (!contract.start_date || contract.start_date <= monthEnd) &&
          (!contract.end_date || contract.end_date >= monthStart),
      );
      let created = 0;
      const obligations: any[] = [];
      for (const contract of contracts) {
        const existing = (
          await db.ContractPayment.filter({
            contract_id: contract.id,
            competence,
          })
        ).find((row: any) => row.status !== 'cancelled');
        if (existing) {
          obligations.push(existing);
          continue;
        }
        const limit = (
          await db.ContractMonthlyLimit.filter({
            contract_id: contract.id,
            competence,
            status: 'active',
          })
        )[0];
        const amount = money(limit?.ceiling_amount ?? contract.monthly_value ?? 0);
        if (!(amount > 0)) continue;
        const payment = await db.ContractPayment.create({
          organization_id: contract.organization_id,
          unit_id: contract.unit_id,
          contract_id: contract.id,
          process_id: contract.process_id || '',
          funding_source_id: contract.funding_source_id || '',
          parliamentary_amendment_id: contract.parliamentary_amendment_id || '',
          funding_destination_confirmed: Boolean(contract.funding_destination_confirmed),
          competence,
          invoice_number: '',
          invoice_value: amount,
          paid_value: 0,
          status: 'pending',
          production_quantity: 0,
          production_value: 0,
          ceiling_value: Number(limit?.ceiling_amount || 0),
          overage_value: 0,
          source_type: 'contract_schedule',
          billing_event_ids: [],
          contract_service_breakdown: [],
          finance_ready_at: nowIso(),
          finance_ready_by_id: user.id,
          finance_ready_by_name: user.full_name || user.email,
          created_by_id: user.id,
          created_by_name: user.full_name || user.email,
          created_at: nowIso(),
          notes:
            'Obrigação financeira gerada automaticamente pela vigência e pelo valor mensal do contrato.',
          is_estimated: false,
        });
        obligations.push(payment);
        created += 1;
      }
      return Response.json({ ok: true, created, obligations });
    }
    if (action === 'pay_obligation') {
      const payment = (await db.ContractPayment.filter({ id: body.paymentId }))[0];
      if (!payment)
        return Response.json({ error: 'Obrigação financeira não localizada.' }, { status: 404 });
      const contract = (await db.Contract.filter({ id: payment.contract_id }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      await assertUnitScope(db, user, contract);
      if (payment.status === 'cancelled')
        return Response.json({ error: 'Obrigação cancelada não pode ser paga.' }, { status: 409 });
      if (payment.status === 'paid') return Response.json({ ok: true, payment, idempotent: true });
      if (!['billing_reconciliation', 'contract_schedule'].includes(payment.source_type))
        return Response.json(
          { error: 'Este lançamento não pertence ao fluxo financeiro automático atual.' },
          { status: 409 },
        );
      const invoiceNumber = String(body.invoiceNumber || payment.invoice_number || '').trim();
      const paymentDate = String(body.paymentDate || '').trim();
      const invoiceValue = money(payment.invoice_value);
      const alreadyPaid = money(payment.paid_value || 0);
      const paymentAmount = money(
        body.paidValue == null ? Math.max(0, invoiceValue - alreadyPaid) : body.paidValue,
      );
      const newPaidValue = money(alreadyPaid + paymentAmount);
      if (!invoiceNumber)
        return Response.json({ error: 'Informe o número da Nota Fiscal.' }, { status: 400 });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate))
        return Response.json({ error: 'Informe a data do pagamento.' }, { status: 400 });
      if (!(paymentAmount > 0) || newPaidValue > invoiceValue)
        return Response.json({ error: 'Valor de pagamento inválido.' }, { status: 400 });

      const supplier = contract.supplier_id
        ? (await db.Supplier.filter({ id: contract.supplier_id }))[0]
        : null;
      const fullPayment = newPaidValue >= invoiceValue;
      const status = fullPayment ? 'paid' : 'partial';
      const update = {
        invoice_number: invoiceNumber,
        paid_value: newPaidValue,
        payment_date: paymentDate,
        status,
        proof_file_uri: String(body.proofFileUri || payment.proof_file_uri || ''),
        proof_file_name: String(body.proofFileName || payment.proof_file_name || ''),
        invoice_file_uri: String(body.invoiceFileUri || payment.invoice_file_uri || ''),
        invoice_file_name: String(body.invoiceFileName || payment.invoice_file_name || ''),
        paid_by_id: user.id,
        paid_by_name: user.full_name || user.email,
        paid_at: nowIso(),
        notes: [
          String(payment.notes || '').trim(),
          String(body.notes || '').trim(),
          supplier?.fiscal_regularity_status && supplier.fiscal_regularity_status !== 'regular'
            ? `Regularidade fiscal no momento do pagamento: ${supplier.fiscal_regularity_status}.`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      };
      await db.ContractPayment.update(payment.id, update);
      const updatedPayment = { ...payment, ...update };
      if (payment.production_reconciliation_id) {
        await db.ContractProductionReconciliation.update(payment.production_reconciliation_id, {
          status: fullPayment ? 'paid' : 'sent_to_finance',
          finance_payment_id: payment.id,
        });
      }
      const eventIds = Array.isArray(payment.billing_event_ids) ? payment.billing_event_ids : [];
      for (const eventId of eventIds)
        await db.BillingEvent.update(eventId, {
          finance_payment_id: payment.id,
          contract_finance_status: fullPayment ? 'paid' : 'sent_to_finance',
        });
      const aggregateEntryIds = Array.isArray(payment.contract_billing_entry_ids)
        ? payment.contract_billing_entry_ids
        : [];
      for (const entryId of aggregateEntryIds)
        await db.ContractBillingEntry.update(entryId, {
          finance_payment_id: payment.id,
          status: fullPayment ? 'paid' : 'sent_to_finance',
        });
      const signature = await appendAudit(
        db,
        user,
        contract,
        updatedPayment,
        `PAY-${payment.id}-${paymentDate}`,
      );
      return Response.json({
        ok: true,
        payment: updatedPayment,
        signature,
        fiscal_regularity_status: supplier?.fiscal_regularity_status || 'pending',
      });
    }
    if (action === 'finance_dashboard') {
      const competence = String(body.competence || new Date().toISOString().slice(0, 7));
      const requestedUnitId = String(body.unitId || '');
      let organizationId = String(body.organizationId || '');
      if (user.role === 'admin') {
        if (requestedUnitId) {
          const selectedUnit = (await db.Unit.filter({ id: requestedUnitId, status: 'active' }))[0];
          if (!selectedUnit)
            return Response.json({ error: 'Unidade não localizada.' }, { status: 404 });
          organizationId = selectedUnit.organization_id || organizationId;
        }
        if (!organizationId) {
          const firstUnit = (await db.Unit.filter({ status: 'active' }))[0];
          organizationId = firstUnit?.organization_id || '';
        }
      } else {
        organizationId = organizationId || String(user.organization_id || '');
        if (user.organization_id !== organizationId)
          return Response.json({ error: 'Organização fora do seu acesso.' }, { status: 403 });
      }
      if (!organizationId)
        return Response.json({ error: 'Organização não identificada.' }, { status: 400 });
      const [allContracts, payments, reconciliations, monthlyLimits, suppliers, units, links] =
        await Promise.all([
          db.Contract.filter({ organization_id: organizationId }),
          db.ContractPayment.filter({ organization_id: organizationId }),
          db.ContractProductionReconciliation.filter({ organization_id: organizationId }),
          db.ContractMonthlyLimit.filter({
            organization_id: organizationId,
            status: 'active',
          }),
          db.Supplier.filter({ organization_id: organizationId, status: 'active' }),
          db.Unit.filter({ organization_id: organizationId, status: 'active' }),
          user.role === 'admin'
            ? Promise.resolve([])
            : db.UserUnit.filter({ user_id: user.id, status: 'active' }),
        ]);
      const allowed = user.role === 'admin' ? null : new Set(links.map((x: any) => x.unit_id));
      const contracts = allContracts.filter(
        (c: any) =>
          (!allowed || allowed.has(c.unit_id)) &&
          c.contract_number !== 'DEMO-001/2026' &&
          ['active', 'renewal'].includes(c.status),
      );
      const contractIds = new Set(contracts.map((c: any) => c.id));
      return Response.json({
        competence,
        units: units.filter((u: any) => !allowed || allowed.has(u.id)),
        contracts,
        suppliers,
        monthly_limits: monthlyLimits.filter(
          (row: any) => contractIds.has(row.contract_id) && row.competence === competence,
        ),
        monthly_limit_history: monthlyLimits.filter((row: any) => contractIds.has(row.contract_id)),
        payment_history: payments.filter(
          (p: any) => contractIds.has(p.contract_id) && p.status !== 'cancelled',
        ),
        payments: payments.filter(
          (p: any) => contractIds.has(p.contract_id) && p.competence === competence,
        ),
        reconciliation_history: reconciliations.filter((r: any) => contractIds.has(r.contract_id)),
        reconciliations: reconciliations.filter(
          (r: any) => contractIds.has(r.contract_id) && r.competence === competence,
        ),
      });
    }
    if (action === 'reconcile_production') {
      if (user.role !== 'admin')
        return Response.json(
          {
            error:
              'A conciliação manual é uma rota técnica de recuperação. O fluxo normal deve nascer no Faturamento e ser encaminhado ao Financeiro.',
          },
          { status: 409 },
        );
      const contract = (await db.Contract.filter({ id: body.contractId }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      await assertUnitScope(db, user, contract);
      if (contract.billing_reconciliation_enabled === false)
        return Response.json(
          { error: 'Conciliação com faturamento está desativada neste contrato.' },
          { status: 409 },
        );
      const competence = String(body.competence || '').trim();
      if (!/^\d{4}-\d{2}$/.test(competence))
        return Response.json({ error: 'Competência inválida.' }, { status: 400 });
      const events = (
        await db.BillingEvent.filter({ provider_contract_id: contract.id, competence })
      ).filter((event: any) => BILLING_RECONCILIATION_STATUSES.includes(event.status));
      const breakdown = summarizeProduction(events);
      const quantity = events.reduce(
        (sum: number, event: any) => sum + Number(event.quantity || 0),
        0,
      );
      const unresolved = events.filter(
        (event: any) =>
          event.contract_pricing_status !== 'resolved' ||
          !event.contract_service_rate_id ||
          !Number.isFinite(Number(event.contract_total_value)),
      );
      if (unresolved.length)
        return Response.json(
          {
            error: `${unresolved.length} lançamento(s) não possuem preço contratual resolvido.`,
          },
          { status: 409 },
        );
      const productionValue = money(
        events.reduce(
          (sum: number, event: any) => sum + Number(event.contract_total_value || 0),
          0,
        ),
      );
      const referenceValue = money(
        events.reduce(
          (sum: number, event: any) =>
            sum + Number(event.reference_total_value ?? event.total_value ?? 0),
          0,
        ),
      );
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
        contract.financial_model === 'monthly_ceiling'
          ? money(Math.max(0, productionValue - ceiling))
          : 0;
      const summary = reconciliationSummary(
        contract,
        competence,
        quantity,
        productionValue,
        ceiling,
        overage,
        breakdown,
      );
      const existing = (
        await db.ContractProductionReconciliation.filter({ contract_id: contract.id, competence })
      )[0];
      const payload = {
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        supplier_id: contract.supplier_id,
        supplier_name: contract.supplier_name,
        competence,
        source: 'billing',
        billing_event_ids: events.map((event: any) => event.id),
        procedure_count: quantity,
        production_value: productionValue,
        reference_value: referenceValue,
        contract_limit_mode:
          contract.financial_model === 'monthly_ceiling'
            ? 'monthly_ceiling'
            : 'unlimited_production',
        monthly_ceiling: ceiling,
        monthly_limit_id: monthlyLimit?.id || '',
        overage_value: overage,
        status: 'reconciled',
        reviewed_by_id: user.id,
        reviewed_by_name: user.full_name || user.email,
        reviewed_at: nowIso(),
        summary,
        procedure_breakdown: breakdown,
      };
      const reconciliation = existing
        ? (await db.ContractProductionReconciliation.update(existing.id, payload),
          { ...existing, ...payload })
        : await db.ContractProductionReconciliation.create(payload);
      return Response.json({ reconciliation, events_count: events.length });
    }
    if (action === 'send_reconciliation_to_finance') {
      if (user.role !== 'admin')
        return Response.json(
          {
            error:
              'O Financeiro não cria obrigações. A competência deve ser encaminhada pelo módulo de Faturamento.',
          },
          { status: 409 },
        );
      const reconciliation = (
        await db.ContractProductionReconciliation.filter({ id: body.reconciliationId })
      )[0];
      if (!reconciliation)
        return Response.json({ error: 'Conciliação não localizada.' }, { status: 404 });
      const contract = (await db.Contract.filter({ id: reconciliation.contract_id }))[0];
      if (!contract) return Response.json({ error: 'Contrato não localizado.' }, { status: 404 });
      await assertUnitScope(db, user, contract);
      if (reconciliation.finance_payment_id) {
        const payment = (
          await db.ContractPayment.filter({ id: reconciliation.finance_payment_id })
        )[0];
        return Response.json({ ok: true, payment, reconciliation, idempotent: true });
      }
      const existingPayment = (
        await db.ContractPayment.filter({
          contract_id: contract.id,
          competence: reconciliation.competence,
        })
      ).find((row: any) => row.status !== 'cancelled');
      if (existingPayment) {
        await db.ContractProductionReconciliation.update(reconciliation.id, {
          status: 'sent_to_finance',
          finance_payment_id: existingPayment.id,
        });
        return Response.json({
          ok: true,
          payment: existingPayment,
          reconciliation: {
            ...reconciliation,
            status: 'sent_to_finance',
            finance_payment_id: existingPayment.id,
          },
          idempotent: true,
        });
      }
      const payment = await db.ContractPayment.create({
        organization_id: contract.organization_id,
        unit_id: contract.unit_id,
        contract_id: contract.id,
        process_id: contract.process_id || '',
        competence: reconciliation.competence,
        invoice_number: '',
        invoice_value: Number(reconciliation.production_value || 0),
        paid_value: 0,
        status: 'pending',
        production_reconciliation_id: reconciliation.id,
        production_quantity: Number(reconciliation.procedure_count || 0),
        production_value: Number(reconciliation.production_value || 0),
        ceiling_value: Number(reconciliation.monthly_ceiling || 0),
        overage_value: Number(reconciliation.overage_value || 0),
        source_type: 'billing_reconciliation',
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: nowIso(),
        notes:
          reconciliation.summary ||
          'Produção conciliada com o Faturamento e encaminhada ao Financeiro.',
      });
      await db.ContractProductionReconciliation.update(reconciliation.id, {
        status: 'sent_to_finance',
        finance_payment_id: payment.id,
      });
      return Response.json({
        ok: true,
        payment,
        reconciliation: {
          ...reconciliation,
          status: 'sent_to_finance',
          finance_payment_id: payment.id,
        },
      });
    }
    if (action === 'register_payment')
      return Response.json(
        {
          error:
            'Lançamento financeiro manual descontinuado. A obrigação deve nascer do Faturamento ou da programação do contrato e ser paga pelo Financeiro.',
        },
        { status: 409 },
      );
    return Response.json({ error: 'Ação financeira contratual não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('contractFinanceGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no gateway financeiro contratual.' },
      { status: 500 },
    );
  }
});
