# ETHRA Hospital OS

Recebeu este pacote para revisão? Comece por **[LEIA-ME-PRIMEIRO.md](LEIA-ME-PRIMEIRO.md)**.

**Auditoria atual:** [refatoração e migração, 27/11/2026](docs/REFACTORING_AND_MIGRATION_AUDIT_2026-11-27.md).
Auditoria anterior: [inventário de 26/11/2026](docs/PROJECT_AUDIT_2026-11-26.md).
Referências históricas: [revisão de 28/09/2026](docs/REVIEW_2026-09-28.md) e
[guia de desenvolvimento modular](docs/MODULAR_DEVELOPMENT.md).

Para editar as telas: `npm ci` e `npm run dev` (execução local por padrão).

## Visão geral do projeto

O ETHRA é um ERP/HIS modular para gestão hospitalar. A interface React/Vite apresenta
os fluxos; módulos em `src/modules/` concentram services, configurações e componentes
de domínio; gateways validam e executam operações sensíveis no backend. Rotas e
permissões ficam em `src/config/` e `src/modules/administration/`.

| Pasta                                         | Responsabilidade                                                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`, `src/components/`, `src/hooks/` | Telas, composição visual e hooks compartilhados.                                                                                                                              |
| `src/modules/`                                | Domínios: Administração, Processos, Compras, Fornecedores, Contratos, Estoque, Financeiro, Governança, Privacidade, Integrações, Assistência, Regulação, Faturamento e filas. |
| `src/platform/`, `src/core/`, `src/lib/`      | Fronteiras de runtime/dados, contratos comuns e infraestrutura transversal.                                                                                                   |
| `base44/entities/`, `base44/functions/`       | Schemas e gateways Base44 usados pelo ambiente hospedado atual.                                                                                                               |
| `server/local/`                               | Backend isolado para desenvolvimento local; usa SQLite e arquivos locais, não é o backend de produção.                                                                        |
| `migration/postgres/`                         | Baseline PostgreSQL gerado para portabilidade; não contém dados nem migração pronta.                                                                                          |
| `scripts/`, `tests/`                          | Verificadores, inventário/empacotamento e testes automatizados.                                                                                                               |
| `docs/`, `public/`                            | Documentação do produto/desenvolvimento e assets estáticos.                                                                                                                   |

O provider de produção atual é Base44. A persistência institucional continua nas
entities do Base44; SQLite é somente para execução local. O alvo recomendado para uma
futura saída do provider é PostgreSQL gerenciado, mas o baseline em
`migration/postgres/` ainda precisa de RLS, constraints, auth, storage, migração de dados,
reconciliação e homologação. Não trate esse SQL como banco operacional.

## Publicar a interface na Vercel (mantendo Base44)

Esta primeira implantação hospeda somente o frontend estático. Autenticação,
persistência, arquivos privados e gateways continuam no Base44; não configure o servidor
SQLite local como API de produção. O `vercel.json` habilita deep links do React Router,
e o build na Vercel omite o plugin de edição/preview do Base44 Builder, mantendo o SDK
Base44 necessário ao runtime da aplicação.

Configure o projeto Vercel com:

- Framework: Vite; diretório raiz: raiz do repositório.
- Node.js: 24.x; instalação: `npm ci`; build: `npm run build:base44`; saída: `dist`.
- Variáveis de ambiente de build, nos ambientes necessários:
  - `VITE_ETHRA_RUNTIME=base44`
  - `VITE_BASE44_APP_ID`
  - `VITE_BASE44_APP_BASE_URL`
  - `VITE_BASE44_FUNCTIONS_VERSION`

Os três últimos valores são identificadores/configuração pública do app Base44. Toda
variável `VITE_*` é incorporada ao bundle do navegador: nunca coloque senhas, tokens ou
segredos nela. Depois do deploy, configure o domínio Vercel e os redirects/origens
permitidos no Base44 e teste login, rotas protegidas, functions e acesso a arquivos
privados em um ambiente autorizado. Preview/produção não devem apontar para dados
institucionais sem autorização e homologação.

Consulte a documentação oficial da [Vercel para Vite](https://vercel.com/docs/frameworks/frontend/vite)
e [variáveis de ambiente Vite](https://vite.dev/guide/env-and-mode.html).

**Apresentação com dados fictícios:** abra `INICIAR-DEMONSTRACAO.cmd` ou execute
`npm run local:demo` com o servidor parado. Veja o [roteiro de demonstração](docs/DEMONSTRACAO_GUIADA.md).

## Executar no seu PC, sem Base44

Esta cópia inclui um runtime **local de desenvolvimento** com login, SQLite persistente,
arquivos privados e execução dos 29 gateways existentes. As telas e os services continuam
usando as mesmas fronteiras de domínio. Não contém banco nem PDFs do hospital.

Use **Node.js 24.x LTS**. No Windows, abra `INICIAR-ETHRA.cmd`; para preparar pelo terminal:

```bash
npm ci
npm run local:setup
npm run local:start
```

Abra `http://127.0.0.1:4173`. A primeira preparação cria uma senha exclusiva em
`.ethra-local/ACESSO-LOCAL.txt`. O banco inicial contém somente organização/unidade e
administrador de desenvolvimento identificados como `[DEMO]`. Preparar novamente não
apaga os dados existentes. Cada colega deve preparar sua própria instalação.

