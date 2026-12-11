import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const nowIso = () => new Date().toISOString();
const commandId = (prefix = 'PURPAY') =>
  `${prefix}-${crypto.randomUUID?.() || Date.now().toString(36)}`;

async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const profile = (
    await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' })
  )[0];
  return profile?.permissions || [];
}
const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);

async function unitAllowed(db: any, user: any, unitId: string) {
  if (user.role === 'admin') return true;
  const rows = await db.UserUnit.filter({ user_id: user.id, unit_id: unitId, status: 'active' });
  return rows.length > 0;
}

async function eligiblePurchase(db: any, process: any) {
  if (!process || process.process_type !== 'purchase')
    throw new Error('O pagamento deve estar vinculado a um processo de Compra do ETHRA.');
  if (!['finance_payment', 'paid'].includes(process.current_stage))
    throw new Error('A compra ainda não chegou à etapa de pagamento.');
  const maps = await db.QuotationMap.filter({
    process_id: process.id,
    process_type: 'purchase',
    status: 'approved',
  });
  const map = [...maps].sort(
    (a: any, b: any) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0),
  )[0];
  if (!map?.selected_quotation_id)
    throw new Error('Mapa de cotação aprovado sem fornecedor vencedor.');
  const quotation = (await db.Quotation.filter({ id: map.selected_quotation_id }))[0];
  if (!quotation || quotation.status !== 'selected')
    throw new Error('Cotação vencedora não localizada ou não selecionada.');
  const receipts = await db.InventoryPurchaseReceipt.filter({
    purchase_process_id: process.id,
    status: 'posted',
  });
  if (!receipts.length && process.current_stage !== 'paid')
    throw new Error('A compra ainda não possui recebimento registrado pelo Almoxarifado.');
  return { map, quotation, receipts };
}

