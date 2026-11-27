# Relatório de validação — entrega para code review

## Resultado e escopo

Em **15/09/2026**, a sequência `npm run check` foi executada com sucesso após
instalação reproduzível pelo lockfile (`npm ci --no-audit --no-fund`).
Ambiente: **Node.js 20.20.2 / npm 10.8.2**.

Esta entrega está preparada para revisão do código por outro desenvolvedor.
Não é certificação de segurança, desempenho, conformidade regulatória nem liberação
para substituir o prontuário assistencial oficial.

| Verificação              | Resultado                      | Escopo efetivamente verificado                                                                             |
| ------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Instalação pelo lockfile | Aprovada                       | Dependências instaladas por `npm ci`                                                                       |
| Formatação               | Aprovada                       | Fontes próprias e documentação definidas no comando Prettier                                               |
| Arquitetura              | Aprovada, com avisos de legado | Imports locais, fronteiras de persistência, ciclos, rotas/permissões, schemas e ausência do LAB no runtime |
| Typecheck                | Aprovado                       | Frontend no escopo de `jsconfig.json`, sem emissão de arquivos                                             |
| ESLint                   | Aprovado                       | Zero erros e zero avisos nas fontes próprias cobertas pela configuração                                    |
| Backends                 | 14/14 aprovados                | Bundle, sintaxe e resolução de imports/exports locais                                                      |
| Testes unitários         | 14/14 aprovados                | Normalização numérica, mapeamento explícito e serialização determinística                                  |
| Build frontend           | Aprovado                       | Build Vite de distribuição                                                                                 |
| Whitespace e conflitos   | Aprovados                      | `git diff --check` e ausência de marcadores de merge nas fontes verificadas                                |

## Inventário verificado

- **12 domínios**, com **33 arquivos de services**.
- **14 entrypoints** de backend.
- **91 schemas** do produto.
- **31 rotas protegidas**, verificadas quanto à configuração de permissões.
- **Zero acessos diretos a `base44.entities` nas telas/componentes de negócio**.
- Exceções de infraestrutura declaradas: `src/lib/AuthContext.jsx` e `src/lib/processDeletion.js`.

A verificação de fronteiras organizacionais do código não comprova autorização segura
em execução. Services frontend não substituem regras RLS ou validação nos gateways.

## Avisos preservados, não ocultados

A plataforma rematerializou **44 arquivos de schemas aposentados**. Eles foram
identificados, separados dos 91 schemas do produto e excluídos do pacote de revisão.
Isso não demonstra exclusão física de tabelas/registros na nuvem. O mecanismo e o
inventário estão em `docs/RETIRED_ARTIFACTS.md` e `scripts/retired-artifacts.json`.

A instalação apontou dependências transitivas depreciadas (`whatwg-encoding`,
`node-domexception` e `glob`). O build também avisou que a base do Browserslist estava
desatualizada. Esses avisos não impediram a instalação ou o build. Não foi realizada
uma auditoria de vulnerabilidades de todas as dependências nesta rodada.

## O que não foi validado nesta entrega

Não foram executados testes integrados/end-to-end, de múltiplos usuários, concorrência,
carga ou continuidade. As functions não foram executadas no runtime Deno para essa
validação. Dependências `npm:`/HTTP ficam externas ao bundle; a checagem não certifica
as APIs do SDK em execução ou os provedores SUS.

Os 14 testes unitários são isolados, sem banco ou rede. Nenhuma simulação hospitalar
foi reiniciada. Não foram realizadas mutações de dados institucionais ou demonstrativos.

Os riscos concretos encontrados — inclusive escopo de acesso assistencial, numeração
concorrente, operações parciais, importações e homologação de referências — estão em
`docs/REVIEW_FINDINGS.md`. Permanecem sujeitos à revisão e a testes específicos.

## Rastreabilidade das fontes verificadas

A validação concluída em `2026-09-15T16:09:01.023Z` gerou uma impressão SHA-256 de
**208 arquivos de runtime e configuração/dependências**:

```text
f0c454c863bbad777fb3ec6829fd3f594abbd78f3adbf6b131d1230b810d1ec0f1
```

Esse identificador não inclui documentação, schemas, scripts ou testes. O pacote
produzido por `npm run review:package` inclui um `MANIFEST.json` separado com todos
os arquivos efetivamente entregues, hashes individuais e impressão do conjunto.

## Reproduzir a revisão

```bash
npm ci
npm run check
npm run review:package
```

Comece por `README.md` e `docs/CODE_REVIEW_GUIDE.md`. Antes de qualquer teste autenticado
com gravação, prepare um ambiente separado e autorizado. Não compartilhar credenciais
institucionais nem presumir que a interface local possui um banco isolado.

