// Pure financial calculations for contracts.
// Keep calculations here so list/detail/report screens always use the same rule.

export function calculateContractFinancialSummary(contract, payments = []) {
  const activePayments = payments.filter((payment) => payment.status !== 'cancelled');
  const currentValue = Number(contract?.current_value || 0);
  const totalPaid = activePayments.reduce(
    (sum, payment) => sum + Number(payment.paid_value || 0),
    0,
  );
  const totalInvoiced = activePayments.reduce(
    (sum, payment) => sum + Number(payment.invoice_value || 0),
    0,
  );
  const pendingValue = activePayments.reduce(
    (sum, payment) =>
      sum + Math.max(0, Number(payment.invoice_value || 0) - Number(payment.paid_value || 0)),
    0,
  );
  const hasCeiling = contract?.financial_model === 'monthly_ceiling';
  const balance = hasCeiling
    ? Math.max(0, Number(contract?.monthly_ceiling || 0) - totalInvoiced)
    : null;
  const usedPct =
    hasCeiling && Number(contract?.monthly_ceiling || 0) > 0
      ? Math.min(100, (totalInvoiced / Number(contract.monthly_ceiling)) * 100)
      : null;

  return { currentValue, totalPaid, totalInvoiced, pendingValue, balance, usedPct, hasCeiling };
}

export function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
