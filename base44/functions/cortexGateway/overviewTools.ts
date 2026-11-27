import { has } from './policy.ts';
import { answer, fact, table, addSources, datasetEvidence } from './answer.ts';
import { daysBetween, money } from './analytics.ts';

function domainAction(result, label, prompt) {
  result.actions.push({
    label,
    kind: 'clarify',
    reference: null,
    prompt,
  });
}

export function hospitalOverview(adapter) {
  const context = adapter.context;
  const result = answer('Visão integrada da unidade', 'governance');
  const dataset = datasetEvidence(result, adapter, 'Recorte operacional autorizado do ETHRA');
  const attention = [];

  if (has(context, 'process.route')) {
    const rows = adapter
      .read('Process')
      .filter((row) => !['completed', 'cancelled', 'rejected'].includes(row.status));
    const refs = rows.length
      ? addSources(result, adapter, 'Process', rows.slice(0, 80), [
          'protocol_number',
          'process_type',
          'status',
          'current_stage',
          'last_movement_at',
        ])
      : dataset;
    const purchases = rows.filter((row) => row.process_type === 'purchase').length;
    const contracting = rows.filter((row) => row.process_type === 'contracting').length;
    fact(
      result,
      `Processos em andamento no seu recorte: ${rows.length} (${purchases} compra(s) e ${contracting} contratação(ões)).`,
      refs,
      'calculation',
    );
    if (rows.length)
      attention.push({
        domain: 'Processos',
        signal: `${rows.length} em andamento`,
        prompt: 'Quais processos precisam da minha atenção agora?',
      });
  }

  if (has(context, 'inventory.read')) {
    const products = adapter.read('InventoryProduct');
    const balances = adapter.read('InventoryBalance');
    const byProduct = new Map();
    for (const balance of balances)
      byProduct.set(
        balance.product_id,
        (byProduct.get(balance.product_id) || 0) + Number(balance.quantity || 0),
      );
    const critical = products
      .map((product) => {
        const stock = byProduct.get(product.id) || 0;
        const threshold = Number(product.reorder_point || product.minimum_stock || 0);
        return { product, stock, threshold };
      })
      .filter((row) => row.threshold > 0 && row.stock <= row.threshold)
      .sort((a, b) => a.stock - b.stock);
    const refs = critical.length
      ? [
          ...addSources(
            result,
            adapter,
            'InventoryProduct',
            critical.slice(0, 30).map((row) => row.product),
            ['code', 'description', 'unit', 'minimum_stock', 'reorder_point'],
          ),
          ...addSources(
            result,
            adapter,
            'InventoryBalance',
            balances.filter((row) => critical.some((item) => item.product.id === row.product_id)),
            ['product_id', 'location_id', 'quantity', 'last_movement_at'],
          ),
        ]
      : dataset;
    fact(
      result,
      critical.length
        ? `Estoque: ${critical.length} item(ns) está(ão) no ponto de reposição ou abaixo dele na unidade ativa.`
        : 'Estoque: nenhum item com parâmetro de reposição configurado está abaixo do limite no recorte atual.',
      refs,
      'calculation',
    );
    if (critical.length) {
      table(
        result,
        'Itens em atenção',
        [
          { key: 'code', label: 'Código' },
          { key: 'item', label: 'Item' },
          { key: 'stock', label: 'Saldo' },
          { key: 'threshold', label: 'Ponto de reposição' },
        ],
        critical.slice(0, 12).map(({ product, stock, threshold }) => ({
          code: product.code,
          item: product.description,
          stock,
          threshold,
          evidenceKeys: [`InventoryProduct:${product.id}`],
        })),
      );
      attention.push({
        domain: 'Almoxarifado',
        signal: `${critical.length} item(ns) em atenção`,
        prompt: 'Mostre os itens com risco de estoque e a necessidade de reposição.',
      });
    }
  }

  if (has(context, 'contracts.read')) {
    const rows = adapter
      .read('Contract')
      .filter(
        (row) =>
          ['active', 'renewal'].includes(row.status) &&
          row.end_date &&
          daysBetween(context.asOf, row.end_date) <= 60,
      )
      .sort((a, b) => String(a.end_date).localeCompare(String(b.end_date)));
    const refs = rows.length
      ? addSources(result, adapter, 'Contract', rows, [
          'contract_number',
          'subject',
          'status',
          'end_date',
          'current_value',
        ])
      : dataset;
    fact(
      result,
      `Contratos: ${rows.length} contrato(s) vigente(s)/em renovação termina(m) em até 60 dias ou já ultrapassou(aram) a data cadastrada.`,
      refs,
      'calculation',
    );
    if (rows.length)
      attention.push({
        domain: 'Contratos',
        signal: `${rows.length} vigência(s) próxima(s)`,
        prompt: 'Quais contratos vencem primeiro e o que está vinculado a eles?',
      });
  }

  if (has(context, 'finance.read')) {
    const rows = adapter
      .read('FinancialTitle')
      .filter((row) => !['paid', 'received', 'cancelled'].includes(row.status));
    const refs = rows.length
      ? addSources(result, adapter, 'FinancialTitle', rows.slice(0, 100), [
          'title_number',
          'status',
          'due_date',
          'open_value',
          'title_type',
        ])
      : dataset;
    const payable = rows.filter((row) => row.title_type !== 'receivable');
    const validOpen = payable.filter((row) => Number.isFinite(row.open_value));
    const open = validOpen.reduce((sum, row) => sum + row.open_value, 0);
    fact(
      result,
      `Financeiro: ${rows.length} título(s) não liquidado(s)${validOpen.length === payable.length ? `; saldo a pagar em aberto ${money(open)}` : ''}.`,
      refs,
      'calculation',
    );
    const overdue = rows.filter(
      (row) =>
        row.due_date &&
        String(row.due_date) < context.asOf.slice(0, 10) &&
        Number(row.open_value || 0) > 0,
    );
    if (overdue.length)
      attention.push({
        domain: 'Financeiro',
        signal: `${overdue.length} título(s) vencido(s)`,
        prompt: 'Quais títulos estão vencidos ou bloqueados e qual é a origem?',
      });
  }

  if (has(context, 'billing.read')) {
    const rows = adapter
      .read('BillingEvent')
      .filter(
        (row) =>
          ['captured', 'validation', 'rejected', 'glosa', 'reprocessed'].includes(row.status) ||
          (Array.isArray(row.validation_errors) && row.validation_errors.length > 0),
      );
    const refs = rows.length
      ? addSources(result, adapter, 'BillingEvent', rows.slice(0, 80), [
          'procedure_code',
          'procedure_name',
          'status',
          'competence',
          'validation_errors',
        ])
      : dataset;
    fact(
      result,
      `Faturamento: ${rows.length} produção(ões) possui(em) crítica ou etapa de validação pendente no recorte.`,
      refs,
      'calculation',
    );
    if (rows.length)
      attention.push({
        domain: 'Faturamento',
        signal: `${rows.length} pendência(s)`,
        prompt: 'Mostre as críticas de faturamento desta unidade.',
      });
  }

  result.limitations.push(
    'Fila clínica: consulte explicitamente Meus pacientes; a visão administrativa não carrega pacientes.',
  );

  if (has(context, 'maintenance.read')) {
    const rows = adapter
      .read('MaintenanceWorkOrder')
      .filter((row) => !['completed', 'cancelled'].includes(row.status));
    const refs = rows.length
      ? addSources(result, adapter, 'MaintenanceWorkOrder', rows.slice(0, 60), [
          'order_number',
          'status',
          'priority',
          'blocks_use',
          'due_at',
        ])
      : dataset;
    const blocked = rows.filter((row) => row.blocks_use === true);
    fact(
      result,
      `Manutenção: ${rows.length} OS aberta(s), sendo ${blocked.length} com bloqueio de uso registrado.`,
      refs,
      'calculation',
    );
    if (blocked.length)
      attention.push({
        domain: 'Manutenção',
        signal: `${blocked.length} ativo(s) com bloqueio`,
        prompt: 'Mostre as ordens de manutenção que bloqueiam uso de equipamentos.',
      });
  }

  if (has(context, 'governance.read')) {
    const rows = adapter
      .read('AccountabilityCycle')
      .filter((row) => !['submitted', 'approved', 'closed'].includes(row.status));
    const refs = rows.length
      ? addSources(result, adapter, 'AccountabilityCycle', rows.slice(0, 60), [
          'competence',
          'status',
          'due_date',
          'submitted_at',
        ])
      : dataset;
    fact(
      result,
      `Governança: ${rows.length} ciclo(s) de prestação de contas ainda em acompanhamento.`,
      refs,
      'calculation',
    );
  }

  if (has(context, 'privacy.read')) {
    const rows = adapter.read('ProcessingActivity');
    const refs = rows.length
      ? addSources(result, adapter, 'ProcessingActivity', rows.slice(0, 80), [
          'name',
          'status',
          'risk_level',
          'next_review_date',
        ])
      : dataset;
    const attentionRows = rows.filter(
      (row) =>
        ['high', 'critical'].includes(String(row.risk_level || '')) || row.status !== 'active',
    );
    fact(
      result,
      `Privacidade: ${rows.length} atividade(s) de tratamento visível(is); ${attentionRows.length} requer(em) atenção pelo status/risco cadastrado.`,
      refs,
      'calculation',
    );
  }

  if (has(context, 'integrations.read')) {
    const rows = adapter
      .read('IntegrationJob')
      .filter((row) => ['failed', 'processing', 'queued'].includes(row.status));
    const refs = rows.length
      ? addSources(result, adapter, 'IntegrationJob', rows.slice(0, 80), [
          'integration_type',
          'status',
          'last_attempt_at',
          'response_code',
        ])
      : dataset;
    const failed = rows.filter((row) => row.status === 'failed');
    fact(
      result,
      `Integrações: ${rows.length} tarefa(s) pendente(s)/em processamento/falha, incluindo ${failed.length} falha(s) registrada(s).`,
      refs,
      'calculation',
    );
    if (failed.length)
      attention.push({
        domain: 'Integrações',
        signal: `${failed.length} falha(s)`,
        prompt: 'Quais integrações estão falhando e qual foi o último retorno registrado?',
      });
  }

  if (!result.facts.length) {
    result.status = 'restricted';
    result.limitations.push(
      'Seu perfil não possui domínios operacionais suficientes para compor uma visão integrada desta unidade.',
    );
  } else if (attention.length) {
    table(
      result,
      'Sinais que merecem revisão',
      [
        { key: 'domain', label: 'Domínio' },
        { key: 'signal', label: 'Sinal' },
      ],
      attention.map((row, index) => ({
        domain: row.domain,
        signal: row.signal,
        evidenceKeys: dataset,
        _index: index,
      })),
    );
    attention
      .slice(0, 6)
      .forEach((row) => domainAction(result, `Analisar ${row.domain}`, row.prompt));
  }

  result.limitations.push(
    'Esta visão reúne somente dados da unidade e dos domínios autorizados para a sessão atual. Ausência de um indicador pode significar falta de permissão, falta de parametrização ou inexistência de registro — não é presumida como zero fora do recorte.',
  );
  return result;
}
