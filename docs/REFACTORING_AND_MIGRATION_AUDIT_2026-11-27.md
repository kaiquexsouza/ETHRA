# Auditoria de refatoração e migração — ETHRA

**Data:** 27/11/2026  
**Escopo:** inventário do checkout, runtime local/Base44/Vercel, API, documentação,
manifests e prontidão do baseline PostgreSQL.  
**Limite:** não houve conexão com Base44 remoto ou Neon, acesso a credenciais, leitura
de banco hospitalar nem exclusão de arquivos/dados.

## Resumo executivo

O projeto **roda localmente sem chamar o serviço Base44**, mas isso não significa que
Base44 tenha sido removido do produto. O runtime local adapta o mesmo frontend e os
gateways para Node.js/SQLite; o build de produção preparado para Vercel ainda seleciona
o runtime Base44.

O deploy atual na Vercel hospeda **somente o frontend estático**. O `vercel.json`
configura o fallback de rotas do React Router; não há uma API Vercel própria no diretório
raiz. No runtime Base44, o navegador usa o SDK para CRUD e invocação de functions. No
runtime local, os pedidos vão para a API HTTP de `server/local/`, servida pelo mesmo
processo Node que usa SQLite e arquivos locais.

Neon é um alvo PostgreSQL plausível, porém o repositório contém apenas um **modelo DDL
gerado**, não um backend PostgreSQL pronto. Ainda faltam adapter/API, autenticação,
políticas PostgreSQL, relações/constraints, armazenamento privado, migração de dados,
reconciliação e homologação. O baseline atual também contém dois schemas temporários
sem referências de código que não estão na lista de aposentadoria.

**Recomendação imediata:** manter Vercel + Base44 enquanto se corrige o inventário e se
define a arquitetura de backend. Não apontar dados clínicos ou institucionais para uma
implantação de teste. Não executar o SQL atual como cutover.

## 1. Inventário e decisão por área

O checkout tem **941 arquivos rastreados**. Em `docs/` há **57 Markdown, 5 PDFs e 5
JSONs**. A checagem de arquitetura registra 50 páginas, 59 arquivos de services,
29 gateways, 29 adapters locais de gateway, 134 schemas e 58 rotas protegidas. Esses
números descrevem a árvore e os verificadores atuais; não são evidência de operação
hospitalar homologada.

| Área                                                                     | Importância e decisão                                                                                                                                                             |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`, `src/components/`, `src/modules/`                          | Aplicação e regras de negócio. Manter; refatorar gradualmente com testes de caracterização.                                                                                       |
| `src/platform/`, `src/core/`, `src/lib/`                                 | Fronteiras de runtime/dados, contratos e infraestrutura comum. Manter; são essenciais à portabilidade e a regras transversais.                                                    |
| `base44/entities/`, `base44/functions/`, `src/platform/adapters/base44/` | Ainda necessários para a produção Base44 e para comparar/paridade durante uma migração. Não remover antes de cutover validado.                                                    |
| `server/local/`, `src/platform/adapters/local/`                          | Necessários para desenvolvimento e validação independente. Não são, no estado atual, um backend de produção Vercel.                                                               |
| `migration/postgres/`                                                    | Manter como referência de portabilidade, mas classificar como baseline incompleto, não como migrations operacionais.                                                              |
| `scripts/`, `tests/`, `package.json`, `package-lock.json`                | Necessários para validação, empacotamento e reprodução do build. `package-lock.json` fixa a árvore de dependências e as integridades dos pacotes.                                 |
| `docs/` e manifests                                                      | Não são necessários para executar a UI, mas preservam operação, regras e proveniência. Arquivar por finalidade e sensibilidade; não apagar em lote por falta de import no código. |
| `src/api/base44Client.js`                                                | Shim de compatibilidade depreciado, sem imports de negócio conhecidos. Candidato à remoção somente após confirmar consumidores externos ao checkout.                              |

O nome `base44/` é uma convenção de origem/provider, não prova de que a aplicação
dependa exclusivamente de Base44: o servidor local carrega os entrypoints dali e fornece
um bridge compatível. Por outro lado, a existência desse runtime local não torna os
adapters, schemas ou gateways dispensáveis para o deployment Base44 atual.

### Candidatos a refatoração do código

O tamanho isolado não prova um code smell, mas identifica alvos para decomposição guiada
por testes:

| Arquivo                                          |     Tamanho observado | Prioridade                                                                            |
| ------------------------------------------------ | --------------------: | ------------------------------------------------------------------------------------- |
| `src/pages/Clinical.jsx`                         | 118 KB / 2.864 linhas | Alta: separar jornadas/componentes e manter a página como composição.                 |
| `src/pages/Warehouse.jsx`                        |  83 KB / 2.240 linhas | Alta: extrair fluxos de estoque para componentes/services já pertencentes ao domínio. |
| `src/pages/ContractDetail.jsx`                   |  82 KB / 1.809 linhas | Alta: separar abas/ações sem duplicar regras do módulo Contracts.                     |
| `base44/functions/financialCoreGateway/entry.ts` |  76 KB / 1.783 linhas | Alta: extrair handlers/helpers mantendo autorização, auditoria e idempotência.        |
| `base44/functions/clinicalGateway/entry.ts`      |  67 KB / 1.822 linhas | Alta: decompor com testes de regressão e revisão de escopo clínico.                   |

Não é recomendável mover autorização, mutações críticas ou trilhas de assinatura para
o frontend como parte dessa decomposição.

## 2. O que executa localmente e como o frontend chega ao backend

### Runtime Base44 (build hospedado atual)

```text
Página React
  -> service do domínio
  -> ethraData / ethraRuntime
  -> Data Port + adapter Base44
  -> SDK Base44 no navegador
  -> entities/functions hospedadas no Base44