## Incremento de preparação SIA/SIH — 15/09/2026

Depois das alterações do núcleo de faturamento, `npm run check` foi executado integralmente e retornou código 0. Resultado: formatação aprovada; arquitetura sem erros (219 arquivos de fonte, 34 services, 15 entrypoints); frontend typecheck aprovado; lint sem erros/avisos; 15/15 bundles com restrição de imports por pasta; 70/70 testes aprovados; build frontend aprovado.

Permanecem avisos conhecidos de 44 schemas legados rematerializados e da base Browserslist. Os testes novos usam armazenamento em memória e mock do SDK; não há homologação de interface autenticada, Deno hospedado, concorrência distribuída ou arquivo oficial SIA/SIH. Nenhum dado do banco foi criado/alterado na execução desses testes. Consulte `BILLING_SIA_SIH_PILOT.md` para os limites do piloto.

## Incremento de profissionais, PJs e catálogo — 15/09/2026

A sequência completa `npm run check` retornou código 0 após o incremento. Formatação aprovada; arquitetura sem erros (226 arquivos de fonte, 35 services, 94 schemas do produto, 32 rotas protegidas, 15 entrypoints); typecheck aprovado; lint com zero erros e zero avisos; 15/15 bundles de função aprovados; 118/118 testes isolados aprovados; build frontend aprovado. Permanecem 44 avisos de schemas aposentados e a base Browserslist desatualizada.

Os 48 novos testes verificam associação profissional/PJ/unidade, vigências, papéis, contratos, duplicidades, escopo, ausência de concessão automática de acesso, falha de auditoria após persistência, identidade derivada do servidor, filtros e parser de leiautes. Os testes de endpoint usam mock do SDK e banco em memória, não a execução hospedada Deno. O teste pré-existente de preço de captura foi adaptado para o novo vínculo obrigatório e continua verificando que um preço forjado pelo cliente não prevalece sobre a referência.

Em análise separada, o parser puro processou 5.023 procedimentos de um ZIP obtido de espelho técnico (não autenticado oficialmente), com 4.209 procedimentos com CBOs associados e 891 com os três componentes explicitamente zerados. Não foram gravados dados por esse teste. O conector confirmou a existência dos três schemas novos com RLS admin. Leituras ao cadastro revelaram mudança de revisão dos registros durante a sessão; não foi atribuída ao agente nem confundida com a execução de sincronização. Detalhes, hash e limites em `BILLING_PROFESSIONALS_CATALOG.md`.

Não foram criados médicos, pacientes, vínculos ou processos fictícios; não foi executada limpeza de dados nem removido bloqueio de remessa oficial. Validação de telas com sessão real, carga integral hospedada, consulta oficial CNES e testes multiusuário continuam necessários antes da homologação.

## Incremento UX — 15/09/2026

Validação concluída no incremento de interface: `npm run check` com código 0,
140/140 testes isolados, 15/15 bundles de backend, lint sem erros/avisos,
formatação, tipos do frontend, arquitetura e build aprovados. Os 44 avisos de
schemas aposentados e o aviso Browserslist permanecem explícitos.

O comando opcional `npm run check:ui` também retornou código 0: 14 rotas × duas
dimensões (1440×900 e 390×844), total de 28 configurações, sem erro JavaScript ou
transbordamento horizontal da página no cenário; 18 verificações de interação
passaram. Tabelas largas podem rolar dentro do próprio quadro. A suíte usa o código
real de interface com APIs/usuário/entidades fictícios em memória, sem backend real.
As capturas e relatórios foram gerados somente em diretório temporário de teste.

Houve ajustes nos próprios fixtures durante a revisão: inclusão do QueryClientProvider,
espera por foco assíncrono do componente de abas e remoção correta do import de fonte
externa (o URL contém ponto e vírgula). Não foram mascarados erros do produto nem
aplicados filtros no relatório para considerar falhas como aprovadas.

Nenhum gateway, schema, service de persistência ou regra de autorização foi alterado
nesta rodada, conferido contra o checkpoint anterior à simplificação. Não houve
mutações no banco. A revisão não é certificação WCAG, teste com leitores de tela,
teste com usuários reais, demonstração de produtividade nem homologação clínica.

## Incremento Enterprise — recebimento fiscal integrado (20/09/2026)

