import { classifySupport } from './supportPolicy.ts';
import { normalize, CortexError } from './policy.ts';
export function contractDateArgs(text, asOf) {
  const q = normalize(text);
  const brDates = [...q.matchAll(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/g)].map(
    (m) => m[3] + '-' + m[2] + '-' + m[1],
  );
  if (brDates.length === 2) return { dateFrom: brDates[0], dateTo: brDates[1] };
  if (brDates.length === 1) return { dateFrom: brDates[0], dateTo: brDates[0] };
  const dates = q.match(/\b20\d{2}-\d{2}-\d{2}\b/g);
  if (dates?.length === 2) return { dateFrom: dates[0], dateTo: dates[1] };
  if (dates?.length === 1) return { dateFrom: dates[0], dateTo: dates[0] };
  if (/este mes|neste mes|mes atual|proximo mes|mes que vem/.test(q)) {
    const now = new Date(asOf);
    const month = now.getUTCMonth() + (/proximo mes|mes que vem/.test(q) ? 1 : 0);
    return {
      dateFrom: new Date(Date.UTC(now.getUTCFullYear(), month, 1)).toISOString().slice(0, 10),
      dateTo: new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).toISOString().slice(0, 10),
    };
  }
  const reverseMonth = q.match(/\b(0?[1-9]|1[0-2])\/(20\d{2})\b/);
  const numericMonth =
    q.match(/\b(20\d{2})-(0[1-9]|1[0-2])(?!-\d)/) ||
    (reverseMonth ? ['', reverseMonth[2], reverseMonth[1]] : null);
  if (numericMonth) {
    const year = Number(numericMonth[1]),
      month = Number(numericMonth[2]);
    return {
      dateFrom: year + '-' + String(month).padStart(2, '0') + '-01',
      dateTo: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
    };
  }
  const days = q.match(/(?:proximos?|em)\s+(\d{1,3})\s*dias/);
  if (days) return { horizonDays: Number(days[1]) };
  const months = [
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
  const index = months.findIndex((name) => q.includes(name));
  let year = Number(q.match(/\b20\d{2}\b/)?.[0] || asOf.slice(0, 4));
  if (/proximo ano|ano que vem/.test(q)) year += 1;
  if (/ano passado|ano anterior/.test(q)) year -= 1;
  if (index >= 0)
    return {
      dateFrom: year + '-' + String(index + 1).padStart(2, '0') + '-01',
      dateTo: new Date(Date.UTC(year, index + 1, 0)).toISOString().slice(0, 10),
    };
  if (
    /\b20\d{2}\b|este ano|neste ano|ano atual|proximo ano|ano que vem|ano passado|ano anterior/.test(
      q,
    )
  )
    return { dateFrom: year + '-01-01', dateTo: year + '-12-31' };
  if (/vencidos|expirados/.test(q))
    return {
      dateFrom: '1900-01-01',
      dateTo: new Date(Date.parse(asOf) - 86400000).toISOString().slice(0, 10),
    };
  return {};
}
export function conversationQuestion(text, conversation, scopeKey, asOf) {
  if (!conversation) return text;
  if (conversation.scopeKey !== scopeKey)
    throw new CortexError('A conversa pertence a outro contexto.', 403, 'conversation_scope');
  if (!Array.isArray(conversation.requests) || conversation.requests.length > 4)
    throw new CortexError('Contexto de conversa inválido.');
  const followUp = normalize(text);
  if (
    conversation.requests.length === 1 &&
    conversation.requests[0].tool === 'system.support' &&
    ['permission', 'unit'].includes(classifySupport(conversation.requests[0].args?.query || '')) &&
    /^(e agora|e ai|e como (resolver|resolve|resolvo)|como (resolver|resolve|resolvo)|qual (e )?o proximo passo)[?.! ]*$/.test(
      followUp,
    )
  )
    return conversation.requests[0].args.query.slice(0, 200);
  if (
    conversation.requests.length === 1 &&
    conversation.requests[0].tool === 'system.support' &&
    ['workflow', 'configuration'].includes(
      classifySupport(conversation.requests[0].args?.query || ''),
    ) &&
    /^(e agora|e ai|e como (resolver|resolve|resolvo|destravar|destrava|liberar|libero)|como (resolver|resolve|resolvo|destravar|destrava)|qual (e )?o proximo passo)[?.! ]*$/.test(
      followUp,
    )
  )
    return 'Qual é o próximo passo para este registro? ' + text;
  if (!/^(e\b|agora\b|tambem\b|quais sao|quantos sao)/.test(normalize(text))) return text;
  if (
    /financeir|compra|estoque|paciente|fornecedor|fatur|processo|parceria|leito|agenda/.test(
      normalize(text),
    )
  )
    return text;
  const prior = conversation.requests;
  if (prior.length === 1 && prior[0].tool === 'process.backlog') {
    const a = prior[0].args || {},
      q = normalize(text);
    if (
      !/dias|setores|etapas|abert|parad|quantos|quantas|quais sao|todos|cotac|document|entrega|atesto|pagamento/.test(
        q,
      )
    )
      return text;
    const topic =
      a.processType === 'purchase'
        ? 'compras'
        : a.processType === 'contracting'
          ? 'contratações'
          : 'processos';
    const days = /\d+\s*dias/.test(q) ? '' : a.idleDays ? ' há ' + a.idleDays + ' dias' : '';
    const mode = /abert|todos/.test(q)
      ? 'em aberto'
      : a.backlogMode === 'open'
        ? 'em aberto'
        : 'parados';
    const stage = {
      quotation: 'em cotação',
      documents: 'aguardando documentos',
      delivery: 'aguardando entrega',
      attestation: 'aguardando atesto',
      payment: 'aguardando pagamento',
      approval: 'aguardando aprovação',
    };
    const priorStage = /cotac|document|entrega|atesto|pagamento|aprovacao|todos/.test(q)
      ? ''
      : stage[a.stageGroup] || '';
    return text + ' ' + topic + ' ' + mode + days + ' ' + priorStage;
  }
  if (prior.length !== 1 || !['contracts.query', 'contracts.expirations'].includes(prior[0].tool))
    return text;
  const args = prior[0].args || {};
  const explicit = contractDateArgs(text, asOf);
  const period =
    !Object.keys(explicit).length && args.dateFrom && args.dateTo
      ? ' entre ' + args.dateFrom + ' e ' + args.dateTo
      : '';
  const normalized = normalize(text);
  const statusWords = {
    active: 'ativos',
    renewal: 'em renovação',
    draft: 'rascunho',
    expired: 'expirados',
    cancelled: 'cancelados',
  };
  const status =
    !/ativos|cancelados|expirados|vencidos|rascunho|renovacao|todos/.test(normalized) && args.status
      ? ' ' + (statusWords[args.status] || '')
      : '';
  const horizon =
    !Object.keys(explicit).length && args.horizonDays
      ? ' vencendo nos próximos ' + args.horizonDays + ' dias'
      : '';
  return text + ' contratos' + period + status + horizon;
}
