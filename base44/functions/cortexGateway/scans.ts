import { answer, fact, table, addSources, datasetEvidence } from './answer.ts';
import { usableStock, consumptionStats, procurementStats, round, number } from './analytics.ts';
export function supplyScan(adapter, tool, args) {
  const purchasing = tool === 'purchasing.recurring_scan',
    result = answer(
      purchasing ? 'Revisão da rotina mensal' : 'Atenção no estoque',
      purchasing ? 'purchasing' : 'inventory',
    );
  const products = adapter.catalog(),
    rows = [];
  const balances = !purchasing ? adapter.read('InventoryBalance') : [],
    batches = !purchasing ? adapter.read('InventoryBatch') : [],
    movements = !purchasing ? adapter.read('InventoryMovement') : [];
  for (const product of products) {
    const refs = addSources(
      result,
      adapter,
      'InventoryProduct',
      [product],
      ['description', 'unit'],
    );
    if (purchasing) {
      const data = adapter.procurement(product.id),
        stats = procurementStats(
          product,
          data,
          adapter.meta,
          args.month || adapter.context.asOf.slice(0, 7),
        );
      if (!stats.complete) {
        result.limitations.push(
          'Histórico incompleto: ausência de pedido não foi considerada quebra de rotina.',
        );
        continue;
      }
      if (!stats.recurring || stats.current.length) continue;
      const evidence = [
        ...refs,
        ...addSources(result, adapter, 'ProcessMovement', stats.orders, [
          'occurred_at',
          'signature_id',
        ]),
        ...addSources(result, adapter, 'Process', stats.pending, ['protocol_number', 'status']),
        ...datasetEvidence(result, adapter),
      ];
      rows.push({
        product: product.description,
        situation: 'Padrão recorrente sem pedido formalizado no mês',
        existing:
          stats.pending.map((row) => row.protocol_number).join(', ') ||
          'Nenhum processo no recorte',
        evidenceKeys: evidence,
      });
    } else {
      const bs = balances.filter((row) => row.product_id === product.id),
        bt = batches.filter((row) => row.product_id === product.id);
      const stock = usableStock(product, bs, bt, adapter.context.asOf),
        cons = consumptionStats(
          product,
          movements.filter((row) => row.product_id === product.id),
          adapter.meta,
        );
      const coverage =
        cons.complete && cons.daily > 0 && stock.usable !== null
          ? round(stock.usable / cons.daily)
          : null;
      if (!(stock.expired || stock.blocked || (coverage !== null && coverage < 15))) continue;
      const evidence = [
        ...refs,
        ...addSources(result, adapter, 'InventoryBalance', bs, ['quantity']),
        ...addSources(result, adapter, 'InventoryBatch', bt, [
          'quantity',
          'status',
          'expiration_date',
        ]),
        ...addSources(result, adapter, 'InventoryMovement', cons.sourceRows, [
          'quantity',
          'movement_type',
          'status',
          'occurred_at',
        ]),
        ...datasetEvidence(result, adapter),
      ];
      rows.push({
        product: product.description,
        available:
          stock.usable === null ? 'não calculável' : `${number(stock.usable)} ${product.unit}`,
        coverage: coverage === null ? 'não calculável' : `${number(coverage)} dias`,
        excluded: `${number((stock.expired || 0) + (stock.blocked || 0))} ${product.unit}`,
        evidenceKeys: evidence,
      });
    }
  }
  fact(
    result,
    `${rows.length} apresentação(ões) sinalizada(s) no recorte autorizado do ETHRA${adapter.meta.complete ? '' : '; cálculos dependentes do histórico incompleto não foram realizados'}.`,
    [...result.sources.map((row) => row.key), ...datasetEvidence(result, adapter)],
    'inference',
  );
  table(
    result,
    purchasing ? 'Itens para revisar' : 'Cobertura ou saldo impedido',
    purchasing
      ? [
          { key: 'product', label: 'Produto' },
          { key: 'situation', label: 'Situação' },
          { key: 'existing', label: 'Processo existente' },
        ]
      : [
          { key: 'product', label: 'Produto' },
          { key: 'available', label: 'Disponível' },
          { key: 'coverage', label: 'Cobertura estimada' },
          { key: 'excluded', label: 'Vencido/bloqueado' },
        ],
    rows,
  );
  result.limitations = [
    ...new Set([
      ...result.limitations,
      purchasing
        ? 'Recorrência é um sinal operacional baseado em 4 de 6 meses, não compra obrigatória. Confira o processo existente antes de nova solicitação.'
        : 'Faixa de atenção de 15 dias é uma heurística administrativa do Cortex, não estoque mínimo clínico, farmacêutico ou institucional.',
    ]),
  ];
  if (!adapter.meta.complete) result.status = 'insufficient';
  return result;
}
