import { unitFor } from './access.ts';
import { BillingError, text, validCompetence } from './policy.ts';
import { nowIso } from './production.ts';
import { serviceDay } from './professionals.ts';

const money = (value: any) => Math.round(Number(value || 0) * 100) / 100;

function activeRate(rate: any, day: string) {
  return (
    rate?.status === 'active' &&
    (!rate.effective_from || rate.effective_from <= day) &&
    (!rate.effective_to || rate.effective_to >= day)
  );
}

async function contractForUnit(db: any, unit: any, contractId: string) {
  const contract = (
    await db.Contract.filter({
      id: contractId,
      organization_id: unit.organization_id,
    })
  )[0];
  if (!contract || contract.unit_id !== unit.id || !['active', 'renewal'].includes(contract.status))
    throw new BillingError('Contrato ativo não localizado para esta unidade.', 409);
  return contract;
}

export async function contractEntryWorkspace(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const competence = text(body.competence);
  if (!validCompetence(competence)) throw new BillingError('Competência inválida.');
  const monthStart = `${competence}-01`;
  const monthEnd = `${competence}-31`;
  const [contracts, rates, entries] = await Promise.all([
    db.Contract.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
    }),
    db.ContractServiceRate.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
      status: 'active',
    }),
    db.ContractBillingEntry.filter({
      organization_id: unit.organization_id,
      unit_id: unit.id,
      competence,
    }),
  ]);
  const eligibleContracts = contracts.filter(
    (contract: any) =>
      ['active', 'renewal'].includes(contract.status) &&
      contract.billing_reconciliation_enabled !== false &&
      (!contract.start_date || contract.start_date <= monthEnd) &&
      (!contract.end_date || contract.end_date >= monthStart),
  );
  const contractIds = new Set(eligibleContracts.map((contract: any) => contract.id));
  return {
    contracts: eligibleContracts.map((contract: any) => ({
      id: contract.id,
      contract_number: contract.contract_number,
      supplier_id: contract.supplier_id,
      supplier_name: contract.supplier_name,
      financial_model: contract.financial_model,
      monthly_ceiling: contract.monthly_ceiling,
    })),
    rates: rates.filter(
      (rate: any) => contractIds.has(rate.contract_id) && activeRate(rate, monthStart),
    ),
    entries: entries
      .filter((entry: any) => entry.status !== 'cancelled')
      .sort((a: any, b: any) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0)),
    complete: true,
  };
}