A sequência completa `npm run check` retornou código 0 após a implantação da primeira etapa da cadeia Compra → NF → Estoque → Financeiro. Resultado: **256 arquivos de fonte**, **41 services**, **18 entrypoints**, **108 schemas do produto**, **39 rotas protegidas**, arquitetura com **0 erros**, typecheck aprovado, lint sem erros/avisos, **18/18 bundles**, **178/178 testes** e build Vite aprovado.

Foram adicionados testes específicos para:

- NF conferida projetando obrigação pelo valor fiscal, não pelo total da cotação;
- divergência fiscal pendente impedindo projeção financeira;
- divergência aceita permitindo a obrigação;
- múltiplas NFs sem encerramento prematuro da Compra;
- autorização de liberação de divergência;
- justificativa obrigatória;
- assinatura + ledger da decisão;
- idempotência do comando de revisão.

As definições dos schemas de recebimento e pagamento de Compra foram ampliadas na aplicação Base44. Os testes automatizados usam banco em memória e mocks e não inseriram registros institucionais. A implantação ainda não representa consulta SEFAZ, validação oficial de autenticidade da NF-e, teste distribuído de concorrência ou homologação contábil/fiscal.

Permanecem os 44 avisos conhecidos de schemas legados rematerializados pela plataforma e o aviso da base Browserslist desatualizada. Consulte `PURCHASE_RECEIPT_FINANCE_FLOW.md` e `ENTERPRISE_EVOLUTION_AUDIT_2026-09-20.md`.

## Incremento Enterprise — Supply Intelligence + ETHRA Clinical Foundation 2.0 (21/09/2026)

A sequência completa `npm run check` retornou código 0 após as duas trilhas. Resultado: **264 arquivos de fonte**, **42 services**, **19 entrypoints**, **108 schemas do produto**, **39 rotas protegidas**, arquitetura com **0 erros**, **zero acesso direto a entities em UI de negócio**, typecheck aprovado, lint sem erros/avisos, **19/19 bundles**, **204/204 testes** e build Vite aprovado.

### Supply Intelligence

A Foundation usa movimentos, saldos, requisições e Compras reais para consumo, cobertura, ABC/XYZ, lead time e recomendação explicável. Testes cobrem ausência de histórico, prioridade de transferência, transferência entre unidades autorizadas, Compra em aberto e classificação ABC/XYZ. Um teste encontrou e levou à correção de uma fronteira ABC que classificava incorretamente o único item de valor como C.

Nenhuma recomendação executa transferência ou aquisição. Produto ↔ item contratual ainda não possui vínculo estruturado confiável e, por isso, cobertura por contrato não é inferida automaticamente.

### ETHRA Clinical

O Patient 360 agora possui NOW/HISTORY, resumo e timeline longitudinais paginados, alergias e diagnósticos ativos, contexto regulatório mínimo e vínculo profissional vigente. O gateway foi endurecido para usuário inativo, grant cross-tenant, contexto Patient/Visit e vigência de profissional/PJ/contrato.

O primeiro fluxo interdomínios de referência é:

**procedimento assinado no Clinical → candidata mínima → tabela contratual inequívoca → BillingEvent → validação normal do Faturamento.**

Testes verificam minimização de narrativa clínica, idempotência por `clinical_record_id`, bloqueio de vínculo ausente/vencido, contrato expirado, mapeamento contratual ausente/ambíguo e preservação de profissional/PJ/contrato/CBO.

A validação continua isolada, com mocks e armazenamento em memória. Não foram criados pacientes, profissionais, diagnósticos, prescrições ou processos fictícios na base institucional. Não houve homologação com RNDS, CFM/SBIS, LIS/RIS/PACS, dispositivo, CPOE produtivo ou circuito fechado de medicação.

Permanecem os 44 warnings de schemas legados rematerializados e o aviso Browserslist. Consulte `ETHRA_CLINICAL_ARCHITECTURE.md` e `SUPPLY_INTELLIGENCE.md`.

## Incremento Enterprise — Benchmark HIS + Worklists Assistenciais + Dark Mode (21/09/2026)

A sequência completa `npm run check` retornou código 0 após a aplicação do benchmark e do redesign operacional. Resultado: **270 arquivos de fonte**, **42 services**, **19 entrypoints**, **108 schemas do produto**, **39 rotas protegidas**, arquitetura com **0 erros**, **zero acesso direto a entities em UI de negócio**, typecheck aprovado, lint sem erros/avisos, **19/19 bundles**, **224/224 testes** e build Vite aprovado.

### Benchmark e blueprint

Foram criados `HIS_MARKET_BENCHMARK.md` e `ETHRA_ASSISTANCE_BLUEPRINT.md`. As decisões usam documentação pública de Philips Tasy, MV, MEDITECH, Oracle Health e Epic como benchmark funcional, e documentação oficial RNDS/SIA para interoperabilidade e faturamento público. Não foram reproduzidos layouts proprietários.