async function auditPaid(db: any, user: any, process: any, payment: any) {
  const now = nowIso();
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
    note: 'Pagamento da compra registrado no módulo Financeiro.',
    occurred_at: now,
    snapshot: {
      purchase_payment_id: payment.id,
      payable_value: payment.payable_value,
      paid_value: payment.paid_value,
      invoice_number: payment.invoice_number || '',
    },
  });
  const signature = await db.ActionSignature.create({
    organization_id: process.organization_id,
    unit_id: process.unit_id,
    entity_type: 'financial',
    entity_id: payment.id,
    process_id: process.id,
    movement_id: movement.id,
    action_type: 'purchase_payment_registered',
    action_label: 'Pagamento de compra registrado',
    user_id: user.id,
    user_name: user.full_name || user.email,
    user_email: user.email || '',
    department_id: user.department_id || '',
    access_profile_id: user.access_profile_id || '',
    signed_at: now,
    signature_method: 'authenticated_session',
    statement: `Pagamento registrado por ${user.full_name || user.email} em sessão autenticada no ETHRA.`,
    payload_hash: '',
    snapshot: {
      protocol_number: process.protocol_number,
      purchase_payment_id: payment.id,
      supplier_name: payment.supplier_name,
      payable_value: payment.payable_value,
      paid_value: payment.paid_value,
    },
  });
  await db.ProcessMovement.update(movement.id, { signature_id: signature.id });
  return { movement, signature };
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
        { error: 'Seu perfil não possui permissão financeira.' },
        { status: 403 },
      );

    if (action === 'dashboard') {
      const unitId = String(body.unitId || '');
      let processes = await db.Process.filter({ process_type: 'purchase' });
      if (unitId) processes = processes.filter((row: any) => row.unit_id === unitId);
      if (user.role !== 'admin') {
        const links = await db.UserUnit.filter({ user_id: user.id, status: 'active' });
        const allowed = new Set(links.map((row: any) => row.unit_id));
        processes = processes.filter((row: any) => allowed.has(row.unit_id));
      }
      const visible = processes.filter((row: any) =>
        [
          'finance_processing',
          'awaiting_delivery',
          'receiving',
          'awaiting_attestation',
          'finance_payment',
          'paid',
        ].includes(row.current_stage),
      );
      const ids = new Set(visible.map((row: any) => row.id));
      let [payments, maps, quotations, suppliers, units] = await Promise.all([
        db.PurchasePayment.list(),
        db.QuotationMap.filter({ process_type: 'purchase' }),
        db.Quotation.list(),
        db.Supplier.list(),
        db.Unit.filter({ status: 'active' }),
      ]);
      for (const process of visible.filter((row: any) => row.current_stage === 'finance_payment')) {
        const existing = payments.find(
          (row: any) => row.process_id === process.id && row.status !== 'cancelled',
        );
        if (existing) continue;
        const map = maps
          .filter((row: any) => row.process_id === process.id && row.status === 'approved')
          .sort(
            (a: any, b: any) => Date.parse(b.generated_at || 0) - Date.parse(a.generated_at || 0),
          )[0];
        const quotation = quotations.find(
          (row: any) => row.id === map?.selected_quotation_id && row.status === 'selected',
        );
        if (!quotation || !(Number(quotation.total_value || 0) > 0)) continue;
        const pending = await db.PurchasePayment.create({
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
          notes: 'Obrigação criada automaticamente após recebimento e ateste da compra.',
        });
        payments = [...payments, pending];
      }
      return Response.json({
        processes: visible,
        payments: payments.filter((row: any) => ids.has(row.process_id)),
        quotation_maps: maps.filter(
          (row: any) => ids.has(row.process_id) && row.status === 'approved',
        ),
        quotations: quotations.filter(
          (row: any) => ids.has(row.process_id) && row.status === 'selected',
        ),
        suppliers,
        units: unitId ? units.filter((row: any) => row.id === unitId) : units,
      });
    }

    if (action === 'pay') {
      const process = (await db.Process.filter({ id: body.processId }))[0];
      if (!process) return Response.json({ error: 'Processo não localizado.' }, { status: 404 });
      if (!(await unitAllowed(db, user, process.unit_id)))
        return Response.json({ error: 'Unidade fora do seu acesso.' }, { status: 403 });
      const existing = (await db.PurchasePayment.filter({ process_id: process.id })).find(
        (row: any) => row.status !== 'cancelled',
      );
      if (existing?.status === 'paid')
        return Response.json({ ok: true, payment: existing, idempotent: true });
      const { map, quotation } = await eligiblePurchase(db, process);
      const payableValue = Number(quotation.total_value || 0);
      if (!(payableValue > 0)) throw new Error('A cotação vencedora não possui valor pagável.');
      const invoiceNumber = String(body.invoiceNumber || '').trim();
      const paymentDate = String(body.paymentDate || '').trim();
      if (!invoiceNumber) throw new Error('Informe o número da Nota Fiscal.');
      if (!paymentDate) throw new Error('Informe a data do pagamento.');
      const now = nowIso();
      const payload = {
        organization_id: process.organization_id,
        unit_id: process.unit_id,
        process_id: process.id,
        protocol_number: process.protocol_number,
        supplier_id: quotation.supplier_id || map.selected_supplier_id || '',
        supplier_name: quotation.supplier_name || map.selected_supplier_name || '',
        supplier_cnpj: quotation.supplier_cnpj || '',
        quotation_map_id: map.id,
        quotation_id: quotation.id,
        competence: String(body.competence || paymentDate.slice(0, 7)),
        invoice_number: invoiceNumber,
        payable_value: payableValue,
        paid_value: payableValue,
        payment_date: paymentDate,
        status: 'paid',
        proof_file_uri: String(body.proofFileUri || ''),
        proof_file_name: String(body.proofFileName || ''),
        created_by_id: user.id,
        created_by_name: user.full_name || user.email,
        created_at: existing?.created_at || now,
        paid_by_id: user.id,
        paid_by_name: user.full_name || user.email,
        paid_at: now,
        notes: String(body.notes || '').trim(),
        funding_source_id: process.funding_source_id || existing?.funding_source_id || '',
        parliamentary_amendment_id:
          process.parliamentary_amendment_id || existing?.parliamentary_amendment_id || '',
        funding_destination_confirmed: Boolean(
          process.funding_destination_confirmed || existing?.funding_destination_confirmed,
        ),
      };
      let payment;
      if (existing) {
        await db.PurchasePayment.update(existing.id, payload);
        payment = { ...existing, ...payload };
      } else payment = await db.PurchasePayment.create(payload);
      await db.Process.update(process.id, {
        current_stage: 'paid',
        status: 'completed',
        closed_at: now,
        last_movement_at: now,
      });
      const audit = await auditPaid(db, user, process, payment);
      return Response.json({ ok: true, payment, ...audit });
    }

    return Response.json({ error: 'Ação financeira de compras inválida.' }, { status: 400 });
  } catch (error) {
    console.error('purchaseFinanceGateway', error);
    return Response.json(
      { error: error?.message || 'Falha no Financeiro de Compras.' },
      { status: 500 },
    );
  }
});
