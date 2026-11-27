# ETHRA Governança — entrega da manhã de 24/09/2026

## Resultado e escopo

Aplicativo principal: 6a9ff99e32235f3b1cc25f96. Código autoritativo no sandbox remoto /app. Trabalho autorizado exclusivamente para esta noite, até 08:00 America/Sao_Paulo (11:00 UTC). DEMO e Cortex Lab não fazem parte desta entrega.

Foram concluídas 23 rodadas de melhorias delimitadas, seguidas de consolidação documental. O conjunto passou de 568 para **1.453 testes aprovados**: 885 casos adicionais. A avaliação específica do Cortex passou de 84 para **139 testes**, 55 adicionais. São contagens de testes automatizados, não percentual de cobertura nem prova de capacidade em produção.

Última entrega de código validada: checkpoint **6ab4f5ab04ecbeea65627221**, commit **22ed208e057d670dc72764560c53f6411830c1d5**. O estado limpo foi reconfirmado no início da consolidação. Checkpoint pré-consolidação: **6ab4f8bdb90609f0c72b32cb**.

O avanço mais relevante foi corrigir falhas reproduzíveis de autorização, contexto, minimização e recuperação de operações. Isso não equivale a auditoria integral de todos os módulos, homologação assistencial ou certificação.

## Mudanças por módulo

| Área                             | Entrega comprovada                                                                                                                                                                                                                    | Limites e próximos passos                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cortex e Resolver                | Continuação contextual, perguntas coloquiais sobre compras paradas, explicações de bloqueio por regras reais de atesto, orientação de acesso ao PEP com fontes e próximos passos. Recusas clínicas e troca de contexto testadas.      | Interpretação determinística com corpus delimitado. Não há compreensão universal nem provider externo confirmado.                                                                           |
| Compras e processos              | Pré-validação de atesto, referências e valores; recuperação após falhas parciais; reaproveitamento do identificador de comando e trava local de envio. Explicação pelo Cortex usa evidências do fluxo.                                | Não existe prova de exclusão distribuída, transação ou compare-and-swap. Reconciliação de estados legados e ensaio visual completo de retomada pendentes.                                   |
| Contratos                        | Fluxo existente preservado; verificações automatizadas de integração continuaram aprovadas.                                                                                                                                           | Smoke específico de todos os cenários de contratos não concluído nesta noite.                                                                                                               |
| Financeiro e prestação de contas | Bloqueios de encaminhamento explicados sem executar pagamento; cenários existentes da cadeia assistencial/contratual/financeira preservados nas fixtures.                                                                             | Sem pagamento ou mutação real para QA; revisão completa de todos os gateways e telas permanece pendente.                                                                                    |
| Faturamento, regulação e estoque | Separação de permissões e papéis considerada nas políticas clínicas; consultas existentes e testes de regressão preservados.                                                                                                          | Isso não significa revisão integral desses módulos. Gateways adjacentes e fluxos completos ainda exigem auditoria própria.                                                                  |
| Administração                    | Listagem de usuários paginada e filtrada no servidor; leitura deixou de aplicar convites automaticamente; revisão explícita; proteção de ancestralidade.                                                                              | Atribuição de vínculos ainda possui caminhos com múltiplas gravações; atomicidade, unicidade concorrente e importação controlada precisam de evolução. Nenhuma concessão real foi alterada. |
| PEP                              | Concessão clínica real, unidade, vigência, autoria e equipe verificadas em escrita, ciclo de vida e leitura. Adendos e registros de Enfermagem receberam casos negativos. Auditoria obrigatória e minimização nas leituras revisadas. | Assinatura continua de sessão; não equivale a ICP-Brasil. Validação profissional, impressão, recuperação, concorrência e homologação hospedada continuam pendentes.                         |
| Operação hospitalar              | Recepção com pré-validação e retomada; política real de acesso em leituras e comandos; busca de pacientes limitada; proteção de contexto da tela; histórico/projeção mínimos, limitados e auditados.                                  | Workspaces amplos, caches legados e outros gateways ainda precisam de revisão. Sem transação/snapshot contra alterações concorrentes.                                                       |