export async function createContractEntry(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const competence = text(body.competence);
  if (!validCompetence(competence)) throw new BillingError('Competência inválida.');
  const contract = await contractForUnit(db, unit, text(body.contractId));
  if (contract.billing_reconciliation_enabled === false)
    throw new BillingError(
      'Este contrato é financeiro fixo e sua obrigação nasce automaticamente do instrumento.',
      409,
    );
  const rate = (
    await db.ContractServiceRate.filter({
      id: text(body.serviceRateId),
      contract_id: contract.id,
      organization_id: unit.organization_id,
      unit_id: unit.id,
      status: 'active',
    })
  )[0];
  if (!rate) throw new BillingError('Item da tabela contratual não localizado.', 404);

  if (rate.requires_patient !== false) {
    const patientEvents = await db.BillingEvent.filter({
      provider_contract_id: contract.id,
      competence,
      contract_service_rate_id: rate.id,
    });
    if (patientEvents.some((event: any) => !['rejected', 'glosa'].includes(event.status)))
      throw new BillingError(
        'Este serviço já possui produção individual por paciente nesta competência. Use apenas uma forma de apuração para evitar duplicidade.',
        409,
      );
  }

  const performedOn = text(body.performedOn) || `${competence}-01`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(performedOn) || performedOn.slice(0, 7) !== competence)
    throw new BillingError('A data da produção deve pertencer à competência selecionada.');
  const day = serviceDay(`${performedOn}T12:00:00-03:00`);
  if (!activeRate(rate, day))
    throw new BillingError('Item contratual fora da vigência na data informada.', 409);

  const quantity = Number(body.quantity || 0);
  if (!Number.isFinite(quantity) || quantity <= 0)
    throw new BillingError('Informe quantidade positiva.');
  if (rate.rate_kind === 'monthly' && quantity !== 1)
    throw new BillingError('Item mensal deve ser lançado uma única vez com quantidade 1.');

  if (rate.rate_kind === 'monthly') {
    const duplicate = await db.ContractBillingEntry.filter({
      contract_id: contract.id,
      competence,
      service_rate_id: rate.id,
    });
    if (duplicate.some((entry: any) => entry.status !== 'cancelled'))
      throw new BillingError('Este item mensal já foi lançado nesta competência.', 409);
  }

  let professional: any = null;
  const engagementId = text(body.professionalEngagementId);
  if (engagementId) {
    const engagement = (
      await db.ProfessionalEngagement.filter({
        id: engagementId,
        organization_id: unit.organization_id,
        unit_id: unit.id,
        contract_id: contract.id,
        status: 'active',
      })
    )[0];
    if (!engagement)
      throw new BillingError('Vínculo profissional incompatível com este contrato.', 409);
    if (
      engagement.starts_on > performedOn ||
      (engagement.ends_on && engagement.ends_on < performedOn)
    )
      throw new BillingError('Vínculo profissional fora da vigência nesta data.', 409);
    professional = (
      await db.HealthProfessional.filter({
        id: engagement.professional_id,
        organization_id: unit.organization_id,
        status: 'active',
      })
    )[0];
    if (!professional) throw new BillingError('Profissional vinculado não localizado.', 409);
  }

  const unitValue = money(rate.unit_price);
  const totalValue = money(quantity * unitValue);
  const entry = await db.ContractBillingEntry.create({
    organization_id: unit.organization_id,
    unit_id: unit.id,
    contract_id: contract.id,
    supplier_id: contract.supplier_id,
    supplier_name: contract.supplier_name,
    competence,
    service_rate_id: rate.id,
    service_code: rate.service_code || '',
    service_name: rate.service_name,
    billing_unit: rate.billing_unit || 'unidade',
    rate_kind: rate.rate_kind || 'other',
    quantity,
    unit_value: unitValue,
    total_value: totalValue,
    source_instrument: rate.source_instrument || '',
    performed_on: performedOn,
    professional_id: professional?.id || '',
    professional_name: professional?.full_name || '',
    professional_engagement_id: engagementId,
    notes: text(body.notes),
    status: 'ready',
    reconciliation_id: '',
    finance_payment_id: '',
    created_at: nowIso(),
    created_by_id: access.user.id,
    created_by_name: access.user.full_name || access.user.email,
  });
  await db.AuditLog.create({
    organization_id: unit.organization_id,
    user_id: access.user.id,
    user_name: access.user.full_name || access.user.email || '',
    action: 'contract_billing_entry_created',
    entity_type: 'contract_billing_entry',
    entity_id: entry.id,
    new_data: {
      contract_id: contract.id,
      competence,
      service_rate_id: rate.id,
      service_name: rate.service_name,
      quantity,
      unit_value: unitValue,
      total_value: totalValue,
    },
    occurred_at: nowIso(),
  });
  return { entry };
}

export async function cancelContractEntry(db: any, access: any, body: any) {
  const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
  const entry = (
    await db.ContractBillingEntry.filter({
      id: text(body.entryId),
      organization_id: unit.organization_id,
      unit_id: unit.id,
    })
  )[0];
  if (!entry) throw new BillingError('Lançamento contratual não localizado.', 404);
  if (entry.status !== 'ready')
    throw new BillingError(
      'Produção já encaminhada ao Financeiro não pode ser cancelada por esta tela.',
      409,
    );
  await db.ContractBillingEntry.update(entry.id, {
    status: 'cancelled',
    notes: [text(entry.notes), text(body.reason) || 'Cancelado no Faturamento.']
      .filter(Boolean)
      .join(' '),
  });
  await db.AuditLog.create({
    organization_id: unit.organization_id,
    user_id: access.user.id,
    user_name: access.user.full_name || access.user.email || '',
    action: 'contract_billing_entry_cancelled',
    entity_type: 'contract_billing_entry',
    entity_id: entry.id,
    new_data: { reason: text(body.reason) },
    occurred_at: nowIso(),
  });
  return { ok: true };
}