### Clinical

A entrada do Clinical passou a exibir worklists construídas de ClinicalVisit, ClinicalRecord e RegulationRequest dentro do escopo clínico do usuário. A busca MPI permanece disponível. Teste específico confirma que `care_team` não recebe pacientes/resultados de outra equipe.

### Regulação

O `regulationGateway` passou a validar usuário ativo, organização, unidade e vigência de grant, além de uma máquina de transições explícita. A UI virou Central de Regulação por worklist, com próxima ação, tempo de espera, detalhe e histórico. Alterações manuais para estados externos `sent/confirmed` são bloqueadas enquanto não existir conector homologado.

### Billing

Foi adicionada worklist por exceção sobre erros/estados já calculados pelo domínio: cadastro/vínculo, contrato/tabela, autorização, referência SUS, prontas e rejeitadas/glosas. O frontend não cria nova regra SUS; apenas filtra evidências existentes.

### Aparência

Foi implementado Light/Dark/System com `next-themes`, preferência `ethra_theme`, aplicação antes do primeiro paint, controle no Topbar, tokens semânticos e impressão clara. Testes puros verificam fallback, modo Sistema e ciclo de aparência.

A validação permanece isolada e não substitui testes autenticados com usuários reais, teste de contraste/WCAG formal, homologação clínica, integração municipal/RNDS, Deno hospedado, carga ou concorrência distribuída.

A suíte opcional `npm run check:ui` foi tentada após o redesign, mas o sandbox atual não possui Playwright instalado e o script encerrou antes de abrir navegador. Esse check opcional não foi contabilizado como aprovado nesta rodada; a revisão visual automatizada de Light/Dark permanece pendente em ambiente com Playwright. Não foi adicionada dependência nova apenas para contornar essa limitação.

Permanecem os 44 warnings de schemas legados rematerializados e o aviso Browserslist.

## Incremento Enterprise — Operating Model 3.0 (21/09/2026)

A sequência completa `npm run check` retornou código 0 neste incremento: **273 arquivos de fonte**, **42 services**, **20 entrypoints**, **111 schemas do produto**, **39 rotas protegidas**, arquitetura com **0 erros**, **zero acesso direto a entities em UI de negócio**, typecheck/lint aprovados, **20/20 bundles**, **248/248 testes** e build Vite aprovado. `git diff --check` também retornou código 0.

### P0 Clinical / Regulação

As telas passaram a reconciliar a unidade persistida com as unidades ativas e a distinguir erro de carregamento de uma lista realmente vazia. Services traduzem erro funcional do gateway em vez de exibir diretamente `Request failed with status code 400`. Testes verificam unidade válida sem registros retornando 200 + worklist vazia e usuário sem grant retornando 403.

### Protocol-first e formalização

Nova Compra/Contratação entra por Protocolo. O registro de Contratos direciona nova contratação para `/protocolos/novo?type=contracting`. Novos Contracts exigem `process_id`. `contractFormalizationGateway` valida protocolo, etapa, vencedor, CNPJ, documentos, valores e vigência; reutiliza/cria Supplier por CNPJ; cria o contrato exatamente uma vez em retry; referencia documentos privados; assina/audita e move o Process.

A matriz documental diferencia contratação geral, profissional regulamentado, serviço médico e serviço médico especializado. RQE é obrigatório apenas no caso especializado.

### Profissional/PJ/Contrato

O cadastro administrativo preserva User → HealthProfessional → ProfessionalEngagement → Supplier/PJ → Contract → Unidade/Especialidade/CBO/Vigência. Foi adicionada aba de documentos profissionais privados para carteira do conselho, regularidade e RQE sem conceder ClinicalAccessGrant.

### Meu Trabalho

Usuários administrativos não-admin recebem uma home focada em processos próprios/do setor, aprovações, correções, Compras/Contratações e recebimentos. O Clinical exibe os vínculos profissionais vigentes do usuário sem expor valores financeiros.

### Almoxarifado

Foi criada a dimensão `InventoryMaterialType` e a navegação separa Operação de Cadastros. Novos itens validam Tipo de Material, Grupo, Subgrupo, Unidade de Medida e parâmetros mínimo/máximo/reposição. Grupos legados sem tipo permanecem operáveis durante saneamento progressivo.

### Funding temporal

