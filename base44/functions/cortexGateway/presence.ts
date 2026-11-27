import { answer, fact, table, datasetEvidence } from './answer.ts';
import { routeAllowed } from './supportPolicy.ts';
export function presenceTool(adapter) {
  const snapshots = adapter.presence();
  const result = answer('Presença registrada na unidade', 'clinical');
  const valid = snapshots.filter((row) => row.complete),
    unavailable = snapshots.filter((row) => !row.complete);
  const metrics = valid.flatMap((row) => row.metrics);
  const positive = metrics.some((row) => row.count > 0),
    uncertain = metrics.reduce((sum, row) => sum + row.uncertain, 0);
  if (!valid.length) {
    result.status = unavailable.every((row) => row.restricted) ? 'restricted' : 'insufficient';
    result.limitations.push(
      'A presença registrada não pôde ser verificada. ' +
        unavailable.map((row) => row.error).join(' '),
    );
    return result;
  }
  const refs = datasetEvidence(
    result,
    adapter,
    'Contagem agregada auditada nos gateways de Atendimento/Leitos',
  );
  fact(
    result,
    positive
      ? 'Sim, há registros assistenciais ativos na unidade selecionada. As contagens abaixo mostram o que está aberto no ETHRA agora.'
      : 'Não encontrei registros com data válida atualmente abertos nas áreas consultadas. Isso não confirma que o hospital esteja fisicamente sem pacientes.',
    refs,
  );
  table(
    result,
    'Indicadores atuais (não somar)',
    [
      { key: 'label', label: 'Indicador' },
      { key: 'count', label: 'Registros ativos' },
      { key: 'uncertain', label: 'Sem data válida' },
    ],
    metrics.map((row) => ({ ...row, evidenceKeys: refs })),
  );
  if (uncertain)
    fact(
      result,
      `${uncertain} registro(s) ativo(s) sem data válida de início/chegada. Sua presença atual não pode ser determinada.`,
      refs,
    );
  if (uncertain || unavailable.length) result.status = 'partial';
  for (const row of unavailable) result.limitations.push(row.error);
  result.limitations.push(
    'Episódios, comparecimentos e ocupações podem representar a mesma pessoa. Não são somados e não equivalem a uma contagem de pacientes únicos. Agenda futura, altas, cancelamentos e encerramentos não confirmam presença atual.',
    'Registros antigos ainda abertos podem precisar de atualização pela equipe. Esta consulta não lê nomes, CPF/CNS, prontuário, diagnóstico ou narrativa clínica.',
  );
  for (const [route, label] of [
    ['/atendimentos', 'Abrir atendimentos'],
    ['/leitos', 'Abrir leitos'],
  ])
    if (routeAllowed(adapter.context, route))
      result.actions.push({ kind: 'open_route', route, label });
  return result;
}
