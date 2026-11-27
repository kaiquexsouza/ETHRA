# ETHRA — progresso da evolução noturna — 24/09/2026

## Escopo e horário

App exclusivo: ETHRA Governança `6a9ff99e32235f3b1cc25f96`. Rodadas nesta tarefa até 08:00 de 24/09/2026, America/Sao_Paulo. A partir de 07:20, priorizar fechamento, regressões e relatório. DEMO e Cortex Lab preservados; não criar usuário de demonstração. Preservar superadministrador e dados reais.

## Diretrizes da noite

Cortex com entendimento operacional mais amplo, contexto e evidências; fluxos de gestão hospitalar do terceiro setor; navegação simples por áreas recolhíveis; acabamento responsivo e acessível; capacidade de cadastros e acessos medida; preparação incremental do prontuário para requisitos aplicáveis SUS/SES-GO, com dependências de credenciais e homologação explícitas. Não confundir modelo do agente com provider do Cortex.

## Baseline

- Checkpoint anterior: `6ab48327ac54ed0ead323c80`, commit `2b7f297e588fce738334579ed69f30f7c1d31c19`, 568 testes.
- Checkpoint antes da rodada 1: `6ab48d1d804ddf45f709c1ed`, mesmo commit.
- Estado inicial: árvore limpa, sem alterações concorrentes observadas.

## Rodada 1 — navegação

Problema: somente Governança iniciava recolhida; as demais áreas expunham toda a lista para o superadministrador. O link pai do Faturamento podia ficar ativo junto do link específico. Rotas de processo/financeiro contratual não encontravam a entrada canônica de Contratos.

Implementado:

- Áreas começam recolhidas, exceto a área da página atual. Expansões manuais permanecem durante a navegação na sessão; mudar o contexto de unidade/persona reinicia a navegação local.
- Busca de telas por nome, área e palavras de atividade, sem acentos e com múltiplos termos. Usa somente o catálogo já filtrado pelas permissões efetivas, sem consultas adicionais ao banco.
- Contagem de telas por grupo, ação Recolher grupos e orientação curta. Opções autorizadas continuam disponíveis; telas sem permissão não aparecem pela busca.
- Uma única entrada ativa, priorizando o caminho mais específico; Contratos reconhece suas subrotas.
- Links com aria-current, controle de expansão, foco visível e Escape para limpar busca. Conteúdo recolhido não fica na sequência de Tab.
- Transições breves de abertura e menu móvel respeitam prefers-reduced-motion. A transição de página existente foi preservada.
- Avisos setoriais continuam expandindo a área correspondente quando chega uma notificação. Nenhuma regra de acesso ou dado institucional foi alterada.

Verificações já concluídas:

- 6/6 testes novos de navegação: recorte de perfil, busca, acentos/termos, destino restrito de requisição, subrotas e área inicial.
- Typecheck e lint: aprovados.
- Primeira validação completa: 574/574 testes, zero falhas; format, arquitetura, portabilidade, PostgreSQL, typecheck, lint, 26 bundles de funções e build aprovados.
- Smoke autenticado: busca por cotação abriu Compras e limpou a pesquisa; grupos de outras áreas ficaram recolhidos. Busca por Administração abriu a área correta. Menu móvel abriu com foco no botão Fechar, busca e rolagem interna; prévia devolvida ao desktop.
- O smoke móvel identificou o launcher do Cortex sobre o menu. Corrigida a camada do launcher para ficar abaixo dos diálogos. Ajustado o singular de tela no rótulo acessível. Validação final após esses dois ajustes: 574/574 testes, 0 falhas, cadeia completa e build aprovados. Novo smoke móvel confirmou o launcher abaixo do menu; Escape fechou o diálogo e devolveu foco ao botão Abrir menu. Prévia restaurada ao desktop.

## Diagnóstico inicial de capacidade — ainda não é um teste de carga

Evidências no código:

- `src/modules/administration/services/userAccessService.js`, `loadAdministrationUsersData`: listas de usuários e convites sem paginação explícita, junto de vários catálogos. Ainda não foi verificado o limite padrão efetivo do provider. Isso pode truncar resultados ou aumentar transferência/custo.
- `listAdminCatalog`: limite explícito de 100 registros sem continuação. Não representa capacidade máxima do banco; é uma limitação de consulta da tela.
- `getDepartmentAncestorIds`: caminhada de ancestrais sem conjunto de visitados; um ciclo cadastral pode bloquear o navegador. Tratar em rodada própria com validação de organização e testes de ciclo.
- `assignUserAccess`: várias escritas e recriação de vínculos por delete/bulkCreate; risco de estado parcial/conflito já registrado na auditoria completa. Não executar essa rotina nos dados reais para testar.
- Modelo distingue User, UserUnit, AccessProfile, Department, OrganizationalPosition, CurrentRoleHolder, HealthProfessional e ProfessionalEngagement. Não presumir que cadastro de profissional equivale a licença/login de usuário.
- `OrganizationalPosition.hierarchy_level` possui superintendency, management, coordination, supervision, unit_lead e support. A representação de diretor/presidente precisa ser conciliada com o organograma fonte; não inventar vínculos nem ampliar permissões.

Nenhuma quantidade máxima de usuários simultâneos, funcionários ou armazenamento foi demonstrada nesta rodada. Nenhum dado sintético foi inserido no banco institucional.

## Contexto institucional

Foram consultadas as conversas “Desenvolvimento do ETHRA” e “Corrigir unidade e permissões”. Elas reforçam cadastros compartilhados, worklists por papel, preservação de contratos reais, familiaridade com o fluxo Wareline e correções de persistência do prontuário. São referências históricas, não prova do estado atual.
Fonte operacional localizada e consultada em Administração > Estrutura organizacional, com título CEMAB 2026 e filtro org_chart_2026: a tela exibiu 33 setores, 32 setores com liberação e 0 cargos com usuário vinculado. A estrutura inicia em Superintendência e inclui Gerência Operacional Hospitalar, Gerência Administrativa e Financeira, coordenações e setores. Isso é um retrato da tela consultada, não uma prova de completude do banco. A ausência de ocupantes não deve ser contornada; é pendência de implantação a conferir contra o documento fonte. Diretor e presidente ainda precisam ser conciliados com esse documento. Nenhum vínculo foi alterado. O arquivo original completo do organograma ainda não foi recuperado.

## Próximas rodadas

1. Rodada 1 validada; criar checkpoint final e continuar a partir do estado atual, sem repetir essa implementação.
2. Paginar a administração sem perder permissões, convites ou referências e corrigir ciclos na navegação de setores; medir com fixtures isoladas.
3. Recuperar organograma fonte e avaliar regras reais de responsabilidade/segregação; não mudar concessões de usuários reais.
4. Evoluir planejamento semântico e avaliações do Cortex, priorizando perguntas do usuário e diagnóstico de workflow com evidências.
5. Revisar PEP e matriz de preparação oficial usando documentação primária e o relatório clínico já existente; dependências externas continuam explícitas.
6. Consolidar `docs/ETHRA_APPLICATION_CAPACITY_2026-09-24.md`: funcionários, logins, simultaneidade, registros/anexos, plano/limites, resultados medidos, estimativas e pendências.

## Provider

Astra foi solicitado para o agente de desenvolvimento via configuração da tarefa. Isso não ativou API Astra no app. Último estado conhecido do Cortex: planner determinístico e ferramentas reais funcionando; provider nativo gpt_5_6_sol/fallback com 403, integração externa não confirmada. Verificar disponibilidade sem repetir tentativas sem mudança de condição.

## Fontes oficiais iniciais para a preparação assistencial

- https://webatendimento.saude.gov.br/faq/rnds — certificado ICP-Brasil, solicitação de credenciais e homologação/produção.
- https://rnds-guia.saude.gov.br/docs/rnds/tools/api/ — referência técnica RNDS/FHIR.
- `docs/ETHRA_CLINICAL_OFFICIAL_COMPLIANCE_2026-09-23.md` — conferir fontes/aplicabilidade já mapeadas antes de duplicar trabalho.

Preparação local não é homologação, certificação ou liberação assistencial.

## Prioridade descoberta para a rodada 2

Leitura de src/pages/AdminUsers.jsx confirmou syncAcceptedInvitations acionado por load/useEffect: abrir a tela pode chamar assignUserAccess e markInvitationAccepted somente por correspondência de e-mail. A UI pode, assim, atualizar permissões/vínculos e reativar cadastro durante uma consulta. A tela de Usuários NÃO foi aberta no smoke desta rodada; apenas Administração e Estrutura organizacional foram consultadas. Corrigir primeiro separando consulta de qualquer comando explícito e auditável de aplicação de convite. Preservar convites existentes, não executar concessões reais, testar cenários de convite antigo, usuário já configurado e repetição. Associar isso à paginação e aos riscos de escritas parciais já documentados.

## Rodada 2 — consultas administrativas sem concessão automática

Baseline confirmado limpo em b6531e301e7348a47f09c38b31cafcd8476113c5. Checkpoint anterior ao lote: 6ab49110518ca6be8b1eeb89. Janela iniciada em 23:51 de 23/09 (America/Sao_Paulo).

- Removida a sincronização automática de convites ao abrir/atualizar Usuários. Consultar usuários, filtrar e localizar uma conta não chama comandos de concessão.
- Convites agora têm Revisar acesso: busca limitada pelo e-mail completo, rejeita conta mestre e correspondência ambígua; mostra a configuração atual e a proposta do convite separadamente. A proposta não substitui os campos atuais. Somente Salvar acesso e concluir revisão pode aplicar a configuração e concluir o convite.
- Salvar configuração de uma conta inativa preserva o estado inativo. O acesso atual do superadministrador continua protegido na tela e não foi alterado.
- Usuários e convites paginados em blocos de 50, com uma linha adicional para detectar a próxima página. Filtros de organização, situação e e-mail exato aplicados no Data Port. A interface informa quantidade da página, sem inventar total global.
- Consultas antigas são descartadas quando outra solicitação as supera. Mudança de scopeKey remonta o workspace, limpando filtros, seleção e resultados anteriores.
- Catálogos da listagem usam leitura completa paginada com teto e erro explícito; não apresentam silenciosamente uma lista incompleta.
- Validação de duplicidade de conta, convite e reserva de cargo consulta o repositório; não depende da página visível. Continua sendo validação preventiva: concorrência entre dois administradores exige comando transacional/índice único no backend.
- Ancestrais de setores usam mapa e conjunto de visitados. Ciclo, ancestral ausente ou organização divergente produzem conjunto vazio de cargos atribuíveis, sem travar nem cruzar organizações.
- Formulário de acesso reinicia ao trocar de usuário, trata falha de leitura, impede salvar antes do carregamento e mantém a organização atual visível no seletor.

Validação: 14 novos testes passaram, inclusive leitura sem mutação com convite antigo, preservação de inativo, correspondência ambígua/admin, filtros, paginação sem perda de registros, reserva fora da página, ciclos e isolamento organizacional. Primeira cadeia completa: 588/588 testes, zero falhas/ignorados, format/arquitetura/portabilidade/PostgreSQL/typecheck/lint/26 funções/build aprovados. Log: /tmp/ethra-night-02-check.log.

Smoke autenticado somente leitura: listagem exibiu a conta mestre ativa, busca por e-mail fictício retornou vazio, limpar filtros restaurou a listagem, convites mostraram estado vazio e orientação correta. Nenhuma conta ou convite foi criado; nenhum acesso foi salvo/revogado/ativado/desativado. O smoke móvel encontrou busca estreita demais e motivou layout de filtros em colunas responsivas; concluir validação desse ajuste antes do checkpoint.

Ensaio isolado: 50.000 contas sintéticas em memória; uma consulta da última página, limite 51, 50 resultados, sem próxima página. Uma execução levou 13,93 ms e a execução junto da suíte 18,68 ms no mock local. Não mede latência do provider, simultaneidade, licença ou capacidade de produção.

Pendências: A09 continua aberta para comando administrativo autorizado, idempotente e auditado no backend, atomicidade de User/UserUnit/cargo/setor/convite, revalidação de escopo/cargo e prevenção de corridas. O cadastro ainda usa múltiplas escritas legadas; esta rodada remove o efeito colateral da leitura, não declara toda a administração transacional. Catálogos do formulário de edição ainda usam consultas legadas com limite padrão; revisar em continuidade. Alterações reais de acesso não foram exercitadas no banco institucional. Fonte integral do organograma e limites contratuais do plano continuam pendentes.

Próxima rodada recomendada: retomar Cortex (diagnósticos com regras de workflow e avaliações de linguagem contextual) ou concluir o endurecimento do comando administrativo se a revisão indicar risco imediato. Não repetir a implementação de navegação/paginação.

### Fechamento validado da rodada 2

