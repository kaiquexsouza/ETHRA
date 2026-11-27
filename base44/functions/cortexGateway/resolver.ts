import { explainClinicalAccess } from './clinicalAccessDiagnostic.ts';
import { explainPurchaseAttestation } from './attestationDiagnostic.ts';
import { answer, fact, addSources, datasetEvidence, routeAction } from './answer.ts';
import { has } from './policy.ts';
import { SUPPORT_KNOWLEDGE } from './generatedKnowledge.ts';
import {
  classifySupport,
  clinicalAccessQuestion,
  routeAllowed,
  routeDefinition,
  supportRoute,
  escalationGate,
} from './supportPolicy.ts';
const guidanceSource = (result, adapter) => {
  const key = 'knowledge:' + SUPPORT_KNOWLEDGE.version;
  result.sources.push({
    key,
    entity: 'SystemDocumentation',
    id: SUPPORT_KNOWLEDGE.version,
    label: 'Regras e playbooks versionados do ETHRA',
    unitId: adapter.context.unitId,
    asOf: adapter.context.asOf,
    origin: 'project_rules',
    route: null,
    fields: SUPPORT_KNOWLEDGE.sources.map((row) => row.path),
  });
  return [key];
};
export function resolveSupport(adapter, args = {}, reference = null, page = {}) {
  const context = adapter.context,
    category = classifySupport(args.query || '') || 'operational';
  const result = answer('Cortex Resolver · orientação e diagnóstico', 'governance');
  const rules = guidanceSource(result, adapter),
    scope = datasetEvidence(result, adapter);
  const resolver = {
    category,
    outcome: 'guided',
    reason: '',
    checks: [],
    safeActions: [],
    knowledgeVersion: SUPPORT_KNOWLEDGE.version,
  };
  result.resolver = resolver;
  const say = (text, refs = rules, kind = 'guidance') => fact(result, text, refs, kind);
  const escalate = (reason) => {
    if (escalationGate(reason, true)) {
      resolver.reason = reason;
      resolver.outcome = 'requires_human';
    }
  };
  if (category === 'clinical') {
    say(
      'Esta dúvida precisa do profissional assistencial responsável. O Cortex não determina diagnóstico, dose, prescrição ou risco clínico.',
    );
    escalate('clinical_professional');
    return result;
  }
  if (category === 'navigation') {
    const route = supportRoute(args.query);
    if (!route) {
      result.status = 'clarification';
      resolver.outcome = 'needs_context';
      result.limitations.push('Informe a tarefa ou o módulo que deseja abrir.');
      return result;
    }
    if (routeAllowed(context, route)) {
      say(
        route === '/protocolos/novo'
          ? 'Abra Protocolos → Novo protocolo e selecione Compra. A solicitação começa pelo protocolo, mantendo sua origem.'
          : 'Abra a tela indicada para continuar o fluxo do domínio.',
      );
      result.actions.push({ kind: 'open_route', route, label: 'Abrir tela indicada' });
    } else {
      say(
        'A rota solicitada exige uma permissão que não está efetiva nesta sessão.',
        scope,
        'fact',
      );
      say(
        'A concessão precisa ser avaliada pelo administrador de acessos. O Cortex não altera seu perfil.',
      );
      escalate('administrative_permission');
    }
    resolver.checks.push('route_permission');
    return result;
  }
  if (category === 'unit') {
    say(
      'O servidor confirmou o acesso à unidade ' + context.unitCode + ' para esta consulta.',
      scope,
      'fact',
    );
    say(
      'Se a tela estiver em outra unidade, escolha uma das unidades autorizadas no seletor do topo e consulte novamente. Trocar unidade ou persona descarta conversa e evidências anteriores.',
    );
    resolver.checks.push('authenticated_unit', 'scope_revalidated');
    resolver.safeActions.push('clear_context', 'refresh_workspace');
    result.limitations.push(
      'Nenhuma unidade foi selecionada automaticamente. Sem a mensagem de erro atual, não é possível afirmar que uma falha de outra tela foi corrigida.',
    );
    return result;
  }
  if (category === 'permission') {
    const targetRoute = supportRoute(args.query) || page.route;
    if (
      clinicalAccessQuestion(args.query).clinical ||
      /^\/prontuario(\/|$)/.test(targetRoute || '')
    ) {
      explainClinicalAccess(result, context, args.query, say, escalate, scope, resolver);
      return result;
    }
    const route = routeDefinition(targetRoute);
    if (!route) {
      result.status = 'clarification';
      resolver.outcome = 'needs_context';
      result.limitations.push(
        'Abra a tela desejada para que o Cortex confira a permissão da rota.',
      );
      return result;
    }
    if (!routeAllowed(context, targetRoute)) {
      say('A permissão da rota atual não está efetiva para esta persona.', scope, 'fact');
      escalate('administrative_permission');
    } else {
      say('A permissão da rota está efetiva nesta sessão.', scope, 'fact');
      say(
        'Permissão de tela não garante uma ação específica. Abra o registro e informe qual ação está indisponível para conferir seus requisitos.',
      );
    }
    resolver.checks.push('route_permission', 'effective_persona');
    return result;
  }
  if (category === 'technical') {
    say(
      'Atualize o contexto e repita a leitura uma vez. Se o erro reaparecer, preserve o horário e a identificação da consulta.',
    );
    resolver.safeActions.push('refresh_workspace', 'retry_read');
    resolver.checks.push('safe_retry_available');
    result.limitations.push(
      'O Cortex não recebeu evidência de falha reproduzível nem diagnóstico do serviço externo. Não foi declarada indisponibilidade da integração.',
    );
    return result;
  }
  if (category === 'workflow' || category === 'configuration') {
    if (reference?.entity === 'Process') {
      if (!has(context, 'process.route')) {
        result.status = 'restricted';
        resolver.outcome = 'needs_context';
        result.limitations.push('Leitura do processo não autorizada.');
        return result;
      }
      const process = adapter.get('Process', reference.id);
      if (!process) {
        result.status = 'insufficient';
        resolver.outcome = 'needs_context';
        result.limitations.push('Registro indisponível no escopo atual.');
        return result;
      }
      const refs = addSources(result, adapter, 'Process', [process], ['current_stage', 'status']);
      say(
        'Etapa registrada: ' +
          (SUPPORT_KNOWLEDGE.processStages[process.current_stage] ||
            process.current_stage ||
            'não informada') +
          '.',
        refs,
        'fact',
      );
      result.actions.push(routeAction('Abrir processo', 'Process', process.id));
      const diagnostic = adapter.workflowDiagnostic?.() || {};
      if (
        process.process_type === 'purchase' &&
        process.current_stage === 'supplier_documents' &&
        has(context, 'purchase.read')
      ) {
        if (!diagnostic.complete) {
          result.status = 'partial';
          result.limitations.push(
            'Checklist documental não disponível; nenhuma ausência foi presumida.',
          );
        } else {
          const docs = diagnostic.documents || [];
          const present = new Set(
            docs
              .filter((row) => !['cancelled', 'rejected', 'superseded'].includes(row.status))
              .map((row) => row.document_type),
          );
          const missing = SUPPORT_KNOWLEDGE.purchaseDocuments.filter(
            (row) => !present.has(row.code),
          );
          if (missing.length)
            say(
              'Não há documento ativo no checklist do processo para: ' +
                missing.map((row) => row.label).join(', ') +
                '. Abra o processo → Documentação para compra e anexe os documentos exigidos.',
              [...refs, ...scope],
              'fact',
            );
          else
            say(
              'Todos os tipos exigidos estão presentes no checklist do processo. Presença não comprova validade fiscal atual.',
              refs,
              'fact',
            );
          const expired = docs.filter(
            (row) =>
              row.expiry_date &&
              row.expiry_date < context.asOf.slice(0, 10) &&
              !['cancelled', 'superseded'].includes(row.status),
          );
          if (expired.length)
            say(
              'Há documento(s) com vencimento registrado anterior à data da consulta. Confira a versão atual no processo.',
              addSources(result, adapter, 'ProcessDocument', expired, [
                'document_type',
                'expiry_date',
              ]),
              'fact',
            );
          resolver.checks.push('purchase_document_presence', 'document_expiry');
        }
      } else if (
        process.current_stage === 'awaiting_attestation' &&
        has(context, 'purchase.read')
      ) {
        explainPurchaseAttestation(result, adapter, process, diagnostic, rules, scope, resolver);
      } else {
        say(
          'Confira o responsável, o setor e os documentos da etapa no processo. Avançar continua exigindo a ação autorizada e sua assinatura.',
        );
        result.limitations.push(
          'Esta etapa ainda não expõe um diagnóstico completo de todos os requisitos. O Cortex não afirma que o botão está liberado.',
        );
      }
    } else if (reference?.entity === 'FinancialTitle' && has(context, 'finance.read')) {
      const row = adapter.get('FinancialTitle', reference.id);
      if (row) {
        const refs = addSources(
          result,
          adapter,
          'FinancialTitle',
          [row],
          ['status', 'approval_status', 'origin_type', 'funding_source_id'],
        );
        say(
          'Situação registrada do título: ' +
            (row.status || 'não informada') +
            '; aprovação: ' +
            (row.approval_status || 'não informada') +
            '.',
          refs,
          'fact',
        );
        if (row.amendment_id && row.funding_destination_confirmed !== true) {
          say(
            'A despesa tem emenda vinculada e a compatibilidade da destinação ainda não foi confirmada. O gateway financeiro exige essa confirmação antes da baixa.',
            refs,
            'fact',
          );
          escalate('human_approval');
        }
        if (row.status === 'cancelled' || Number(row.open_value) === 0)
          say(
            'O título está cancelado ou sem valor em aberto. Confira a origem no Financeiro antes de solicitar nova baixa.',
            refs,
            'fact',
          );
        result.actions.push(routeAction('Conferir título no Financeiro', 'FinancialTitle', row.id));
        result.limitations.push(
          'Conta, fonte, destinação, valor e documentos da baixa precisam ser revalidados pelo gateway financeiro. Sem os parâmetros da tentativa, a causa específica do bloqueio permanece indisponível.',
        );
        resolver.checks.push('financial_title_state');
      }
    } else {
      result.status = 'clarification';
      resolver.outcome = 'needs_context';
      result.limitations.push(
        'Abra o processo ou título afetado e repita a pergunta. Preciso do registro selecionado para explicar um bloqueio específico.',
      );
    }
    return result;
  }
  say(
    'Descreva a tarefa, abra o registro afetado e informe o passo que está tentando realizar. Não inclua narrativa clínica.',
  );
  resolver.outcome = 'needs_context';
  result.status = 'clarification';
  return result;
}
