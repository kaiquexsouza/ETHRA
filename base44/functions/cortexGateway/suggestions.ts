import { TOOLS, allowedTool } from './catalog.ts';
export function followUpSuggestions(context, requests = [], status = 'answered') {
  if (status === 'restricted')
    return [{ label: 'Entender meu acesso', question: 'Por que não tenho acesso a esta tela?' }];
  const backlog = requests.find((row) => row.tool === 'process.backlog');
  const candidates = backlog
    ? [
        [
          'process.backlog',
          'Ver tudo em aberto',
          `Quais ${backlog.args.processType === 'purchase' ? 'compras' : backlog.args.processType === 'contracting' ? 'contratações' : 'processos'} estão em aberto?`,
        ],
        [
          'process.backlog',
          'Sem movimento há 15 dias',
          `Quais ${backlog.args.processType === 'purchase' ? 'compras' : backlog.args.processType === 'contracting' ? 'contratações' : 'processos'} estão parados há 15 dias?`,
        ],
        [
          'purchasing.awaiting_receipt',
          'Recebimento e financeiro',
          'Quais compras aguardam recebimento e qual impacto financeiro?',
        ],
      ]
    : requests.some((row) => row.tool === 'care.presence')
      ? [
          ['care.agenda', 'Agenda de hoje', 'Como está a agenda de hoje?'],
          ['care.beds', 'Disponibilidade dos leitos', 'Como estão os leitos?'],
          [
            'clinical.my_work',
            'Minha fila assistencial',
            'Quais pacientes estão na minha fila hoje?',
          ],
        ]
      : [
          ['process.backlog', 'Compras paradas', 'Temos compras paradas?'],
          ['care.presence', 'Presença na unidade', 'Temos pacientes no hospital neste momento?'],
          [
            'contracts.expirations',
            'Contratos a vencer',
            'Quais contratos vencem nos próximos 60 dias?',
          ],
          ['system.support', 'Solicitar compra', 'Onde eu faço uma solicitação de compra?'],
        ];
  return candidates
    .filter(([id]) =>
      allowedTool(
        context,
        TOOLS.find((row) => row.id === id),
      ),
    )
    .slice(0, 3)
    .map(([, label, question]) => ({ label, question }));
}