Após o ajuste móvel, a cadeia completa terminou novamente com 588/588 testes, zero falhas/ignorados e build aprovado em 24/09/2026 às 03:10 UTC. Log: /tmp/ethra-night-02-final-check.log. Filtros móveis verificados visualmente com organização, situação e e-mail em linhas completas; prévia restaurada ao desktop. O único acesso listado no smoke permaneceu Conta mestre ativa. Não houve envio de convite nem comando de alteração de acesso. O checkpoint final desta rodada será identificado no resumo da tarefa e na próxima entrada de progresso.

Checkpoint validado da rodada 2: 6ab494de623cbd6de060d432, commit 0486e61de7f5ec599ec9fc5514ba0115175eb472. A tentativa de atualizar as cópias locais em outputs falhou: o executor Windows recusou iniciar por incompatibilidade do sandbox com os conjuntos de diretórios graváveis; apply_patch também não conseguiu gravar o arquivo autorizado. Não houve tentativa de executar sem sandbox. Os três relatórios permanecem salvos e versionados no /app remoto. Repetir a cópia local quando o ambiente permitir; não tratar outputs anteriores como a versão atual da rodada 2. Não é bloqueio de acesso ao app.

## Rodada 3 — Cortex: impedimentos e próximos passos no atesto

Baseline limpo ac3a2a37864bfc5f2070f66baafe852289467aab; inclui somente a nota de exportação local após a rodada 2. Checkpoint antes do lote: 6ab495edfd61536af2d36416. Início: 03:13 UTC / 00:13 America/Sao_Paulo.

Implementado: diagnóstico read-only de requisitos do atesto com os mesmos predicados do comando processual; metadados limitados e minimizados de mapas, cotação vinculada e recebimentos; evidências internas, distinção de ausência/incompletude e tratamento de datas ambíguas. Ampliação de expressões de impedimento e continuação “E agora?” dentro do workflow e do mesmo scopeKey. Preservadas compras paradas e presença agregada.

Testes focados: 75/75, incluindo 11 novos testes Cortex e 3 novos casos do comando de atesto. Avaliação curada 18/18: 12 variações de workflow com ferramenta, categoria, evidência e ausência de chamada ao provider externo; 6 controles de operação/navegação/permissão/clínica. Houve uma expectativa de teste corrigida: recorte acima do teto rejeita a consulta inteira, em vez de devolver um objeto parcial; o teste agora comprova essa falha segura. Nenhum limite foi relaxado.

Provider utilizado: planejamento determinístico local. Não houve nova tentativa do provider nativo com 403 nem ativação de Astra API. BusinessActions e ClinicalActions permanecem OFF.

A seguir: cadeia completa, smoke de linguagem/contexto na prévia sem alterar registros, checkpoint. Integração de atesto com dados reais depende de existir registro autorizado nessa etapa; não mover processo real para fabricar um teste. Exportação local permanece pendente após falhas do ambiente Windows da rodada 2.

### Fechamento validado da rodada 3

Em 24/09/2026, cadeia completa aprovada com 602/602 testes, zero falhas/ignorados: format, arquitetura (incluindo 56 rotas e 11 fontes de conhecimento verificadas), portabilidade, modelo PostgreSQL, typecheck, lint, 26 bundles de funções, testes e build. Log remoto: /tmp/ethra-night-03-check.log. Avisos antigos de schemas aposentados e Browserslist permanecem; empacotar funções não equivale a exercitar todos os comandos no runtime hospedado.

Smoke autenticado na prévia do app principal: em Usuários, sem processo selecionado, “Não consigo atestar esta compra” foi interpretada pelo Cortex Resolver e pediu o registro específico, com duas fontes de configuração/contexto. “E agora?” preservou o diagnóstico de workflow e a orientação, sem inventar documento faltante. Drawer, rolagem, resposta e campo de pergunta conferidos visualmente em desktop; drawer recolhido ao terminar. Não houve troca de unidade/persona nem mutação de conta, compra ou pagamento. Nenhum registro real em atesto foi preparado artificialmente; os bloqueios de mapa/cotação/recebimento/divergência, limites e isolamento foram exercitados somente nas fixtures.

Árvore limpa e alterações do lote conferidas contra ac3a2a37864bfc5f2070f66baafe852289467aab; não foram observadas alterações de outro escopo. A leitura do código encontrou risco residual para a próxima rodada: o comando legado de projeção financeira ainda busca a cotação vinculada pelo ID e precisa de revisão de integridade de organização/unidade/processo, antes de qualquer alegação de endurecimento completo. O diagnóstico novo já restringe essas referências, mas não substitui a validação do comando. Também permanece a pendência A09 de atomicidade/idempotência administrativa. A próxima rodada deve tratar primeiro um desses achados críticos reproduzíveis, com checkpoint e testes sem dados reais.

Provider efetivo nesta rodada: determinístico, sem chamadas externas para os cenários implementados. Astra via API continua não confirmado. A cópia local dos relatórios segue pendente pelo bloqueio de execução/gravação do ambiente Windows registrado na rodada 2; os documentos atualizados estão versionados no sandbox remoto.

## Rodada 4 — integridade da origem no atesto para o Financeiro

Baseline confirmado limpo em 4ac01e4ac26df10afe88ed77d69778a399564f40; checkpoint estável da rodada 3: 6ab499d1cde3e6ed7f1f27b2. Checkpoint antes deste lote: 6ab49a5a06277be2efd41047. Início em 03:33 UTC / 00:33 America/Sao_Paulo.

Achado reproduzido com fixtures: o comando de atesto lia cotação somente pelo ID, mapas/recebimentos somente pelo processo e fontes/emendas pelo ID. Reutilizava a primeira obrigação/título encontrada sem verificar duplicidade e origem completa; o valor de uma nota posterior só era validado após criar obrigações anteriores. Antes da correção, os 25 novos testes adversariais falharam (sete testes legados passaram). Log: /tmp/ethra-night-04-repro.log. Isso comprova o comportamento no ambiente de teste, não incidente nos dados reais.

Correção: preflight somente leitura antes do registro do comando e de qualquer gravação financeira/processual. Confere organização, unidade e processo de mapas, cotação e recebimentos; coerência dos fornecedores já informados; mapa vigente inequívoco; fonte/emenda existente no escopo, permitindo fonte organizacional sem unidade conforme schema; referências e duplicidade de obrigações e títulos já existentes. Todos os valores são conferidos como finitos e positivos antes da primeira criação. Vínculo de título ausente/divergente exige conciliação e não é sobrescrito. Comando apenas de movimento não pode gerar obrigação sem atualizar a etapa. Erros de origem não devolvem identificadores de outro escopo. Recebimentos com divergência fiscal ainda exigem a revisão humana já prevista.

Consultas de mapas, recebimentos e pagamentos são completas até 200 registros por processo; exceder o teto interrompe com 413 sem usar resultado parcial. Referências e títulos usam limite 2 para detectar ambiguidades. O limite é uma guarda do comando, não a capacidade máxima do sistema ou do banco. Nenhum dado real foi modificado ou carregado para testar; nenhuma nova permissão concedida.

Verificação focada inicial: 85/85 testes de atesto e Cortex Resolver, incluindo a avaliação operacional curada 18/18 já existente. Acrescentado depois um cenário positivo de escolha do mapa mais recente, a validar na cadeia completa.

Riscos residuais: preflight não oferece transação/lock/CAS do provider. Concorrência entre comandos, alteração de origem após a leitura, falha de gravação durante a projeção e política geral das demais transições continuam exigindo revisão. Cadastros legados inconsistentes podem agora ser bloqueados para conciliação humana; nada é saneado automaticamente. O diagnóstico Cortex cobre os metadados documentados da rodada 3, não todos os novos gates de origem/fonte financeira. BusinessActions e ClinicalActions continuam OFF; provider determinístico, sem nova tentativa externa.

Correção de referência do backlog: as menções anteriores a A09 como atomicidade administrativa se referem a A10 da tabela principal. A09 é o risco de auditoria parcial de purchaseService; ambos continuam abertos.

Próxima etapa: cadeia completa, revisão do diff e checkpoint. Em rodada posterior, revisar transições autorizadas e recuperação de falha/concorrência; manter a preparação PEP e o relatório de capacidade no backlog da noite.

### Fechamento validado da rodada 4

Cadeia completa aprovada em 24/09/2026 por volta de 03:41 UTC: 636/636 testes, zero falhas; 34 cenários novos de atesto nesta rodada. Format, arquitetura, portabilidade, PostgreSQL, typecheck, lint, 26 funções e build aprovados. Log: /tmp/ethra-night-04-check.log. O cenário de mapa mais recente também passou. Diff conferido contra 4ac01e4: somente o gateway processual, os testes, playbook/relatórios e hash gerado de conhecimento foram alterados; árvore limpa após auto-commit.

Nenhuma tela/componente visual mudou neste lote. Não foi executado atesto pelo navegador, pois isso alteraria dados institucionais. O handler real foi empacotado e exercitado com armazenamento isolado, incluindo erro fiscal, isolamento de unidade, reaproveitamento de obrigação/título, assinatura/auditoria, repetição e recortes acima do teto. Verificação de execução hospedada com dados próprios de homologação permanece pendente. O Cortex preservou os testes anteriores, inclusive os 18 exemplos curados.

A correção de origem está entregue; concorrência, recuperação de falhas durante escrita, regras de transição gerais e gateway administrativo A10 permanecem no backlog. Não houve ação de negócio ou mudança de concessão real. Provider do Cortex sem alteração. Exportação local permanece pendente pelo bloqueio já registrado.

## Rodada 5 — recuperação auditada do atesto

Baseline limpo db8940d134b142d08d46316cc7845b1cb46cc78f; checkpoint da rodada 4: 6ab49c2f44fd8e9d9f49556d. Checkpoint antes do lote: 6ab49f221a970705c4e85236. Início 03:53 UTC / 00:53 America/Sao_Paulo.

Reprodução: 16 casos de interrupção antes/depois da gravação em oito pontos do atesto. Nove falharam no código anterior, duplicando movimento/assinatura ou desconectando sua relação com a auditoria. Os demais passaram. Log /tmp/ethra-night-05-repro.log. Somente fixtures em memória; nenhum comando real de compra/financeiro foi enviado.

Implementado:

- Estado mínimo de recuperação em CommandExecution.result, usando a entidade existente: versão, escopo, estado anterior/alvo, horário estável e hash das origens. Não cria fonte de verdade paralela.
- Movimento marcado no snapshot pelo comando/hash calculados no servidor. Reenvio do mesmo comando recupera o movimento e a assinatura originais; conteúdo, autor, unidade e referências precisam coincidir. Marcadores e estados factuais não podem ser sobrescritos pelo snapshot do cliente.
- Retomada bloqueada quando processo/origens mudaram, há duplicidade, vínculo de outra unidade ou comando legado sem estado confiável. Dados e trilhas inconsistentes são preservados para conciliação.
- Assinatura e evento existentes são conferidos por escopo, ator, horário, hash e snapshot antes do reaproveitamento. A assinatura continua sendo registro de sessão autenticada; não é assinatura ICP-Brasil.
- Se a confirmação da última gravação for perdida, um comando já concluído não é rebaixado para falho nem tem seu processo desfeito.
- Desfazer a etapa após falha confere se o estado ainda corresponde à própria tentativa. Uma mudança posterior observada não é sobrescrita. Se o desfazimento também falhar, a retomada reconhece o estado alvo original e completa a trilha.
- Serialização por processo no mesmo worker evita sobreposição local. Não oferece lock entre servidores, transação distribuída ou CAS.
- Comando que ficou processing após perda da confirmação de criação não é retomado automaticamente: ainda pode estar em execução. Exige conferência humana. Não usar novo commandId para contornar.
- Busca de movimento na recuperação lê somente o processo autorizado e até 2.000 movimentos; exceder interrompe sem resultado parcial. Consultas normais não adicionam essa varredura; a busca ocorre em retomada de comando existente.

Testes focados: 86/86 (atesto e regressões de abertura processual), incluindo 32 cenários novos. Cobrem interrupção/perda de confirmação, origem alterada, estado alterado, trilha divergente, unidade, ator inativo, marcadores forjados, repetição simultânea no mesmo worker, falha do desfazimento e processing preservado. Cadeia completa pendente antes da entrega estável.

Limites: recuperação automática implementada para atesto compra→finance_payment. Outras transições e criação de processo têm seus desenhos existentes; não declarar saga universal. Instâncias diferentes continuam precisando de unicidade/transação/CAS no adapter. Estado financeiro parcial pode existir até a retomada/conciliação se a infraestrutura falhar após uma escrita. Não houve migração nem exclusão de histórico. A10 administrativa, revisão das demais transições, preparação PEP e capacidade permanecem pendentes. Provider e flags do Cortex não mudaram; BusinessActions/ClinicalActions OFF.

### Fechamento validado da rodada 5

Cadeia completa aprovada às 04:05 UTC aproximadamente: 668/668 testes, zero falhas, format/arquitetura/portabilidade/PostgreSQL/typecheck/lint/26 funções/build. Log /tmp/ethra-night-05-check.log. A suíte inclui 32 novos cenários nesta rodada e preserva a avaliação Cortex 18/18. O diff do gateway inclui a extração do executor para permitir a fila local; não alterou permissões reais nem schemas. Não houve mudança visual nem atesto em dados institucionais.