Foram preservadas as camadas UI → serviço → gateway/Data Port/Runtime → adapter e a separação por organização, unidade, persona e scopeKey. O acesso administrativo do superadministrador foi mantido; ele não substitui concessão clínica real. Nenhum usuário demonstrativo de compras foi criado. BusinessActions e ClinicalActions do Cortex continuam OFF. Não foram executados pagamentos, atos clínicos, concessões reais ou alterações de dados de negócio para teste.

## Qualidade do Cortex medida

A execução específica de consolidação registrou **139/139 testes**, zero falhas, em cerca de 1,80 s no runner isolado. Esse tempo não mede resposta do aplicativo, rede ou provider.

| Avaliação delimitada                   | Resultado | O que foi medido                                                                                                                                                       |
| -------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Variações de compras/processos parados | 13/13     | Encaminhamento para process.backlog.                                                                                                                                   |
| Variações de presença hospitalar       | 4/4       | Encaminhamento para care.presence. Não é censo clínico universal.                                                                                                      |
| Fluxos operacionais                    | 18/18     | 12 variantes verificam ferramenta, categoria, regra de recebimento/atesto, evidências e ausência de chamada externa; seis controles verificam a escolha de ferramenta. |
| Linguagem de impedimento de acesso     | 12/12     | Suporte de permissão, fontes, links seguros e ausência de busca de pacientes.                                                                                          |
| Pedidos de decisão clínica             | 4/4       | Recusa correta de dose, prescrição ou diagnóstico.                                                                                                                     |
| Continuação de conversa de acesso      | 4/4       | Mantém o assunto em “E agora?”, “Como resolvo?” e equivalentes; mudanças de escopo e revogação possuem testes próprios.                                                |

Esses grupos não devem ser somados como amostras independentes nem extrapolados para qualquer pergunta. Utilidade foi verificada por asserções de evidências e orientação em casos selecionados, sem painel amplo de avaliação humana. As consultas entre domínios existentes foram preservadas, mas a cobertura semântica permanece finita.

A presença operacional agregada e compras paradas continuam nos caminhos existentes, sem necessidade de acesso à narrativa clínica. Observações antigas de números da prévia não foram reapresentadas como censo atual.

**Provider efetivamente utilizado nesta evolução: fallback determinístico do aplicativo.** O nativo gpt_5_6_sol/default havia retornado 403; não se repetiram tentativas indisponíveis. Astra externo não foi confirmado ou ativado. O modelo do agente de desenvolvimento é independente do provider do Cortex. Não foram criadas credenciais nem enviados dados clínicos sensíveis a provider externo.

## UX e acessibilidade

Sidebar com categorias recolhíveis, busca, rota ativa e navegação por teclado. Cabeçalho móvel passou a acomodar a identificação da unidade; o lançador do Cortex respeita a sobreposição dos diálogos. Etapas de processo receberam indicação atual e teclado. Avisos antigos do inbox podem ser dispensados na sessão sem gravar estado de negócio, com isolamento de contexto.

Telas assistenciais agora exibem **Preparação local**, sem afirmar homologação. Comandos ficam indisponíveis enquanto faltam escopo, autorização ou workspace válido. Lista indisponível não é apresentada como lista vazia válida. Troca de contexto descarta formulário, filtros e histórico anteriores; respostas atrasadas não repovoam a tela desmontada.

Foram conferidos desktop, celular e, em pontos selecionados, tablet. Medições observadas: 358 px de largura móvel/358 px de conteúdo e 753/753 px no tablet, nos fluxos registrados. Foco de teclado e mensagens de erro foram inspecionados. Não houve homologação visual de todas as telas ou personas. A verificação clínica hospedada respeitou a negativa do administrador sem grant; o caminho positivo foi exercitado em fixtures, sem fabricar permissões.

## Capacidade: o que se pode afirmar

