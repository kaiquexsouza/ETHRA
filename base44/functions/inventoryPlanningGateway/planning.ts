const DAY = 86_400_000;
const round = (value, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(Number(value || 0) * factor) / factor;
};
const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const mean = (values) =>
  values.length ? values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length : 0;
const deviation = (values) => {
  if (!values.length) return 0;
  const avg = mean(values);
  return Math.sqrt(mean(values.map((value) => (Number(value || 0) - avg) ** 2)));
};

const dateMs = (value) => {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : 0;
};

const daysBetween = (from, to) => Math.max(0, (dateMs(to) - dateMs(from)) / DAY);

function classifyXyz(buckets, historyDays) {
  if (historyDays < 90) return { xyz: null, variability: null, sufficient: false };
  const avg = mean(buckets);
  if (!(avg > 0)) return { xyz: null, variability: null, sufficient: false };
  const cv = deviation(buckets) / avg;
  return {
    xyz: cv <= 0.5 ? 'X' : cv <= 1 ? 'Y' : 'Z',
    variability: round(cv, 3),
    sufficient: true,
  };
}

function abcByProduct(products, usageValueByProduct) {
  const rows = products
    .map((product) => ({
      productId: product.id,
      value: Number(usageValueByProduct.get(product.id) || 0),
    }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const result = new Map();
  let cumulative = 0;
  for (const row of rows) {
    const shareBefore = total > 0 ? cumulative / total : 1;
    result.set(row.productId, shareBefore < 0.8 ? 'A' : shareBefore < 0.95 ? 'B' : 'C');
    cumulative += row.value;
  }
  return { result, total };
}

function productForPurchaseItem(item, productByNormalized, aliasToProduct) {
  const description = normalize(item?.description);
  return aliasToProduct.get(description) || productByNormalized.get(description) || '';
}

function recommendationFor({
  risk,
  sameUnitTransfer,
  crossUnitTransfer,
  inPurchase,
  inTransit,
  contractMappingAvailable = false,
}) {
  const checks = [];
  if (sameUnitTransfer?.surplus > 0) {
    checks.push({
      type: 'same_unit_transfer',
      status: 'available',
      message: `Existe saldo excedente em ${sameUnitTransfer.location_name}.`,
    });
    return {
      action: 'transfer_same_unit',
      label: 'Transferir entre estoques',
      explanation: `Risco identificado. Há ${round(sameUnitTransfer.surplus, 3)} unidade(s) acima do ponto protegido em ${sameUnitTransfer.location_name}.`,
      checks,
    };
  }
  checks.push({
    type: 'same_unit_transfer',
    status: 'not_found',
    message: 'Nenhum estoque da mesma unidade possui excedente comprovado.',
  });

  if (crossUnitTransfer?.surplus > 0) {
    checks.push({
      type: 'cross_unit_transfer',
      status: 'available',
      message: `Existe excedente em outra unidade: ${crossUnitTransfer.unit_name}.`,
    });
    return {
      action: 'transfer_other_unit',
      label: 'Avaliar transferência entre unidades',
      explanation: `Risco identificado. Outra unidade autorizada possui ${round(crossUnitTransfer.surplus, 3)} unidade(s) acima do ponto protegido.`,
      checks,
    };
  }
  checks.push({
    type: 'cross_unit_transfer',
    status: 'not_found',
    message: 'Nenhuma outra unidade autorizada possui excedente comprovado.',
  });

  checks.push({
    type: 'contract',
    status: contractMappingAvailable ? 'not_found' : 'not_mapped',
    message: contractMappingAvailable
      ? 'Nenhuma cobertura contratual estruturada foi encontrada.'
      : 'Cobertura produto × contrato ainda não possui vínculo estruturado suficiente para recomendação automática.',
  });

  if (inTransit > 0 || inPurchase > 0) {
    checks.push({
      type: 'open_purchase',
      status: 'available',
      message:
        inTransit > 0
          ? `Há ${round(inTransit, 3)} unidade(s) em entrega/recebimento.`
          : `Há ${round(inPurchase, 3)} unidade(s) em processo de compra.`,
    });
    return {
      action: 'wait_open_purchase',
      label: 'Acompanhar compra já aberta',
      explanation:
        inTransit > 0
          ? 'A necessidade possui cobertura parcial/total em entrega ou recebimento; acompanhe antes de duplicar a compra.'
          : 'Já existe processo de compra com quantidade pendente para o item.',
      checks,
    };
  }

  checks.push({
    type: 'open_purchase',
    status: 'not_found',
    message: 'Nenhuma compra aberta mapeada para o item.',
  });

  if (!risk) {
    return {
      action: 'monitor',
      label: 'Monitorar',
      explanation: 'Nenhuma condição objetiva de reposição foi identificada.',
      checks,
    };
  }

  return {
    action: 'new_purchase',
    label: 'Avaliar nova compra',
    explanation:
      'Há risco objetivo de estoque e nenhuma transferência ou compra aberta comprovada cobre a necessidade. Verifique contrato vigente manualmente antes de iniciar nova aquisição.',
    checks,
  };
}

export function analyzeSupplyPlanning({
  now = new Date().toISOString(),
  unit,
  units = [],
  products = [],
  locations = [],
  allLocations = [],
  balances = [],
  allBalances = [],
  movements = [],
  requests = [],
  requestItems = [],
  processes = [],
  purchaseItems = [],
  receiptLines = [],
  receipts = [],
  aliases = [],
  movementReadLimitReached = false,
}) {
  const nowMs = dateMs(now);
  const cutoff180 = nowMs - 180 * DAY;
  const cutoff90 = nowMs - 90 * DAY;
  const cutoff60 = nowMs - 60 * DAY;
  const cutoff30 = nowMs - 30 * DAY;

  const activeProducts = products.filter((product) => product.status === 'active');
  const productById = new Map(activeProducts.map((product) => [product.id, product]));
  const locationById = new Map(allLocations.map((location) => [location.id, location]));
  const unitById = new Map(units.map((row) => [row.id, row]));

  const issueMovements = movements.filter(
    (movement) =>
      movement.status === 'posted' &&
      movement.movement_type === 'issue' &&
      dateMs(movement.occurred_at) >= cutoff180,
  );
  const usageByProduct = new Map();
  const usageValueByProduct = new Map();
  const lastIssueByProduct = new Map();
  const bucketsByProduct = new Map();

  for (const movement of issueMovements) {
    const productId = movement.product_id;
    const quantity = Number(movement.quantity || 0);
    const value = Number(movement.total_value || 0) || quantity * Number(movement.unit_cost || 0);
    usageByProduct.set(productId, (usageByProduct.get(productId) || 0) + quantity);
    usageValueByProduct.set(productId, (usageValueByProduct.get(productId) || 0) + value);
    const occurred = dateMs(movement.occurred_at);
    lastIssueByProduct.set(productId, Math.max(lastIssueByProduct.get(productId) || 0, occurred));
    const ageDays = Math.max(0, (nowMs - occurred) / DAY);
    const bucket = Math.min(5, Math.floor(ageDays / 30));
    const buckets = bucketsByProduct.get(productId) || [0, 0, 0, 0, 0, 0];
    buckets[bucket] += quantity;
    bucketsByProduct.set(productId, buckets);
  }

  const { result: abcMap, total: abcBasisValue } = abcByProduct(
    activeProducts,
    usageValueByProduct,
  );

  const receiptsById = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  const processById = new Map(processes.map((process) => [process.id, process]));
  const leadSamplesByProduct = new Map();
  for (const line of receiptLines) {
    if (line.status !== 'posted' || !line.product_id) continue;
    const receipt = receiptsById.get(line.receipt_id);
    const process = processById.get(line.purchase_process_id || receipt?.purchase_process_id);
    if (!receipt?.received_at || !process?.opened_at) continue;
    const days = daysBetween(process.opened_at, receipt.received_at);
    if (!(days >= 0 && days <= 365)) continue;
    const samples = leadSamplesByProduct.get(line.product_id) || [];
    samples.push(days);
    leadSamplesByProduct.set(line.product_id, samples);
  }

  const productByNormalized = new Map(
    activeProducts.map((product) => [normalize(product.description), product.id]),
  );
  const aliasToProduct = new Map(
    aliases
      .filter((alias) => alias.status === 'active')
      .map((alias) => [normalize(alias.alias || alias.normalized_alias), alias.product_id]),
  );
  const receivedByPurchaseItem = new Map();
  for (const line of receiptLines) {
    if (line.status !== 'posted') continue;
    receivedByPurchaseItem.set(
      line.purchase_item_id,
      (receivedByPurchaseItem.get(line.purchase_item_id) || 0) +
        Number(line.quantity_received || 0),
    );
  }
  const openProcessStages = new Set([
    'pricing',
    'quotations',
    'supplier_documents',
    'purchase_completed',
    'finance_processing',
    'awaiting_delivery',
    'receiving',
    'awaiting_attestation',
    'finance_payment',
  ]);
  const transitStages = new Set(['awaiting_delivery', 'receiving']);
  const inPurchaseByProduct = new Map();
  const inTransitByProduct = new Map();
  for (const item of purchaseItems) {
    if (item.status === 'cancelled') continue;
    const process = processById.get(item.process_id);
    if (
      !process ||
      process.process_type !== 'purchase' ||
      !openProcessStages.has(process.current_stage)
    )
      continue;
    const productId = productForPurchaseItem(item, productByNormalized, aliasToProduct);
    if (!productId) continue;
    const remaining = Math.max(
      0,
      Number(item.quantity || 0) - Number(receivedByPurchaseItem.get(item.id) || 0),
    );
    if (!(remaining > 0)) continue;
    inPurchaseByProduct.set(productId, (inPurchaseByProduct.get(productId) || 0) + remaining);
    if (transitStages.has(process.current_stage))
      inTransitByProduct.set(productId, (inTransitByProduct.get(productId) || 0) + remaining);
  }

  const requestById = new Map(requests.map((request) => [request.id, request]));
  const committedByLocationProduct = new Map();
  const requestedByLocationProduct = new Map();
  for (const item of requestItems) {
    const request = requestById.get(item.request_id);
    if (!request || !['pending', 'approved', 'partially_delivered'].includes(request.status))
      continue;
    const key = `${request.source_location_id}:${item.product_id}`;
    const remaining = Math.max(
      0,
      Number(item.quantity_approved || item.quantity_requested || 0) -
        Number(item.quantity_delivered || 0),
    );
    if (request.status === 'pending')
      requestedByLocationProduct.set(key, (requestedByLocationProduct.get(key) || 0) + remaining);
    else
      committedByLocationProduct.set(key, (committedByLocationProduct.get(key) || 0) + remaining);
  }

  const balanceByLocationProduct = new Map(
    allBalances.map((balance) => [`${balance.location_id}:${balance.product_id}`, balance]),
  );
  const unitBalanceByProduct = new Map();
  for (const balance of balances) {
    unitBalanceByProduct.set(
      balance.product_id,
      (unitBalanceByProduct.get(balance.product_id) || 0) + Number(balance.quantity || 0),
    );
  }

  const rows = [];
  for (const location of locations) {
    for (const product of activeProducts) {
      const balance = balanceByLocationProduct.get(`${location.id}:${product.id}`) || null;
      const available = Number(balance?.quantity || 0);
      const usage = Number(usageByProduct.get(product.id) || 0);
      const relevantIssues = issueMovements.filter(
        (movement) =>
          movement.product_id === product.id && movement.source_location_id === location.id,
      );
      const earliest = relevantIssues.length
        ? Math.min(...relevantIssues.map((movement) => dateMs(movement.occurred_at)))
        : 0;
      const historyDays = earliest
        ? Math.min(180, Math.max(1, Math.ceil((nowMs - earliest) / DAY) + 1))
        : 0;
      const localUsage = relevantIssues.reduce(
        (sum, movement) => sum + Number(movement.quantity || 0),
        0,
      );
      const dailyAverage = historyDays >= 30 && localUsage > 0 ? localUsage / historyDays : null;
      const monthlyAverage = dailyAverage == null ? null : dailyAverage * 30.44;
      const coverageDays = dailyAverage && dailyAverage > 0 ? available / dailyAverage : null;
      const buckets = [0, 0, 0, 0, 0, 0];
      for (const movement of relevantIssues) {
        const ageDays = Math.max(0, (nowMs - dateMs(movement.occurred_at)) / DAY);
        const bucket = Math.min(5, Math.floor(ageDays / 30));
        buckets[bucket] += Number(movement.quantity || 0);
      }
      const xyz = classifyXyz(buckets.slice(0, 3), historyDays);
      const last30 = relevantIssues
        .filter((movement) => dateMs(movement.occurred_at) >= cutoff30)
        .reduce((sum, movement) => sum + Number(movement.quantity || 0), 0);
      const previous30 = relevantIssues
        .filter(
          (movement) =>
            dateMs(movement.occurred_at) >= cutoff60 && dateMs(movement.occurred_at) < cutoff30,
        )
        .reduce((sum, movement) => sum + Number(movement.quantity || 0), 0);
      const trendPercent =
        previous30 > 0 ? round(((last30 - previous30) / previous30) * 100, 1) : null;
      const leadSamples = leadSamplesByProduct.get(product.id) || [];
      const leadTimeDays = leadSamples.length ? round(mean(leadSamples), 1) : null;
      const threshold = Number(product.reorder_point || product.minimum_stock || 0);
      const unitStock = Number(unitBalanceByProduct.get(product.id) || 0);
      const configuredMax = Number(product.maximum_stock || 0);
      const lastIssue = Number(lastIssueByProduct.get(product.id) || 0);
      const rupture = available <= 0 && (threshold > 0 || localUsage > 0);
      const reorderRisk = threshold > 0 && available <= threshold;
      const coverageRisk =
        dailyAverage != null &&
        leadTimeDays != null &&
        leadSamples.length >= 2 &&
        coverageDays != null &&
        coverageDays <= leadTimeDays;
      const risk = rupture || reorderRisk || coverageRisk;
      const excess = configuredMax > 0 && unitStock > configuredMax;
      const idle = available > 0 && (!lastIssue || lastIssue < cutoff90);
      const committed = Number(committedByLocationProduct.get(`${location.id}:${product.id}`) || 0);
      const requested = Number(requestedByLocationProduct.get(`${location.id}:${product.id}`) || 0);
      const inPurchase = Number(inPurchaseByProduct.get(product.id) || 0);
      const inTransit = Number(inTransitByProduct.get(product.id) || 0);

      const otherLocationCandidates = allBalances
        .filter(
          (candidate) =>
            candidate.product_id === product.id &&
            candidate.location_id !== location.id &&
            Number(candidate.quantity || 0) > 0,
        )
        .map((candidate) => {
          const candidateLocation = locationById.get(candidate.location_id);
          const protectedLevel = Number(product.reorder_point || product.minimum_stock || 0);
          return {
            location_id: candidate.location_id,
            location_name: candidateLocation?.name || candidate.location_id,
            unit_id: candidate.unit_id,
            unit_name: unitById.get(candidate.unit_id)?.name || candidate.unit_id,
            surplus: Math.max(0, Number(candidate.quantity || 0) - protectedLevel),
          };
        })
        .filter((candidate) => candidate.surplus > 0)
        .sort((a, b) => b.surplus - a.surplus);
      const sameUnitTransfer =
        otherLocationCandidates.find((candidate) => candidate.unit_id === unit.id) || null;
      const crossUnitTransfer =
        otherLocationCandidates.find((candidate) => candidate.unit_id !== unit.id) || null;

      const recommendation = recommendationFor({
        risk,
        sameUnitTransfer,
        crossUnitTransfer,
        inPurchase,
        inTransit,
        contractMappingAvailable: false,
      });

      const dataSufficient = historyDays >= 30 && !movementReadLimitReached;
      const confidence = !dataSufficient
        ? 'insufficient'
        : historyDays >= 90
          ? 'usable'
          : 'limited';

      rows.push({
        unit_id: unit.id,
        location_id: location.id,
        location_name: location.name,
        location_type: location.location_type,
        product_id: product.id,
        product_code: product.code,
        product_name: product.description,
        unit: product.unit,
        group_id: product.group_id || '',
        subgroup_id: product.subgroup_id || '',
        available: round(available, 3),
        unit_total_stock: round(unitStock, 3),
        committed: round(committed, 3),
        requested: round(requested, 3),
        in_purchase: round(inPurchase, 3),
        in_transit: round(inTransit, 3),
        minimum_stock: Number(product.minimum_stock || 0),
        maximum_stock: configuredMax,
        reorder_point: Number(product.reorder_point || 0),
        safety_stock: Number(product.minimum_stock || 0) > 0 ? Number(product.minimum_stock) : null,
        daily_average: dailyAverage == null ? null : round(dailyAverage, 3),
        monthly_average: monthlyAverage == null ? null : round(monthlyAverage, 3),
        coverage_days: coverageDays == null ? null : round(coverageDays, 1),
        lead_time_days: leadTimeDays,
        lead_time_samples: leadSamples.length,
        history_days: historyDays,
        variability: xyz.variability,
        abc: abcMap.get(product.id) || null,
        xyz: xyz.xyz,
        abc_xyz: abcMap.get(product.id) && xyz.xyz ? `${abcMap.get(product.id)}${xyz.xyz}` : null,
        trend_percent: trendPercent,
        trend:
          trendPercent == null
            ? last30 > 0 && previous30 === 0
              ? 'new_or_accelerating'
              : 'insufficient'
            : trendPercent > 20
              ? 'up'
              : trendPercent < -20
                ? 'down'
                : 'stable',
        rupture,
        reorder_risk: reorderRisk,
        coverage_risk: coverageRisk,
        excess,
        idle,
        risk,
        confidence,
        data_sufficient: dataSufficient,
        data_note: dataSufficient
          ? movementReadLimitReached
            ? 'Leitura limitada; reduza o recorte antes de interpretar a previsão.'
            : ''
          : historyDays < 30
            ? 'Dados insuficientes para previsão confiável.'
            : 'Leitura de movimentos atingiu o limite seguro.',
        recommendation,
      });
    }
  }

  const worklist = rows
    .filter((row) => row.risk || row.excess || row.idle)
    .sort((a, b) => {
      const score = (row) =>
        (row.rupture ? 100 : 0) +
        (row.coverage_risk ? 60 : 0) +
        (row.reorder_risk ? 40 : 0) +
        (row.excess ? 20 : 0) +
        (row.idle ? 10 : 0);
      return score(b) - score(a);
    });

  return {
    generated_at: now,
    unit: { id: unit.id, code: unit.code, name: unit.name },
    methodology: {
      consumption_window_days: 180,
      minimum_history_days: 30,
      xyz_minimum_history_days: 90,
      abc_basis_value: round(abcBasisValue, 2),
      abc_thresholds: { A: 0.8, B: 0.95 },
      xyz_cv_thresholds: { X: 0.5, Y: 1 },
      contract_mapping_status: 'not_structured',
      movement_read_limit_reached: movementReadLimitReached,
    },
    summary: {
      rows: rows.length,
      rupture: rows.filter((row) => row.rupture).length,
      replenishment_risk: rows.filter((row) => row.risk && !row.rupture).length,
      excess: rows.filter((row) => row.excess).length,
      idle: rows.filter((row) => row.idle).length,
      insufficient_data: rows.filter((row) => row.confidence === 'insufficient').length,
      transfer_opportunities: rows.filter((row) =>
        ['transfer_same_unit', 'transfer_other_unit'].includes(row.recommendation.action),
      ).length,
      open_purchase_coverage: rows.filter(
        (row) => row.recommendation.action === 'wait_open_purchase',
      ).length,
    },
    rows,
    worklist,
  };
}