Pendência prioritária descoberta na revisão de integração: src/lib/signedActions.js: signedProcessMovement ainda gera commandId('PROC') em cada chamada. Assim, o backend validado recupera o MESMO identificador, mas um novo clique do fluxo atual pode criar outro. A próxima rodada deve conectar a retomada ao cliente, preservando identificação e conteúdo de tentativa incerta por usuário/unidade/processo e sem reenviar mutações automaticamente. Considerar também atualização/reabertura da página e estado já avançado; não anunciar recuperação fim a fim antes de testar esse vínculo. Logs e trilhas parciais existentes devem ser preservados.

Outro ponto de revisão: canAct valida atuação na etapa atual, mas a matriz geral de transições de destino precisa ser confrontada com os fluxos e gates do servidor. Não afirmar cobertura de todas as transições com a correção limitada ao atesto. A cópia local permanece pendente pelo bloqueio Windows já registrado; relatórios desta rodada estão no sandbox remoto.

## Rodada 6 — retomada do atesto na interface

Baseline conferido: árvore limpa no commit `6cea888688ba270eeb764899de4fb9f93ff1d499`, checkpoint validado da rodada 5 `6ab4a20a1c51c1c91d355c59`, 668 testes. Checkpoint anterior ao lote: `6ab4a4300f35437cfbfe16c4`.

Problema confirmado no código: o botão de atesto chamava signedProcessMovement, que gera outro commandId a cada clique. A recuperação backend da rodada 5 precisava preservar a mesma correlação na interface.

Implementado:

- Serviço de atesto via ETHRA Runtime e comando específico com corpo canônico definido no servidor. A UI envia apenas processo, identificação da tentativa e setor Financeiro. A etapa de origem deve ser awaiting_attestation, e o setor deve ser Financeiro ativo da mesma organização.
- Consulta de situação estritamente de leitura, com organização/unidade, autorização atual e autor conferidos. Distingue tentativa em processamento, retomável, concluída, não localizada e dependente de conciliação. Um comando concluído de outro tipo não comprova atesto.
- Recibo mínimo em sessionStorage separado por usuário, organização, unidade e processo, gravado antes do envio; sem documento fiscal, nome ou narrativa. Se o armazenamento não funciona, nenhum atesto é enviado. Uma nova sessão pode localizar a tentativa interrompida do mesmo responsável no backend existente.
- Novo painel com Conferir situação, Retomar a mesma tentativa e Atualizar processo. Reabrir a tela somente consulta; nunca repete a mutação automaticamente. Cliques simultâneos compartilham a tentativa. Troca de contexto remonta o painel, e Visualizar como não permite registrar atesto.
- Origem alterada, outro responsável, múltiplas tentativas ou histórico incompatível exigem conciliação. Uma identificação ausente após mudança da etapa não oferece reenvio. Uma tentativa pendente bloqueia novo identificador no comando dedicado.

Validação: 15 testes novos integrando controlador de navegador com handler real e armazenamento isolado; 88/88 no conjunto de atesto, 683/683 na suíte completa, zero falhas. Inclui recarga, sessão nova, resposta bem-sucedida perdida, clique duplo, processing, novo identificador indevido, origem alterada, armazenamento indisponível, escopos, autor, IDs malformados e recibo incompatível. Cadeia completa aprovada em `/tmp/ethra-night-06-check.log`: formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções, testes e build. Erros TEST ONLY no log são falhas injetadas esperadas.

Smoke autenticado somente leitura: lista de Compras e detalhe existente em cotação carregaram. O registro disponível não estava em atesto; os novos estados do painel não foram homologados visualmente com um atesto real, e nenhuma compra foi avançada para testar. A consulta nova hospedada também precisa de homologação no fluxo elegível. A verificação de funções valida empacotamento, não essa execução hospedada.

Limites: não é transação distribuída nem solução de todos os comandos legados. processing abandonado e falhas antigas sem diário confiável exigem conciliação; não recuperar automaticamente nem contornar com novo ID. A assinatura continua sendo registro autenticado da sessão, não certificado ICP-Brasil. O Cortex permanece somente leitura; nenhuma ação automática de negócio foi habilitada. Provider do Cortex permanece determinístico, sem nova tentativa contra o provider indisponível.

Próxima etapa: retomar Cortex/UX e auditoria assistencial. No smoke, o indicador horizontal de etapas apresentou rótulos longos sobrepostos (cotação encerrada/documentação do vencedor e pedido formalizado); reproduzir e corrigir o dimensionamento em rodada própria. Avisos antigos de Contratos também reapareceram durante a navegação; avaliar persistência local de dispensa sem marcar registros reais como lidos em massa. Manter pendentes homologação controlada do novo painel, exclusividade distribuída e atomicidade administrativa A10. Relatórios autoritativos continuam remotos; a exportação local segue pendente por bloqueio do executor Windows já registrado.

## Rodada 7 — etapas legíveis e formulário móvel de cotação

Baseline confirmado: árvore limpa em `f6957744a5c09e8933725b8fbf9f58814d9113df`, checkpoint validado da rodada 6 `6ab4a812cf2582661143767a`, 683 testes. Checkpoint anterior ao lote: `6ab4a87b6ade5835e086dce8`.

Achado reproduzido no smoke anterior: EthraProcessStepper combinava max-width de 190 px com whitespace-nowrap, deixando nomes longos invadirem a etapa seguinte. O componente é compartilhado por detalhes de compras/contratos e recebimento no Almoxarifado.

Correção: nomes completos com quebra de linha e largura limitada; ícones sem encolhimento; lista ordenada acessível, indicação Etapa N de M, uma única etapa atual e região rolável focável por teclado. Ao abrir/mudar etapa ou redimensionar, a faixa traz a etapa atual para a área visível apenas se necessário, sem deslocar a página nem tomar foco. Não há comando de avanço na lista. A rolagem de reposicionamento é imediata e as transições respeitam movimento reduzido.

O teste móvel revelou outra causa de rolagem lateral da página: o select de fornecedor impunha sua largura intrínseca à coluna implícita da cotação. Definida coluna única com mínimo zero no mobile, preservando três colunas no desktop; campos e select podem encolher dentro do card. Aplicado o mesmo ajuste ao formulário equivalente de pesquisa de mercado contratual, com nome acessível no seletor. Nenhuma regra, cálculo, autorização ou persistência de cotação foi alterada.

Verificação visual/autenticada somente leitura:

- Desktop: faixa de 1.278 px, 11 etapas, nenhuma sobreposição; largura de conteúdo de cada rótulo igual à largura disponível, sem corte interno. Etapa atual visível.
- Tablet: faixa de 711 px, etapa atual visível, rótulos completos. A tecla de seta moveu a rolagem de 322 para 362 px mantendo foco na região.
- Mobile: faixa de 324 px, etapa atual visível, sem sobreposição; formulário observado com fornecedor, razão social, CNPJ e datas dentro do card. A largura total da página caiu de 694 para 358 px, igual à largura útil do viewport (358 px).
- Prévia restaurada ao desktop. Nenhum formulário foi preenchido/salvo nem processo movimentado. A prévia tinha dois frames sobrepostos; inspeção direcionada ao frame visível e atualização da prévia antes da conferência final.

Três testes de renderização verificam sequência completa de compras/contratos, indicação única da etapa atual, região consultável por teclado e ausência de ações de negócio; etapa desconhecida não inventa posição e lista vazia não cria indicador. O ajuste contratual recebeu checagens estáticas, mas seu formulário não foi homologado visualmente com registro real nesta rodada. O comportamento sob prefers-reduced-motion está declarado no componente/CSS; o modo do sistema operacional não foi alterado.

Pendências mantidas: aviso antigo de Contratos reaparece durante navegação; cabeçalho móvel ainda reduz muito o texto do seletor de unidade quando há vários controles. Próxima rodada pode tratar essas evidências sem alterar permissões ou marcar avisos reais em massa. Provider Cortex sem mudança: determinístico; API externa ainda não confirmada. A preparação PEP/SUS/SES-GO e o relatório de capacidade permanecem no plano da noite.

Validação final da rodada 7: 686/686 testes aprovados, zero falhas; formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, empacotamento das 26 funções e build aprovados. Log: `/tmp/ethra-night-07-check.log`. Aviso antigo de Browserslist preservado; nenhum provider externo foi acionado.

## Rodada 8 — avisos de chegada sem repetição na mesma sessão

Baseline conferido: árvore limpa em `3f728ce4784f43807a0a90efec8b146d5b9b23f2`, checkpoint consolidado da rodada 7 `6ab4aa998a8e52ee50501fb1`, 686 testes. Checkpoint antes deste lote: `6ab4ad612c5d6b6ba0248d51`.

Evidência: SectorInboxProvider mantinha as chaves já anunciadas apenas em useRef; a memória se perdia ao remontar/recarregar a aplicação. Na prévia Base44, o aviso das mesmas 47 solicitações reapareceu entre navegações/remontagens. Não foi demonstrado que toda navegação no app publicado remonta o shell; a correção cobre a perda de estado em recarga/remontagem observada.

Implementado em inboxNoticeMemory e SectorInboxProvider:

- Memória de apresentação em sessionStorage, independente dos recibos de leitura. Guarda somente versão, escopo e IDs de encaminhamento do workspace atual; não guarda assunto, autor, narrativa, datas ou conteúdo de processo. Nenhuma tabela nova.
- Escopo inclui usuário, organização, função de acesso, perfil, unidade, persona, permissões ordenadas e modo real/simulação. Ao mudar o contexto, o estado apresentado anterior é descartado; há somente um snapshot local corrente.
- Recarregar/refazer leitura no mesmo contexto não reabre o aviso já apresentado. Uma nova entrega do mesmo processo gera aviso mesmo se a quantidade total continuar igual. A contagem e a lista continuam vindo do gateway autorizado.
- Somente destinatários com entrega não visualizada e rota interna válida participam do anúncio. Limite local de 5.000 chaves acompanha o teto seguro atual do workspace; o snapshot é substituído, não cresce como histórico ilimitado.
- Falha/indisponibilidade do armazenamento usa memória em execução; não bloqueia a aplicação nem apaga pendências. Sem persistência, outra recarga pode voltar a anunciar. Snapshot local inválido é descartado.
- Avisos e erros de visualização são vinculados ao escopo atual. Resposta atrasada de reconhecimento é ignorada pela interface após mudança de contexto/desmontagem; não altera concessões nem reaproveita dados de outro contexto. Leituras pendentes ou com erro não sobrescrevem o último snapshot completo.

11/11 novos testes: recarga, refresh, nova entrega com a mesma contagem, minimização, isolamento de usuário/organização/unidade/persona/perfil/função/permissões/simulação, armazenamento indisponível ou inválido, 5.000 entregas sintéticas, rotas não internas e integração com handler real de caixa de entrada sem gravações. Esse ensaio é de estado local, não medição de usuários simultâneos ou capacidade de produção.

Smoke autenticado em CEMAB: atualizar a prévia manteve 47 pendências sem reabrir aviso; abrir manualmente a caixa exibiu as pendências; fechar retornou o foco ao botão, manteve 47 e não abriu solicitações. Navegar para Compras manteve a contagem sem novo popup. Nenhum processo real foi marcado como lido em massa ou movimentado, nenhum perfil foi alterado.

Pendências: texto do seletor de unidade ainda muito reduzido no cabeçalho móvel; smoke específico da pesquisa contratual e do painel de retomada de atesto; ampliar as avaliações do Cortex e retomar a matriz assistencial oficial. Não houve mudança de provider de IA nem ativação de ações automáticas de negócio.

Validação final da rodada 8: 697/697 testes, zero falhas; formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados. Log `/tmp/ethra-night-08-check.log`. Não houve nova chamada ao provider de IA indisponível; o fallback determinístico permanece.

## Rodada 9 — prontidão assistencial baseada em evidências

Baseline conferido: árvore limpa em `f553efd88f508127cbe002a3eed351dbd6c1901d`, checkpoint validado da rodada 8 `6ab4af54bbd823a1c7417e2b`, 697 testes. Checkpoint antes do lote: `6ab4b223925b7d3185e84ab2`.

Falha reproduzida executando a função no código do baseline: `softwareReady: true` era inferido de nove itens marcados como implementados, sem comprovação integral. A interface dizia “Homologação” quando a trava paperless estava desabilitada e só mostrava dependências externas. A nova função retorna false, e a tela mostra Preparação local, dez pendências internas, quatro externas obrigatórias e uma avaliação de escopo separada. Os 15 IDs do catálogo foram preservados. Assinatura e payload FHIR são explicitamente incompletos; não basta contratar um certificado.

Componentes Clinical e Conformidade agora usam o mesmo painel, com detalhes recolhíveis e próximos passos. O catálogo contém referências de evidência/teste, revisão versionada e objetos imutáveis; nenhum botão libera modo oficial. PAPERLESS_MODE continua false, sem mudança em autorização, gateway clínico, dados ou permissões reais.