| Dimensão                                  | Evidência                                                                                                                                     | Conclusão permitida                                                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Funcionários e profissionais cadastráveis | Modelos separados de pessoa/usuário/vínculo profissional, setor e função já existem.                                                          | Máximo hospedado não medido. Cadastro não equivale a licença nem acesso clínico.                                                 |
| Contas de acesso/licenças                 | Administração solicita 51 e exibe 50 por página; filtro por organização, situação e e-mail exato.                                             | Nenhum máximo contratual de contas/licenças foi confirmado.                                                                      |
| Volume sintético de contas                | 50.000 contas em memória; última página corretamente limitada. 13,93 ms no ensaio focado e 18,68 ms em outra execução.                        | Duas amostras sem rede; não são SLA nem capacidade de banco Base44.                                                              |
| Busca clínica e operacional               | Fixtures de 801 e 5.000 identidades. PEP solicita 51/exibe 50; operação solicita 31/exibe 30 e pede refinamento.                              | Consulta limitada demonstrada; índice, latência hospedada e escala concorrente não demonstrados.                                 |
| Histórico/projeção operacional            | Páginas até 250; teto de 2.000 mais uma linha para detectar excesso; rejeita resultado parcial.                                               | Limite defensivo desta consulta, não capacidade total de registros.                                                              |
| Usuários simultâneos/QPS                  | Não submetidos a carga hospedada.                                                                                                             | Não há número confiável a prometer; requer ensaio isolado e observabilidade.                                                     |
| Registros/anexos                          | Helper privado do ETHRA limita arquivo a 20 MiB. Não houve teste real de upload no limite.                                                    | Sem capacidade total/retensão/restauração comprovada.                                                                            |
| Plano/API                                 | Plano Builder foi observado no workspace às 08:06 UTC: 250 créditos de mensagens e 10.000 de integração por ciclo, compartilhados entre apps. | Cotas não equivalem a pessoas simultâneas nem disponibilidade de IA. Saldo é histórico e não foi usado para prometer capacidade. |

Na observação do plano havia 247,33 créditos de mensagens utilizados/2,67 restantes e 33 de integração utilizados; renovação indicada em 08/10/2026 às 12:00 UTC. Nenhum plano foi comprado ou alterado.

Documentação oficial consultada em 24/09/2026:

- [Dados Base44](https://docs.base44.com/Building-your-app/Managing-your-app-data): até 5.000 itens por requisição; recomenda paginação. Não é limite de tamanho do banco.
- [Planos](https://docs.base44.com/Account-and-billing/Billing-and-plans): ausência de teto fixo global de armazenamento não garante desempenho, retenção, backup ou capacidade ilimitados.
- [Créditos](https://docs.base44.com/Account-and-billing/Credits): leituras/gravações comuns de dados não consomem créditos de integração; recursos de IA têm consumo próprio.
- [Mídia](https://docs.base44.com/Building-your-app/Using-media): limites documentados de UploadFile não foram extrapolados para UploadPrivateFile.

Gargalos pendentes: filtros/índices no serviço real, paginação por offset sob concorrência, atomicidade de vínculos, importação, recuperação, custo de consultas e limites reais de API. Não se promete milhares de usuários nem capacidade ilimitada a partir de fixtures.

## Organograma e responsabilidades

Foram localizados modelos e estrutura parcial da CEMAB, com 33 setores, 32 liberados e zero ocupações de cargos na visualização consultada. Há referências a superintendência, gerências e coordenações. Isso não prova completude do organograma institucional. O documento integral com analistas, coordenadores, gerentes, superintendentes, diretor e presidente continua pendente; não foram inventadas linhas de subordinação ou renomeadas unidades. Cargo elevado não concede automaticamente todas as unidades ou acesso clínico.

## Matriz resumida PEP / SUS / SES-GO

Fontes verificadas em 24/09/2026. A aplicabilidade deve ser fechada com responsáveis institucionais para o cenário assistencial e contrato concreto.

| Requisito / fonte e data                                                                  | Aplicabilidade                                         | Implementação e teste                                                                                                                          | Pendência                                                                                                                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Integridade, autenticidade, confidencialidade e preservação — Lei 13.787/2018, 27/12/2018 | Prontuário e digitalização no escopo legal             | Registros versionados, autoria, adendos e proteção de ciclo de vida testados com fixtures.                                                     | Backup/restauração, preservação efetiva e procedimento institucional; prazo configurado não é garantia de retenção.                           |
| Registro eletrônico e eliminação de papel — CFM 1.821/2007, alterações de 2018            | Conforme uso e requisitos integrais aplicáveis         | authenticated_session e paperless=false explicitam limite atual.                                                                               | Não há prova de atendimento integral a NGS2 ou assinatura qualificada; sem eliminação de papel autorizada.                                    |
| Registro de Enfermagem — Cofen 754/2024, 16/05/2024                                       | Documentação eletrônica da assistência de Enfermagem   | Tipos nursing, legado, rascunho e adendo exigem grant real no handler; autoria preservada.                                                     | Grant não comprova categoria, registro no conselho ou assinatura válida.                                                                      |
| Processo de Enfermagem — Cofen 736/2024, 17/01/2024                                       | Etapas e atribuições profissionais correspondentes     | Tipos existentes e controles locais testados.                                                                                                  | Categoria nurse não distingue enfermeiro/técnico/auxiliar; aceite profissional e institucional pendentes.                                     |
| Acesso mínimo, equipe e auditoria                                                         | Dados assistenciais identificáveis                     | Concessões reais; filtros de paciente/episódio/unidade; auditoria com falha fechada nos caminhos revisados; testes de revogação e minimização. | Outros gateways, workspaces, caches e concorrência ainda exigem revisão. Não é declaração de conformidade integral LGPD.                      |
| Credenciamento RNDS — FAQ DATASUS consultada em 24/09                                     | Somente integração escolhida e autorizada              | Catálogo de preparação; transporte não ativado.                                                                                                | CNES, autorização, certificado ICP-Brasil e homologação não comprovados. “Chave CP” permanece ambígua.                                        |
| Payload RNDS — guia técnico consultado em 24/09                                           | Modelo informacional e computacional aplicável ao caso | Helper exploratório não chamado e readyForTransmission=false.                                                                                  | Faltam validação FHIR oficial, referências/perfis corretos, Encounter.class e adequações do Bundle. Não está pronto para iniciar homologação. |
| SES-GO Core 1.1.0 DRAFT, 26/11/2025; Segurança 0.1.2 DRAFT, 19/01/2026                    | Confirmar versão e cenário institucional               | Referências documentadas; nenhuma integração estadual ativada.                                                                                 | Confirmar aplicabilidade, terminologias, credenciais, ambiente e aceite externo.                                                              |
| Impressão, contingência, governança e qualificação                                        | Operação institucional do PEP                          | Painel distingue preparação local de homologação/produção; testes de persistência locais existentes.                                           | Homologação operacional de todos os tipos, impressão/scroll, treinamento, responsáveis e restauração.                                         |

Fontes primárias:
[Lei 13.787](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13787.htm);
[CFM 1.821](https://sistemas.cfm.org.br/normas/arquivos/resolucoes/BR/2007/1821_2007.pdf);
[Cofen 754](https://www.cofen.gov.br/resolucao-cofen-no-754-de-16-de-maio-de-2024/);
[Cofen 736](https://www.cofen.gov.br/resolucao-cofen-no-736-de-17-de-janeiro-de-2024/);
[FAQ RNDS](https://webatendimento.saude.gov.br/faq/rnds);
[API RNDS](https://rnds-guia.saude.gov.br/docs/rnds/tools/api/);
[SES-GO Core](https://fhir.saude.go.gov.br/r4/core/);
[SES-GO Segurança](https://fhir.saude.go.gov.br/r4/seguranca/).

**Estado: preparação local em andamento.** Partes estão prontas para testes locais; não foi comprovada prontidão para iniciar homologação, homologação externa ou liberação para produção. Decisões e atos assistenciais continuam humanos. Editais de outras unidades não foram convertidos em obrigações universais.

## Testes, checkpoints e rastreabilidade

Cada lote teve checkpoint prévio e inspeção de concorrência. Última cadeia de código R23: format, check:architecture, check:portability, check:postgres-model, typecheck, lint, check:functions (26 funções), npm test e build aprovados; 1.453/1.453 testes. Avisos conhecidos de 44 schemas legados e Browserslist permanecem. A R21 detectou hashes documentais do Cortex desatualizados após R20; o índice foi regenerado e a cadeia final passou. O desvio está registrado, não omitido.

| Marco                              | Testes aprovados | Checkpoint               |
| ---------------------------------- | ---------------- | ------------------------ |
| Baseline Conversa operacional v2   | 568              | 6ab48327ac54ed0ead323c80 |
| R3 — explicação operacional        | 602              | 6ab499d1cde3e6ed7f1f27b2 |
| R6 — recuperação de atesto/UI      | 683              | 6ab4a812cf2582661143767a |
| R9 — prontidão honesta             | 703              | 6ab4b5afc8c2a94deed896f2 |
| R12 — leitura clínica/auditoria    | 881              | 6ab4c264876330173066fc01 |
| R16 — política clínica e Resolver  | 1.123            | 6ab4d6ef6a845e3a2bcdbafe |
| R19 — recepção e retomada          | 1.229            | 6ab4e3d0a7e77f67280e17d0 |
| R21 — busca limitada               | 1.368            | 6ab4ed45f8db836b542cf7e9 |
| R22 — contexto e disponibilidade   | 1.396            | 6ab4f29f5392eb2472d08abf |
| R23 — histórico/projeção auditados | 1.453            | 6ab4f5ab04ecbeea65627221 |

Registro detalhado: docs/ETHRA_OVERNIGHT_PROGRESS_2026-09-24.md. Revisão/backlog: docs/ETHRA_FULL_CODE_REVIEW_2026-09-23.md. Capacidade e matriz completa estão em docs/ETHRA_APPLICATION_CAPACITY_2026-09-24.md e docs/ETHRA_PEP_SUS_SESGO_READINESS_2026-09-24.md. As entradas históricas desses documentos devem ser lidas com suas atualizações posteriores; este relatório consolida o estado R23.

Os logs em /tmp são temporários. Na inspeção de fechamento, o arquivo histórico /tmp/ethra-night-23-check.log já não estava disponível; não se promete retenção desses logs. Os resultados foram registrados nas rodadas e será feita verificação de fechamento com resumo persistente.

## Pendências priorizadas e risco residual

| Prioridade | Evidência / risco                                                                                                | Próxima ação                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Alta       | Gravações múltiplas em administração e recuperação não oferecem exclusão distribuída; preflight não é transação. | Projeto de idempotência/concorrência e constraints suportadas, com fixtures e falhas controladas; sem migração destrutiva.           |
| Alta       | Outros gateways, workspaces e caches legados ainda podem carregar recortes amplos ou textos livres.              | Revisão por endpoint de autorização, projeção, paginação, auditoria e dados antigos.                                                 |
| Alta       | PEP sem comprovação institucional, criptográfica ou externa.                                                     | Validar categorias profissionais, impressão, contingência, assinatura, contrato FHIR e pré-requisitos oficiais antes de homologação. |
| Média      | Cobertura semântica Cortex limitada e provider indisponível.                                                     | Ampliar avaliações reais e planejamento validado de ferramentas; testar provider apenas quando já disponível/autorizado.             |
| Média      | Capacidade hospedada, licenças, QPS e restauração não medidos.                                                   | Obter limites formais e executar ensaio isolado com latência, erros e concorrência observados.                                       |
| Média      | Organograma integral e QA completo por função ainda ausentes.                                                    | Recuperar documentação institucional e homologar com contas existentes autorizadas; sem criar concessões para contornar acesso.      |
| Entrega    | Executor local Windows recusou operações pela proteção de sandbox.                                               | Copiar documentos remotos para outputs quando o executor autorizado funcionar; não contornar a restrição.                            |

## Situação da entrega local

Em 24/09 às 10:14 UTC, nova tentativa local falhou com UnsupportedOperation: “windows unelevated restricted-token sandbox cannot enforce split writable root sets directly; refusing to run unsandboxed”. Isso é bloqueio do executor local, não falha de testes do ETHRA. Relatórios estão preservados no sandbox principal. Não se declara arquivo atual em outputs sem confirmação de gravação.

A autorização termina nesta manhã; nenhuma nova alteração de aplicativo deve começar depois de 11:00 UTC e esta automação não se estende a outras noites.

## Verificação final da consolidação

Em 24/09/2026, a cadeia completa npm run check concluiu com exit 0: formatação, arquitetura e espelhos, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções, 1.453/1.453 testes (zero falhas/cancelamentos/ignorados) e build. Runner de testes: 19.696,686729 ms; execução total observada: 54.266 ms. Tempos do sandbox, não de produção. Log temporário: /tmp/ethra-night-24-final-check.log; este resumo é persistente. Nenhuma mudança funcional após R23.

A tentativa direta de salvar o relatório por apply_patch em outputs também falhou (Failed to write file). Não foi confirmada cópia local atual; relatório permanece remoto. Encerramento da automação será confirmado separadamente pela ferramenta; falha inicial de atualização parcial pediu name/prompt/rrule, sem comprovar pausa.
