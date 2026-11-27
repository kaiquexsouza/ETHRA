import { clinicalAccessQuestion, routeAllowed } from './supportPolicy.ts';

// Session metadata only. This diagnostic does not read patients or assert a patient relationship.
export function explainClinicalAccess(result, context, question, say, escalate, scope, resolver) {
  const access = context.clinicalAccess;
  const source = result.sources.find((row) => scope.includes(row.key));
  if (source) {
    source.label = 'Sessão e concessões revalidadas para esta unidade';
    source.fields = [
      'organizationId',
      'unitId',
      'effectivePermissions',
      'preview',
      'clinicalGrantPolicy',
      'asOf',
    ];
  }
  const operation = clinicalAccessQuestion(question).operation;
  resolver.checks.push('authenticated_unit', 'effective_persona', 'clinical_grant_policy');
  if (context.preview) {
    say(
      'A sessão está em simulação de perfil. A simulação não personifica um profissional nem permite abrir dados de pacientes.',
      scope,
      'fact',
    );
    say(
      'Encerre “Visualizar como…” e use seu próprio perfil autorizado. A sessão real continuará exigindo concessão clínica vigente para esta unidade.',
    );
    return;
  }
  if (!routeAllowed(context, '/prontuario')) {
    say('A permissão da tela de prontuário não está efetiva nesta sessão.', scope, 'fact');
    say(
      'Peça ao administrador de acessos que avalie a necessidade funcional. Cargo e acesso administrativo não substituem autorização clínica.',
    );
    escalate('administrative_permission');
    return;
  }
  if (
    !access ||
    access.organizationId !== context.organizationId ||
    access.unitId !== context.unitId
  ) {
    result.status = 'insufficient';
    resolver.outcome = 'needs_context';
    result.limitations.push(
      'O diagnóstico de concessões clínicas desta unidade não está disponível. Atualize o contexto; não é possível afirmar que falta uma concessão.',
    );
    resolver.safeActions.push('refresh_workspace');
    return;
  }
  const adminHelp = () => {
    say(
      'A necessidade de acesso deve ser avaliada pelo administrador responsável, com unidade, função, escopo e vigência adequados. O Cortex não concede acesso nem aciona acesso excepcional.',
    );
    if (routeAllowed(context, '/admin/acessos-clinicos'))
      result.actions.push({
        kind: 'open_route',
        route: '/admin/acessos-clinicos',
        label: 'Revisar concessões clínicas',
      });
    escalate('administrative_permission');
  };
  if (!access.complete) {
    say(
      'A consulta de concessões excedeu o limite seguro de 100 registros. A revisão administrativa é necessária antes de concluir o diagnóstico.',
      scope,
      'fact',
    );
    result.status = 'partial';
    adminHelp();
    return;
  }
  if (access.registrationOnly && operation !== 'registration') {
    say(
      'Há concessão vigente de cadastro nesta unidade. Ela não autoriza o conteúdo longitudinal do prontuário nem a autoria de evolução ou prescrição.',
      scope,
      'fact',
    );
    adminHelp();
    return;
  }
  const permitted =
    operation === 'registration'
      ? access.registrationAllowed
      : operation === 'author'
        ? access.authorRole
        : access.readAllowed;
  if (!permitted) {
    say(
      operation === 'author'
        ? 'Não há concessão vigente compatível com autoria clínica nesta sessão e unidade. Acesso de auditoria ou de cadastro não autoriza salvar ou assinar evolução.'
        : operation === 'registration'
          ? 'Não há concessão vigente de cadastro ou de autoria na unidade que habilite esta operação cadastral.'
          : 'Nenhuma concessão vigente compatível com leitura clínica está efetiva nesta sessão e unidade, inclusive se o usuário for administrador.',
      scope,
      'fact',
    );
    adminHelp();
    return;
  }
  say(
    'A permissão de tela e uma concessão vigente compatível com esta categoria de acesso foram confirmadas para a unidade ' +
      context.unitCode +
      '.',
    scope,
    'fact',
  );
  if (access.teamLimited)
    say(
      'O escopo está limitado à equipe assistencial. A abertura do prontuário exige vínculo autorizado com o paciente; essa relação é conferida pelo gateway clínico.',
    );
  if (operation === 'author')
    say(
      'Salvar e assinar também dependem da autoria, categoria profissional, vínculo assistencial e estado do registro. O Cortex não assina nem substitui a decisão do profissional.',
    );
  say(
    'Confira a unidade no topo e a mensagem exata da operação. Informe somente o texto técnico do erro, sem nome, CPF ou narrativa do paciente.',
  );
  result.limitations.push(
    'O vínculo com o paciente e o estado do registro não foram verificados neste diagnóstico. Não é possível afirmar que a operação está liberada ou que o problema foi resolvido.',
  );
  result.actions.push({
    kind: 'open_route',
    route: '/prontuario',
    label: 'Conferir acesso no prontuário',
  });
}