Criada `docs/ETHRA_PEP_SUS_SESGO_READINESS_2026-09-24.md`: requisito → fonte/data/aplicabilidade → implementação → teste → pendência. Fontes primárias consultadas: Lei 13.787, CFM 1.821, Cofen 754/736, FAQ e API RNDS, SES-GO Core/Segurança. Os guias SES-GO consultados são DRAFT, não prova de obrigação universal ou de homologação. A página BVS da Portaria 7.495 retornou 503; referência preservada como pendente de reconferência. A documentação anterior foi corrigida para não sugerir implantação dependente apenas de contratação externa.

Seis testes novos: prontidão/autorizações não inferidas, classificação interna/externa, imutabilidade, referências existentes, renderização completa e compacta. A primeira cadeia encontrou uma anotação de tipo excessivamente restrita no novo campo verification; corrigida e cadeia completa reexecutada com sucesso. Resultado final: **703/703 testes, zero falhas**, formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, empacotamento das 26 funções e build aprovados. Log `/tmp/ethra-night-09-check.log`. Avisos antigos de schemas legados e Browserslist permanecem; não são falhas novas.

Smoke autenticado somente leitura em Conformidade: desktop com contadores e detalhes legíveis, expansão/recolhimento via teclado; mobile com detalhes abertos, documento 358 px igual ao viewport útil 358 px e painel 326 px, sem rolagem horizontal. A sobreposição de frames da prévia exigiu recarregar a rota; verificação final feita no frame visível. Prévia restaurada ao desktop. Nenhuma obrigação foi criada nem registro assistencial aberto/alterado para o teste. A instância na página Clinical usa o mesmo componente, mas não recebeu smoke separado nesta rodada.

Achados prioritários para a próxima rodada: exceção `user.role !== 'admin'` no controle de escrita dos tipos de Enfermagem; reproduzir em fixtures e confrontar com habilitação clínica, mantendo o acesso de administração do usuário. Leitura longitudinal precisa de revisão de escopo/paginação. A projeção FHIR exploratória contém referências/perfis/campos ainda não validados e não verifica todos os vínculos recebidos; não está ligada a envio externo. Não foi demonstrado vazamento ou ato clínico indevido real; são achados de código pendentes de reprodução controlada.

Provider Cortex continua determinístico, sem chamadas repetidas ao provider indisponível. Não houve nova credencial ou integração externa. Relatórios permanecem autoritativos no sandbox; exportação local segue pendente pelo bloqueio do executor Windows já registrado.

## Rodada 10 — concessão clínica para rascunhos e assinaturas

Baseline confirmado: árvore limpa em `b66430fbca6e36ae649d104c9a41c6000a9ce579`, checkpoint da rodada 9 `6ab4b5afc8c2a94deed896f2`, 703 testes. Checkpoint antes do lote: `6ab4b67b30894c184ab5089a`.

Reprodução com handler real e armazenamento isolado: 44 de 48 novos cenários falharam no código anterior. Administrador sem concessão clínica conseguia salvar/assinar registros de Enfermagem; nursing_note legado não entrava na restrição; alteração de tipo do rascunho e adendo genérico podiam escapar da verificação. Nenhum dado institucional foi alterado para reproduzir.

Correção em recordWriteAccess.ts e nos caminhos save_draft/sign_record: concessões reais por usuário/organização/unidade, validade temporal e escopo unit/care_team; unidade ativa; participação no episódio quando o escopo exige equipe; sem exceção administrativa ou autorização de escrita por break-glass. Grant válido de administrador continua permitido, com as mesmas condições dos demais usuários. Papéis e contas reais não foram alterados. Uma consulta limitada a 101 concessões rejeita conjuntos acima de 100, sem varrer tabelas.

A regra de Enfermagem abrange os tipos nursing\_, inclusive legado, o tipo original do rascunho e ancestrais de adendos. Cadeia limitada a oito registros, consulta por ID/organização/unidade/paciente/episódio com limite 2; ambiguidades, ciclos, origem não assinada e referências de outro contexto não geram escrita. Alterar o destino de um rascunho de adendo não apaga sua origem para a decisão de autorização. Adendo válido preserva o registro original. Toda requisição reavalia a concessão, sem cache de autorização.

67 testes novos adicionados; 79/79 no arquivo clínico, incluindo os 12 anteriores. Resultado final da cadeia: **770/770 testes, zero falhas**, formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados. Log integral `/tmp/ethra-night-10-check.log`. Log focado `/tmp/ethra-night-10-clinical.log`; reprodução anterior `/tmp/ethra-night-10-baseline.log`.

Limites: grant nurse não comprova por si só categoria/inscrição profissional; HealthProfessional não diferencia enfermeiro, técnico e auxiliar. Não inferir habilitação de diploma, conselho ou cargo. Outros tipos preservam matriz clínica anterior e precisam de revisão por atribuição. Descarte/inativação/encerramento e leituras mantêm seus controles anteriores, ainda sob auditoria; não afirmar que todos os endpoints clínicos foram corrigidos. Não é transação distribuída nem proteção contra toda revogação concorrente. A UI pode receber uma recusa de autorização mesmo quando permite abrir o editor; melhoria futura deve apresentar capacidades de escrita fornecidas pelo gateway antes do preenchimento.

Nenhuma mutação real de prontuário, concessão, conta ou assinatura foi usada no smoke. Provider Cortex permanece determinístico e ações automáticas de negócio/assistenciais permanecem desabilitadas.

Fechamento da rodada 10: a primeira execução integral encontrou um teste E2E antigo que assinava produção clínica apenas com o papel admin. O cenário foi corrigido para um profissional sintético com concessão physician explícita, separado do ator de faturamento/financeiro, preservando as asserções de origem e assinatura. A política de produção não foi flexibilizada para satisfazer o teste. A cadeia completa foi reexecutada e aprovada.

Smoke de leitura em Conformidade confirmou o novo texto de Enfermagem e Testes locais parciais, expansão/recolhimento por teclado, Preparação local e PAPERLESS BLOQUEADO. Nenhum ato clínico real foi realizado nem registro de paciente aberto para testar. Os novos cenários de autorização foram exercitados no handler empacotado com armazenamento sintético; não equivalem a homologação do endpoint hospedado. A arquitetura permanece UI → serviço → Runtime/gateway → adapter. DEMO e Cortex Lab intocados.

Próxima prioridade: revisar descarte de rascunho, inativação de registro e encerramento do atendimento, além do escopo da leitura longitudinal; conectar permissões efetivas de sessão à revisão de todos os endpoints. Não alegar que a correção pontual encerra a auditoria clínica. Manter no backlog capacidade, UX móvel e expansão do Cortex. Exportação local continua pendente pelo bloqueio Windows já registrado; documentação atual está no sandbox.

## Rodada 11 — descarte, inativação e encerramento com autorização atual

Baseline confirmado: árvore limpa em `ae12acb48aaade61a0603c5fef2722d0b2e9fa15`, checkpoint consolidado da rodada 10 `6ab4b9a1952707d94e372af5`, 770 testes. Checkpoint antes do lote: `6ab4bb3c5d4234d061af96c7`.

Reprodução: 51 cenários novos no handler real com armazenamento sintético; 42 falharam e nove passaram no baseline (`/tmp/ethra-night-11-baseline.log`). Descartar rascunho não revalidava a concessão clínica, inativar permitia exceção administrativa sobre autoria e encerramento dispensava concessão real para admin, inclusive na tentativa de reparar agenda de atendimento já encerrado. Havia ainda ausência de conferência atual de perfil/permissão/vínculo de unidade nas cinco ações de escrita examinadas. Nenhum dado real foi utilizado para reproduzir escrita.

Correção: discard_draft, mark_record_error e close_visit usam o mesmo controle de concessão real dos caminhos save_draft/sign_record. O helper passou a aplicar sessionAccess/has/requireUnit da política central existente, sem alterar o espelho gerado. Usuário comum precisa de organização ativa, perfil ativo com screen.clinical e vínculo UserUnit ativo. A autorização clínica continua separada: grant real no usuário/organização/unidade, validade, papel de escrita e equipe assistencial quando exigida. Preview explícito é somente leitura. Nenhuma concessão real foi criada, ampliada ou removida.

A política central também corrige uma restrição indevida introduzida no helper da rodada 10: superadmin é global por role e seu organization_id textual não identifica necessariamente uma organização. Esse acesso administrativo permanece intacto; atos clínicos continuam exigindo grant real na organização/unidade do paciente. Há casos positivos com identificador textual de superadmin para os três fluxos desta rodada. Fixtures antigas de escrita passaram a declarar perfil e vínculo de unidade válidos, além do grant, sem flexibilizar a política de produção.

Descarte mantém autoria obrigatória, verifica paciente/episódio/unidade/organização e tipo original, e somente marca cancelled. Inativação agora exige o próprio autor mesmo para admin, valida o papel compatível com o registro e sua cadeia de adendos; mantém conteúdo, assinatura/hash original, legal hold e histórico. A correção por terceiro exige um fluxo institucional específico ainda não implementado neste caminho. Encerramento revalida a autorização antes de retornar/reparar episódio já encerrado; mantém os papéis physician/nurse/allied_health existentes, rejeitando pharmacy isoladamente. Nenhuma alta real foi executada.

Validação: **821/821 testes, zero falhas** na cadeia completa; 148/148 no conjunto direcionado. Os 51 cenários novos cobrem concessão ausente/revogada/expirada/divergente, audit-only, equipe, simulação, perda de perfil/permissão/unidade, autoria, papel clínico, contexto divergente, preservação e retorno autorizado. Formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, empacotamento das 26 funções e build aprovados. Logs `/tmp/ethra-night-11-targeted.log` e `/tmp/ethra-night-11-check.log`. Nenhuma interface foi alterada; não foi realizada escrita hospedada para smoke. Teste empacotado com adapter sintético não equivale a homologação do endpoint hospedado.

Limites e riscos residuais: sequências update/audit/signature e encerramento/agenda ainda não são transações distribuídas; uma falha intermediária pode exigir conciliação. Revogação concorrente no meio da requisição não está resolvida. A política central pagina somente metadados de autorização em blocos de 250, teto 10.000 por conjunto; grants continuam com limite 101 e cadeia de adendos com oito ancestrais. Não representa medição de capacidade em produção. Grant nurse não comprova categoria profissional, e a matriz pré-existente de papéis para outros tipos ainda precisa de revisão institucional. Demais endpoints clínicos não foram declarados corrigidos.

Próxima prioridade: leitura longitudinal, isolamento por episódio/unidade e auditoria obrigatória de leitura; depois retomar avaliações de linguagem/contexto do Cortex e acabamento móvel a partir do backlog. Manter no relatório limitações de concorrência, capacidade e homologação. Provider Cortex permanece determinístico; BusinessActions/ClinicalActions OFF. DEMO/Cortex Lab intocados. Documentos autoritativos permanecem remotos; exportação local pendente pelo bloqueio Windows já registrado.

## Rodada 12 — histórico clínico e exportação no recorte autorizado

Baseline confirmado: árvore limpa em `ec02a7c60ba1e816983c66af86c565ef502bf054`, checkpoint consolidado da rodada 11 `6ab4bded703d61942e5a187a`, 821 testes. Checkpoint antes do lote: `6ab4c01b75f862a6300c760c`.

Falhas reproduzidas com fixtures: export_record validava vínculo em um episódio, mas carregava o histórico de outros episódios do paciente; list_records sem visitId também podia ultrapassar a equipe; patient_summary filtrava depois de carregar narrativas. Filtros não incluíam todas as chaves de organização/unidade, e o papel admin gerava concessão sintética. Listagem tinha corte implícito de 500 registros; resumo podia ser calculado a partir de histórico parcial. A consulta de assinaturas varria a organização e carregava snapshots desnecessários. Não foi demonstrado acesso indevido real; toda reprodução foi isolada.

Novo helper recordReadAccess.ts, usado exclusivamente por patient_summary, list_records e export_record:

- Política central de sessão/unidade, screen.clinical e concessão clínica real vigente por usuário/organização/unidade. Nenhum bypass administrativo; o superadmin global com grant real continua autorizado. Vários grants são avaliados pelo escopo válido, sem depender da primeira linha. Papel billing não ganha narrativa por um grant mal configurado como unit. Preview explícito não retorna conteúdo.
- Primeiro lê índice paginado de episódios com campos de vínculo, sem motivo/narrativa. Só então busca episódios e registros autorizados com filtros no servidor por organização, unidade, paciente e IDs. Um episódio solicitado fora do recorte é recusado, sem trocar silenciosamente para outro. Mudança de vínculo entre índice e leitura do episódio também é detectada antes da leitura dos registros.
- Resumo busca apenas signed/amended; exportação inclui também entered_in_error para preservar histórico. Listagem busca registros oficiais e apenas rascunhos do próprio autor, com orçamento conjunto. Rascunhos de terceiros não são carregados para posterior descarte em memória.
- Páginas de 250 e teto de 5.000 por conjunto de histórico. Ultrapassar o orçamento retorna 413 sem pacote/conteúdo parcial. Exatamente 5.000 registros funciona; a linha do tempo mantém 200 visíveis e declara timeline_complete false. O teto é de segurança desta operação, não capacidade contratada nem limite de cadastros do aplicativo.
- Exportação busca assinaturas apenas dos registros autorizados, na mesma organização/unidade e sem snapshot. O pacote e o manifesto informam o escopo (equipe, unidade, auditoria ou excepcional). complete refere-se ao recorte consultado; não certifica assinatura, anexos, registros externos ou completude institucional.
- Auditoria de leitura obrigatória antes de retornar conteúdo. Falha de ClinicalAccessLog ou da trilha de exportação impede a entrega. A finalidade usa texto controlado pela operação/perfil; texto livre do pedido não vai para o log. A trilha da exportação guarda contagens/IDs/hash, não narrativa.
- Não cria/renova break-glass. Quando necessário à leitura e já existente por ação humana, a exceção deve corresponder a paciente/usuário/unidade/organização, vigência e revisão pending/validated; seu ID é auditado. Exceção de outra unidade, revogada, vencida ou questioned é recusada. Grants de billing/cadastro não são promovidos por exceção.

60 testes novos: na primeira bateria 44 de 53 falharam no baseline; seis de sete adicionais reproduziram leitura desnecessária de rascunhos e vínculo alterado entre leituras. Após correção, 190/190 nos arquivos direcionados e **881/881 na suíte completa**, zero falhas. Formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, empacotamento de 26 funções e build aprovados. Logs: `/tmp/ethra-night-12-baseline.log`, `/tmp/ethra-night-12-supplement-baseline.log`, `/tmp/ethra-night-12-targeted.log` e `/tmp/ethra-night-12-check.log`.

Nenhuma interface foi alterada nem exportação real de prontuário realizada. Os ensaios com 501/5.000/5.001 registros usam memória e não medem capacidade de produção. A consulta hospedada, comportamento do provider com filtros grandes e fluxo de exportação com profissionais autorizados seguem para homologação controlada. Retornos não entregam conteúdo quando a auditoria falha, mas podem deixar eventos de auditoria anteriores à falha; não há transação distribuída. A revalidação entre duas leituras não resolve toda revogação concorrente durante a requisição.

Pendências prioritárias: get_patient, search_patients, list_visits, cadastro/atualização/abertura de episódio e solicitação de break-glass ainda usam controles legados e precisam de auditoria própria; não declarar todo o gateway corrigido. Conferência criptográfica, cobertura de todas as assinaturas referenciadas e anexos de exportação não foram implementadas. UI ainda pode oferecer ações que serão recusadas pelo servidor e precisa mostrar melhor o recorte disponível. Manter backlog de Cortex, UX móvel e capacidade. Provider Cortex permanece determinístico; nenhum texto clínico foi enviado a IA externa. Ações automáticas OFF, DEMO/Lab intocados e documentos autoritativos remotos.

## Rodada 13 — busca de pacientes e episódios com escopo e campos mínimos

Baseline confirmado: árvore limpa em `a46acd1b9acc7082eea0bd7a9b80d4cbcc3a7fc5`, checkpoint da rodada 12 `6ab4c264876330173066fc01`, 881 testes. Checkpoint antes do lote: `6ab4c55b70a14ecd43218e26`. As alterações seguintes foram conferidas contra esse baseline; não foram encontradas alterações concorrentes alheias ao lote.

Reprodução: 42 de 49 cenários iniciais falharam no handler anterior. search_patients carregava até 500 pacientes da organização para filtrar localmente, sem a unidade no filtro; get_patient/list_visits ainda utilizavam a exceção administrativa e podiam retornar atributos além do recorte cadastral. O teste de busca além da posição 500 demonstrou também omissão de resultados. Tudo foi reproduzido com armazenamento sintético, sem acessar prontuários reais.

Correções:

- readPolicy.ts compartilha a política de leitura com o histórico da rodada 12. get_patient, search_patients e list_visits exigem sessão/permissão/unidade atuais e grant real vigente, inclusive para administrador. Simulação não personifica profissional; nenhuma conta, permissão ou concessão real foi alterada.
- Papéis billing, regulation e registration exigem concessão com escopo compatível e permissão da tela correspondente. Recebem somente dados cadastrais e metadados de episódios. Não ganham motivo clínico ou narrativa; concessões combinadas não promovem um acesso operacional amplo a leitura clínica longitudinal.
- Busca requer unidade explícita e organização coerente. Nome, nome social, CPF, CNS e prontuário são filtrados no servidor junto com organização/unidade/status. Expressões são literais e escapadas, com equivalência de caixa e acentos; até 128 caracteres. Os operadores $regex, $or, $all e $in foram confirmados nos tipos do SDK instalado, não presumidos.
- A busca solicita no máximo 51 pacientes e retorna 50. Quando há mais, informa que é necessário refinar a consulta. Clinical, Regulação e captura de Faturamento mostram o aviso. Não é exportação nem paginação completa de pacientes. Care_team consulta primeiro metadados de vínculo, em páginas de 250 e teto de 5.000; sem episódios autorizados, não consulta Patient.
- Busca remove telefone/endereço e atributos desconhecidos. A consulta de detalhe mantém o cadastro permitido. get_patient não carrega motivo clínico de episódios; list_visits usa o recorte de equipe ou operacional aplicável. A listagem de episódios é paginada com orçamento explícito, sem corte silencioso em 500.
- Busca registra um evento mínimo no modelo existente CareOperationEvent: ator, unidade, horário e até 50 IDs. Não registra termo pesquisado, nome de paciente, CPF ou narrativa. Falha da auditoria impede retorno. Detalhe/listagem mantêm ClinicalAccessLog com finalidade controlada.
- Na conferência visual foi encontrado texto antigo de homologação no topo de Clinical e na jornada. Agora informa Preparação local, pendências internas/externas e ausência de comprovação de homologação/produção. Busca e botão de lupa ganharam nomes acessíveis. O status oficial não foi promovido.

Testes: 52 novos em `tests/clinical-demographic-access.test.mjs`. A bateria direcionada inicial passou em 188/188; três casos adicionais entraram na suíte completa. Cobrem concessão/perfil/unidade revogados, prazo, organização, preview, equipe, perfis operacionais, combinações de grants, campos mínimos, auditoria fechada, 501 episódios, 801 pacientes com resultado além de 500 e 5.000 pacientes sintéticos com somente 51 retornados pelo adapter. O teste anterior de persistência continua verificando telefone no detalhe; apenas a busca deixou de expor esse campo.

Validação final após o ajuste de texto/acessibilidade: **933/933 testes, zero falhas**, formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados. Logs `/tmp/ethra-night-13-baseline.log`, `/tmp/ethra-night-13-targeted.log` e `/tmp/ethra-night-13-check-final.log`. A cadeia final levou aproximadamente 44 segundos no sandbox; isso não mede latência de produção.

Smoke autenticado e somente leitura em CEMAB: busca pelo identificador sintético ETHRA-TEST-READONLY-SEM-CADASTRO retornou recusa explícita por falta de concessão compatível, inclusive para administrador. Nenhum paciente real foi aberto e nenhum grant foi criado para superar a recusa. Texto novo, estado de erro e nomes acessíveis conferidos na prévia desktop. O caminho hospedado de sucesso/$regex e o aviso de mais de 50 pacientes não foram demonstrados com dados reais; exigem homologação com usuário já autorizado/ambiente isolado. Não confundir teste negativo hospedado com validação completa do provider.

Limitações: consultas por substring podem precisar de índices/busca dedicada conforme volume e recursos do plano. O índice de equipe tem teto, não garante escala ilimitada. Não há snapshot transacional contra toda revogação concorrente. Cadastro/atualização de paciente, abertura de episódio, contexto profissional e solicitação de break-glass ainda contêm caminhos legados e precisam de revisão própria. Categoria profissional e assinatura qualificada seguem pendentes. O rótulo de grupo da sidebar ainda usa Homologação e deverá ser harmonizado no próximo acabamento.

Próximo lote: reproduzir e corrigir as autorizações legadas de cadastro/abertura e acesso excepcional sem executar atos reais; depois retomar avaliações do Cortex e UX móvel. Provider do Cortex continua determinístico, sem novas chamadas ao serviço indisponível. BusinessActions/ClinicalActions OFF; DEMO e Lab intocados. Exportação local continua pendente pelo bloqueio do executor Windows já registrado; documentos atuais estão no sandbox.

## Rodada 14 — autorização nas entradas clínicas e identificadores sem contagem

Baseline confirmado: árvore limpa em `1a72f6b891b2b358857f1b179aaf6990de926e7d`, checkpoint consolidado da rodada 13 `6ab4c8bebbfd429e8094dc7a`, 933 testes. Checkpoint antes do lote: `6ab4c95716048651b6a8a9ef`. Não foram identificadas alterações concorrentes fora deste lote.

Reprodução: **84 de 96 novos cenários falharam** no baseline. Cadastro/edição de paciente, abertura de atendimento, consulta de contexto profissional e solicitação explícita de break-glass ainda usavam concessão sintética para admin e não revalidavam integralmente sessão/unidade. Conflito de CPF/CNS retornava dados cadastrais do proprietário, inclusive de outra unidade. Contagem de pacientes/episódios gerava números iguais em dois armazenamentos com a mesma contagem. Os testes usaram fixtures isoladas; nenhuma operação clínica real foi executada.

Correção em entryAccess.ts e cinco ações de clinicalGateway:

- Sessão central, organização/unidade ativas e concessão real vigente, sem bypass de administrador nem simulação. Preservada a administração global por role; o rótulo textual de organização do superadmin não é usado como tenant. Concessões múltiplas são avaliadas pela compatibilidade, não somente pela primeira linha.
- Cadastro e edição exigem registration/registration com permissão de cadastro/assistência, ou papel clínico de autoria com escopo unit. Auditoria, faturamento e regulação não concedem escrita cadastral por um escopo mal configurado. Abertura permite esses recortes e care_team somente quando já existe vínculo assistencial com o paciente; break-glass não satisfaz esse requisito.
- Paciente é localizado primeiro por ID e unidades autorizadas, com campos mínimos de contexto e limite 2. Organização/unidade explícitas divergentes são recusadas. A edição relê o cadastro com as chaves verificadas antes de atualizar. Referências de equipe prévia são verificadas no servidor por paciente/unidade/organização com limite 1, sem motivo clínico.
- Consulta de contexto profissional e solicitação humana de acesso excepcional exigem permissão de assistência e grant clínico real compatível. Não foi acionado break-glass em ambiente institucional, nem ligado ao Cortex. Justificativa permanece somente em BreakGlassAccess; ClinicalAccessLog e trilhas genéricas recebem finalidade controlada/ID/prazo/status, sem repetir o texto livre.
- Duplicidade de CPF/CNS e número de prontuário consulta apenas IDs, no máximo 2, por organização. Conflito retorna mensagem genérica de conciliação, sem nome, unidade, CPF ou ficha do outro paciente. O controle não é constraint transacional de unicidade.
- Novos números gerados usam prefixo MR/ATD, ano e UUID completo sem hífens. Não varrem tabelas nem dependem de contagem, eliminando a repetição determinística daquela abordagem. Números existentes e números de prontuário informados foram preservados; o informado também é verificado. UUID não representa sequência contábil, garantia absoluta de unicidade nem idempotência de requisição.
- Removidos os helpers antigos activeGrant/activeBreakGlass/canAccessPatient da entrada, que ficaram sem consumidores. Não houve schema novo, banco paralelo ou mudança de concessões reais.

Validação: 96 testes novos em `tests/clinical-entry-access.test.mjs`; 287/287 na bateria direcionada inicial e 10/10 no arquivo de integração de produção clínica/faturamento. A cadeia completa detectou um cenário antigo que cadastrava/abria atendimento usando o ator financeiro admin. Passou a usar o profissional sintético já autorizado, mantendo o ator financeiro separado e todas as verificações de origem. Seu adapter de teste foi alinhado ao matcher compartilhado para suportar $in e seleção de campos, sem flexibilizar a política de produção.

Resultado final: **1.029/1.029 testes, zero falhas**, format, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados. Logs `/tmp/ethra-night-14-baseline.log`, `/tmp/ethra-night-14-targeted.log`, `/tmp/ethra-night-14-e2e.log`, `/tmp/ethra-night-14-check.log` (primeira tentativa) e `/tmp/ethra-night-14-check-final.log` (aprovação). Nenhuma interface mudou; não se executou cadastro, edição, abertura, assinatura ou acesso excepcional real para smoke. A verificação hospedada positiva fica para ambiente e usuário já autorizados.