Leia **[docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md)** para contas, configuração
do Cortex e limites. **[docs/LOCAL_VALIDATION.md](docs/LOCAL_VALIDATION.md)** registra as
evidências desta migração. **[docs/ETHRA_SELF_HOSTED_ROADMAP.md](docs/ETHRA_SELF_HOSTED_ROADMAP.md)**
organiza a validação de todos os módulos e a futura implantação hospitalar.

```bash
npm run local:check
npm run local:inventory
npm run local:package
```

Compartilhe o ZIP gerado por `local:package`. Não compartilhe `.ethra-local`, arquivos
`.env` reais nem senhas. O Cortex consulta o banco local; IA externa exige configuração
do servidor. Convites/recuperação por e-mail e integrações externas não configuradas
retornam indisponibilidade explícita. Contas locais podem ser criadas/recuperadas com
`npm run local:user -- --email dev@exemplo.local`.

**Este ambiente permite desenvolvimento e revisão funcional; não libera operação clínica
ou produção hospitalar.** A instalação do hospital depende dos critérios documentados
de migração, autorização, backup/restauração e aceite por domínio.

As seções abaixo preservam documentação histórica do snapshot de origem; suas contagens
e versões de ferramentas não substituem o inventário e a validação da edição local.

ERP/HIS hospitalar multiunidade para processos, Compras, Contratos, Fornecedores,
Almoxarifado, Financeiro, Governança e Assistência. O ETHRA é tratado como produto:
React/Vite e os domínios de negócio dependem de um Runtime ETHRA neutro; Base44 é o
adapter de infraestrutura atual, não a identidade arquitetural do sistema.

**Estado desta entrega:** base de código preparada para code review. Isso não é uma
certificação de segurança nem uma liberação assistencial. Prontuário, Regulação e
Faturamento SUS permanecem em homologação; integrações externas não estão automaticamente
homologadas porque existe código para elas.

## Comece pela revisão, sem conectar o banco

Na raiz de uma cópia privada do projeto:

```bash
npm ci
npm run check
```

A instalação é definida por `package-lock.json`. A validação não exige credenciais,
não inicia simulações e não invoca functions nem grava processos/pacientes. Ela verifica
código e produz o build frontend. A instalação de dependências pode precisar de rede.

Ambiente usado nesta revisão: Node.js 24.19.0 e npm 11.7.0. O backend usa Deno na
plataforma; a execução das functions em Deno não faz parte do comando de validação estática.

