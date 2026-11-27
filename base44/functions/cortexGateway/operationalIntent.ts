import { workflowQuestionFrame } from './supportPolicy.ts';
import { normalize } from './policy.ts';
export const OPERATIONAL_LANGUAGE_VERSION = 'ethra-operational-pt-v3';
export function operationalIntent(text) {
  const q = normalize(text),
    requests = [];
  if (workflowQuestionFrame(q).kind) return null;
  // A specific blocked action belongs to Resolver; a plural worklist belongs to operations.
  if (
    /por que|porque|por qual|nao consigo|nao posso|botao|onde.*(faco|fazer|solicit)|como.*(solicitar|cadastrar|avancar)/.test(
      q,
    )
  )
    return null;
  if (
    /\b(pacientes?|pessoas?|internados?)\b/.test(q) &&
    /temos|tem |ha |quant|presen|hospital|unidade|internad|atendendo/.test(q) &&
    !/minha fila|meus pacientes|minha equipe|prontuario|diagnostic|nomes?|quem sao/.test(q)
  ) {
    if (/ontem|semana passada|mes passado|amanha|em \d{4}|\d{2}\/\d{2}/.test(q))
      return {
        requests: [],
        terminal: true,
        message:
          'A consulta de presença verifica registros atualmente abertos. Para datas passadas, o histórico de entradas e saídas ainda precisa ser consolidado; posso consultar a presença registrada agora ou a agenda de hoje.',
      };
    requests.push({
      tool: 'care.presence',
      args: { presenceArea: /internad/.test(q) ? 'beds' : 'all' },
    });
  }
  const type = /\bcompras?\b|pedidos? de compra/.test(q)
    ? 'purchase'
    : /contrataco/.test(q)
      ? 'contracting'
      : null;
  if (
    (type || /\b(processos?|protocolos?)\b/.test(q)) &&
    /parad|travad|atrasad|sem (andar|andamento|moviment)|nao anda|emperrad|bloquead|penden|abert|andamento|cotac|document|entrega|atesto|conferencia|aguardando|quantos|quantas|temos/.test(
      q,
    )
  ) {
    const stalled =
      /parad|travad|atrasad|sem (andar|andamento|moviment)|nao anda|emperrad|bloquead/.test(q);
    const numeric = q.match(/(?:ha|mais de|pelo menos|ultimos?)\s+(\d{1,3})\s*dias/);
    const stageGroup = /cotac|pesquisa de preco/.test(q)
      ? 'quotation'
      : /document|certidao/.test(q)
        ? 'documents'
        : /entrega|recebimento/.test(q)
          ? 'delivery'
          : /atesto|conferencia/.test(q)
            ? 'attestation'
            : /pagamento/.test(q)
              ? 'payment'
              : /autorizacao|aprovacao/.test(q)
                ? 'approval'
                : null;
    requests.push({
      tool: 'process.backlog',
      args: {
        ...(type ? { processType: type } : {}),
        backlogMode: stalled ? 'stalled' : 'open',
        ...(numeric ? { idleDays: Number(numeric[1]) } : {}),
        ...(stageGroup ? { stageGroup } : {}),
      },
    });
  }
  return requests.length ? { requests, confident: true } : null;
}
