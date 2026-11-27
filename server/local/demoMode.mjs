// Demonstration persona switching for the LOCAL runtime only.
//
// It issues a real session for a fictitious [DEMO] account, so every screen and
// gateway applies that account's true permissions (no "view as" simulation).
// It is OFF unless ETHRA_DEMO_MODE=1 AND every organization in the database is
// marked [DEMO]. An institutional installation therefore never exposes it, even
// if the flag is set by mistake.

export const DEMO_EMAIL_PATTERN = /^[a-z0-9.-]+@demo\.ethra\.local$/;

// Ordered as they appear in the commercial walkthrough (one purchase end to end).
export const DEMO_PERSONAS = Object.freeze([
  {
    email: 'solicitante@demo.ethra.local',
    label: 'Solicitante (Farmácia)',
    group: 'Compra ponta a ponta',
    description: 'Abre a solicitação, anexa o PDF, corrige devoluções e atesta o recebimento.',
  },
  {
    email: 'chefia.farmacia@demo.ethra.local',
    label: 'Chefia da Farmácia',
    group: 'Compra ponta a ponta',
    description: 'Libera, devolve ou reprova as solicitações da própria equipe.',
  },
  {
    email: 'chefia.compras@demo.ethra.local',
    label: 'Chefia de Compras',
    group: 'Compra ponta a ponta',
    description: 'Alçada de aprovação de Compras: aprova, devolve ou reprova a análise.',
  },
  {
    email: 'compras@demo.ethra.local',
    label: 'Compras (comprador)',
    group: 'Compra ponta a ponta',
    description: 'Análise, cotações, mapa comparativo, vencedor e formalização do pedido.',
  },
  {
    email: 'financeiro@demo.ethra.local',
    label: 'Financeiro',
    group: 'Compra ponta a ponta',
    description: 'Autoriza o compromisso antes da entrega e paga a obrigação após o ateste.',
  },
  {
    email: 'almoxarifado@demo.ethra.local',
    label: 'Almoxarifado',
    group: 'Compra ponta a ponta',
    description: 'Recebe a entrega, registra NF, confere divergências e movimenta estoque.',
  },
  {
    email: 'apresentador@demo.ethra.local',
    label: 'Apresentador (administração)',
    group: 'Visão geral',
    description: 'Visão ampla para navegar pelos módulos. Ações excepcionais exigem justificativa.',
  },
  {
    email: 'chefia.superintendencia@demo.ethra.local',
    label: 'Superintendência',
    group: 'Demandas e tarefas',
    description:
      'Abre a demanda (ex.: chamamento público), distribui tarefas aos setores e aprova as entregas.',
  },
  {
    email: 'chefia.prestacao-de-contas@demo.ethra.local',
    label: 'Coordenação de Prestação de Contas',
    group: 'Demandas e tarefas',
    description:
      'Recebe a tarefa, desdobra para a equipe, aprova as subtarefas e entrega à Superintendência.',
  },
  {
    email: 'chefia.financeiro@demo.ethra.local',
    label: 'Coordenação Financeira',
    group: 'Demandas e tarefas',
    description: 'Recebe a tarefa da proposta econômica e envia a entrega para revisão.',
  },
  {
    email: 'contratos@demo.ethra.local',
    label: 'Contratos',
    group: 'Outros setores',
    description: 'Cadastro contratual, competências e acompanhamento.',
  },
  {
    email: 'medica@demo.ethra.local',
    label: 'Médica',
    group: 'Assistência',
    description:
      'Prontuário: rascunho, assinatura, verificação de integridade e certificado simulado (não ICP-Brasil).',
  },
  {
    email: 'enfermeiro@demo.ethra.local',
    label: 'Enfermagem',
    group: 'Assistência',
    description:
      'Processo de Enfermagem: avaliação, diagnóstico, prescrição e evolução (Enfermeiro).',
  },
  {
    email: 'recepcao@demo.ethra.local',
    label: 'Recepção',
    group: 'Assistência',
    description: 'Agendamento, check-in e painel de senhas.',
  },
  {
    email: 'regulacao@demo.ethra.local',
    label: 'Regulação',
    group: 'Assistência',
    description: 'Solicitações, análise e programação assistencial.',
  },
  {
    email: 'faturamento@demo.ethra.local',
    label: 'Faturamento',
    group: 'Outros setores',
    description: 'Conferência de produção e pendências (preparação interna, sem envio oficial).',
  },
  {
    email: 'governanca@demo.ethra.local',
    label: 'Prestação de contas',
    group: 'Outros setores',
    description: 'Parcerias, metas e transparência.',
  },
  {
    email: 'privacidade@demo.ethra.local',
    label: 'Privacidade (LGPD)',
    group: 'Outros setores',
    description: 'Casos de titulares, ROPA, guarda do prontuário e auditoria de acessos.',
  },
  {
    email: 'manutencao@demo.ethra.local',
    label: 'Manutenção',
    group: 'Outros setores',
    description: 'Patrimônio e ordens de serviço.',
  },
]);

export async function demoModeStatus({ env, internal }) {
  if (String(env.ETHRA_DEMO_MODE || '') !== '1')
    return { enabled: false, reason: 'Modo demonstração desligado.' };
  const organizations = await internal.Organization.list('created_date', 200);
  if (!organizations.length) return { enabled: false, reason: 'Nenhuma organização carregada.' };
  const nonDemo = organizations.filter((row) => !String(row.name || '').startsWith('[DEMO]'));
  if (nonDemo.length)
    return {
      enabled: false,
      reason: 'A base contém organização não demonstrativa; troca de persona bloqueada.',
    };
  return { enabled: true, reason: '' };
}

export async function listDemoPersonas(internal) {
  const result = [];
  for (const persona of DEMO_PERSONAS) {
    const user = (await internal.User.filter({ email: persona.email }, 'id', 2))[0];
    if (!user || user.status === 'inactive') continue;
    result.push({ ...persona, name: user.full_name || persona.label });
  }
  return result;
}

export async function resolveDemoPersona(internal, email) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  if (!DEMO_EMAIL_PATTERN.test(normalized) || !DEMO_PERSONAS.some((p) => p.email === normalized))
    return null;
  const user = (await internal.User.filter({ email: normalized }, 'id', 2))[0];
  if (!user || user.status === 'inactive') return null;
  const organization = user.organization_id
    ? await internal.Organization.get(user.organization_id).catch(() => null)
    : null;
  if (user.role !== 'admin' && !String(organization?.name || '').startsWith('[DEMO]')) return null;
  return user;
}
