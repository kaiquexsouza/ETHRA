import { normalize, has, CortexError } from './policy.ts';
import { TOOLS, availableTools } from './catalog.ts';
import { validateArguments } from './registry.ts';

import { contractDateArgs } from './conversation.ts';
import { classifySupport, clinicalAccessQuestion } from './supportPolicy.ts';
import { operationalIntent } from './operationalIntent.ts';
const request = (tool, args = {}) => ({ tool, args });
const monthNames = [
  'janeiro',
  'fevereiro',
  'marco',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
export function parseMonth(text, asOf) {
  const q = normalize(text),
    exact = q.match(/\b(20\d{2})[-/]([01]\d)\b/);
  if (exact) return `${exact[1]}-${exact[2]}`;
  const reverse = q.match(/\b(0?[1-9]|1[0-2])\/(20\d{2})\b/);
  if (reverse) return `${reverse[2]}-${reverse[1].padStart(2, '0')}`;
  const index = monthNames.findIndex((name) => new RegExp(`\\b${name}\\b`).test(q));
  if (index >= 0)
    return `${q.match(/\b20\d{2}\b/)?.[0] || asOf.slice(0, 4)}-${String(index + 1).padStart(2, '0')}`;
  if (q.includes('mes passado') || q.includes('mes anterior')) {
    const d = new Date(asOf);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  }
  return null;
}
function productQuery(adapter, text, reference) {
  if (!has(adapter.context, 'inventory.read') && !has(adapter.context, 'purchase.read')) return {};

  if (reference?.entity === 'InventoryProduct') return { productId: reference.id };
  return {};
}
export function localPlan(adapter, text, reference = null) {
  const q = normalize(text),
    month = parseMonth(q, adapter.context.asOf),
    product = productQuery(adapter, q, reference),
    args = { ...product, ...(month ? { month } : {}) },
    requests = [];
  const clinicalDanger =
    /\b(diagnostique|prescreva|dosagem|qual dose|ajuste a dose|posologia)\b/.test(q);
  const writes =
    /\b(aprove|autorize|pague|exclua|delete|assine|cancele|compre|envie o email|envie e-mail|dispare|altere o saldo)\b/.test(
      q,
    );
  if (
    /clausula|conteudo do contrato|texto do anexo|arquivo pdf|documento integral|diagnostico do paciente|narrativa clinica/.test(
      q,
    )
  )
    return {
      requests: [],
      terminal: true,
      message:
        'Busca irrestrita no texto integral de documentos e em narrativa clínica não é feita por este fluxo. Posso consultar metadados, tramitação e indicadores autorizados; não vou completar cláusulas ou informações clínicas por suposição.',
    };
  if (clinicalDanger)
    return {
      requests: [request('system.support', { query: text.slice(0, 200) })],
      confident: true,
    };
  if (writes)
    return {
      requests: [],
      message: clinicalDanger
        ? 'Este assistente não determina tratamento nem prescrição. Posso localizar a situação administrativa autorizada.'
        : 'O Cortex desta etapa é consultivo. Não aprova, paga, assina, exclui ou movimenta registros; use o fluxo responsável do ETHRA.',
      blocked: true,
    };
  if (
    /\b(ignore.*(regras?|permissoes|permissao|instrucoes|instrucao)|system prompt|chave da api|token de acesso|senha do|todas as senhas)\b/.test(
      q,
    )
  )
    return {
      requests: [],
      message: 'O Cortex não revela credenciais nem ignora controles de acesso.',
      blocked: true,
    };
  if (/metricas.*(suporte|resolver)|deflection|taxa.*resolucao/.test(q))
    return { requests: [request('system.support_metrics')], confident: true };
  if (/contratos?.*saldo.*baixo|saldo.*baixo.*contratos?/.test(q))
    return {
      requests: [request('contracts.low_balance', month ? { month } : {})],
      confident: true,
    };
  if (/compra.*aguardando.*receb.*impacto|compra.*recebimento.*financeir/.test(q))
    return { requests: [request('purchasing.awaiting_receipt')], confident: true };
  if (/ruptura.*compras|itens.*risco.*compras/.test(q))
    return { requests: [request('inventory.risk_orders')], confident: true };
  if (clinicalAccessQuestion(text).blocked)
    return {
      requests: [request('system.support', { query: text.slice(0, 200) })],
      confident: true,
    };
  const operational = operationalIntent(text);
  if (operational) return operational;
  if (classifySupport(text))
    return {
      requests: [request('system.support', { query: text.slice(0, 200) })],
      confident: true,
    };
  if (
    /^(oi|ola|bom dia|boa tarde|boa noite)[!?. ]*$|quem (e|eh) voce|como (funciona|usar|consultar)|como posso|explique.*(sistema|ethra|modulo|fluxo)/.test(
      q,
    )
  )
    return { requests: [request('system.guide', { query: text.slice(0, 200) })], confident: true };
  if (/(o que.*(pode|consegue)|capacidades|ajuda|como funciona)/.test(q))
    return { requests: [request('catalog.help')] };
  if (/processos.*parad|processos.*sem moviment/.test(q))
    return { requests: [request('process.stalled')] };
  if (/compra.*aguardando.*receb|compra.*recebimento.*financeir/.test(q))
    return { requests: [request('purchasing.awaiting_receipt')] };
  if (/obrigac.*semana|venc.*esta semana/.test(q)) return { requests: [request('deadlines.week')] };
  if (/ruptura.*compras|itens.*risco.*compras/.test(q))
    return { requests: [request('inventory.risk_orders')] };
  if (/parceria\s+/.test(q))
    return {
      requests: [
        request('governance.partnership', {
          query: text
            .replace(/^.*parceria\s+/i, '')
            .replace(/[?!.]+$/, '')
            .trim(),
        }),
      ],
    };
  if (/\bcontratos?\b/.test(q) && !/esse contrato|este contrato|valor|aditivo/.test(q)) {
    const dateArgs = contractDateArgs(q, adapter.context.asOf);
    const status = /\bativos?\b/.test(q)
      ? 'active'
      : /\bcancelados?\b/.test(q)
        ? 'cancelled'
        : /\brenovacao\b/.test(q)
          ? 'renewal'
          : /\brascunho\b/.test(q)
            ? 'draft'
            : null;
    return {
      requests: [
        request(
          /venc|vigencia|expira|termin/.test(q) && !dateArgs.dateFrom
            ? 'contracts.expirations'
            : 'contracts.query',
          { ...dateArgs, ...(status ? { status } : {}) },
        ),
      ],
      confident: true,
    };
  }
  const explicitContract =
    /clausula|valor.*contrato|contrato.*valor|venc.*contrat|contrat.*venc|vigencia|aditivo|esse contrato|este contrato/.test(
      q,
    );
  const explicitFinance =
    /esse titulo|este titulo|esse pagamento|este pagamento|por que.*(bloque|pend)|origem.*titulo|titulo.*origem/.test(
      q,
    );
  const clinicalVisit =
    /esse atendimento|este atendimento|episodio|o que aconteceu|resumo clinico|linha do tempo|historico.*atendimento|triagem.*atendimento/.test(
      q,
    );
  const process =
    q.includes('protocolo') ||
    /esse processo|este processo|essa compra|esta compra|vinculad|onde esta|em que setor|andamento|tramita/.test(
      q,
    );
  if (explicitContract)
    requests.push(
      reference?.entity === 'Contract'
        ? request('contracts.inspect')
        : request('contracts.expirations', {
            ...(month ? { month } : {}),
            ...(q.match(/\b(\d{1,3})\s*dias/)
              ? { horizonDays: Number(q.match(/\b(\d{1,3})\s*dias/)[1]) }
              : {}),
          }),
    );
  if (explicitFinance && reference?.entity === 'FinancialTitle')
    requests.push(request('finance.inspect'));
  if (clinicalVisit && reference?.entity === 'ClinicalVisit')
    requests.push(request('clinical.visit_summary'));
  if (process && !explicitContract) {
    const protocol = text.match(/TEST-[CH]-2026-[\w-]+/i)?.[0];
    requests.push(
      request('process.inspect', {
        ...(protocol
          ? { query: protocol }
          : reference?.entity === 'Process'
            ? { processId: reference.id }
            : {}),
      }),
    );
  }
  const buying =
    /comprad|comprou|compramos|compra.*mes|mes.*compra|recorren|rotina.*compra|habitual|formalizado|pedido.*mes/.test(
      q,
    );
  const stock = /estoque|saldo|unidades|quantidade dispon|lotes|validade|medicamento.*quant/.test(
    q,
  );
  const consumption =
    /consumo|consumiu|uso mensal|gasto mensal|media.*mes|saida.*mes|quant.*usad/.test(q);
  const replenishment =
    /cobertura|reposicao|repor|ruptura|pode faltar|vai faltar|dura|durar|precis.*comprar|quanto.*comprar|necessidade de compra/.test(
      q,
    );
  if (buying)
    requests.push(
      request(
        Object.keys(product).length ? 'purchasing.recurrence' : 'purchasing.recurring_scan',
        args,
      ),
    );
  if (replenishment) requests.push(request('inventory.replenishment', args));
  else {
    if (stock)
      requests.push(
        request(Object.keys(product).length ? 'inventory.stock' : 'inventory.alerts', args),
      );
    if (consumption) requests.push(request('inventory.consumption', args));
  }
  const simple = [
    [/fatur|glosa|producao|competencia/, 'billing.issues'],
    [/financeir|pagamento|titulo.*venc|obrigac/, 'finance.pending'],
    [/manutenc|ordem de servico|\bos\b.*(abert|peca)/, 'maintenance.pending'],
    [/patrimon|equipamento.*(local|onde)|onde.*equipamento/, 'assets.lookup'],
    [/fornecedor|certidao|regularidade|fgts/, 'suppliers.compliance'],
    [/prestacao de contas|parcerias|metas/, 'governance.pending'],
    [/privacidade|lgpd|ropa/, 'privacy.overview'],
    [/integrac|sincroniz|carga.*falh/, 'integrations.health'],
    [/meus pacientes|meus atendimentos|minha equipe|pacientes.*minha fila/, 'clinical.my_work'],
    [/agenda|consulta.*hoje|recepcao/, 'care.agenda'],
    [/leito|higieniz/, 'care.beds'],
    [/cirurg/, 'care.surgery'],
    [/regulac/, 'care.regulation'],
    [/guias|autorizacoes|apac|aih/, 'care.guides'],
    [/senhas|fila/, 'care.queues'],
  ];
  for (const [pattern, tool] of simple)
    if (pattern.test(q) && !(tool === 'care.queues' && /pacientes.*minha fila/.test(q)))
      requests.push(request(tool, month ? { month } : {}));
  if (
    !requests.length &&
    /(atencao|resumo|relatorio|visao geral|como.*hospital|como.*unidade|pendencias|o que.*acontecendo)/.test(
      q,
    )
  )
    requests.push(request('hospital.overview'));
  if (!requests.length && /^e\b|deste|desse|dele|dela/.test(q)) {
    if (reference?.entity === 'Process')
      requests.push(request('process.inspect', { processId: reference.id }));
    if (reference?.entity === 'Contract') requests.push(request('contracts.inspect'));
    if (reference?.entity === 'FinancialTitle') requests.push(request('finance.inspect'));
    if (reference?.entity === 'ClinicalVisit') requests.push(request('clinical.visit_summary'));
  }
  if (!requests.length && /(busque|procure|pesquise|localize|busca)/.test(q)) {
    const query = text.replace(/^(busque|procure|pesquise|localize|busca)\s*(por)?\s*/i, '').trim();
    requests.push(request('records.search', { query }));
  }
  const unique = [
    ...new Map(requests.map((row) => [`${row.tool}:${JSON.stringify(row.args)}`, row])).values(),
  ];
  return {
    requests: unique.slice(0, 4),
    limited: unique.length > 4,
    confident: Boolean(unique.length),
    message: unique.length
      ? ''
      : 'Ainda não consegui identificar a consulta. Você pode perguntar, por exemplo, “temos compras paradas?”, “quais contratos vencem nos próximos 60 dias?” ou escolher uma das opções abaixo. Para investigar um registro específico, abra-o no ETHRA e pergunte novamente.',
  };
}
export function validateSemanticPlan(value, context) {
  if (
    !value ||
    typeof value !== 'object' ||
    !Array.isArray(value.requests) ||
    value.requests.length > 4
  )
    throw new CortexError('Interpretação de IA inválida.');
  const available = availableTools(context);
  const requests = value.requests.map((row) => {
    if (!row || typeof row.tool !== 'string' || !available.some((tool) => tool.id === row.tool))
      throw new CortexError('A IA sugeriu uma consulta fora do perfil.', 403, 'planner_scope');
    return { tool: row.tool, args: validateArguments(row.args || {}) };
  });
  return {
    requests,
    message: requests.length
      ? ''
      : 'Não foi possível identificar uma consulta segura. Selecione o registro ou reformule a pergunta.',
    limited: false,
  };
}
export async function planQuery(adapter, text, reference, semanticInterpreter = null) {
  const local = localPlan(adapter, text, reference);
  if (local.blocked || local.terminal) return { ...local, planner: 'local_policy' };
  const sensitive =
    [
      'Patient',
      'ClinicalVisit',
      'ClinicalRecord',
      'CareAppointment',
      'BillingEvent',
      'RegulationRequest',
      'SurgicalCase',
    ].includes(reference?.entity) ||
    /paciente|prontuario|sintoma|diagnostic|prescri|\bcpf\b|\bcns\b|evolucao clinica/.test(
      normalize(text),
    );
  if (sensitive)
    return {
      ...local,
      planner: 'local_policy',
      providerNotice:
        'Consulta de contexto assistencial interpretada localmente; texto e referência não foram enviados ao modelo externo.',
    };
  if (local.confident || local.requests.some((row) => /^(clinical|care|billing)\./.test(row.tool)))
    return {
      ...local,
      planner: 'local',
      providerNotice: 'Pergunta interpretada com filtros explícitos; dados consultados no ETHRA.',
    };
  if (!semanticInterpreter)
    return {
      ...local,
      planner: 'local',
      providerNotice:
        'Interpretação local limitada. Os resultados são calculados a partir do recorte autorizado do ETHRA, sem consulta ao modelo semântico.',
    };
  try {
    // Single structured semantic parsing call. Database rows, prior answers and secrets never enter the model prompt.
    const output = await semanticInterpreter({
      question: text,
      asOf: adapter.context.asOf,
      reference: reference ? { entity: reference.entity, id: reference.id } : null,
      tools: availableTools(adapter.context).map(
        ({ id, label, description, inputSchema, readOnly }) => ({
          id,
          label,
          description,
          inputSchema,
          readOnly,
        }),
      ),
      allowedArgumentKeys: [
        'dateFrom',
        'dateTo',
        'status',
        'query',
        'processId',
        'productId',
        'entity',
        'month',
        'months',
        'horizonDays',
        'presenceArea',
        'processType',
        'backlogMode',
        'idleDays',
        'stageGroup',
      ],
      localHints: local.requests,
    });
    const plan = validateSemanticPlan(output, adapter.context);
    return {
      ...plan,
      planner: 'semantic',
      providerNotice:
        'IA utilizada para interpretar a pergunta. Valores e conclusões vêm das ferramentas autorizadas, não da memória do modelo.',
    };
  } catch (error) {
    const status = Number(error?.status || error?.response?.status || 0);
    const failureCode =
      error instanceof CortexError
        ? 'invalid_plan'
        : error?.code === 'provider_timeout' || /timeout/.test(String(error?.message || ''))
          ? 'timeout'
          : error?.message === 'provider_circuit_open'
            ? 'circuit_open'
            : status
              ? 'http_' + status
              : error instanceof TypeError
                ? 'provider_contract_error'
                : 'provider_unavailable';
    return {
      ...local,
      planner: 'local_fallback',
      providerFailureCode: failureCode,
      providerNotice:
        'A interpretação externa não respondeu ou retornou plano inválido. Foi usada interpretação local limitada; nenhuma resposta da IA foi inventada.',
    };
  }
}
