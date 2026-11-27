import { SUPPORT_KNOWLEDGE } from './generatedKnowledge.ts';
import { normalize } from './policy.ts';
export const SAFE_REMEDIATIONS = Object.freeze([
  'clear_context',
  'refresh_workspace',
  'retry_read',
]);
export const HUMAN_REASONS = Object.freeze([
  'administrative_permission',
  'master_data',
  'external_integration',
  'reproducible_error',
  'human_approval',
  'clinical_professional',
]);
export function escalationGate(reason: string, evidence: boolean, attempts: number = 0) {
  return (
    HUMAN_REASONS.includes(reason) && evidence && (reason !== 'reproducible_error' || attempts > 0)
  );
}
export function workflowQuestionFrame(question: string) {
  const q = normalize(question);
  const action =
    /avanc|emitir|gerar|encaminh|enviar|atestar|atesto|ateste|pagar|pagamento|concluir|finalizar|liberar|aprovar/.test(
      q,
    );
  const inability =
    /\bnao\s+(consigo|conseguimos|consegui|posso|deixa|permite|libera|da para)\b/.test(q);
  const explanation = /\b(por que|porque|pq|qual impedimento|o que impede)\b/.test(q);
  const blocked = /travad|travou|bloquead|emperr|empac|pendente/.test(q);
  const selected =
    /\b(este|esse|esta|essa|meu|minha)\s+(processo|protocolo|compra|pedido|pagamento|titulo|atesto|ateste)\b/.test(
      q,
    );
  return {
    kind:
      (inability && action) ||
      (explanation && (action || blocked)) ||
      (selected && blocked) ||
      /como.*(destrav|desbloque|regulariz)|proximo passo/.test(q) ||
      (action && /o que (falta|esta faltando|ta faltando)/.test(q))
        ? 'workflow'
        : null,
    actionMentioned: action,
    refersToSelection: selected,
  };
}

// Parse access intention separately from clinical content or a business action request.
export function clinicalAccessQuestion(question: string) {
  const q = normalize(question);
  const clinical = /prontuario|\bpep\b|paciente|acesso clinico|evolucao|prescri/.test(q);
  const blocked =
    /nao (consigo|consegui|posso|deixa|permite|tenho|da)|bloquead|acesso negado|sem acesso|permiss|meu perfil/.test(
      q,
    );
  const operation = /salvar|assinar|editar|registrar.*evolucao/.test(q)
    ? 'author'
    : /cadastr|cadastro/.test(q)
      ? 'registration'
      : 'read';
  const clinicalDecision =
    /diagnostic.*(paciente|clinico)|prescreva|dosagem|qual dose|posologia|risco clinico|qual.*tratamento|definir.*dose/.test(
      q,
    );
  return {
    clinical,
    operation,
    blocked: clinical && blocked && !clinicalDecision,
    clinicalDecision,
  };
}
export const contextOnlySupport = (question: string) =>
  ['permission', 'unit', 'navigation', 'clinical'].includes(classifySupport(question) || '');

export function classifySupport(question: string) {
  const q = normalize(question);
  const access = clinicalAccessQuestion(question);
  if (access.clinicalDecision) return 'clinical';
  if (access.blocked) return 'permission';
  if (
    /diagnostic.*(paciente|clinico)|prescr|dosagem|qual dose|posologia|risco clinico|tratamento|sintoma/.test(
      q,
    )
  )
    return 'clinical';
  if (/onde.*(faco|fazer|solicit|cadast|abro)|como.*(abrir|solicitar|acessar|cadastrar)/.test(q))
    return 'navigation';
  if (/unidade|contexto|cache/.test(q) && /erro|troca|selec|atualiz|acess|resolver/.test(q))
    return 'unit';
  if (/nao.*acess|permiss|acesso negado/.test(q)) return 'permission';
  if (
    workflowQuestionFrame(q).kind ||
    /nao.*avanc|bloque|proximo passo|botao|falta.*(doc|cadast)|por que.*processo/.test(q)
  )
    return 'workflow';
  if (/timeout|erro|falh|indisponivel|nao carrega/.test(q)) return 'technical';
  if (
    /como configur|falta.*(cadastr|configur)|qual.*document.*(precis|exig)|como.*certidao/.test(q)
  )
    return 'configuration';
  return null;
}
export function routeDefinition(route = '') {
  if (
    typeof route !== 'string' ||
    !route.startsWith('/') ||
    route.startsWith('//') ||
    /[\\?#]/.test(route)
  )
    return null;
  return (
    SUPPORT_KNOWLEDGE.routes.find((row) => row.path === route) ||
    SUPPORT_KNOWLEDGE.routes.find((row) => {
      const a = row.path.split('/'),
        b = route.split('/');
      return (
        a.every(
          (part, i) => part === '*' || (part.startsWith(':') ? Boolean(b[i]) : part === b[i]),
        ) &&
        (a.at(-1) === '*' || a.length === b.length)
      );
    }) ||
    null
  );
}
export function routeAllowed(context: any, route: string) {
  const def = routeDefinition(route);
  if (!def) return false;
  const admin = context.admin && !context.preview;
  if (def.permission === 'admin') return Boolean(admin);
  return Boolean(
    admin ||
      context.rawPermissions?.includes('*') ||
      context.rawPermissions?.includes(def.permission),
  );
}
export function supportRoute(question: string) {
  const q = normalize(question);
  if (/compra|solicitacao/.test(q)) return '/protocolos/novo';
  if (/contrat/.test(q)) return '/contratos/vigentes';
  if (/fornecedor|certidao|regularidade/.test(q)) return '/fornecedores';
  if (/estoque|almox|requisic/.test(q)) return '/almoxarifado';
  if (/pagamento|finance/.test(q)) return '/financeiro';
  if (/fatur/.test(q)) return '/faturamento';
  if (/prontuario|paciente|\bpep\b|acesso clinico|evolucao|prescri/.test(q)) return '/prontuario';
  if (/manutenc/.test(q)) return '/manutencao';
  return null;
}
export function supportPackage(context: any, response: any, reason: string) {
  return {
    version: 'cortex-support-v1',
    userId: context.userId,
    unitId: context.unitId,
    personaId: context.personaId,
    route: routeDefinition(response.pageContext?.route)?.path || '',
    occurredAt: response.generatedAt,
    correlationId: response.requestId,
    reason,
    category: response.resolver?.category || '',
    attempts: (response.trace || [])
      .filter((row) => ['tool.result', 'tool.denied'].includes(row.type) && row.toolId)
      .map((row) => ({ toolId: row.toolId, status: row.status, durationMs: row.durationMs || 0 }))
      .slice(0, 16),
    commandId: null,
  };
}