`ContractFundingAllocation` representa a fonte/emenda/conta por período. Finance possui a operação “Fontes dos contratos”. O cenário recurso próprio até junho → Emenda a partir de julho está coberto por teste; junho permanece sem emenda, julho recebe a nova origem e uma tentativa retroativa sobre período já pago é bloqueada.

### Correção Financeiro HTTP 429

A carga inicial do Financeiro deixou de executar `syncTitles` automaticamente. O `dashboard` usado pela UI passou a ser somente leitura (`sync:false`) e o botão **Atualizar** executa a sincronização explicitamente antes de recarregar. O gateway também reduziu o pico de chamadas: leituras principais deixaram de ser disparadas em paralelo, `upsertTitle` reutiliza o título já carregado, FundingSource/ParliamentaryAmendment usam cache em memória durante a sincronização e as consultas de Compras só são feitas quando existem processos no estágio financeiro. Foi adicionado teste garantindo que abrir o dashboard não cria títulos e que `sync_titles` continua criando a obrigação quando solicitado. Erros 429 passam a ser traduzidos para mensagem funcional, sem expor o texto técnico do cliente HTTP.

### Integridade Contratos / Fornecedores + Matriz de Conformidade

A base histórica foi reconciliada de forma conservadora. Contratos importados sem `process_id` foram classificados como `origin_mode = legacy`; nenhum protocolo retroativo foi criado. Foram reconstruídos **16 SupplierLink** do tipo `contracted` usando apenas Contract + Supplier existentes. Depois da reconciliação, não restou Contract não-legado sem `process_id`.

Um fornecedor legado (PRUMO SST) permanece sem Compra, Contratação ou Contract demonstrável na base atual. A UI o identifica como **Legado sem vínculo — revisar**; nenhuma relação artificial foi criada.

A prevenção futura foi reforçada: novos Contracts exigem `process_id`, novos Suppliers exigem `created_from_process_id`, a manutenção de Fornecedores não cria novos registros avulsos e quatro testes de regressão protegem essas invariantes. A migração está documentada em `DATA_RECONCILIATION_2026-09-21.md`.

A Matriz de Conformidade recebeu **12 requisitos** com domínio, referência, fonte oficial quando aplicável, área responsável, revisão e evidência esperada. Foram cobertos MROSC/OSC, LGPD, ANPD, TCE-GO sob revisão de aplicabilidade, prontuário eletrônico, SIA/BPA, CNES, RNDS e duas políticas institucionais de integridade do ETHRA. Itens dependentes do instrumento concreto permanecem `under_review` e não são apresentados como parecer jurídico.

### Portabilidade 1.0 — Runtime ETHRA e kernel ERP/HIS

O código de negócio deixou de importar o cliente Base44 diretamente. A fronteira atual é `src/platform/runtime.js`, com adapter do provider em `src/platform/adapters/base44/`. Os 20 gateways usam `runtime.ts` local por exigência do empacotamento Base44, e o gate `check:portability` verifica que esses adapters permaneçam idênticos e que o SDK não apareça fora das fronteiras permitidas.

Resultado verificado:

- **303 arquivos de fonte**;
- **42 services**;
- **20 entrypoints**;
- **111 schemas do produto**;
- **39 rotas protegidas**;
- **0 acoplamentos de provider fora dos adapters**;
- **0 imports legados de `@/api/base44Client`**;
- **20/20 runtime adapters backend**;
- **264/264 testes**;
- arquitetura, typecheck, lint, functions, build e `git diff --check` aprovados.

O package foi renomeado para `ethra-hospital-os@0.1.0`. Foi criado um kernel provider-neutral com os 13 domínios e contratos canônicos de eventos internos. O comando `npm run export:portable` produz pacote de código/schemas/testes/docs com manifesto SHA-256 e sem banco ou credenciais. A primeira execução gerou **505 arquivos** e SHA-256 do conjunto `30c97fda230073743a9b2d94386196d3727a83017b4b4a44be7eabe6ffd47840`.

Essa entrega **não significa independência completa do Base44**: persistência, RLS, auth, storage privado, execução hospedada e exportação dos dados institucionais ainda dependem do provider atual. Consulte `PORTABILITY_ARCHITECTURE.md`.

### Portabilidade 2.0 — Data Port + PostgreSQL target

O acesso de persistência dos módulos foi movido para `ethraData`, definido em `src/platform/data/`. O adapter atual traduz o contrato para entities Base44, enquanto services deixam de depender diretamente de `ethraRuntime.entities`.

Resultado verificado:

- **306 arquivos de fonte**;
- **42 services**;
- **20 entrypoints**;
- **111 schemas do produto**;
- **39 rotas protegidas**;
- **26 services usando Data Port**;
- **0 acessos `ethraRuntime.entities` em módulos**;
- **0 acoplamentos de provider fora dos adapters**;
- **20/20 backends**;
- **271/271 testes**;
- `npm run check:postgres-model` aprovado;
- build Vite e `git diff --check` aprovados.

Foi gerado o baseline PostgreSQL em `migration/postgres/` a partir dos **111 schemas ativos**. O manifesto registra SHA-256 de origem `f7c53c1051415a0f4ea5447f2514753bb94b9a24a33e022082c35f77b336304d`. Foram preservadas as RLS de origem de **110 schemas** em `rls-source.json` para tradução explícita posterior.

O gerador mantém IDs como `text PRIMARY KEY`, preserva required/default/enums e mapeia date/date-time, numeric, bigint, boolean e jsonb. Foreign keys e políticas PostgreSQL não são inferidas automaticamente.

Essa etapa **não migrou dados institucionais** e não representa banco self-hosted pronto para produção. Ainda faltam export de dados, reconciliação, RLS PostgreSQL, auth/session, storage privado e dual-run. O pacote portátil final desta rodada contém **516 arquivos** e SHA-256 `81e67a5af3795150614c6ee414657188d020adc8bdd021ca26f0ca0a479a8da5`, já incluindo `migration/postgres/`.

### Correção Compra → Financeiro e legado de fornecedores

Foi corrigida uma incompatibilidade entre o novo requisito de origem processual e fornecedores históricos: **93 registros legados** possuíam `created_from_process_id = null`. Eles foram normalizados para string vazia, preservando `created_from_module = legacy` e sem inventar protocolos retroativos. O schema deixou de exigir esse campo para manutenção de legado, enquanto todos os caminhos de criação nova continuam obrigando `process.id` por código e testes.

A transição segura de Compra `awaiting_attestation → finance_payment` agora projeta imediatamente `PurchasePayment` e `FinancialTitle` a partir do recebimento/NF, sem depender de abrir o Financeiro ou executar `sync_titles`. A sincronização permanece disponível como reconciliação.

O processo teste `HMIAB-2026-000002` foi inspecionado e permaneceu corretamente em `pricing`: possui três cotações e mapa gerado, porém nenhum vencedor aprovado. Nenhuma etapa foi forçada artificialmente. Após aprovação do vencedor e conclusão normal de recebimento/ateste, a obrigação financeira será materializada automaticamente.

A suíte completa permaneceu verde com **271/271 testes**, 20/20 backends, arquitetura/portabilidade sem erros e build aprovado.

### Limitações

Os testes são isolados, sem mutação de dados institucionais. A formalização contratual e a alteração de funding usam múltiplas gravações e não constituem prova de transação distribuída sob concorrência simultânea. O protocolo ainda não mantém um roster multi-profissional próprio; os profissionais são vinculados ao contrato por ProfessionalEngagement. Ver `PROTOCOL_TO_CONTRACT_ARCHITECTURE.md` e `CONTRACT_FUNDING_HISTORY.md`.

## Incremento — Caixas de entrada setoriais e avisos de chegada (22/09/2026)

A sequência integral `npm run check` retornou código 0: formatação, arquitetura, portabilidade, consistência PostgreSQL, typecheck, lint, **22/22 bundles**, **336/336 testes isolados** e build frontend aprovados. O inventário desta rodada contém **334 arquivos de fonte**, **45 services**, **116 schemas ativos** e **48 rotas protegidas**. Permanecem explícitos os 44 avisos de schemas legados rematerializados e o aviso Browserslist; não houve exclusão de tabelas para silenciá-los.

Foi implementada a projeção de Process → caixa do setor responsável, compartilhada pelo menu e pelas telas. Compras abre sua caixa de entrada; Contratos, Almoxarifado, Financeiro e Protocolos apresentam as tarefas recebidas de acordo com as etapas existentes. `ProcessInboxReceipt` registra apenas visualização individual do encaminhamento. Não muda status, aprovação, ateste, assinatura ou pagamento.

Os **28 testes novos** verificam etapas, retorno/reenvio, leitura por usuário, ausência de nova chegada por comentário/progresso interno, idempotência, negação de confirmação antiga, escopo de organização/unidade, revogação de acesso, simulação administrativa sem escrita, navegação por permissão e paginação. O registro de domínios do kernel passou a incluir `queues`, resolvendo a inconsistência preexistente. O baseline PostgreSQL foi regenerado para os schemas atuais, sem migração de banco.

