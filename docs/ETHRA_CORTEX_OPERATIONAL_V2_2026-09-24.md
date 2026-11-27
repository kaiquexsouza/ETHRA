# ETHRA Cortex — Conversa operacional v2

App principal: `6a9ff99e32235f3b1cc25f96`. DEMO e Cortex Lab não foram acessados para alteração.
Baseline: checkpoint `6ab47da46d9334a95fcc2d49`, git `d3650e3bf891cb563358ea6e09569446d195b0d0`.

## Problema observado

A captura do usuário mostrou “Temos pacientes no hospital nesse momento?” e “temos compras paradas?” caindo em esclarecimento genérico, sem executar ferramenta. O classificador local tinha poucos padrões e tratava pergunta assistencial desconhecida como terminal local. A indisponibilidade do provider externo não podia ser resolvida com autorização ampliada.

## Implementação

- Linguagem operacional versionada em operationalIntent.ts: variações de compras paradas/travadas/sem movimento/abertas, etapas de cotação/documentação/entrega/atesto/pagamento, processos e contratações, presença e internação. Os bloqueios de escrita, credenciais e decisão clínica antecedem a interpretação.
- process.backlog: processos obtidos pelo processInboxGateway; recorte de tipo, etapa e tempo sem movimento. Abertura é fallback explícito quando não existe movimento. Datas inválidas/futuras permanecem desconhecidas. Estados concluídos, cancelados, rejeitados, pagos/encerrados são excluídos.
- Nomes de setores vêm do catálogo organizacional Department, somente IDs presentes nas linhas exibidas. Etapas vêm da configuração central gerada. Contagem completa até o limite do gateway; exibição de até 50 linhas e 12 links.
- Resposta distingue zero parado de zero aberto. Mostra distribuição de etapas e oferece consulta contextual para investigar impedimento. Tempo sem movimento não é atraso de SLA nem diagnóstico da causa.
- care.presence: novo comando de leitura cortex_census dentro do careOperationsGateway. Consultas com finalidade operational_presence, autenticação/unidade/regras de área existentes, permissões de Atendimento/Leitos. Scheduling isolado não autoriza presença. Simulação de administrador é recusada.
- Agregações: ClinicalVisit open/in_progress sem encerramento; CareAppointment arrived/in_service com chegada; BedOccupancy active sem saída. Inícios futuros não contam. Datas ausentes são contabilizadas separadamente. Pergunta de internação consulta apenas Leitos.
- Projeção não solicita patient_id, nomes, CPF/CNS, motivo, diagnóstico ou narrativa; não acessa Patient/ClinicalRecord. Retorna somente contagens, escopo, área e horário. Auditoria CareOperationEvent precisa ser persistida antes da resposta, sem IDs de pacientes.
- Indicadores podem representar a mesma pessoa. Não são somados nem apresentados como pacientes únicos. Registros abertos não provam presença física; históricos de censo e consolidação de pacientes únicos não estão implementados.
- Cada área possui paginação de 250 e limite de 2.000 ativos por entidade; exceder o limite recusa o total. Falha/negativa em uma área é explícita, sem virar zero e sem apagar uma ferramenta independente bem-sucedida.
- Continuação “e há mais de 15 dias?” preserva tipo/etapa e revalida scopeKey. Sugestões usam somente ferramentas permitidas. Botão manual Atualizar contexto recupera contexto expirado, limpando conversa e referências.
- As regiões do cérebro acompanham as entidades efetivamente consultadas, inclusive agregados sem identidades. Não são criados neurônios de pacientes fictícios nem base paralela.

## Provider

Consultas reconhecidas localmente não fazem chamada externa desnecessária. Dados são obtidos das ferramentas reais do ETHRA.
Nenhum provider novo foi ativado e nenhuma credencial foi criada. Na rodada anterior o provider nativo gpt_5_6_sol e seu fallback retornaram HTTP 403. Não há uso confirmado de Astra/API externa; a melhoria desta rodada é executável pelo motor determinístico independente dessa disponibilidade.

## Evidência de validação

- Testes novos: tests/cortex-operational.test.mjs; linguagem, priorização, parâmetros, datas, fronteiras de unidade/perfil, concessões, minimização, paginação, auditoria, continuação e orquestração de falhas parciais.
- Primeira bateria: 81/81 testes Cortex, incluindo os 20 novos desta rodada.
- Smoke autenticado no CEMAB: “Temos compras paradas?” retornou 1 compra aberta em cotação e nenhuma sem movimento por pelo menos 7 dias. Sem mutação de negócio.
- Smoke assistencial autenticado após correção: care.presence no CEMAB retornou HTTP 200 e três indicadores com zero: episódios abertos, comparecimentos em atendimento e ocupações de leito ativas. Todos com zero datas inválidas. A UI explicitou que isso não comprova ausência física de pacientes.
- Integração preview/live: a chamada aninhada chegou à versão antiga do careOperationsGateway (HTTP 400: ação não suportada); o teste direto da prévia respondeu 200. Corrigido com presencePort e núcleo de leitura autorizado gerado do mesmo gateway, sem ampliar permissões. check:architecture verifica os espelhos; somente declarações de leitura e auditoria são copiadas.
- Bateria final após a correção: **568/568 testes**, sendo **84 Cortex e 23 novos nesta evolução**. format, architecture, portability, postgres-model, typecheck, lint, 26 funções e build concluíram com código 0.
- Revisão visual também encontrou texto com contraste insuficiente no tema claro. A conversa passa a herdar cores do ETHRA, com texto maior e tabelas pequenas abertas. Painel imersivo mantém sua paleta própria.
- Avisos preexistentes: 44 schemas aposentados preservados e base Browserslist antiga. Sem migração destrutiva ou remoção de dados.
- Limitações: domínio natural ainda não é interpretação universal; IA externa/Astra não foi habilitada; histórico de censo, deduplicação entre áreas, SLA e diagnóstico universal de workflow seguem como evolução futura.