| Comando                           | O que verifica                                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`            | Formatação das fontes próprias e documentação                                                                           |
| `npm run check:architecture`      | Imports locais, camadas, ciclos, rotas/permissões, schemas, ausência do LAB e acoplamento de provider fora dos adapters |
| `npm run check:portability`       | Runtime ETHRA, Data Port, confinamento do SDK Base44 e consistência dos 29 adapters server-side                         |
| `npm run generate:postgres-model` | Regenera o baseline PostgreSQL a partir dos schemas ativos                                                              |
| `npm run check:postgres-model`    | Detecta drift entre os 134 JSONC ativos e o alvo PostgreSQL                                                             |
| `npm run typecheck`               | Tipos do frontend, incluindo módulos/configuração/hooks; sem emitir arquivos                                            |
| `npm run lint`                    | Regras e imports não utilizados nas fontes próprias cobertas pelo ESLint                                                |
| `npm run check:functions`         | Bundle dos 29 entrypoints; resolve os imports locais sem executar funções                                               |
| `npm test`                        | 1.615 testes isolados nesta revisão; um é ignorado sem o pacote oficial SIGTAP                                          |
| `npm run build`                   | Build local de desenvolvimento, em `dist-local`                                                                         |
| `npm run build:base44`            | Build do frontend com runtime Base44, em `dist` (comando usado na Vercel)                                               |
| `npm run check`                   | Executa a sequência acima e interrompe em caso de falha                                                                 |
| `npm run review:package`          | Gera pacote privado para code review, com manifesto SHA-256                                                             |
| `npm run export:portable`         | Gera pacote portátil do ETHRA com código, schemas, adapters, testes, docs e manifesto; sem banco/credenciais            |

Os avisos de schemas legados rematerializados pela Base44 são explícitos e separados
dos erros de arquitetura. Veja `docs/RETIRED_ARTIFACTS.md`. Não se deve apagar tabelas
ou registros reais para silenciar esses avisos.

Há uma suíte de 1.615 testes isolados nesta revisão (1.614 passaram e um foi ignorado
por ausência do pacote oficial SIGTAP local), cobrindo regras de domínio, Protocol-first, contratos,
funding temporal, documentos profissionais, Almoxarifado, Faturamento, Financeiro,
Clinical, Regulação, Agenda/Recepção, Guias, Leitos/Cirurgia, Ativos/Manutenção, Data Port, alvo PostgreSQL, portabilidade, runtime e kernel ERP/HIS. A prévia funcional isolada exercita componentes e gateways reais com banco em memória. Ainda faltam testes end-to-end autenticados no backend hospedado, multiusuário e de concorrência distribuída.
`check:functions` mantém dependências `npm:`/HTTP externas ao bundle: não valida as
APIs do SDK em execução, credenciais, rede, concorrência ou regras SUS oficiais.
As exclusões de código visual de terceiros e de infraestrutura legada estão descritas
em `jsconfig.json`, `eslint.config.js` e `.prettierignore`; não há promessa de tipagem estrita integral.

## Documentação para o desenvolvedor

Leia `docs/CODE_REVIEW_GUIDE.md` e, em seguida:

- `docs/ARCHITECTURE.md`: responsabilidades, dependências e exceções intencionais.
- `docs/DATA_MODEL.md`: 134 schemas ativos do produto agrupados por domínio.
- `docs/DEVELOPER_PLAYBOOK.md`: regras de manutenção, auditoria e homologação.
- `docs/REVIEW_FINDINGS.md`: riscos e limitações concretos para a revisão humana.
- `docs/BILLING_PROFESSIONALS_CATALOG.md`: cadastro profissional, vínculos PJ/unidade, filtros e diagnóstico de valores.
- `docs/CONTRACT_FINANCE_FLOW.md`: conciliação Contratos → Faturamento → Financeiro, produção sem teto e teto mensal.
- `docs/PURCHASE_RECEIPT_FINANCE_FLOW.md`: conferência Pedido × Recebimento × NF, divergências, estoque e projeção por NF no Financeiro.
- `docs/ENTERPRISE_EVOLUTION_AUDIT_2026-09-20.md`: classificação dos domínios e sequência de evolução enterprise.
- `docs/ETHRA_CLINICAL_ARCHITECTURE.md`: Patient 360, longitudinalidade, vínculo profissional, segurança e Clinical → Billing.
- `docs/SUPPLY_INTELLIGENCE.md`: metodologia de consumo, ABC/XYZ, cobertura, lead time e recomendação de reposição.
- `docs/HIS_MARKET_BENCHMARK.md`: benchmark funcional Tasy/MV/MEDITECH/Oracle/Epic e fontes oficiais SUS/RNDS.
- `docs/ETHRA_ASSISTANCE_BLUEPRINT.md`: blueprint das homes/worklists Clinical, Regulação e Billing.
- `docs/DESIGN_SYSTEM_THEME.md`: Light/Dark/System, tokens semânticos e regras de impressão.
- `docs/PROTOCOL_TO_CONTRACT_ARCHITECTURE.md`: origem processual obrigatória e formalização server-side do contrato.
- `docs/CONTRACT_FUNDING_HISTORY.md`: fonte temporal por contrato, vigência e preservação de pagamentos históricos.
- `docs/DATA_RECONCILIATION_2026-09-21.md`: reconciliação de contratos/fornecedores legados sem fabricação de protocolos.
- `docs/PORTABILITY_ARCHITECTURE.md`: runtime neutro, adapters, export portátil e plano de saída do provider.
- `docs/DATA_PORTABILITY.md`: Data Port v1, alvo PostgreSQL, drift check e limites de migração.
- `docs/ERP_KERNEL.md`: domínios oficiais e contratos de eventos canônicos do Hospital OS.
- `docs/SECTOR_INBOX_WORKFLOW.md`: caixas de entrada setoriais, avisos de chegada, leitura individual e limites.
- `docs/WARELINE_HOSPITAL_PHASES_2026-09-22.md`: evidências W1/W2, sete telas operacionais, vínculos, testes e dependências da implantação hospitalar.
- `docs/UNIT_PHYSICIAN_REQUISITIONS_FIX_2026-09-22.md`: diagnóstico de unidade, home médica por login e navegação canônica de requisições.
- `docs/UNIT_DIRECTORY_COMPATIBILITY_HOTFIX_2026-09-22.md`: compatibilidade do seletor quando o backend rejeita list_units.
- `docs/VALIDATION_REPORT.md`: resultados da validação desta entrega.
- `src/modules/README.md`: convenção dos módulos e fontes das regras.

## Estrutura do código

```text
src/
  App.jsx                    providers e composição das rotas
  core/                      kernel ERP/HIS e contratos provider-neutral
  platform/
    runtime.js               fronteira única de runtime do produto
    data/                     Data Port provider-neutral + adapters
    adapters/base44/         implementação do runtime do provider atual
    policies/                políticas neutras de plataforma
  config/                    rotas protegidas e navegação
  modules/<dominio>/
    config/                  status, fluxos e constantes do domínio
    services/                consultas/comandos via Runtime ETHRA
    components/              componentes específicos quando necessários
  pages/                     composição e estado das telas
  components/                shell, componentes reutilizados e biblioteca visual
  lib/                       autenticação, assinatura e arquivos via runtime