Riscos residuais: criação/atualização seguida de auditoria ainda não é transação atômica e não possui idempotência de comando; dois pedidos idênticos ainda podem criar dois registros. Consultas de duplicidade não substituem índice único/controle de concorrência. A validação dos usuários responsáveis/equipe, setor e vínculo de regulação recebidos em create_visit merece revisão específica, assim como status de paciente e consistência dos campos cadastrais. professionalChoicesForUser ainda carrega catálogos amplos. Categoria profissional não foi comprovada; assinatura continua de sessão e prontuário oficial continua bloqueado. Não declarar revisão clínica integral concluída.

Próxima etapa: reproduzir falhas de vínculo na abertura do episódio e corrigir referências; depois retornar ao Resolver do Cortex para explicar bloqueios reais de concessão/unidade com orientação específica, sem propor bypass. Preservar backlog de UX/capacidade e reservar a consolidação da manhã. Provider Cortex permanece determinístico; BusinessActions/ClinicalActions OFF. DEMO/Lab intocados, dados institucionais preservados e documentos autoritativos no sandbox; exportação local ainda pendente pelo bloqueio Windows.

## Rodada 15 — integridade dos vínculos na abertura de atendimento

Baseline confirmado: árvore limpa em `d1777fdf44745095da2ada1ab4147b425cc13920`, checkpoint da rodada 14 `6ab4cb909602dc26d86afff7`, 1.029 testes. Checkpoint antes do lote: `6ab4ce074a9a11b145f180cc`. Não foram encontradas alterações concorrentes fora do lote.

Reprodução: **46 de 50 novos cenários falharam** na cópia isolada do commit anterior. create_visit aceitava IDs de equipe/responsável sem validar sessão ou grant, setor incompatível e origem regulatória de outro paciente/unidade/situação. Também colocava automaticamente o operador de cadastro na equipe e iniciava o episódio em seu nome. O baseline foi repetido em diretório temporário, sem voltar o app remoto a código antigo; isso confirmou o resultado depois de corrigida uma referência compartilhada entre fixtures do teste.

visitReferences.ts agora faz preflight antes da primeira gravação:

- Paciente deve estar ativo e não marcado como falecido. O contexto carrega apenas o marcador necessário, sem narrativa extra.
- Responsável e membros devem ser identificadores válidos, sem duplicatas, até 25 membros por abertura. Para cada pessoa designada, revalida sessão/perfil/unidade e grant clínico de autoria vigente, usando a política central existente. Billing/auditoria não viram equipe assistencial; não cria conta, vínculo ou concessão.
- Escopo care_team pode abrir episódio próprio para paciente já vinculado, mas não usa essa ação para designar outras pessoas. O recorte de cadastro ou autoria unit permite designar profissionais já autorizados. Isso não comprova habilitação/categoria profissional perante conselho.
- Operador registration não é adicionado à equipe por padrão. Sem responsável clínico, o episódio fica open e sem equipe. Com outro profissional designado, permanece open até o fluxo assistencial correspondente. A abertura pelo próprio autor clínico preserva in_progress. A tela Clinical deixou de enviar sempre o usuário logado como responsável; o gateway resolve esse padrão conforme a concessão real.
- Setor deve existir, estar ativo e pertencer à organização. Department é compartilhado por organização no schema atual; não foi inventado vínculo por unidade nem alterado organograma.
- Regulação é consultada por ID/organização/unidade/paciente e somente metadados. Deve estar authorized e sem visita/agendamento já vinculados; uma referência inversa ausente não permite duplicar episódio se já há ClinicalVisit apontando para ela. Quando existe agenda/episódio, a mensagem orienta abrir o vínculo ou conciliar na Regulação. Não carrega clinical_summary nem avança automaticamente o status regulatório.

50 testes novos em `tests/clinical-visit-references.test.mjs`: negativas de equipe/responsável, sessão/unidade/grant, setor, paciente, 11 condições regulatórias, campos mínimos, cadastro sem equipe implícita, atribuição válida e limite/deduplicação. A fixture compartilhada ganhou um setor sintético válido para os fluxos antigos, sem mudança de permissões de produção. 156/156 direcionados e **1.079/1.079 totais**, zero falhas, com format, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados. Logs `/tmp/ethra-night-15-baseline-isolated.log`, `/tmp/ethra-night-15-targeted.log` e `/tmp/ethra-night-15-check.log`.

A alteração de UI é somente o envio do responsável e a mensagem de sucesso; não mudou layout. Não foi executado cadastro/abertura/atribuição real para smoke. O perfil atual já teve a recusa sem concessão demonstrada na rodada 13; não foram criadas permissões para forçar um fluxo positivo. Funcionamento hospedado com equipe autorizada permanece para homologação.

Limites: preflight não é transação nem bloqueio distribuído; mudanças concorrentes depois da validação e duas aberturas simultâneas ainda precisam de comando idempotente/controle de concorrência. A referência regulatória manual é validada, mas não escreve o vínculo inverso nem altera status; o fluxo agenda/recepção existente faz sua própria conciliação. A revisão desta rodada não cobre automaticamente o outro caminho de abertura em careOperationsGateway/scheduling. A validação de cada membro reutiliza a política completa; 25 é um teto defensivo, não ensaio de desempenho hospedado. Faltam validação profissional/institucional, idempotência e tratamento de falhas parciais.

Próxima prioridade: retornar ao Cortex Resolver com os impedimentos reais de unidade/perfil/concessão identificados, mantendo orientação com evidência e sem incentivar bypass. Permanecem no backlog abertura por agenda/recepção, concorrência, UX móvel, capacidade e homologação. Provider determinístico, BusinessActions/ClinicalActions OFF, DEMO/Lab e dados reais intocados. Documentação autoritativa remota; exportação local ainda pendente pelo bloqueio Windows anteriormente registrado.

## Rodada 16 — Cortex explica acesso clínico sem abrir o prontuário

Baseline confirmado limpo em 14a6b08f4a1b6151e7b9c650264fdb1f1a6634cf, checkpoint R15 6ab4cfcb2d69587d30144af6, 1.079 testes. Checkpoint pré-lote 6ab4d3e8071b17eb52f4eee6. Alterações observadas são os commits automáticos deste lote; nenhum outro app foi editado.

O Cortex usava um mapeamento de concessão menos preciso que Clinical (escopo sem papel, primeira linha e simulação) e preparava a referência Patient antes de diagnosticar acesso. O gateway clínico posterior continuava sendo a barreira; não foi demonstrado vazamento de narrativa. Também confundia “não consigo abrir a prescrição” com decisão assistencial e não retomava dúvidas de permissão em “E agora?”.

Mudanças:

- Política pura de papel/escopo extraída de Clinical e reutilizada por leitura, entrada e escrita; Cortex recebe cópia gerada/verificada com hash, sem dependência direta entre funções. Preservados os controles específicos de paciente, equipe, autoria e estado.
- hostContext filtra concessões por organização/unidade/usuário/status, projeta somente metadados, limita a 101 para detectar excesso de 100 e revalida vigência e dados retornados. Considera todos os grants compatíveis; preview não recebe ferramentas de paciente.
- scopeKey passa a considerar permissões originais e conjunto vigente. Revogação/mudança que antes podia manter grupos de ferramentas iguais passa a invalidar a continuação.
- Resolver diferencia falta de tela/concessão, cadastro sem narrativa, auditoria sem autoria, simulação e equipe. Indica avaliação administrativa somente quando necessária e link de Administração → Acessos clínicos apenas para quem já tem acesso.
- Consultas de acesso/unidade/navegação/limite clínico descartam referência antes de preparar dados, inclusive em replay de suporte. Validação sintática continua; planos operacionais preservam regras de leitura. Não consulta Patient/ClinicalVisit/ClinicalRecord para explicar o impedimento.
- Quadro local de intenção/alvo/operação e continuações curtas escopadas. Pedidos de dose/diagnóstico/prescrição continuam com profissional. Fato da sessão e orientação documentada permanecem separados; pacote de suporte não carrega pergunta, paciente ou narrativa.

44 testes novos em tests/cortex-access-resolver.test.mjs. O primeiro conjunto reproduziu 40 falhas em 42 casos no baseline; dois cenários adicionais verificam autoria com escopo audit e replay. Avaliação curada: 12/12 variações de acesso com ferramenta/evidência/encaminhamento corretos; 4/4 recusas clínicas; 4/4 continuações de acesso. Isolamento, grant adversarial, projeção/limite, admin/preview, revogação, ausência de metadados e zero leitura de paciente também cobertos. Bateria direcionada inicial: 114/114; suíte completa após os dois casos adicionais: **1.123/1.123**, zero falhas, format, arquitetura, portabilidade, PostgreSQL, typecheck, lint, 26 funções e build aprovados. Logs /tmp/ethra-night-16-baseline.log, /tmp/ethra-night-16-targeted.log e /tmp/ethra-night-16-check.log; verificação final dos documentos/espelho em /tmp/ethra-night-16-check-final.log.

Smoke autenticado somente leitura na prévia CEMAB confirmou “Sou admin e não consigo abrir o prontuário”: ausência de concessão clínica compatível para a sessão administrativa atual, duas fontes e link de revisão autorizado. “E agora?” retomou o diagnóstico. A tela confirmou interpretação local sem envio do texto/referência ao modelo externo; drawer e ações foram conferidos visualmente em desktop. A atualização automática da prévia exigiu repetir a consulta após recarga. Nenhuma ficha de paciente, conta, perfil ou concessão foi alterada, e nenhuma assinatura/abertura real foi executada.

Limites: diagnóstico é de sessão e categoria de operação; não verifica vínculo/estado/autoria de um paciente específico e não declara operação liberada ou incidente resolvido. Corpus finito não comprova compreensão universal. Não existe atomicidade contra revogação concorrente, teste de carga hospedado ou provider externo confirmado. Layout móvel não foi revalidado neste lote. Permanecem 44 avisos conhecidos de schemas legados e aviso de Browserslist, sem regressão nova. Provider efetivo determinístico; BusinessActions/ClinicalActions OFF.

Próxima etapa: retomar acabamento de navegação/assistência (rótulo de homologação ainda indevido na sidebar e unidade truncada), capacidade/limites oficiais e backlog dos caminhos de agenda/recepção. Preparar a consolidação das evidências e limitações antes do horário reservado. Documentos atuais estão no sandbox; cópia local ainda pendente pelo bloqueio Windows já registrado.

## Rodada 17 — unidade legível no celular e capacidade documentada

Baseline limpo: checkpoint R16 6ab4d6ef6a845e3a2bcdbafe, commit 16fa096862207b145f5fe49b814fd356091e62ed, 1.123 testes. Checkpoint antes deste lote: 6ab4d7a392e249a6a0383f42. Sem alterações concorrentes observadas fora do lote.

Topbar passou a organizar unidade e ações em duas linhas abaixo de xl, reservando largura ao seletor e mostrando o nome completo da unidade abaixo. A seta fica dentro do campo; descrição acessível, foco e transição condicionada a movimento preservados. No celular o seletor aumentou de 78 para 290 px. Cabeçalho de 358 px e tablet de 753 px não apresentaram excesso de largura. No desktop permanece uma linha. Não mudou seleção, autorização ou carregamento de dados. Assistência agora usa “Preparação” no menu, coerente com a ausência de homologação.

QA visual na prévia autenticada CEMAB/Conformidade em celular, tablet e desktop. Menu abriu com Enter, fechou com Escape e restaurou foco; grupo assistencial e rota ativa conferidos. Preview voltou a desktop. Nenhuma unidade, persona, permissão, conta ou registro real foi alterado. Não se acrescentaram testes espelhando CSS: 66 testes existentes de navegação/unidade/UX passaram em /tmp/ethra-night-17-targeted.log. Cadeia completa aprovada em /tmp/ethra-night-17-check.log: format, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções, **1.123/1.123 testes** e build. Zero falhas; permanecem avisos conhecidos de schemas legados e Browserslist. Nenhuma capacidade de servidor é inferida desta suíte.

Relatório de capacidade atualizado com fontes primárias Base44 e plano Builder confirmado na UI. Cotas: 250 mensagens e 10.000 integrações; 247,33 e 33 usadas às 08:06 UTC; renovação indicada em 08/10 às 12:00 UTC. Limite de 5.000 por requisição não é limite de cadastros. Leituras/escritas comuns não gastam créditos de integração. Helpers privados do ETHRA impõem 20 MiB por arquivo; limites gerais de UploadFile não foram extrapolados para UploadPrivateFile. Não houve teste de upload/carga, compra, resgate ou mudança de plano. Quantidade de contas, usuários simultâneos e QPS permanecem sem medição/garantia.

Próxima etapa: revisão pontual do caminho de agenda/recepção, sem reestruturação extensa, e consolidação da matriz clínica/capacidade antes de 10:20 UTC. O provider continua determinístico, BusinessActions/ClinicalActions OFF. DEMO e Lab intocados. Cópia local dos relatórios continua pendente do bloqueio Windows anteriormente registrado; documentação autoritativa está em /app/docs.

## Rodada 18 — recepção autorizada e equipe validada

