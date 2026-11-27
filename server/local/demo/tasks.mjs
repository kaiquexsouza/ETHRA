// Demands and tasks: the superintendence runs a public call (chamamento) across areas, and
// one coordination splits its part for its own team. Everything goes through workTasksGateway,
// so each step is signed and audited exactly as in real use.
// Deadlines count from the day of the load, since the gateway refuses past due dates.
const ahead = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export async function seedTasks(c) {
  const sup = c.people['Superintendência'];
  const heads = {
    juridico: c.people['Jurídico'],
    financeiro: c.people['Financeiro'],
    prestacao: c.people['Prestação de Contas'],
    rh: c.people['Recursos Humanos'],
    compras: c.people['Coordenação Administrativa, Compras e Contratos'],
  };
  const operator = c.operators.governanca;
  const call = (action, payload, user, key) =>
    c.once(`tasks:${key}`, () =>
      c.call('workTasksGateway', { action, payload, commandId: `demo-tasks-${key}` }, user),
    );

  const demand = (
    await call(
      'create_demand',
      {
        title: '[DEMO] Chamamento público — gestão do Hospital Regional',
        kind: 'public_call',
        priority: 'urgent',
        due_date: ahead(21),
        unit_id: c.units[0]?.id || '',
        description:
          'Montar a proposta técnica e econômica para o edital de gestão do Hospital Regional. Cada área entrega sua parte até o prazo; a Superintendência consolida e protocola.',
      },
      sup,
      'chamamento',
    )
  ).demand;
  const task = async (key, user, title, assignee, due, extra = {}) =>
    (
      await call(
        'create_task',
        {
          demand_id: demand.id,
          title,
          assignee_user_id: assignee.id,
          due_date: ahead(due),
          ...extra,
        },
        user,
        key,
      )
    ).task;
  const act = (key, user, id, action, extra = {}) =>
    call('task_action', { id, action, ...extra }, user, key);

  const juridico = await task(
    't-juridico',
    sup,
    'Habilitação jurídica e certidões negativas',
    heads.juridico,
    7,
    {
      priority: 'high',
      description:
        'Certidões federal, estadual, municipal, FGTS e trabalhista; estatuto e ata de eleição.',
    },
  );
  const financeiro = await task(
    't-financeiro',
    sup,
    'Planilha de custos e proposta econômica',
    heads.financeiro,
    14,
    {
      priority: 'urgent',
      description: 'Custeio mensal por centro de custo, conforme o modelo do anexo III do edital.',
    },
  );
  const plano = await task(
    't-plano',
    sup,
    'Plano de trabalho e metas de produção',
    heads.prestacao,
    16,
    {
      priority: 'high',
      description: 'Metas quantitativas e qualitativas com a série histórica de produção SUS.',
    },
  );
  const rh = await task('t-rh', sup, 'Dimensionamento de pessoal e quadro de RH', heads.rh, 14);
  await task('t-atestados', sup, 'Atestados de capacidade técnica', heads.compras, 10, {
    description: 'Reunir atestados de gestão de unidades anteriores, com contratos e aditivos.',
  });

  // Jurídico: delivered and approved.
  await act('a-juridico-start', heads.juridico, juridico.id, 'start');
  const certidoes = await c.document(
    'chamamento-certidoes',
    'Certidões negativas consolidadas para o chamamento público.',
    heads.juridico,
  );
  await act('a-juridico-submit', heads.juridico, juridico.id, 'submit', {
    note: 'Certidões válidas por 90 dias, estatuto e ata anexados em um único PDF.',
    file_uri: certidoes.file_uri,
    file_name: 'certidoes-habilitacao.pdf',
  });
  await act('a-juridico-approve', sup, juridico.id, 'approve');

  // Financeiro: waiting for the superintendent's review.
  await act('a-fin-start', heads.financeiro, financeiro.id, 'start');
  const custos = await c.document(
    'chamamento-custos',
    'Planilha de custos e proposta econômica (resumo).',
    heads.financeiro,
  );
  await act('a-fin-submit', heads.financeiro, financeiro.id, 'submit', {
    note: 'Custeio mensal estimado em R$ 4,2 mi; detalhamento por centro de custo no anexo.',
    file_uri: custos.file_uri,
    file_name: 'proposta-economica.pdf',
  });

  // Prestação de Contas: the coordinator splits the work for the team.
  await act('a-plano-start', heads.prestacao, plano.id, 'start');
  const serie = await task(
    't-serie',
    heads.prestacao,
    'Levantar série histórica de produção SUS (24 meses)',
    operator,
    8,
    { parent_task_id: plano.id },
  );
  const indicadores = await task(
    't-indicadores',
    heads.prestacao,
    'Redigir indicadores de qualidade e metas',
    operator,
    12,
    { parent_task_id: plano.id },
  );
  await act('a-serie-start', operator, serie.id, 'start');
  await act('a-serie-submit', operator, serie.id, 'submit', {
    note: 'Produção ambulatorial e hospitalar dos últimos 24 meses, por competência.',
  });
  await act('a-serie-approve', heads.prestacao, serie.id, 'approve');
  await act('a-ind-start', operator, indicadores.id, 'start');
  await call(
    'comment',
    { task_id: indicadores.id, note: 'Usar os indicadores do anexo II do edital como base.' },
    heads.prestacao,
    'c-ind',
  );

  // RH: blocked by the cost sheet.
  await act('a-rh-block', heads.rh, rh.id, 'block', {
    note: 'Aguardando a planilha de custos do Financeiro para fechar o quadro.',
  });

  // Smaller scale: a coordination's own routine demand for its team.
  const rotina = (
    await call(
      'create_demand',
      { title: '[DEMO] Relatório quadrimestral de metas', kind: 'routine', due_date: ahead(30) },
      heads.prestacao,
      'quadrimestral',
    )
  ).demand;
  await call(
    'create_task',
    {
      demand_id: rotina.id,
      title: 'Consolidar indicadores do quadrimestre',
      assignee_user_id: operator.id,
      due_date: ahead(20),
    },
    heads.prestacao,
    't-quadrimestral',
  );
}