A suíte de navegador `scripts/check-sector-inbox-ui.mjs` passou em **quatro cenários**, desktop 1440×900 e celular 390×844, em modo claro e escuro. Dez grupos de verificação por cenário cobrem lista, popover, overflow horizontal, leitura somente no detalhe, tarefa visualizada ainda pendente, novo encaminhamento, troca de unidade, falha de atualização e ausência de erro JavaScript. Um seletor inicial da suíte foi ajustado para identificar o alerta da caixa em vez de colidir com o mesmo alerta no popover; não houve ocultação de erros do produto.

Playwright e dependências de navegador foram preparados no ambiente temporário de teste, sem acrescentar dependências ao aplicativo. O bundle de teste proíbe importação do provider e bloqueia rede externa. Usa componentes reais, service em memória e identidade fictícia, não a sessão institucional nem a aprovação real de processos.

Não foram criados ou alterados processos, contratos, documentos, estoque ou dados clínicos institucionais. A solicitação existente de notebook foi apenas consultada. Leitura/concorrência entre usuários reais no runtime hospedado e validação operacional completa permanecem pendentes. Esta rodada não homologa os módulos assistenciais nem converte outras filas clínicas/financeiras em Process. Consulte `SECTOR_INBOX_WORKFLOW.md`.

## Incremento — jornadas hospitalares a partir do consolidado Wareline W1/W2 (22/09/2026)

O estado recebido do outro chat foi revisado antes de reutilizar seus scaffolds. A sequência completa `npm run check` retornou código 0 após a integração: **368 arquivos de fonte, 48 services, 24 entrypoints, 129 schemas e 55 rotas protegidas**, arquitetura/portabilidade sem erros, typecheck/lint aprovados, **24/24 bundles, 406/406 testes** e build frontend aprovado. O alvo PostgreSQL foi regenerado sem migração do banco institucional. Permanecem os avisos de schemas aposentados e Browserslist.

Foram acrescentados **70 testes** de gateways reais com armazenamento em memória e validação dos schemas: permissões/unidades/grants, identidade, oferta/cota/encaixe, origem regulatória, recepção/episódio/senha, falhas parciais específicas, guia/quantidade/produção, leito/higienização, cirurgia/equipe/ativo, OS/planos e fechamento clínico. A indicação de cirurgião exige seleção explícita; primeiro integrante de equipe não recebe automaticamente essa atribuição.

`check-hospital-operations-ui.mjs` executou **10 etapas encadeadas** e **28 configurações responsivas** das sete páginas em desktop 1440×1000 e celular 390×844, claro/escuro. Os componentes e gateways eram reais, com identidade e banco TEST ONLY. Registro reapareceu após recarga, origem regulatória permaneceu vinculada, repetição da recepção manteve um paciente/episódio/senha, OS impeditiva bloqueou confirmação cirúrgica e saída física deixou higienização pendente. Não houve erro JavaScript ou overflow horizontal de página nos cenários. O vínculo com o PEP foi verificado por URL; a edição clínica completa não foi exercitada nessa suíte de navegador.

As capturas e o relatório foram gerados em diretório temporário privado. O teste bloqueou chamadas externas e não usou sessão clínica institucional. A produção para testar o vínculo da guia foi semeada explicitamente como fixture, não gerada por atendimento real. Nenhum paciente, contrato, compra, estoque, documento clínico ou permissão institucional foi criado/alterado para os testes.

A verificação dos schemas pelo conector confirmou os novos modelos e estados no app. Isto não substitui execução autenticada no runtime hospedado, concorrência distribuída, carga, validação clínica/contábil nem homologação SUS/TISS/RNDS. Escopo efetivo e pendências: `WARELINE_HOSPITAL_PHASES_2026-09-22.md`.

## Correção — Unidade, home médica e Requisições (22/09/2026)

Confirmada a divergência entre a organização textual da conta administrativa e o filtro do inbox. A correção usa a política global administrativa existente sem editar a conta. Topo, Almoxarifado e caixa setorial compartilham a unidade autorizada; solicitantes recebem apenas suas requisições. Navegação e histórico de abas usam URL canônica sem duplicação lateral.

A home médica identifica cadastro por user_id e vínculo vigente, com tratamento configurado e fuso da unidade. Inclui episódios open/in_progress, separa episódios de pacientes únicos, distingue rascunho de registro assinado e não chama pacientes de outro médico de “meus”. A simulação administrativa é neutra e não personifica profissionais.

Verificação integral aprovada: 443/443 testes, 25/25 bundles, 381 fontes, 49 services, 129 schemas e 55 rotas protegidas. Os 37 testes novos cobrem as causas e controles. Typecheck, lint, arquitetura, portabilidade, modelo PostgreSQL e build passaram.