Baseline limpo: checkpoint R17 consolidado 6ab4daaba2966a3822bf2268, commit 05f1b4399b74194f7bf854bf75939639c0040125, 1.123 testes. Checkpoint pré-lote 6ab4dc4e44655a3390a84615. Não foram observadas alterações concorrentes fora deste lote.

O caminho de agenda/recepção ainda aceitava admin sem concessão e designava conta de profissional sem revalidar perfil/grant. Também podia ligar episódios conflitantes, criar outro episódio para marcação concluída sem vínculo e projetar in_progress como completed. O primeiro conjunto reproduziu **29 falhas em 46 casos** no baseline; nove casos adicionais foram acrescentados para cache legado, revogação, break-glass, estados parciais/duplicidade e projeção da conta responsável.

Mudanças:

- check_in usa sessão/unidade e concessão clínica real antes de consultar paciente/marcação ou cache de comandos. Exige screen.attendance + attendance.manage, papel/escopo registration/registration ou autoria/unit. Auditoria, billing com unit, escopo care_team e simulação não substituem autorização do balcão. Superadmin conserva administração global, mas precisa de grant real para o ato de recepção; break-glass não autoriza mutação.
- Concessão compatível pode ser a segunda linha; vigência e recorte são conferidos. Excesso de 100 grants falha para revisão. Código compartilhado de Clinical é gerado para o empacotamento local da função e verificado na cadeia de arquitetura, assim como unitAccess; sem imports entre gateways.
- Conta do profissional responsável é consultada com campos mínimos/limite 2; perfil, unidade e autoria vigente são revalidados. Cadastro não é incluído automaticamente como equipe. A concessão care_team permite designação do profissional já autorizado pelo operador cadastral; não comprova habilitação no conselho.
- Consulta inversa de ClinicalVisit limitada a 2 e metadados. Ponteiros divergentes, estados inesperados e marcação já recepcionada sem episódio exigem conciliação, antes de escrita de negócio. Recuperação de in_progress projeta in_service; não conclui assistência.
- Resposta nova e replay legado usam lista explícita de campos operacionais; texto livre não vai à resposta. Comando concluído com grant ou permissão revogados é recusado antes de ler o cache. Não houve expurgo de comandos antigos.

55 testes novos em tests/care-reception-access.test.mjs. **109/109 direcionados**, **1.178/1.178 totais**, zero falhas; format, arquitetura/espelhos, portabilidade, PostgreSQL, typecheck, lint, 26 funções e build aprovados. Logs /tmp/ethra-night-18-baseline.log, /tmp/ethra-night-18-targeted.log, /tmp/ethra-night-18-targeted-final.log e /tmp/ethra-night-18-check.log. Validação apenas em fixtures/handlers isolados; não houve cadastro, check-in, assinatura, fila ou mudança de permissões em dados reais. UI não foi alterada; seu consumidor foi conferido e utiliza os campos preservados. Não foi executado fluxo real de escrita para smoke.

Riscos residuais: preflight não é transação; revogação concorrente, recuperação de múltiplas escritas e histórico de comandos ainda exigem revisão. Senha/fila e determinados vínculos de regulação são conferidos tarde no fluxo legado; completar preflight na próxima rodada. Demais ações e leituras de careOperationsGateway ainda mantêm bypass administrativo e validação de escopo sem papel; revisar sem quebrar o agregado operacional de presença já autorizado do Cortex. CareOperationsPage ainda tem título Homologação incorreto, reservado para correção visual. Não declarar auditoria integral de Clinical/Operação concluída.

Próxima etapa: testar divergências de senha e regulação antes da primeira escrita, corrigir somente o lote reproduzido e manter cronograma de consolidação a partir de 10:20 UTC. Provider Cortex continua determinístico; BusinessActions/ClinicalActions OFF. DEMO/Lab e dados institucionais intocados; docs remotos autoritativos, exportação local pendente pelo bloqueio Windows anteriormente documentado.

## Rodada 19 — preflight de fila/regulação e retomada da recepção

Baseline limpo: checkpoint R18 6ab4de5873d78addef3b504b, commit 1401b4c0bd05e30119168f2b0ff58a726fa8d20d, 1.178 testes. Checkpoint pré-lote 6ab4e0c76b02dbd806055b7b. Não foram observadas alterações concorrentes fora deste lote.

O check-in validava senha depois de criar episódio/atualizar marcação; guia era copiada sem nova conferência e regulação com outro episódio só falhava na conciliação final. Retomada de senha órfã dependia de reenviar queueId. O primeiro conjunto confirmou **28 falhas em 43 cenários** no baseline; a fixture incluiu mira_status obrigatório antes dessa medição final. Mais oito cenários foram acrescentados para origens ausentes, estado attended, guias e pontos específicos de falha.

Mudanças:

- receptionPreflight valida origem do episódio, guia, regulação, senha e fila antes de escrita de negócio. Divergência de paciente/organização/unidade, ponteiros conflitantes, multiplicidade e senha encerrada sem vínculo não seguem para mutação. CommandExecution pode registrar tentativa/falha, sem novo atendimento.
- Metadados de referências têm filtro por ID/organização/unidade, limite 2, projeção mínima e revalidação do resultado. Patient não carrega CPF/CNS/nome/narrativa para esta etapa. Regulação é relida com projeção e guardas antes da atualização final.
- Recuperação encontra senha pelos ponteiros de marcação/episódio ou pelo comando/vínculo de origem. Se houver somente uma e ela for compatível, completa evento e referências sem reemitir; não precisa reenviar escolha de fila. Fila diferente ou duas senhas exigem conciliação.
- queue.manage é exigida para criar/vincular/retomar emissão, mesmo quando o ID de fila não veio no body. Resposta continua minimizada. Senha já plenamente vinculada pode ser reutilizada sem modificar seus dados.
- Guia pending permanece pending; used só é aceita na recuperação de episódio existente com origem compatível. Não há autorização/consumo automático nem decisão assistencial. Origem attended sem episódio e guia/regulação divergente do episódio são recusadas.

**51 novos testes**, **160/160 direcionados**, **1.229/1.229 totais**, zero falhas. Onze pontos de falha artificial: criação do episódio, ponteiros da marcação, criação/vínculo da senha, evento da fila, atualização do episódio, regulação/evento, auditoria e conclusão do journal. Todos retomaram com um episódio e uma senha nos cenários sequenciais. Logs /tmp/ethra-night-19-baseline.log, /tmp/ethra-night-19-targeted.log, /tmp/ethra-night-19-targeted-final.log e /tmp/ethra-night-19-check.log. Format, arquitetura/espelhos, portabilidade, PostgreSQL, typecheck, lint, 26 funções e build aprovados; avisos conhecidos de schemas legados/Browserslist persistem.

Nenhuma UI mudou e nenhuma chegada, senha, guia, registro clínico ou permissão institucional foi criada/alterada. Validação isolada de handlers com fixtures; sem smoke real de escrita. Preflight não é transação/reserva, e createOnce não oferece exclusão distribuída. Alteração concorrente depois da conferência, locks/constraints e demais ações/leituras do gateway continuam pendentes. Não se declara integridade universal, homologação externa ou capacidade hospedada.

Próxima prioridade: conferir a política legada das demais ações/leituras operacionais, separando o agregado autorizado de presença do Cortex dos dados identificáveis de pacientes. Corrigir rótulos de homologação restantes em lote visual e preparar consolidação a partir de 10:20 UTC. Provider determinístico; BusinessActions/ClinicalActions OFF; DEMO/Lab e dados institucionais intocados. Relatórios autoritativos em /app/docs; exportação local ainda pendente do bloqueio Windows registrado.

## Rodada 20 — autorização das demais operações assistenciais

Baseline limpo R19: checkpoint 6ab4e3d0a7e77f67280e17d0, commit 509e4cfbbc880e43303ec7284ba70f8e2dde8a1c, 1.229 testes. Checkpoint pré-lote 6ab4e59a708875381f49be8c. Não foram observadas alterações concorrentes fora dos arquivos desta rodada.

A política legada, fora de check_in, aceitava administrador sem ClinicalAccessGrant e verificava escopo sem validar papel. Simulação e organização declarada também não eram conferidas para esses acessos. Reprodução inicial: **46 falhas em 73 testes**. Acrescentados 27 cenários para todas as 19 combinações de área/comando restantes, permissões de origem, respostas excessivas do adapter, limites e auditoria.

operationalAccess.ts agora aplica sessão/unidade central, permissão da área e permissão de escrita quando necessária, antes de leitura identificável ou cache de CommandExecution. Exige grant real e vigente com papel/escopo compatíveis. Autoria/unit pode operar; auditor/unit pode ler, mas não escrever; care_team e audit não autorizam balcão hospitalar. Cadastro, faturamento e regulação precisam dos pares correspondentes e das permissões de origem da política clínica. Nenhum perfil ou grant institucional foi alterado.

A proteção cobre workspace, busca de pacientes, histórico, projeção Cortex e todos os comandos, mantendo check_in na política de recepção já validada. Repetição de comando concluído revalida acesso antes de ler cache. Simulação não toma emprestado o acesso de admin. Organização explícita incompatível é recusada. list_units retorna somente unidades com vínculo aplicável e grant compatível, inclusive para admin; sem concessão retorna lista vazia, sem ler pacientes.

Consulta de grants por usuário/organização/unidade selecionada solicita apenas metadados e no máximo 101 para detectar excesso de 100. Listagem de unidades solicita até 1.001 para detectar excesso de 1.000 no conjunto, mantendo limite de 100 por unidade. Resultados fora de usuário/tenant/unidade ou vigência são descartados; excesso falha com orientação administrativa, sem lista parcial. Esses limites são proteções da consulta, não capacidade de usuários.

A consulta cortex_census conserva sua política separada de presença operacional agregada, sem identidade/narrativa e com auditoria obrigatória. Administrador real continua obtendo esse agregado, sem ganhar acesso identificável. Nenhuma nova tool ou mutação foi adicionada ao Cortex.

**100 testes novos**, **292/292 direcionados**, **1.329/1.329 totais**, zero falhas. Cadeia completa aprovada: format, arquitetura/espelhos, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções, npm test e build. Logs /tmp/ethra-night-20-baseline.log, /tmp/ethra-night-20-targeted.log, /tmp/ethra-night-20-targeted-final.log e /tmp/ethra-night-20-check.log. Avisos conhecidos de schemas legados e Browserslist permanecem. Testes usaram exclusivamente handlers isolados/fixtures; nenhuma escrita operacional, cadastro ou concessão real foi executada. Sem alteração visual nesta rodada.

Riscos residuais: common.accessFor permanece somente no caminho agregado; não representa autorização para dados identificáveis. Ainda falta revisar paginação/projeção completa dos workspaces, busca de pacientes que hoje lê recorte amplo, minimização de textos operacionais livres, auditoria específica de histórico/projeção e autorização dos demais gateways como fila, regulação e billing. A conferência não é transação contra revogação concorrente. Não declarar auditoria integral assistencial concluída.

Próxima etapa: correção delimitada de busca/paginação e revisão dos rótulos de preparação, mantendo fechamento a partir de 10:20 UTC. Provider determinístico, BusinessActions/ClinicalActions OFF. DEMO/Lab intocados. Documentos remotos autoritativos; cópia local segue pendente do bloqueio Windows anteriormente registrado.

## Rodada 21 — busca operacional limitada e literal

Baseline limpo R20: checkpoint 6ab4e73e37f85fbf88edb176, commit 09ee5f156904603f543bad4333cc3f2070d0ee30, 1.329 testes. Checkpoint pré-lote 6ab4ea1c7d9f3cd77245a8dc. Nenhuma alteração concorrente fora do lote observada.

A busca operacional lia até 10.000 cadastros por páginas de 250 antes de filtrar em memória e devolver 30, sem busca tolerante a acento. Resultado amplo do adapter não era revalidado. Reprodução inicial: **24 falhas em 39 cenários**. A tela também ignorava o indicador more.

Mudanças:

- Patient.filter recebe organização/unidade/status e filtro literal no servidor em nome, nome social e prontuário. Uma chamada solicita 31 identidades mínimas para exibir 30 e informar more/complete. CPF, CNS, telefone, endereço e narrativa não são solicitados nem retornados. Nenhum fallback varre cadastros se a consulta falhar.
- A regra de maiúsculas/acentos/escape literal já usada no PEP foi extraída para patientSearchPattern.ts, espelhada no gateway operacional pelo gerador existente e conferida em check:architecture. A política de busca clínica permaneceu igual; não se duplicou fonte de verdade editável.
- Query exige texto de até 128 caracteres; menos de dois não consulta Patient. Expressões como .\* e [abc] são literais. Resposta não-array, acima de 31, IDs ausentes/duplicados, paciente fora do tenant/unidade/status ou sem correspondência são recusados com 409 antes de auditoria/resposta.
- Auditoria registra somente IDs exibidos e área; falha na gravação impede devolver resultados. Consulta vazia após filtro é auditada sem guardar o texto digitado. Concessões continuam revalidadas antes da busca, inclusive quando query é curta.
- CarePatientPicker mostra busca em andamento e orientação explícita de refinamento quando há mais de 30. O resultado só aparece se corresponder à query/área/unidade/scopeKey atual, além do cancelamento lógico existente. O seletor é remontado por esse contexto para descartar também o texto/identidade do campo antes de pintar a nova unidade/persona. Erros têm associação acessível; resultados têm foco de teclado. Não há cache de identidades persistente.

