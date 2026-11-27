import { requirePermission, has } from './policy.ts';
import {
  answer,
  fact,
  table,
  addSources,
  datasetEvidence,
  resolveProductAnswer,
  routeAction,
} from './answer.ts';
import {
  usableStock,
  consumptionStats,
  procurementStats,
  number,
  round,
  day,
  daysBetween,
} from './analytics.ts';

export function stockTool(adapter, args, reference) {
  const c = adapter.context;
  requirePermission(c, 'inventory.read');
  if (args.month && args.month !== c.asOf.slice(0, 7)) {
    const result = answer('Saldo histórico indisponível', 'inventory');
    result.status = 'insufficient';
    result.limitations.push(
      'O ETHRA contém o saldo atual deste recorte, não necessariamente snapshots mensais históricos de estoque. Não vou apresentar o saldo atual como se fosse o saldo da competência solicitada.',
    );
    return result;
  }
  const resolved = resolveProductAnswer(adapter, args, reference);
  if (resolved.result) return resolved.result;
  const product = resolved.product;
  const result = answer(`Estoque de ${product.description}`, 'inventory', {
    entity: 'InventoryProduct',
    id: product.id,
  });
  const balances = adapter.read('InventoryBalance').filter((row) => row.product_id === product.id),
    batches = adapter.read('InventoryBatch').filter((row) => row.product_id === product.id);
  const pRefs = addSources(result, adapter, 'InventoryProduct', [product], ['description', 'unit']);
  const refs = [
    ...pRefs,
    ...addSources(result, adapter, 'InventoryBalance', balances, [
      'quantity',
      'location_id',
      'last_movement_at',
    ]),
    ...addSources(result, adapter, 'InventoryBatch', batches, [
      'quantity',
      'expiration_date',
      'status',
    ]),
  ];
  const s = usableStock(product, balances, batches, c.asOf);
  if (s.physical === null) {
    result.status = 'insufficient';
    result.limitations.push(s.reason);
    return result;
  }
  fact(result, `Saldo físico: ${number(s.physical)} ${product.unit}.`, refs, 'fact', [
    { label: 'Saldo físico', value: s.physical, unit: product.unit },
  ]);
  if (s.usable !== null)
    fact(
      result,
      `Disponível no recorte: ${number(s.usable)} ${product.unit}; ${number(s.expired)} vencidos, ${number(s.blocked)} bloqueados e ${number(s.unknown)} sem situação confiável. Não some saldo e lotes: os lotes já compõem o saldo.`,
      refs,
      'calculation',
      [{ label: 'Disponível', value: s.usable, unit: product.unit }],
    );
  if (s.reason) result.limitations.push(s.reason);
  const expiring = batches.filter(
    (row) =>
      row.quantity > 0 &&
      row.status === 'active' &&
      row.expiration_date &&
      row.expiration_date >= day(c.asOf) &&
      daysBetween(c.asOf, row.expiration_date) <= 30,
  );
  if (expiring.length)
    fact(
      result,
      `${expiring.length} lote(s) com saldo vencem nos próximos 30 dias do cenário.`,
      refs,
      'fact',
    );
  table(
    result,
    'Lotes no recorte',
    [
      { key: 'lot', label: 'Lote' },
      { key: 'quantity', label: `Quantidade (${product.unit})` },
      { key: 'expiration', label: 'Validade' },
      { key: 'status', label: 'Situação' },
    ],
    batches.map((row) => ({
      lot: row.lot_number,
      quantity: row.quantity,
      expiration: row.expiration_date || 'não registrada',
      status:
        row.status === 'blocked'
          ? 'Bloqueado'
          : row.expiration_date < day(c.asOf)
            ? 'Vencido'
            : row.status === 'active'
              ? 'Ativo'
              : 'Sem disponibilidade confirmada',
      evidenceKeys: [`InventoryBatch:${row.id}`],
    })),
  );
  result.actions.push(routeAction('Abrir produto', 'InventoryProduct', product.id));
  return result;
}
export function consumptionTool(adapter, args, reference) {
  requirePermission(adapter.context, 'inventory.read');
  const resolved = resolveProductAnswer(adapter, args, reference);
  if (resolved.result) return resolved.result;
  const product = resolved.product;
  const result = answer(`Consumo de ${product.description}`, 'inventory', {
    entity: 'InventoryProduct',
    id: product.id,
  });
  const movements = adapter
    .read('InventoryMovement')
    .filter((row) => row.product_id === product.id);
  const s = consumptionStats(
    product,
    movements,
    adapter.meta,
    args.month || adapter.context.asOf.slice(0, 7),
    args.months || 6,
  );
  const refs = [
    ...addSources(result, adapter, 'InventoryProduct', [product], ['unit']),
    ...addSources(result, adapter, 'InventoryMovement', s.sourceRows, [
      'quantity',
      'occurred_at',
      'movement_type',
      'status',
    ]),
    ...datasetEvidence(result, adapter),
  ];
  if (s.complete) {
    fact(
      result,
      `Média dos ${s.rows.length} meses completos anteriores: ${number(s.monthly)} ${product.unit}/mês. Total de ${number(s.total)} ${product.unit} em ${s.days} dias corridos.`,
      refs,
      'calculation',
      [
        {
          label: 'Média mensal',
          value: round(s.monthly),
          unit: `${product.unit}/mês`,
        },
      ],
    );
    if (s.trend !== null)
      fact(
        result,
        `A média dos últimos 3 meses completos variou ${number(s.trend)}% em relação à média da parte anterior da janela.`,
        refs,
        'calculation',
      );
  } else {
    result.status = 'insufficient';
    result.limitations.push(
      'A janela possui histórico ausente, inválido ou anterior ao cadastro observado. Média, tendência e cobertura não foram estimadas como se esses meses fossem zero.',
    );
  }
  fact(
    result,
    `${s.currentPartial ? 'Mês corrente incompleto' : 'Competência consultada'}: ${number(s.current)} ${product.unit} de saídas registradas${s.currentPartial ? ' até ' + day(adapter.context.asOf) : ''}.`,
    refs,
    'calculation',
  );
  table(
    result,
    'Histórico mensal',
    [
      { key: 'month', label: 'Mês' },
      { key: 'quantity', label: `Saída final (${product.unit})` },
      { key: 'coverage', label: 'Cobertura dos dados' },
    ],
    s.rows.map((row) => ({
      month: row.month,
      quantity: row.quantity === null ? 'não calculável' : row.quantity,
      coverage: row.complete ? 'Completo no recorte disponível' : 'Incompleto',
      evidenceKeys: [
        ...row.sourceIds.map((id) => `InventoryMovement:${id}`),
        ...datasetEvidence(result, adapter),
      ],
    })),
  );
  result.limitations.push(
    s.method,
    'Uma variação de consumo não demonstra sua causa nem permite afirmar sazonalidade.',
  );
  return result;
}
export function recurrenceTool(adapter, args, reference) {
  requirePermission(adapter.context, 'purchase.read');
  const resolved = resolveProductAnswer(adapter, args, reference);
  if (resolved.result) return resolved.result;
  const product = resolved.product;
  const result = answer(`Rotina de compras de ${product.description}`, 'purchasing', {
    entity: 'InventoryProduct',
    id: product.id,
  });
  const data = adapter.procurement(product.id),
    s = procurementStats(
      product,
      data,
      adapter.meta,
      args.month || adapter.context.asOf.slice(0, 7),
    );
  const refs = [
    ...addSources(result, adapter, 'InventoryProduct', [product], ['description', 'unit']),
    ...addSources(result, adapter, 'Process', data.processes, ['protocol_number', 'status']),
    ...addSources(result, adapter, 'ProcessMovement', s.orders, [
      'to_stage',
      'occurred_at',
      'signature_id',
    ]),
    ...addSources(result, adapter, 'PurchaseItem', data.items, ['process_id', 'quantity', 'unit']),
    ...datasetEvidence(result, adapter),
  ];
  if (!s.complete) {
    result.status = 'insufficient';
    result.limitations.push(
      'Histórico de compras incompleto: não é possível afirmar que houve quebra da rotina mensal ou ausência de pedido no período.',
    );
  } else {
    const count = s.monthly.filter((row) => row.processes.length).length;
    fact(
      result,
      `Há pedido formalizado em ${count} dos 6 meses completos anteriores. ${s.recurring ? 'O padrão atende ao critério operacional de recorrência do Cortex.' : 'Não há evidência suficiente de rotina mensal pelo critério operacional do Cortex.'}`,
      refs,
      'calculation',
    );
    fact(
      result,
      s.current.length
        ? `Na competência ${s.month}, localizei ${s.current.length} pedido(s) formalizado(s).`
        : `Até ${day(adapter.context.asOf)}, não localizei formalização de pedido na competência ${s.month} para esta apresentação. Isso não prova falta de medicamento nem compra fora do sistema.`,
      refs,
      'fact',
    );
    if (s.recurring && !s.current.length)
      fact(
        result,
        'Sinal de atenção: revisar a rotina deste mês antes de abrir uma nova compra.',
        refs,
        'inference',
      );
  }
  if (s.pending.length)
    fact(
      result,
      `Já existe(m) ${s.pending.length} processo(s) não encerrado(s) relacionado(s) ao produto. Confira os processos abaixo para evitar duplicação.`,
      refs,
      'fact',
    );
  table(
    result,
    'Processos em andamento',
    [
      { key: 'protocol', label: 'Protocolo' },
      { key: 'stage', label: 'Etapa' },
      { key: 'order', label: 'Pedido formalizado' },
    ],
    s.pending.map((row) => ({
      protocol: row.protocol_number,
      stage: row.current_stage,
      order: s.approvedPending.some((p) => p.id === row.id) ? 'Sim' : 'Ainda não evidenciado',
      evidenceKeys: [`Process:${row.id}`],
    })),
  );
  s.pending.forEach((row) =>
    result.actions.push(routeAction(`Abrir ${row.protocol_number}`, 'Process', row.id)),
  );
  result.limitations.push(
    s.method,
    'O mês corrente pode estar incompleto. Não emitir compra nem encaminhar aprovação automaticamente.',
  );
  return result;
}
export function replenishmentTool(adapter, args, reference) {
  requirePermission(adapter.context, 'inventory.read');
  if (args.month && args.month !== adapter.context.asOf.slice(0, 7)) {
    const result = answer('Projeção histórica indisponível', 'inventory');
    result.status = 'insufficient';
    result.limitations.push(
      'Não há snapshot de saldo e pedidos daquela competência. Cobertura histórica não será calculada misturando saldo atual com consumo de outra data.',
    );
    return result;
  }
  const resolved = resolveProductAnswer(adapter, args, reference);
  if (resolved.result) return resolved.result;
  const product = resolved.product;
  const result = stockTool(adapter, { ...args, productId: product.id }, null),
    consumption = consumptionTool(adapter, { ...args, productId: product.id }, null);
  result.title = `Cobertura e reposição de ${product.description}`;
  const movements = adapter
      .read('InventoryMovement')
      .filter((row) => row.product_id === product.id),
    baseline = consumptionStats(
      product,
      movements,
      adapter.meta,
      args.month || adapter.context.asOf.slice(0, 7),
      args.months || 6,
    );
  const balances = adapter.read('InventoryBalance').filter((row) => row.product_id === product.id),
    batches = adapter.read('InventoryBatch').filter((row) => row.product_id === product.id),
    stock = usableStock(product, balances, batches, adapter.context.asOf);
  for (const source of consumption.sources)
    if (!result.sources.some((row) => row.key === source.key)) result.sources.push(source);
  result.tables.push(...consumption.tables);
  result.limitations.push(...consumption.limitations);
  const data = adapter.procurement(product.id),
    orders = procurementStats(
      product,
      data,
      adapter.meta,
      args.month || adapter.context.asOf.slice(0, 7),
    );
  const refs = [
    ...result.sources.map((row) => row.key),
    ...addSources(result, adapter, 'Process', data.processes, ['protocol_number', 'status']),
    ...addSources(result, adapter, 'ProcessMovement', orders.orders, [
      'occurred_at',
      'signature_id',
    ]),
    ...addSources(result, adapter, 'InventoryPurchaseReceipt', data.receipts, ['received_at']),
    ...addSources(result, adapter, 'InventoryPurchaseReceiptLine', data.receiptLines, [
      'quantity_received',
    ]),
    ...addSources(result, adapter, 'PurchaseItem', data.items, ['process_id', 'quantity', 'unit']),
  ];
  if (
    !baseline.complete ||
    stock.usable === null ||
    !orders.complete ||
    orders.outstanding === null
  ) {
    result.status = 'insufficient';
    result.limitations.push(
      'Histórico incompleto ou saldo/vínculo não confiável: cobertura e reposição não foram calculadas. Essas projeções exigem histórico completo, saldo reconciliado e unidades compatíveis.',
    );
    return result;
  }
  if (!baseline.daily) {
    result.limitations.push(
      'Sem saídas finais observadas na janela completa: cobertura em dias e reposição por média não são calculáveis. Isso não significa disponibilidade infinita.',
    );
    return result;
  }
  const coverage = stock.usable / baseline.daily;
  fact(
    result,
    `Cobertura estimada: ${number(coverage)} dias, usando ${number(stock.usable)} ${product.unit} disponíveis ÷ ${number(baseline.daily)} ${product.unit}/dia (${number(baseline.monthly)} por mês na janela).`,
    refs,
    'estimate',
    [{ label: 'Cobertura', value: round(coverage), unit: 'dias' }],
  );
  if (orders.leadMedian !== null) {
    const buffer = adapter.meta.supplyPolicy.bufferDays,
      targetDays = orders.leadMedian + buffer,
      need = Math.max(
        0,
        Math.ceil(targetDays * baseline.daily - stock.usable - orders.outstanding),
      );
    fact(
      result,
      `Prazo observado até o primeiro recebimento: mediana de ${number(orders.leadMedian)} dias em ${orders.leadSamples} registro(s).`,
      refs,
      'calculation',
    );
    fact(
      result,
      `Simulação de reposição: ${number(need)} ${product.unit} para uma cobertura-alvo de ${targetDays} dias (${orders.leadMedian} de prazo + ${buffer} de margem operacional de análise), descontando ${number(orders.outstanding)} ${product.unit} em pedidos formalizados ainda não recebidos.`,
      refs,
      'estimate',
      [{ label: 'Reposição simulada', value: need, unit: product.unit }],
    );
  } else
    result.limitations.push(
      'Sem recebimentos historicamente vinculados suficientes para medir prazo de entrega. Não foi presumido prazo do fornecedor.',
    );
  if (orders.pending.some((row) => !orders.approvedPending.some((p) => p.id === row.id)))
    fact(
      result,
      'Há solicitação em andamento ainda sem formalização comprovada. Ela não foi contada como entrega garantida.',
      refs,
      'fact',
    );
  result.limitations.push(
    'Projeção de apoio administrativo, não previsão garantida de ruptura. Consumo futuro, pedidos cancelados e datas reais devem ser conferidos. A margem de 7 dias é uma heurística administrativa do Cortex e não substitui estoque mínimo, parâmetro farmacêutico ou decisão clínica institucional.',
    'Saldo de contrato de fornecimento não foi presumido: exige vínculo produto–item contratual validado e acesso autorizado.',
  );
  return result;
}