base44/
  entities/                  schemas atuais do provider
  functions/<gateway>/
    entry.ts                 regras/dispatch do gateway
    runtime.ts               adapter local exigido pelo empacotamento Base44
migration/postgres/           baseline gerado do alvo PostgreSQL
scripts/                     verificadores, geradores e pacote portátil
tests/                       testes unitários de domínio, runtime e gateways
docs/                        arquitetura, modelo de dados e guia de revisão
```

Os domínios incluem `administration`, `processes`, `purchases`, `suppliers`, `contracts`,
`inventory`, `governance`, `finance`, `privacy`, `integrations`, `clinical`, `regulation`,
`billing` e `queues`; `cortex` é um módulo transversal. Há 50 páginas e 59 arquivos de
services. Componentes existentes em `src/components/purchases`,
`contracts`, `process` e `admin` são mantidos por compatibilidade; não representam
implementações paralelas de regras de negócio.

Páginas e componentes de negócio chamam os services. Persistência nos módulos passa pelo
`ethraData`; auth/functions/integrations passam pelo `ethraRuntime`. Código de negócio
não importa SDK Base44 nem `@/api/base44Client`. O gate `check:portability` impede
novo acoplamento fora dos adapters. Autenticação e exclusão
administrativa continuam sendo infraestrutura, mas também passam pela fronteira do runtime. **Service frontend não é barreira de segurança**: RLS e validação
nos gateways precisam ser revisados independentemente.

## Backend do Faturamento SUS

O endpoint permanece `susBillingGateway`. Seu `entry.ts` autentica, autoriza e encaminha
a ação. A implementação está em `base44/functions/susBillingGateway/modules/`:

- `common.ts`: normalização e validações compartilhadas.
- `references.ts`: referências SIGTAP/CNES.
- `competence.ts`: avaliação da competência e histórico.
- `handlers/`: cockpit/pré-auditoria, competência, importações, origens e remessas.

A refatoração preserva os nomes externos dos gateways. Não criar novas cópias de um
mesmo fluxo em páginas ou transformar novamente o dispatcher em um monólito.

## Executar a interface ou os backends

No sandbox remoto Base44, os arquivos são sincronizados pela própria plataforma.
Não executar `base44 deploy`, `entities push` ou outros comandos de publicação manual
sobre esse sandbox. Preview e teste operacional exigem uma sessão autorizada.

Para uma revisão local, **primeiro execute apenas `npm ci` e `npm run check`**. O comando
`npm run dev` inicia Vite; ele não constitui, por si só, um banco isolado de homologação.
`src/platform/runtime.js`, o adapter selecionado e as variáveis de `.env.example` devem
ser conferidos antes de qualquer interação com a interface. Não compartilhar `.env.local` nem apontar o colega
para o ambiente institucional com poderes de gravação.

A documentação pública distingue projetos backend CLI de aplicativos do Builder.
Por isso, esta entrega não presume que `base44 link` conecte este app do Builder nem
que um comando local execute um ambiente totalmente isolado. A execução local de
functions depende de Deno e da configuração específica do projeto. Confira os guias
oficiais antes de preparar um ambiente separado:

- https://docs.base44.com/developers/backend/overview/local-dev/get-started
- https://docs.base44.com/developers/backend/overview/local-dev/local-development-overview
- https://docs.base44.com/developers/references/cli/commands/link

Essas referências descrevem a plataforma; o runtime local completo deste app não foi
homologado nesta rodada. Recursos encaminhados à nuvem podem produzir efeitos reais.

## Enviar para revisão privada

Depois de `npm run check`, execute:

```bash
npm run review:package
```

O resultado fica em `review-package/`, com fontes, documentação e `MANIFEST.json`.
O empacotador usa uma lista de diretórios permitidos; exclui `.git`, `.env` reais,
`.npmrc`, `node_modules`, builds, logs, fontes binárias e os artefatos aposentados
identificados em `scripts/retired-artifacts.json`. Nenhum dado do banco é exportado.
A compactação usa `tar`; se não estiver disponível, a pasta gerada pode ser compactada
com a ferramenta local. A verificação preventiva de padrões de segredos não substitui
uma auditoria especializada. Compartilhar por canal privado, nunca em `public/`.

## Regras que não devem ser quebradas

Não hardcodar pessoas em autorização. Não remover trilhas/assinaturas para acelerar
a tela. Não tornar PDFs administrativos públicos para contornar acesso. Não escrever
saldos diretamente pela interface. Não sobrescrever registros clínicos assinados.
Não confundir cadastro de integração com transmissão oficial homologada.

O ETHRA LAB não possui página, rota ou runner ativo nesta versão. Esta entrega não
reinicia testes de hospital simulado nem altera os dados institucionais e demonstrativos.

## Preparação para apresentação

Veja `docs/PRESENTATION_CLEANUP.md`: dados de ambientes aposentados não entram nas consultas operacionais. A exclusão física é uma ação autenticada de Superadmin em Administração; exige cópia privada e conferência dos exemplos. Não confundir recorte de consulta com remoção executada.

## Preparação SIA/SIH

A Central de Faturamento agora separa SIA, SIH e outros pagadores. Veja `docs/BILLING_SIA_SIH_PILOT.md` para o escopo, conferência de competências, lotes segregados, limites e pendências. O núcleo de produção usa `billingGateway/modules/`; o técnico usa `susBillingGateway/modules/`. Os módulos backend ficam dentro da pasta da função, conforme a restrição de empacotamento da plataforma. Não foi homologado um leiaute oficial nesta etapa.

## Simplificação de interface

Consulte `docs/UX_SIMPLIFICATION.md` para a organização por tarefa, componentes comuns,
fontes UX e limites de validação. `npm run check` inclui os testes puros de busca,
paginação e navegação. A revisão de navegador é opcional: `npm run check:ui`, com
Playwright/Chromium disponíveis, usa exclusivamente fixtures locais e APIs em memória.
Ela não autentica no Base44, não dispara simulações e não grava registros institucionais.
