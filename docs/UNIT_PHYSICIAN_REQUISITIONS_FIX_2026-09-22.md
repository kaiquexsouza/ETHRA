# Correção de unidade, jornada médica e navegação de requisições

**App:** ETHRA Governança / ETHRA Hospital OS — `6a9ff99e32235f3b1cc25f96`.
**Solicitação:** aplicar o texto de correções enviado pelo usuário, sem recriar módulos nem alterar dados institucionais.
**Checkpoint anterior:** `fe26d59bf5fcecf180435a8b14fed7bf469fdefd`.

## 1. Causa confirmada do falso bloqueio de unidade

Foram consultados apenas metadados mínimos de Unit e User. As duas unidades ativas consultadas apontam para o mesmo identificador de organização, mas a conta administrativa consultada contém a string **“Superadmin ETHRA”** no campo organization_id. O gateway da caixa de entrada filtrava Unit.organization_id por esse texto mesmo para um administrador global. O seletor do topo, por outro lado, conseguia listar as unidades pela política administrativa existente. Assim, uma unidade visível no topo era negada pelo inbox.

O cadastro real da conta não foi editado. A correção usa a política já existente do produto: o administrador autenticado global consulta unidades de organizações ativas; operadores comuns precisam de organização/perfil válidos e vínculo UserUnit ativo. O texto de um campo organizacional não promove usuário nem comprova acesso. A simulação visual continua sendo a sessão administrativa com experiência restritiva, não uma autenticação como outro funcionário.

Também foi confirmada a divergência do frontend: Warehouse mantinha unidade local, um segundo seletor e fallback para a primeira unidade, enquanto a caixa setorial seguia o seletor global. Essa combinação foi eliminada no Almoxarifado.

### Correção aplicada

`processInboxGateway/unitAccess.ts` concentra sessão, perfil, organizações/unidades ativas e vínculo de unidade. `scripts/sync-unit-access.mjs` mantém cópias idênticas dentro dos gateways que precisam da política, pois a plataforma empacota cada função separadamente. O teste de regressão detecta divergência entre essas cópias.

A nova consulta `list_units` do inbox retorna o conjunto efetivamente autorizado. `ActiveUnitProvider` compartilha essa seleção com Topbar, Warehouse e SectorInboxProvider. A preferência local tem proprietário por usuário e distingue seleção vazia de consolidação explícita. Ela não autoriza acesso.

O Almoxarifado mantém o seletor do topo e identifica passivamente a unidade na área interna. Não seleciona outra unidade silenciosamente. A seleção “Todas as unidades autorizadas” permanece disponível para rotinas que suportam consolidação, mas o Almoxarifado pede uma unidade concreta. Preferência inválida, acesso negado, carregamento e falha de API não geram indicadores zero.

Consultas antigas são descartadas após mudança de unidade/perfil; os caches usam contexto de usuário/unidade/experiência. Logout limpa a preferência e o cache. Troca de usuário também limpa o cache. A ponte para eventos antigos de unidade valida a preferência e evita que o modo consolidado obsoleto prevaleça sobre uma seleção concreta.

`inventoryWorkspaceGateway` retorna os dados da unidade conferida no servidor. Solicitante sem gestão/consulta de estoque recebe apenas suas requisições, os itens correspondentes e referências mínimas para solicitar; não recebe saldos, custos, movimentos, inventários ou requisições de colegas. O fluxo de gravação de requisições também verifica unidade de origem/destino e unidade do pedido antes de aprovar/finalizar. Assinaturas e andamentos existentes foram preservados.

## 2. Home médica pelo login e cadastro profissional

A entrada real do médico é Dashboard → PersonaDashboard. Foi criada uma ramificação própria antes dos hooks administrativos, evitando carregar dados de contratos/processos para depois renderizar a home clínica.

`PhysicianDashboard` e `PersonalClinicalHome` apresentam saudação, identidade, unidade e filas. O PEP reutiliza a apresentação. `clinicalGateway/physicianHome.ts` verifica sessão, permissão clínica, unidade, concessão vigente e cadastro profissional por **HealthProfessional.user_id**, nunca por nome ou identidade informada pelo cliente.

Para um médico, deve haver um único cadastro profissional ativo associado ao login e ao menos um vínculo assistencial válido no contexto da unidade. Ambiguidade, falta de cadastro ou vínculo fora da vigência são mostradas como pendência de configuração, não como fila vazia. Vínculos mantêm as verificações existentes de prestador, especialidade e contrato quando aplicável.

### Apresentação do nome

Foram acrescentados campos opcionais `display_name` e `salutation` ao HealthProfessional, com edição no cadastro profissional existente. O nome configurado é preservado, incluindo acentos. O tratamento permite Dr., Dra. ou neutro; não é inferido do nome ou sexo. Quando o nome já inclui tratamento, não é duplicado. Nenhum profissional fictício chamado Júlio ou Ana foi criado na base institucional.

Unit possui campo opcional `time_zone`, editável no cadastro de unidades. Na ausência de fuso válido, usa-se o fallback documentado America/Sao_Paulo. A saudação muda nos intervalos autorizados pelo usuário: 05:00–11:59 bom dia; 12:00–17:59 boa tarde; 18:00–04:59 boa noite. O relógio atualiza a saudação sem refazer a consulta de pacientes.

### Listas e indicadores

Os episódios `open` criados pela recepção passam a integrar os abertos junto com `in_progress`, sem migração de status. “Aguardando” usa evidência de chegada da marcação; “em atendimento” usa estado correspondente existente. Episódios abertos sem essa evidência continuam identificados como abertos, sem presumir início do atendimento.

A atribuição considera responsável, equipe e referências profissionais/agenda válidas. Acesso amplo à unidade não transforma todos os atendimentos em “meus”. Contagem de episódios e pacientes únicos é separada. A visão autorizada da unidade é um total distinto, nunca uma lista de pacientes de terceiros rotulada como própria.