```

Services de domínio usam o Data Port para CRUD/query; o adapter traduz as operações
para as entities do SDK. Operações com autorização de servidor, idempotência, auditoria
ou invariantes críticas chamam gateways/functions via SDK. Portanto, hoje não há um
backend próprio da Vercel mediando todas as chamadas.

### Runtime local independente

```text
Página React
  -> service do domínio
  -> Data Port + adapter local
  -> POST /api/local/entities/{entidade}/{operação}
     ou POST /api/local/functions/{gateway}
  -> server/local/ (Node.js)
  -> SQLite local / arquivos privados locais
```

O adapter local envia operações de entidade em POST JSON; endpoints de sessão/saúde
também usam GET. O servidor aplica autenticação e autorização local, carrega os
gateways TypeScript e traduz as chamadas por um bridge. O banco SQLite usa uma tabela
de documentos JSON por entidade, com validação baseada nos schemas. O servidor local
serializa pedidos de domínio e escuta somente `127.0.0.1`; o setup cria dados `[DEMO]`.
Isso comprova execução e testes fora do serviço Base44, não escala, multiusuário,
concorrência distribuída ou prontidão para produção.

### Vercel

O `vercel.json` só reescreve rotas SPA para `index.html`; não cria endpoints backend.
O build Vercel seleciona `VITE_ETHRA_RUNTIME=base44`, omite o plugin de edição/preview
do Builder e mantém o SDK Base44. Assim, **o deploy atual pode servir a interface,
mas depende de Base44 para auth, CRUD, functions e arquivos privados**.

Para sair do Base44, as opções arquiteturais são:

1. Vercel para frontend e Base44 para backend (menor mudança, situação atual).
2. Vercel para frontend e API/serverless própria conectada ao Neon (exige criar API,
   auth/sessão, autorização, adapter e storage).
3. Vercel para frontend e serviço Node hospedado separadamente com Neon (exige
   transformar/operacionalizar o backend local; não basta subir `server/local/` como está).

Uma escolha entre as opções 2 e 3 é necessária antes de implementar o backend de
migração. Nenhuma delas deve expor conexão Neon ou segredo em variável `VITE_*`.

## 3. Neon/PostgreSQL: estado real e bloqueios

### O que existe

- `migration/postgres/0001_ethra_schema.sql`: DDL gerado para 134 schemas; IDs `text`,
  objetos/arrays `jsonb`, enums representados com `CHECK` e índices básicos.
- `schema-manifest.json`: hash da origem e metadados da geração.
- `rls-source.json`: exportação das políticas de origem para tradução manual.
- `npm run check:postgres-model`: detecta divergência do SQL/manifesto com os schemas
  ativos; o comando passou nesta auditoria.

### O que não existe

- Conexão/credenciais Neon, adapter PostgreSQL no Data Port, driver PostgreSQL ou endpoint
  backend próprio integrado ao frontend.
- RLS PostgreSQL, FKs, constraints de unicidade/regras de negócio, migrations com
  estado/rollback, gestão de conexões ou testes de concorrência/carga.
- Auth/sessões para produção, storage privado, transferência de arquivos ou exportação
  dos dados atuais.
- Plano executado de cópia, reconciliação, dual-run, cutover e rollback.

O próprio guia do baseline diz que RLS e foreign keys **não** são gerados
automaticamente. `check:postgres-model` verifica sincronização do artefato, não se o
modelo está pronto ou seguro para produção.

### Dois schemas de teste incluídos

`base44/entities/_NoopTempForTest.jsonc` e `_NoopTempForTest2.jsonc` não têm referências
encontradas em `src/`, functions ou testes, mas não constam em
`scripts/retired-artifacts.json`. Por isso, entram nos 134 schemas do modelo e viram as
tabelas `ethra.noop_temp_for_test` e `ethra.noop_temp_for_test2` no SQL gerado. É uma
inconsistência entre o estado atual do código e a regra documentada de não manter
schemas de teste/noop no produto.

**Ação sugerida, após confirmação:** adicioná-los à lista de aposentadoria,
regerar o baseline e atualizar as contagens. Isso não apagaria dados/metadados do
Base44 remoto. Antes de qualquer exclusão remota, inventariar uso e obter autorização.

### Caminho mínimo antes de usar Neon

1. Escolher onde ficará a API (Vercel Functions ou serviço Node persistente).
2. Corrigir schemas temporários e revisar os 134 modelos/domínios e os dados requeridos.
3. Definir identidade, sessões, autorização por organização/unidade e desenho de RLS;
   testar isolamento entre organizações, unidades e grants clínicos.
4. Definir migrations versionadas/rollback, constraints e índices com testes.
5. Implementar adapter/API server-side e storage privado. Nunca conectar o navegador
   diretamente ao PostgreSQL com credenciais privilegiadas.
6. Usar banco de desenvolvimento e dados sintéticos; migrar um domínio piloto, reconciliar
   contagens/relacionamentos/auditoria e ensaiar restauração.
7. Só depois planejar migração controlada de dados reais, aceite institucional e cutover.

## 4. Documentação, manifests e o que pode ser arquivado

Ter muitos Markdown não aumenta o bundle do frontend; a maioria serve a pessoas,
processos, arquitetura e histórico. A decisão de manter deve considerar se o conteúdo
é atual, se é fonte de regra, se é evidência histórica e se pode ser compartilhado.

### Manter como documentação operacional

- `README.md`, `LEIA-ME-PRIMEIRO.md`, `docs/ARCHITECTURE.md`,
  `docs/DEVELOPER_PLAYBOOK.md`, `docs/DATA_MODEL.md`, `docs/DATA_PORTABILITY.md`,
  `docs/PORTABILITY_ARCHITECTURE.md` e guias de desenvolvimento local.
- Políticas de segurança, autorização, auditoria, dados clínicos, contratos,
  faturamento, privacidade e armazenamento privado — mesmo se não forem citadas por
  nome em código.
- `scripts/retired-artifacts.json`: usado pelo runtime local e geradores/pacotes para
  excluir artefatos aposentados; não é uma lista para apagar.

### Manter como histórico, com data/escopo explícitos

- Relatórios de revisão, demonstração, validação e evidências datadas. Não sobrescrever
  resultados antigos como se fossem atuais; publicar uma revisão nova e marcar a anterior
  como snapshot.
- `docs/REVIEW_2026-09-28.md` continua útil como registro histórico do snapshot de setembro,
  mas os números dele não descrevem o checkout atual.
- `docs/RETIRED_ARTIFACTS.md` continha a contagem antiga de 91 schemas ativos. O inventário
  atual informa 134, incluindo os dois schemas temporários mencionados acima.

### Candidatos a arquivamento ou remoção, sem apagar automaticamente

A varredura estática anterior não encontrou referência nominal para estes 11 documentos;
isso não prova que sejam inúteis:

| Documento                                        | Recomendação                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `docs/BILLING_SUS_ARCHITECTURE.md`               | Comparar com a arquitetura/piloto SUS atual; arquivar como legado se estiver substituído.                          |
| `docs/CONTRACT_BILLING_FINANCE_FLOW.md`          | Manter até reconciliar com o fluxo financeiro atual e as entidades existentes.                                     |
| `docs/DEMO_COMERCIAL_ROTEIRO.md`                 | Material de apresentação; arquivar se a demo não for mais mantida.                                                 |
| `docs/DEMO_VALIDATION_2026-09-28.md`             | Evidência histórica; manter em arquivo ou retirar do pacote público.                                               |
| `docs/DESIGN_SYSTEM_2.md`                        | Comparar com os documentos atuais de design system antes de decidir duplicidade.                                   |
| `docs/HEALTHCARE_OSC_ROADMAP.md`                 | Roadmap estratégico; arquivar se superado, não tratar como runtime.                                                |
| `docs/HMIAB_BALANCE_REPORT_IMPORT_2026-09-15.md` | Pode conter informação financeira institucional. Não publicar nem incluir em pacote externo sem aprovação/redação. |
| `docs/ROTEIRO_VIDEO_LINKEDIN.md`                 | Material de marketing opcional; candidato a arquivo.                                                               |
| `docs/SECURITY_SINGLE_SESSION_POLICY.md`         | Política relevante; manter e conectar à documentação operacional de sessão.                                        |
| `docs/STATUS_BADGES_AND_RESTRICTED_ACCESS.md`    | Registro de implementação; arquivar se o comportamento já estiver coberto pela documentação atual.                 |
| `docs/SUPPLIER_CND_INTEGRATIONS.md`              | Regras de integração/compliance; manter até confirmar que o fluxo foi aposentado.                                  |

`review:package` e `export:portable` coletam Markdown e filtram os caminhos da lista
de aposentadoria, mas não fazem classificação semântica de confidencialidade. O
empacotador local também coleta os arquivos de `docs/` e não filtra essa lista. Portanto,
um scanner de segredos **não** substitui revisão de conteúdo institucional antes de
compartilhar um pacote.

### SHA, paths, bytes e JSONs

- `package-lock.json` usa hashes SHA-512 para verificar a integridade de pacotes
  instalados; isso não é criptografia dos fontes.
- `EXPORT-MANIFEST.json` e `ORIGIN-MANIFEST.json` registram caminhos, tamanho em bytes e
  SHA-256 por arquivo para integridade/proveniência.
- No checkout atual, o primeiro tem 863 entradas: 730 iguais ao arquivo atual, 129
  divergentes e 4 ausentes. O manifesto de origem tem 796 entradas: 675 iguais, 120
  divergentes e 1 ausente. São snapshots da origem/pacote, não hashes atualizados do
  checkout.
- `scripts/create-local-package.mjs` consome o manifesto de origem e gera um novo
  `EXPORT-MANIFEST.json`; não removê-lo sem alterar o processo.
- `docs/evidence/validation-summary.json` registra uma validação de 28/09/2026. Seus
  hashes apontam para logs mantidos fora do pacote; servem como histórico, não como prova
  reproduzível da execução atual.

## 5. Próximas ações recomendadas

### P0 — antes de compartilhar pacote ou iniciar Neon

1. Excluir ou restringir `HMIAB_BALANCE_REPORT_IMPORT` dos pacotes até validar a
   autorização e eventual redação.
2. Aposentar os dois schemas temporários no repositório depois de confirmar que não há
   dados/uso remoto necessário; regenerar SQL e rever contagens.
3. Escolher a hospedagem do backend e documentar claramente que o Vercel atual é somente
   frontend + Base44.

### P1 — limpeza documental com baixo risco

1. Manter relatórios datados como snapshots e corrigir somente números de guias
   operacionais atuais.
2. Revisar individualmente os 11 documentos acima; mover para arquivo restrito quando
   histórico/sensível, apagar somente com aceite do responsável.
3. Regenerar manifests apenas na criação de novo pacote, não para apagar as diferenças
   históricas do manifesto de origem.

### P2 — refatoração técnica

1. Decompor as cinco páginas/gateways grandes listadas acima por domínio, preservando
   contratos e testes de comportamento.
2. Revisar o shim `src/api/base44Client.js` e dependências somente após busca por uso
   externo.
3. Implementar uma prova de conceito PostgreSQL com dados sintéticos, autorização
   multi-tenant e integração HTTP antes de planejar carga real.

## Validação e limites

O verificador do baseline PostgreSQL passou e confirmou 134 schemas e 133 fontes de
políticas RLS exportadas. Os testes/builds registrados na revisão atual somam 1.615
testes, com 1.614 aprovados e um ignorado pela ausência do pacote oficial SIGTAP local.
Esses resultados não testam Base44 hospedado, Neon, autenticação multiusuário de produção,
integrações externas ou aceite clínico/institucional.

Esta auditoria não é leitura manual linha a linha de cada arquivo rastreado, auditoria
formal de segurança, avaliação jurídica de retenção nem autorização para remover dados
remotos. Nenhum arquivo de código, schema, registro ou dado remoto foi excluído.
