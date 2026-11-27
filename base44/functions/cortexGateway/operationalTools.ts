import {
  answer,
  fact,
  table,
  addSources,
  datasetEvidence,
  routeAction,
  unknown,
} from './answer.ts';
import { has, normalize } from './policy.ts';
import { daysBetween, money } from './analytics.ts';
export function operationalTool(adapter, tool, args = {}) {
  const context = adapter.context;
  const result = answer(
    'Consulta operacional',
    tool.startsWith('purchasing')
      ? 'purchasing'
      : tool.startsWith('inventory')
        ? 'inventory'
        : 'governance',
  );
  const source = (entity, rows) => [
    ...addSources(result, adapter, entity, rows),
    ...datasetEvidence(result, adapter),
  ];
  if (tool === 'process.stalled') {
    result.title = 'Processos sem movimentação recente';
    const days = args.horizonDays || 7;
    const rows = adapter
      .read('Process')
      .filter(
        (row) =>
          !['completed', 'cancelled', 'rejected'].includes(row.status) &&
          row.last_movement_at &&
          daysBetween(row.last_movement_at, context.asOf) >= days,
      );
    fact(
      result,
      `${rows.length} processo(s) sem movimentação há pelo menos ${days} dias. É um sinal para revisão, não comprovação de atraso de SLA.`,
      source('Process', rows),
      'inference',
    );
    table(
      result,
      result.title,
      [
        { key: 'protocol_number', label: 'Protocolo' },
        { key: 'current_department_id', label: 'Setor (ID)' },
        { key: 'current_stage', label: 'Etapa' },
        { key: 'last_movement_at', label: 'Último movimento' },
      ],
      rows.map((row) => ({ ...row, evidenceKeys: [`Process:${row.id}`] })),
    );
    rows
      .slice(0, 20)
      .forEach((row) => result.actions.push(routeAction('Abrir protocolo', 'Process', row.id)));
  }
  if (tool === 'purchasing.awaiting_receipt') {
    result.title = 'Compras aguardando recebimento';
    const rows = adapter
      .read('Process')
      .filter(
        (row) =>
          row.process_type === 'purchase' &&
          ['purchase_completed', 'awaiting_delivery', 'receiving'].includes(row.current_stage) &&
          !['completed', 'cancelled', 'rejected'].includes(row.status),
      );
    fact(
      result,
      `${rows.length} compra(s) em etapa de pedido ou recebimento.`,
      source('Process', rows),
    );
    const finance = has(context, 'finance.read') ? adapter.read('FinancialTitle') : [];
    source(
      'FinancialTitle',
      finance.filter((row) => rows.some((p) => p.id === row.process_id)),
    );
    table(
      result,
      result.title,
      [
        { key: 'protocol', label: 'Protocolo' },
        { key: 'stage', label: 'Etapa' },
        { key: 'financial', label: 'Saldo financeiro vinculado' },
      ],
      rows.map((row) => {
        const titles = finance.filter((title) => title.process_id === row.id);
        const valid = titles.length && titles.every((title) => Number.isFinite(title.open_value));
        return {
          protocol: row.protocol_number,
          stage: row.current_stage,
          financial: !has(context, 'finance.read')
            ? 'Fora do perfil'
            : valid
              ? money(titles.reduce((n, title) => n + title.open_value, 0))
              : 'Indisponível — sem título válido vinculado',
          evidenceKeys: [
            `Process:${row.id}`,
            ...titles.map((title) => `FinancialTitle:${title.id}`),
          ],
        };
      }),
    );
    result.limitations.push(
      'Saldo de títulos existentes não equivale ao custo futuro do recebimento. NF pendente não é obrigação aprovada. Não foi criado nem sincronizado título.',
    );
    rows
      .slice(0, 20)
      .forEach((row) => result.actions.push(routeAction('Abrir compra', 'Process', row.id)));
  }
  if (tool === 'governance.partnership') {
    const matches = adapter
      .read('Partnership')
      .filter(
        (row) =>
          args.query &&
          normalize(`${row.instrument_number} ${row.subject}`).includes(normalize(args.query)),
      );
    if (matches.length !== 1)
      return unknown(
        'Identifique a parceria',
        'governance',
        'Informe o número ou nome único da parceria. Não foi presumido um instrumento.',
      );
    const p = matches[0],
      rows = adapter.read('GovernanceAllocation').filter((row) => row.partnership_id === p.id);
    result.title = `Execução vinculada à parceria ${p.instrument_number}`;
    const refs = [...source('Partnership', [p]), ...source('GovernanceAllocation', rows)];
    fact(
      result,
      `Situação cadastrada: ${p.status}. Vigência: ${p.start_date} a ${p.end_date}.`,
      refs,
    );
    if (rows.every((row) => Number.isFinite(row.allocated_value)))
      fact(
        result,
        `Alocações registradas: ${money(rows.reduce((n, row) => n + row.allocated_value, 0))} em ${rows.length} vínculo(s).`,
        refs,
        'calculation',
      );
    else result.limitations.push('Há alocações sem valor válido; total indisponível.');
    result.limitations.push(
      'Alocação não comprova pagamento, cumprimento de meta ou aprovação da prestação. Somente vínculos existentes por ID foram usados.',
    );
    result.actions.push(routeAction('Abrir parceria', 'Partnership', p.id));
  }
  if (tool === 'deadlines.week') {
    result.title = 'Obrigações desta semana';
    const today = context.asOf.slice(0, 10),
      d = new Date(today + 'T12:00:00Z'),
      weekday = (d.getUTCDay() + 6) % 7;
    const from = new Date(d.getTime() - weekday * 86400000).toISOString().slice(0, 10);
    const to = new Date(d.getTime() + (6 - weekday) * 86400000).toISOString().slice(0, 10);
    const rows = [];
    for (const [entity, permission, dateField, labelField] of [
      ['FinancialTitle', 'finance.read', 'due_date', 'title_number'],
      ['AccountabilityCycle', 'governance.read', 'due_date', 'competence'],
      ['InstitutionalDocument', 'expirations.read', 'expiry_date', 'name'],
    ]) {
      if (!has(context, permission)) continue;
      const selected = adapter
        .read(entity)
        .filter(
          (row) =>
            row[dateField] >= from &&
            row[dateField] <= to &&
            !['paid', 'received', 'cancelled', 'closed', 'approved'].includes(row.status),
        );
      source(entity, selected);
      selected.forEach((row) => {
        rows.push({
          label: row[labelField] || row.id,
          date: row[dateField],
          status: row.status,
          evidenceKeys: [`${entity}:${row.id}`],
        });
        result.actions.push(routeAction('Abrir obrigação', entity, row.id));
      });
    }
    fact(
      result,
      `${rows.length} obrigação(ões) no período ${from} a ${to}, somente nos domínios autorizados.`,
      result.sources.length
        ? result.sources.map((row) => row.key)
        : datasetEvidence(result, adapter),
    );
    table(
      result,
      result.title,
      [
        { key: 'label', label: 'Obrigação' },
        { key: 'date', label: 'Vencimento' },
        { key: 'status', label: 'Situação' },
      ],
      rows,
    );
  }
  if (tool === 'inventory.risk_orders') {
    result.title = 'Risco de ruptura e compras vinculadas';
    const balances = adapter.read('InventoryBalance'),
      products = adapter.catalog(),
      rows = [];
    for (const product of products) {
      const entries = balances.filter((row) => row.product_id === product.id);
      if (!entries.length || entries.some((row) => !Number.isFinite(row.quantity))) continue;
      const quantity = entries.reduce((sum, row) => sum + row.quantity, 0),
        threshold = Number(product.reorder_point || product.minimum_stock || 0);
      if (!threshold || quantity > threshold) continue;
      source('InventoryProduct', [product]);
      source('InventoryBalance', entries);
      const linked = has(context, 'purchase.read')
        ? adapter
            .procurement(product.id)
            .processes.filter((row) => !['completed', 'cancelled', 'rejected'].includes(row.status))
        : [];
      source('Process', linked);
      rows.push({
        product: product.description,
        quantity,
        threshold,
        orders: !has(context, 'purchase.read')
          ? 'Fora do perfil'
          : linked.length
            ? linked.map((row) => row.protocol_number).join(', ')
            : 'Indisponível — vínculo de produto não comprovado',
        evidenceKeys: [
          `InventoryProduct:${product.id}`,
          ...entries.map((row) => `InventoryBalance:${row.id}`),
          ...linked.map((row) => `Process:${row.id}`),
        ],
      });
    }
    fact(
      result,
      `${rows.length} item(ns) no ponto de reposição ou abaixo; sinal administrativo baseado no parâmetro cadastrado.`,
      result.sources.length
        ? result.sources.map((row) => row.key)
        : datasetEvidence(result, adapter),
      'inference',
    );
    table(
      result,
      result.title,
      [
        { key: 'product', label: 'Produto' },
        { key: 'quantity', label: 'Saldo' },
        { key: 'threshold', label: 'Reposição' },
        { key: 'orders', label: 'Compras em aberto' },
      ],
      rows,
    );
    result.limitations.push(
      'Ausência de vínculo não significa ausência de compra. Itens sem saldo válido ou parâmetro não são classificados. Não há equivalência inferida por nome de material.',
    );
  }
  return result;
}