A home inclui abertos, aguardando, em atendimento, agenda de hoje e concluídos em período selecionável. As listas são paginadas. Cada episódio tem link com patientId, visitId e unitId; duas passagens do mesmo paciente não são fundidas. Marcação sem episódio correspondente não cria um atendimento ao ser exibida.

O campo de indicador foi alinhado para `without_signed_record`. Rascunhos não contam como registro assinado. As listas não transportam narrativas clínicas, CPF/CNS completos ou conteúdo integral de resultados. Falha de carregamento não é exibida como zero pacientes.

### Simulação administrativa

Selecionar Médico em “Visualizar como...” retorna explicitamente uma prévia neutra: a sessão permanece administrativa, sem assumir um médico real, título profissional ou lista de pacientes de outro usuário. A identidade pessoal médica aparece no login com vínculo profissional válido. A tela explica essa diferença; não há impersonação nova nesta entrega.

## 3. Uma navegação de estoque por perfil

Para administrador e equipe do estoque, o menu lateral mantém **Estoque / Almoxarifado**. Requisições permanece como área interna, preservando InventoryRequest e os estados/assinaturas existentes.

Para solicitante restrito, a mesma área aparece como **Minhas requisições**, já no recorte de solicitação/acompanhamento. Não há uma segunda entrada equivalente nem acesso a saldos/custos por conveniência visual.

A rota antiga `/requisicoes` continua como alias para `/almoxarifado?tab=requests`. Os atalhos e a busca usam esse destino canônico. A aba é derivada da URL; mudar a aba atualiza o endereço. Recarga e voltar/avançar preservam a área, e um efeito não força mais retorno para a aba anterior. Parâmetro inválido ou não permitido é normalizado sem abrir uma área proibida.

A caixa de entrada setorial foi mantida em resumo recolhível nas áreas internas. Recolher/abrir o resumo não marca solicitações como lidas. Notificações e recibos de leitura não foram removidos.

## 4. Validações e alcance da evidência

A sequência integral `npm run check` passou com **443/443 testes**, **25/25 bundles**, typecheck, lint, arquitetura, portabilidade e build frontend. Inventário: **381 arquivos de fonte, 49 services, 129 schemas e 55 rotas protegidas**. Os schemas existentes foram estendidos apenas com campos opcionais; não foi criado outro estoque, cadastro de paciente ou outra organização.

Foram acrescentados 37 testes de regressão para unidade administrativa textual, vínculos negados, respostas mínimas do solicitante, unidade concreta, preferências por usuário, horários e nomes, identidade médica, estados open/in_progress, rascunhos, pacientes de outros médicos, preview e navegação única. Fixtures antigas foram atualizadas para incluir Organization/Profile/UserUnit válidos; testes de navegação foram ajustados à decisão expressa de retirar a entrada duplicada, não para encobrir falhas.

A suíte `check-three-corrections-ui.mjs` usa **AuthProvider, Topbar, ActiveUnitProvider, SectorInboxProvider, Warehouse, PersonaDashboard/PhysicianDashboard e gateways reais**, substituindo apenas transporte/banco por fixtures em memória. CriticalAlerts, alheio ao escopo, é isolado. A navegação do PEP é verificada pelo link; a edição clínica integral não é executada nessa suíte.

Dez grupos de verificação passaram: administrador HMIAB, resposta atrasada após troca de unidade, seleção inválida/consolidada, URL/aba/histórico, simulação do Almoxarifado, solicitante restrito, home médica/episódios, falha e recuperação, preview sem impersonação e logout. Oito combinações responsivas cobrem computador 1440×1000 e celular 390×844, claro/escuro, nas experiências administrativa e médica. Não houve erro JavaScript nem transbordamento horizontal de página nos cenários. O teste encontrou e corrigiu uma largura rígida do seletor no topo que causava overflow no desktop.

A suíte anterior de inbox foi adaptada à nova dependência de unidade e passou em quatro cenários desktop/celular, claro/escuro, preservando abertura de pop-up, indicação de nova, leitura apenas no detalhe, nova chegada e estado de erro.

```bash
npm run check
node scripts/sync-unit-access.mjs --check
ETHRA_PLAYWRIGHT_MODULE=/caminho/para/playwright node scripts/check-three-corrections-ui.mjs
ETHRA_PLAYWRIGHT_MODULE=/caminho/para/playwright node scripts/check-sector-inbox-ui.mjs
```

Os testes de navegador bloqueiam rede fora do servidor isolado e registraram **zero gravações operacionais**. Não usaram a sessão institucional hospedada, pacientes reais ou credenciais de profissionais. As capturas/report.json permanecem em diretório temporário privado, não em public/.

## 5. Dependências e limites remanescentes

Configurar, pelo fluxo administrativo normal, nome de exibição/tratamento dos profissionais, vínculo entre login e cadastro, vínculo vigente na unidade e concessão clínica adequada. Sem tratamento configurado, a saudação é neutra. O fuso tem fallback e pode ser informado pela unidade.

A validação isolada não demonstra login real de cada funcionário no backend hospedado, concorrência distribuída ou homologação clínica. Não foram alterados User.organization_id, permissões, UserUnit ou ClinicalAccessGrant reais. O valor textual encontrado na conta administrativa foi diagnosticado, não reescrito silenciosamente.

A padronização de unidade desta rodada cobre topo, Almoxarifado, caixa setorial e home médica. Outros módulos legados continuam interoperando por eventos de unidade, e exigem sua própria migração quando forem revisados. O alvo PostgreSQL foi regenerado como preparação, sem migrar o banco institucional. Avisos legados e Browserslist permanecem explícitos.