A prévia isolada com componentes, AuthProvider e gateways reais passou em dez grupos de verificação e oito configurações responsivas. A suíte anterior de inbox passou em mais quatro cenários. Sem erro JavaScript ou overflow horizontal nos cenários. O teste também corrigiu a largura rígida do seletor global.

Zero gravações operacionais nos testes de navegador. Banco TEST ONLY em memória, rede externa bloqueada; sessão institucional hospedada não foi testada. Nenhuma permissão, paciente, estoque, contrato ou documento institucional foi alterado. Campos de exibição/fuso opcionais foram adicionados; o baseline PostgreSQL foi regenerado, não migrado. Consulte UNIT_PHYSICIAN_REQUISITIONS_FIX_2026-09-22.md para evidências, reprodução e limites.

## Hotfix — compatibilidade do seletor de unidades (22/09/2026)

A captura do usuário exibiu “Ação da caixa de entrada não reconhecida.” no carregamento do diretório. O fonte atual já aceita list_units, mas a sessão observada recebeu rejeição dessa ação. Foi acrescentada compatibilidade restrita ao erro exato: leitura somente do diretório via Data Port normal/RLS, com identidade, perfil, organização e vínculos ativos conferidos; sem contornar 401/403/429/5xx ou alterar permissões.

`npm run check` aprovado: **464/464 testes, 25/25 bundles**, tipos, lint, arquitetura, portabilidade e build; **382 fontes, 50 services, 129 schemas e 55 rotas protegidas**. A suíte de navegador passou com backend atual e com a rejeição antiga reproduzida: 10 verificações e 8 configurações por execução, com 17 rejeições list_units recuperadas no cenário legado. Nenhuma gravação operacional. Testes isolados não atestam sessão hospedada nem a publicação da versão pública. Detalhes: `UNIT_DIRECTORY_COMPATIBILITY_HOTFIX_2026-09-22.md`.

## ETHRA Cortex — integração inicial validada

- App: ETHRA Governança `6a9ff99e32235f3b1cc25f96`.
- Checkpoint inicial: `6ab41fd3733a6012336fb44f`.
- Arquitetura: `docs/ETHRA_CORTEX_ARCHITECTURE.md`.
- Formatação, arquitetura, portabilidade, postgres-model, typecheck, lint:
  aprovados.
- Function bundles: 26/26.
- Testes: 505/505, incluindo 21 específicos do Cortex.
- Build frontend: aprovado; código de saída zero confirmado.
- Arquitetura: zero acesso direto às entidades na UI de negócio e zero acoplamento
  de provider fora dos adapters permitidos.
- O modelo PostgreSQL foi regenerado para 130 schemas ativos. Nenhuma migração
  nem carga de dados institucionais foi executada.
- Avisos existentes: 44 artefatos legados rematerializados no inventário;
  base Browserslist desatualizada. Não foram apagados schemas/dados para silenciar avisos.
- Verificação visual autenticada: não concluída, pois a prévia solicitou login
  no navegador disponível. Não houve teste de fluxo real com pacientes.
- IA externa, resumo narrativo clínico e mutações permanecem desativados.
- Nenhuma alteração no ETHRA DEMO comercial ou nos dados do Cortex Lab.

## Cortex conversacional — 23/09/2026

Aplicativo: ETHRA Governança. Checkpoint anterior às alterações:
Antes da correção do assistente Cortex — linguagem, períodos e conversa.

- Check completo: exit 0. Format, architecture, portability, postgres-model, typecheck,
  lint, function bundles, testes e build aprovados.
- Testes: 511/511; 27 específicos do Cortex.
- Regressões dos prints cobertas: contagem contratual, ano explícito sem fallback de
  30 dias, status e continuidade contratual. Períodos brasileiros, datas exatas,
  ano relativo, ano bissexto e datas inválidas cobertos.
- Guia documentado sem leitura de registros; provider semântico simulado, falha do provider
  e não invenção cobertos. Controles existentes de unidade/persona/Clinical preservados.
- Interface conversacional padrão com histórico; visual neural no modo apresentação.
- Integração nativa habilitada para planejamento; a chamada hospedada real e o fluxo
  visual autenticado ainda não foram homologados nesta sessão.
- Permanecem os avisos preexistentes de schemas legados e Browserslist desatualizado.
- Nenhuma alteração no DEMO comercial; nenhum registro real usado como fixture.

Conhecimento do sistema vem do catálogo versionado, relações declaradas e ferramentas
autorizadas. Esta entrega não alega cobertura universal de perguntas ou documentos.
