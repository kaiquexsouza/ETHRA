const money = (value) => Math.round(Number(value || 0) * 100) / 100;

export function buildContractFinancialHealth(
  contract,
  reconciliations = [],
  monthlyLimits = [],
  asOfCompetence = '',
) {
  if (!contract)
    return {
      status: 'unknown',
      executed: 0,
      remainingBalance: 0,
      projectedBalance: 0,
      trendProjectedBalance: 0,
      totalOverage: 0,
      overageMonths: 0,
    };

  const contractRows = reconciliations
    .filter(
      (row) =>
        row.contract_id === contract.id &&
        row.status !== 'cancelled' &&
        row.competence &&
        (!asOfCompetence || row.competence <= asOfCompetence),
    )
    .sort((a, b) => a.competence.localeCompare(b.competence));

  const limits = monthlyLimits
    .filter(
      (row) => row.contract_id === contract.id && row.status !== 'cancelled' && row.competence,
    )
    .sort((a, b) => a.competence.localeCompare(b.competence));

  const lastCompetence = contractRows.at(-1)?.competence || '';
  const executed = money(
    contractRows.reduce((sum, row) => sum + Number(row.production_value || 0), 0),
  );
  const currentValue = money(contract.current_value || 0);
  const remainingBalance = money(currentValue - executed);

  const endCompetence = contract.end_date ? String(contract.end_date).slice(0, 7) : '';
  const futureLimits = limits.filter(
    (row) =>
      (!lastCompetence || row.competence > lastCompetence) &&
      (!endCompetence || row.competence <= endCompetence),
  );
  const plannedRemaining = money(
    futureLimits.reduce((sum, row) => sum + Number(row.ceiling_amount || 0), 0),
  );
  const projectedEndValue = money(executed + plannedRemaining);
  const projectedBalance = money(currentValue - projectedEndValue);

  const overageRows = contractRows.filter((row) => Number(row.overage_value || 0) > 0);
  const totalOverage = money(
    overageRows.reduce((sum, row) => sum + Number(row.overage_value || 0), 0),
  );
  const largestOverage =
    [...overageRows].sort(
      (a, b) => Number(b.overage_value || 0) - Number(a.overage_value || 0),
    )[0] || null;

  const recent = contractRows.slice(-3);
  const recentAverage = recent.length
    ? money(recent.reduce((sum, row) => sum + Number(row.production_value || 0), 0) / recent.length)
    : 0;
  const trendProjectedEndValue = money(executed + recentAverage * futureLimits.length);
  const trendProjectedBalance = money(currentValue - trendProjectedEndValue);

  const exhaustionFromValues = (initialBalance, futureValues) => {
    let balance = initialBalance;
    for (const row of futureValues) {
      balance = money(balance - Number(row.value || 0));
      if (balance < 0) return { competence: row.competence, balance };
    }
    return null;
  };

  const plannedExhaustion = exhaustionFromValues(
    remainingBalance,
    futureLimits.map((row) => ({ competence: row.competence, value: row.ceiling_amount })),
  );
  const trendExhaustion = exhaustionFromValues(
    remainingBalance,
    futureLimits.map((row) => ({ competence: row.competence, value: recentAverage })),
  );

  let status = 'healthy';
  let exhaustion = null;
  if (projectedBalance < 0) {
    status = 'insufficient';
    exhaustion = plannedExhaustion;
  } else if (trendProjectedBalance < 0) {
    status = 'trend_risk';
    exhaustion = trendExhaustion;
  } else if (
    plannedRemaining > 0 &&
    remainingBalance >= 0 &&
    remainingBalance / plannedRemaining < 1.05
  ) {
    status = 'attention';
  }

  return {
    status,
    currentValue,
    executed,
    remainingBalance,
    lastCompetence,
    plannedRemaining,
    projectedEndValue,
    projectedBalance,
    recentAverage,
    trendProjectedEndValue,
    trendProjectedBalance,
    exhaustionCompetence: exhaustion?.competence || '',
    totalOverage,
    overageMonths: overageRows.length,
    largestOverage,
    latest: contractRows.at(-1) || null,
    futureMonths: futureLimits.length,
    estimatedOnly:
      contractRows.length > 0 && contractRows.every((row) => Boolean(row.is_estimated)),
  };
}

export function contractHealthLabel(status) {
  return (
    {
      healthy: 'Saldo suficiente',
      attention: 'Margem apertada',
      trend_risk: 'Risco pela tendência',
      insufficient: 'Saldo insuficiente projetado',
      unknown: 'Sem projeção',
    }[status] || status
  );
}

export function contractHealthTone(status) {
  if (status === 'insufficient') return 'danger';
  if (status === 'trend_risk' || status === 'attention') return 'warning';
  if (status === 'healthy') return 'success';
  return 'neutral';
}