**39 testes novos**, **237/237 direcionados**, **1.368/1.368 totais**, zero falhas na cadeia final. Fixture de 801 cadastros localizou o nome com/sem acento em uma consulta; fixture de 5.000 correspondências retornou 31 do adapter e exibiu 30, com incompletude explícita. São testes em memória, não carga ou latência hospedada. Regex no servidor ainda pode exigir avaliação de índices; não há promessa de escala ilimitada.

A primeira cadeia geral detectou um problema de fechamento documental da R20: dois hashes de docs do Cortex haviam ficado desatualizados depois de incluir arquitetura/playbooks. generatedKnowledge foi regenerado pelo script existente (somente dois hashes mudaram); a cadeia completa voltou a passar. O erro está em /tmp/ethra-night-21-check.log; validação corrigida em /tmp/ethra-night-21-check-final.log e, após ajustes acessíveis finais, /tmp/ethra-night-21-release-check.log. Não ocultar esse desvio nem considerar apenas format suficiente para docs indexados.

QA visual na prévia principal CEMAB: abriu-se apenas o formulário, digitou-se texto fictício de busca, observou-se carregamento e negativa esperada por ausência de grant. Campo e erro conferidos em desktop/celular, com largura adaptada; nenhuma confirmação de registro. A busca com resultados positivos/31 itens foi validada nas fixtures, não com pacientes reais. Não houve teste interativo de troca de persona ou corrida entre respostas. O editor perdeu resposta ao fechar o formulário de teste; recarregar a prévia restaurou a página, sem formulário pendente, e o tamanho desktop foi restabelecido. Nenhuma concessão, atendimento ou dado de negócio foi gravado para QA.

Pendências: paginação/projeções de workspaces, auditoria de histórico/projeção e gateways adjacentes; rótulo Homologação remanescente, abertura de comandos sem workspace e exibição de ID bruto de unidade ainda merecem acabamento. O resultado ser limitado não prova índice nem capacidade de servidor. Provider determinístico, BusinessActions/ClinicalActions OFF, DEMO/Lab intocados. Fechamento reservado a partir de 10:20 UTC; cópia local continua pendente do bloqueio Windows registrado.

## Rodada 22 — contexto e disponibilidade das telas assistenciais

Baseline R21 limpo: checkpoint 6ab4ed45f8db836b542cf7e9, commit 1f627310672521eef6b17668f1e48132d8bceadf, 1.368 testes. Checkpoint pré-lote 6ab4eec3f6c3763ea49958ae. Diferenças conferidas contra o baseline; não foram observadas mudanças concorrentes fora do lote.

A reprodução visual anterior abriu Novo agendamento sem workspace autorizado. O cabeçalho e o contrato do workspace ainda afirmavam Homologação. A renderização inicial também aceitava workspace de outra unidade até a limpeza por efeito. Na reprodução isolada, 11/14 testes de UI e 5/5 testes de contrato falharam. O primeiro ensaio SSR exigiu corrigir o harness para isolar a leitura de window do utilitário de classes; os números de baseline são da execução corrigida, não desse erro de infraestrutura de teste.

- CareOperationsPage só habilita comandos com escopo ativo, unidade e área correspondentes, workspace completo, permissão aplicável, ausência de simulação e carregamento concluído. Guards também existem nos handlers; o gateway continua sendo a autoridade. Lista indisponível não aparece como lista vazia válida. Resultado incompatível não é renderizado, nem por um primeiro paint.
- Subárvore é remontada por scopeKey/unidade/área: campos, filtros, histórico e formulário anterior são descartados na troca. Respostas de gravação/histórico não atualizam a página desmontada; a última consulta de histórico prevalece. Hook impede novo reload após desmontagem e invalida leituras pendentes. Trava local síncrona evita dois envios pelo mesmo formulário antes do rerender; não é exclusão distribuída nem cancelamento de comando já enviado.
- Cabeçalho usa Preparação local; aviso distingue validação institucional, homologação externa e liberação para produção ainda não comprovadas. Workspace devolve homologation=false e readiness=local_preparation nas cinco áreas. Unidade no formulário usa código/nome, sem ID bruto; histórico tem descrição de consulta, sem instrução de salvar.

**28 novos testes**, **28/28 direcionados** e **1.396/1.396 totais**, zero falhas. Cadeia final completa em /tmp/ethra-night-22-release-check.log: format, arquitetura/espelhos, portabilidade, PostgreSQL, typecheck, lint, 26 funções, npm test e build. Primeira cadeia intermediária passou com 1.395 antes de adicionar o caso de escopo ativo revogado. Logs adicionais: /tmp/ethra-night-22-baseline.log, /tmp/ethra-night-22-ui-baseline.log e /tmp/ethra-night-22-targeted.log. Testes incluem renderização SSR da página com fronteiras isoladas, chaves de remount, cinco contratos de workspace e promises controladas do hook para conclusão/rejeição após desmontagem. Harness não é teste de concorrência real do React/navegador.

Prévia do app principal, CEMAB, administrador real sem grant assistencial: carregamento e negativa mantiveram Novo agendamento/Nova oferta/Novo recurso desabilitados. Aviso, campos e erro conferidos em desktop e mobile; largura móvel 358 px e scrollWidth 358 px. Tab de Buscar alcançou o campo de data com foco visível. Nenhum formulário de negócio foi confirmado, nenhuma concessão foi alterada. Caminho positivo e troca de contexto foram testados em isolamento; não se fabricou grant para QA hospedado. Tamanho desktop restabelecido ao concluir.

Riscos pendentes: paginação/projeção de workspaces e auditoria específica de histórico/projeção; gateways adjacentes; locks e revogação concorrente; teste interativo de contexto com contas assistenciais autorizadas em ambiente isolado. Não há nova medição de capacidade hospedada, homologação ou integração externa. Provider Cortex determinístico, BusinessActions/ClinicalActions OFF; DEMO/Lab e cadastros institucionais intocados. Próxima rodada: manter lote pequeno e reservar a partir de 10:20 UTC para fechamento, relatório e verificações. Documentos autoritativos remotos; exportação local permanece pendente do bloqueio Windows registrado.

## Rodada 23 — histórico e projeção operacional minimizados e auditados

Baseline R22 confirmado limpo: checkpoint 6ab4f29f5392eb2472d08abf, commit 2c75a1b2d0440e704d468e5f40ef3fd79db4482f, 1.396 testes. Checkpoint pré-lote 6ab4f3b5225c6df1a374e405. A revisão não encontrou alterações concorrentes fora do lote.

history e cortex_projection não registravam auditoria própria da consulta. Histórico carregava registro de origem completo e devolvia summary/references/command_id brutos; projeção não reprojetava nem revalidava o resultado do adapter e pedia colunas desnecessárias às respostas atuais. Reprodução confirmou **37 falhas em 40 testes**. Mais 17 cenários foram adicionados após a correção.

- Novo readViews.ts concentra apenas essas duas leituras. operationalContext continua exigindo grant/permissões reais antes de qualquer dado identificável; nenhuma ampliação administrativa. Cada página tem projeção explícita, limite até 250 e revalidação de organização, unidade, ID, unicidade e tipo. Campos extras são descartados; retorno não-array, página excessiva, objetos aninhados e divergências não seguem para resposta. Quantidades são números finitos não negativos.
- Projeção Cortex mantém somente colunas efetivamente usadas por careTools. Não lê patient_id, procedure_name/narrativa ou equipment_asset_ids. Presença agregada cortex_census permanece no caminho separado já validado. Uma consulta completa exige no máximo 2.000 linhas; +1 detecta excesso, sem total parcial.
- Histórico valida o registro pai com metadados/limite 2, sem narrativa do episódio. Eventos retornam ID, referência, autoria, data, ação e estados; summary/references/command_id livres não são consultados nem retornados. Histórico de leito inclui ocupações comprovadamente ligadas ao mesmo leito/unidade, sem identidade/motivo do paciente. Eventos diretos e vinculados compartilham teto 2.000; duplicidade entre grupos é recusada. Ordenação final usa instante e ID.
- CareOperationEvent, já existente, recebe care_history_read ou care_cortex_projection_read antes da resposta. Log contém apenas área, alvo/entidade, contagens, autor e instante; não copia corpo da consulta, linhas retornadas ou texto livre. Falha no registro da auditoria impede qualquer retorno de eventos/linhas. Erro inesperado de leitura agora orienta atualizar a consulta, sem sugerir repetir comando de negócio.

**57 novos testes**, **165/165 direcionados**, zero falhas em /tmp/ethra-night-23-targeted-final.log. Incluem as cinco áreas, falha de auditoria, ausência de grant, escopo/ref divergentes, campos extras, tipo aninhado, referência malformada, 0/250/2.000/2.001 linhas, páginas repetidas, histórico de ClinicalVisit sem narrativa e ocupação/saída/higienização preservadas. Baseline em /tmp/ethra-night-23-baseline.log. Resultado da cadeia geral será registrado no fechamento abaixo. Somente fixtures/handlers isolados; nenhum dado real de negócio, concessão ou operação assistencial foi criado/editado para teste.

Sem alteração de layout nesta rodada: campos consumidos pela lista de histórico e pelas tabelas do Cortex foram conferidos no código; o bloco opcional de summary passa a não ser preenchido. Leitura positiva com conta assistencial hospedada não foi forçada, e não se criou grant para QA. Não afirmar smoke positivo real ou auditabilidade integral dos demais gateways.

Riscos residuais: leituras não formam snapshot/transação contra concorrência; índices/custo do provedor não foram medidos; workspaces amplos, textos operacionais livres nos outros caminhos, gateways adjacentes e minimização de caches antigos continuam pendentes. Não há alteração de capacidade contratual, homologação ou provider. Cortex determinístico e ações OFF. DEMO/Lab intactos. Fontes indexadas do Cortex serão regeneradas antes da cadeia geral; fechamento da noite reservado a partir de 10:20 UTC. Exportação local segue pendente do bloqueio Windows documentado.

Fechamento R23: **1.453/1.453 testes aprovados**, zero falhas; format, arquitetura/espelhos/índice Cortex, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções e build aprovados em /tmp/ethra-night-23-check.log. Os dois hashes de docs indexados foram regenerados antes dessa cadeia. Avisos conhecidos de schemas legados e Browserslist persistem. Após este registro documental, formatação e arquitetura foram reconferidas; não houve mudança de código posterior à cadeia geral.

## Rodada 24 — consolidação da manhã

Baseline R23 limpo confirmado: commit 22ed208e057d670dc72764560c53f6411830c1d5, checkpoint 6ab4f5ab04ecbeea65627221; checkpoint pré-consolidação 6ab4f8bdb90609f0c72b32cb. Nenhuma mudança funcional nesta rodada. Criado docs/ETHRA_MORNING_DELIVERY_2026-09-24.md com resultados por módulo, UX, capacidade, Cortex, matriz PEP/SUS/SES-GO, riscos e próximos passos.

Avaliação específica Cortex: 139/139 testes, zero falhas, 1799,324393 ms no runner isolado; 18/18 no grupo operacional. Não é latência de provider/produção. A leitura posterior do log histórico R23 em /tmp retornou ENOENT; logs temporários não são arquivo permanente de evidência. Verificação final será resumida em documento persistente.

Tentativa local às 10:14 UTC continuou bloqueada por UnsupportedOperation do executor Windows: restricted-token sandbox não consegue aplicar split writable root sets e recusa executar unsandboxed. Não houve contorno. Relatório remoto preservado; cópia atual em outputs ainda não confirmada. Provider determinístico, ações OFF, DEMO/Lab e dados reais intocados. Fechamento documental antes do limite de 11:00 UTC; nenhuma reestruturação iniciada.

## Verificação final da consolidação

Em 24/09/2026, a cadeia completa npm run check concluiu com exit 0: formatação, arquitetura e espelhos, portabilidade, modelo PostgreSQL, typecheck, lint, 26 funções, 1.453/1.453 testes (zero falhas/cancelamentos/ignorados) e build. Runner de testes: 19.696,686729 ms; execução total observada: 54.266 ms. Tempos do sandbox, não de produção. Log temporário: /tmp/ethra-night-24-final-check.log; este resumo é persistente. Nenhuma mudança funcional após R23.

A tentativa direta de salvar o relatório por apply_patch em outputs também falhou (Failed to write file). Não foi confirmada cópia local atual; relatório permanece remoto. Encerramento da automação será confirmado separadamente pela ferramenta; falha inicial de atualização parcial pediu name/prompt/rrule, sem comprovar pausa.
