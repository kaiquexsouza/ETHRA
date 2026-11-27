# ETHRA Hospital OS — Arquitetura

## 1. Objetivo arquitetural

O ETHRA é organizado por **domínio de negócio + infraestrutura compartilhada**. A regra central é manter UI, regra de negócio, integração/backend e persistência em camadas previsíveis para reduzir acoplamento e facilitar manutenção por terceiros.

## 2. Estrutura principal

```text
ETHRA Hospital OS
├── src/
│   ├── core/                      kernel ERP/HIS provider-neutral
│   ├── platform/
│   │   ├── runtime.js               fronteira de runtime do produto
│   │   ├── data/                     Data Port + adapter de persistência
│   │   ├── adapters/base44/         provider atual
│   │   └── policies/                políticas neutras
│   ├── api/                       shims de compatibilidade legada
│   ├── config/
│   │   ├── navigationConfig.js    menu e navegação
│   │   └── routes.jsx             rotas protegidas por permissão
│   ├── components/
│   │   ├── app/                   shell do produto
│   │   ├── admin/                 UI administrativa compartilhada
│   │   ├── purchases/             UI de Compras
│   │   ├── contracts/             UI de Contratos
│   │   ├── process/               UI processual compartilhada
│   │   ├── common/                componentes comuns
│   │   └── ui/                    biblioteca visual
│   ├── modules/
│   │   ├── administration/
│   │   ├── processes/
│   │   ├── purchases/
│   │   ├── suppliers/
│   │   ├── contracts/
│   │   ├── inventory/
│   │   ├── governance/
│   │   ├── finance/
│   │   ├── privacy/
│   │   ├── integrations/
│   │   ├── clinical/
│   │   ├── regulation/
│   │   ├── billing/
│   │   ├── queues/
│   │   └── cortex/                   serviços transversais do assistente
│   ├── pages/                     composição de telas/rotas
│   ├── lib/                       infraestrutura transversal
│   └── hooks/
├── base44/
│   ├── entities/                  schemas atuais do provider
│   ├── functions/<gateway>/
│   │   ├── entry.ts               gateway/regra
│   │   └── runtime.ts             adapter local exigido pelo provider
│   └── auth/
├── docs/
└── README.md
```

## 3. Regra de dependência

A direção desejada é:

```text
PAGE / ROUTE
   ↓
COMPONENTE DO DOMÍNIO
   ↓
SERVICE / CONFIG DO MÓDULO
   ↓
INFRAESTRUTURA OU BACKEND FUNCTION
   ↓
ENTITY / INTEGRAÇÃO EXTERNA
```

Páginas não devem reconstruir regras que pertencem ao módulo. Componentes de negócio não devem gravar entities diretamente quando a ação exige validação, assinatura, idempotência ou autorização de backend.

A dependência de infraestrutura segue outra regra obrigatória:

```text
DOMÍNIO / SERVICE / LIB TRANSVERSAL
   ↓
ETHRA RUNTIME
   ↓
ADAPTER DO PROVIDER
```

SDKs de cloud/banco não entram em pages, components, services ou core. Persistência de domínio passa pelo `ETHRA Data Port`; auth/functions/integrations usam `ETHRA Runtime`. O provider atual é Base44, confinado em `src/platform/adapters/base44/`, `src/platform/data/adapters/base44DataPort.js` e nos `runtime.ts` locais das functions.

## 4. Configuração transversal

### Rotas

`src/config/routes.jsx` contém os grupos de rotas protegidas e a associação entre tela e permissão.
As telas são carregadas sob demanda por rota; `src/App.jsx` fornece o fallback de
carregamento durante a importação dinâmica.

`src/App.jsx` deve permanecer pequeno: providers, rotas públicas, shell autenticado e montagem das configurações de rota.

### Navegação

`src/config/navigationConfig.js` contém:

- seções do menu;
- caminhos principais;
- permissão necessária por entrada;
- links de Administração.

Sidebar e cards de Administração reutilizam a mesma configuração.

### Permissões

`src/modules/administration/config/permissionCatalog.js` é a fonte central dos códigos de permissão e templates de perfis.

Navegação não substitui autorização de backend. Esconder um botão não é controle de segurança.

## 5. Portabilidade e runtime

O ETHRA não considera Base44 parte do domínio do produto. O runtime frontend é selecionado por `VITE_ETHRA_RUNTIME` e validado por `src/platform/contracts/runtimeContract.js`.

O provider atual é `base44`. O build carrega `@base44/vite-plugin` apenas quando esse runtime é selecionado.

No frontend, `npm run check:portability` exige que o SDK Base44 permaneça em `src/platform/adapters/base44/`. No backend, a limitação de empacotamento do Base44 exige um `runtime.ts` local em cada function; esses 20 arquivos são verificados para permanecerem idênticos.

O pacote `npm run export:portable` exporta código, schemas, testes, docs e adapters com manifesto SHA-256, sem banco ou credenciais. Consulte `PORTABILITY_ARCHITECTURE.md`.

### Data Port

`src/platform/data/` define o contrato de persistência do produto. Services de domínio usam `ethraData` e não `ethraRuntime.entities`.

A versão 1 preserva a semântica CRUD/query necessária à migração progressiva. O adapter atual traduz esse contrato para entities Base44.

O alvo PostgreSQL é gerado de forma determinística em `migration/postgres/`. `npm run check:postgres-model` impede drift entre JSONC e o baseline self-hosted. Consulte `DATA_PORTABILITY.md`.

## 6. Kernel ERP/HIS

`src/core/erp/productKernel.js` registra os 13 domínios oficiais do produto e os tipos de eventos canônicos reservados.

`src/core/events/domainEvent.js` define o envelope provider-neutral de eventos internos com organização, unidade, ator, correlação, entidade, horário e payload.

Esse kernel não implementa event bus nem event sourcing; ele define contratos de integração internos para reduzir acoplamento entre domínios. Consulte `ERP_KERNEL.md`.

## 7. Domínios

### Processos

`src/modules/processes/`

Responsável por protocolo comum, status, etapas, acesso e contexto dos processos de Compra/Contratação.

Fonte de etapas/status: `src/modules/processes/config/processConfig.js`.

Ações auditáveis usam a infraestrutura de assinatura e o backend `secureProcessAction` quando aplicável.

### Compras

`src/modules/purchases/`

Responsável por itens solicitados, cotações, mapa de cotação, seleção do vencedor e pós-compra. `purchaseService.js` concentra operações que antes estavam implementadas dentro dos componentes. O pós-compra integra o recebimento do Almoxarifado à conferência fiscal Pedido × Recebimento × NF; divergências bloqueiam o ateste até revisão autorizada e justificada.

### Fornecedores

`src/modules/suppliers/`

Um fornecedor possui cadastro corporativo único e múltiplos vínculos com Compras/Contratos. CNPJ é normalizado e duplicidades devem ser evitadas. Consulta externa de CNPJ fica isolada no service/backend; segredo de provedor não deve ir para frontend.

### Contratos

`src/modules/contracts/`

Responsável por pesquisa de mercado, documentos, minuta/jurídico, formalização, cadastro vigente, financeiro, aditivos e documentos. Novos contratos operacionais são **Protocol-first**: nascem de `Process` de contratação e são formalizados por `contractFormalizationGateway`, que valida vencedor/documentos/valores, cria/reutiliza Supplier, cria o Contract idempotentemente e move o protocolo para acompanhamento. O cadastro direto permanece somente como compatibilidade/legado e recusa novos registros sem processo válido. Consulte `PROTOCOL_TO_CONTRACT_ARCHITECTURE.md`.

### Almoxarifado

`src/modules/inventory/`

Adota **livro de movimentações + saldo materializado**. Mutações críticas de saldo passam pelos gateways backend. Telas não alteram diretamente `InventoryBalance`, `InventoryBatch` ou `InventoryMovement`.

Taxonomia de novos produtos segue Tipo de Material → Grupo → Subgrupo → Item e preserva histórico de reclassificação. `InventoryMaterialType`, `UnitOfMeasure`, grupos/subgrupos, itens e localizações ficam organizados como cadastros mestres; grupos legados sem tipo permanecem operáveis durante saneamento progressivo.

O recebimento de Compra preserva quantidade física, quantidade fiscal, preço cotado, preço da NF, DANFE/XML privados e divergências. Entradas usam `commandId` determinístico por item para permitir retry sem duplicar estoque. A liberação de divergência fiscal é autorizada no backend e registrada em assinatura + ledger.

`inventoryPlanningGateway` calcula a Foundation de Supply Intelligence a partir do livro de movimentos, saldos, requisições e Compras abertas. A análise é somente leitura, respeita `UserUnit`, explicita histórico insuficiente e não executa transferência/Compra automaticamente. Consulte `SUPPLY_INTELLIGENCE.md`.

### Governança

`src/modules/governance/`

Parcerias, planos, metas, fontes, prestação de contas, documentos institucionais, vencimentos, conformidade, transparência, dashboard e relatórios institucionais.

### Financeiro

`src/modules/finance/` + `base44/functions/financialCoreGateway/`

Centraliza contas a pagar e receber geradas por Compras, Contratos e Faturamento. Títulos preservam a origem operacional, fonte de recurso, emenda, unidade e trilha da baixa. Baixas financeiras usam comando idempotente, assinatura e ledger; contas vinculadas são validadas no backend contra unidade, fonte e emenda. Recebimentos originados do Faturamento são recompostos a partir das baixas postadas, sem regressão do saldo na sincronização. `ContractFundingAllocation` acrescenta vigência temporal da fonte de cada contrato; Finance altera a fonte por data e pagamentos já postados preservam o snapshot histórico. Consulte `CONTRACT_FUNDING_HISTORY.md`.

Para Compras com recebimento fiscal estruturado, a obrigação financeira nasce por Nota Fiscal liberada, usando o valor do documento recebido e preservando a referência ao recebimento. Compras com múltiplas NFs mantêm múltiplas obrigações, e o processo só é concluído quando todas estiverem pagas. Dados legados sem recebimento fiscal estruturado preservam fallback compatível.

### Privacidade

`src/modules/privacy/`

ROPA/atividades de tratamento, casos de proteção de dados, retenção e incidentes de segurança. Mutações sensíveis passam pelo `privacyGateway`.

### Integrações

`src/modules/integrations/`

Fila e acompanhamento de integrações externas. Uma UI de domínio não deve conversar diretamente com RNDS, Bionexo, TCEHub, SGH ou outro provedor.

### Prontuário

`src/modules/clinical/`

MPI/paciente, atendimentos, registros assinados, acesso clínico, break-glass e Patient 360 longitudinal. A home clínica agora é orientada por worklists reais (`clinical_home`) antes da busca MPI: meus atendimentos, episódios abertos, episódios sem registro, agenda regulatória e resultados recentes dentro do escopo autorizado. A Foundation 2.0 separa NOW/HISTORY, preserva snapshot do vínculo profissional/PJ/contrato em procedimentos e expõe produção candidata minimizada ao Faturamento. `clinicalGateway` revalida usuário ativo, organização, unidade, concessão clínica e relação assistencial. Continua em homologação controlada. Consulte `ETHRA_CLINICAL_ARCHITECTURE.md` e `ETHRA_ASSISTANCE_BLUEPRINT.md`.

### Regulação

`src/modules/regulation/`

Central operacional de Regulação baseada em worklists, prioridade registrada, tempo de espera, próxima ação, histórico `RegulationEvent` e máquina de estados server-side. O gateway valida usuário ativo, organização, unidade e vigência do grant e bloqueia saltos de estado e marcação manual de `sent/confirmed` sem conector homologado. MIRA/RIRA/RNDS continuam preparação interna. Está em homologação.

### Faturamento SUS

`src/modules/billing/` + `base44/functions/susBillingGateway/`

Produção, pré-auditoria, competência, arquivos de importação, referências SUS, lotes e remessas. A home de Billing adiciona cockpit por exceção sobre as validações existentes: cadastro/vínculo, contrato/tabela, autorização, referência SUS, prontas e rejeitadas/glosas. O frontend apenas organiza `validation_errors` e estados já calculados; não cria regra SUS. Procedimentos assinados no ETHRA Clinical podem aparecer como candidatas mínimas no Billing; a captura continua passando pelo `billingGateway`, tabela contratual, catálogo, competência e regras do instrumento, sem copiar narrativa clínica.

O backend foi dividido internamente:

```text
base44/functions/susBillingGateway/modules/
├── common.ts
├── competence.ts
├── references.ts
└── handlers/
    ├── cockpitAudit.ts
    ├── competence.ts
    ├── imports.ts
    ├── sources.ts
    └── transmissions.ts
```

`entry.ts` é apenas o gateway/dispatcher.

## 6. Infraestrutura transversal deliberada

Alguns acessos Base44 ficam fora dos módulos por serem infraestrutura e não regra de um domínio:

- `src/lib/AuthContext.jsx`
- `src/lib/signedActions.js`
- `src/lib/privateFiles.js`
- `src/lib/processDeletion.js`
- `src/lib/theme.js` + `next-themes` no `App.jsx`
- páginas de autenticação

Isso é intencional. Não usar como precedente para novas páginas acessarem entities diretamente.

### Aparência / tema

O Design System suporta `light`, `dark` e `system`. `index.html` aplica a preferência `ethra_theme` antes do primeiro paint; `ThemeProvider` mantém sincronização durante o runtime. O Topbar oferece alternância rápida. Tokens semânticos de status e uma camada temporária de compatibilidade permitem migração progressiva de componentes legados sem duplicar componentes. Impressão continua clara independentemente do tema. Consulte `DESIGN_SYSTEM_THEME.md`.

## 7. Regras de integridade

1. Mudanças relevantes de processo devem gerar auditoria/assinatura.
2. Nunca registrar ação como se tivesse sido feita por outro usuário.
3. PDFs administrativos permanecem privados até publicação explícita.
4. Não hardcodar nomes de pessoas em autorização.
5. Unidades são expansíveis; não assumir apenas CEMAB/HMIAB.
6. Status, fluxos e cálculos devem ter uma fonte central.
7. Exclusão de processo é operação especial de Superadmin com log mínimo.
8. Fornecedor é cadastro único com múltiplos vínculos.
9. Credenciais de integração ficam no backend.
10. Estoque não sofre mutação direta por UI.
11. Catálogo movimentado não deve ser destruído para “corrigir” duplicidade.
12. Dados clínicos assinados recebem adendo em vez de sobrescrita silenciosa.
13. Integração em homologação não deve ser apresentada como produção.
14. Dados de demonstração devem permanecer identificados com `DEMO`/`[DEMO]`.

## 8. Backend functions

Gateways atualmente existentes incluem:

- `secureProcessAction`
- `secureAudit`
- `inventoryGateway`
- `inventoryPlanningGateway`
- `inventoryRequestGateway`
- `inventoryCountGateway`
- `contractDocumentGateway`
- `contractFinanceGateway`
- `contractLifecycleGateway`
- `contractFormalizationGateway`
- `purchaseFinanceGateway`
- `financialCoreGateway`
- `clinicalGateway`
- `regulationGateway`
- `billingGateway`
- `susBillingGateway`
- `privacyGateway`
- `supplierComplianceGateway`
- `presentationCleanupGateway`
- `cnpjLookup`

Functions devem validar autenticação, autorização, escopo organizacional e invariantes do domínio antes de mutar dados sensíveis.

## 9. Estratégia de evolução

Não criar uma segunda arquitetura paralela. Ao implementar funcionalidade nova:

1. identificar o módulo proprietário;
2. criar/ampliar config/service/component do módulo;
3. usar gateway quando a operação exigir segurança/atomicidade/auditoria;
4. deixar a page apenas coordenar estado e apresentação;
5. atualizar documentação quando surgir nova fronteira ou regra estrutural.

## Cadastro profissional e catálogo de faturamento

Profissionais, vínculos PJ/unidade e especialidades são responsabilidade do domínio `billing`, reutilizando `Supplier`, `Contract`, `Unit` e usuários existentes. A resolução do vínculo é feita por `billingGateway/modules/professionals.ts`, e a captura conserva snapshots por evento. Não há criação paralela de usuários nem concessão clínica automática. `catalogueTools.js` contém os filtros de apresentação; o parser de distribuição SIGTAP fica em `susBillingGateway/modules/sigtapParser.ts`. A política de carregamento distingue componente ausente de valor zero e origem técnica de autenticação oficial. Consulte `BILLING_PROFESSIONALS_CATALOG.md`.

## Padrões de interface por tarefa

`src/components/common/WorkspaceTabs`, `TaskDrawer`, `TaskAction` e `PageNavigation`
concentram a navegação local de tarefas; `src/hooks/usePagination` pagina somente
registros carregados. `src/lib/workspaceUX` contém funções puras de busca/navegação.
`PageFinder` usa a mesma configuração de navegação e permissões da sidebar.
Esses componentes não consultam entidades, não autorizam gravações e não armazenam
rascunhos de pacientes no navegador. A persistência continua nos services existentes.
Revisão isolada de navegador: `scripts/check-ui-offline.mjs` / `tests/ui-offline`.
Ver `docs/UX_SIMPLIFICATION.md` para decisões, fontes e limitações.

## Incremento de jornadas hospitalares — 22/09/2026

`careOperationsGateway` organiza acesso/identidade, recursos/ofertas/recepção, guias, leitos/cirurgia e vínculo regulatório em módulos locais da função. `assetMaintenanceGateway` organiza identidade física, manutenção, planos informados e eventos de ativo dentro de Inventory. Services e adapters preservam as fronteiras do Runtime ETHRA; as telas não acessam persistência diretamente.

Sete rotas adicionais possuem permissões independentes: Agendamento, Atendimento, Guias, Cirurgia, Leitos, Patrimônio e Manutenção. Agenda/recepção usam projeções mínimas de Patient/ClinicalVisit. O PEP continua sob seu próprio gateway, sem concessão automática por recepcionar um paciente.

RegulationRequest → CareAppointment → ClinicalVisit → QueueTicket preserva identidade e origem sem marcar transmissão externa. Fechamento clínico assinado projeta o estado da marcação, não liberação física do leito. A ponte CareAuthorization → BillingEvent pertence ao billingGateway e mantém validação/competência; não gera remessa ou recebimento por existir uma guia. HospitalAsset e as OS impeditivas são consultados na programação e confirmação cirúrgica.

Eventos operacionais e chaves de comando fornecem rastreabilidade e retomadas delimitadas, não transação distribuída. Configuração institucional, concorrência, falhas parciais e arbitragem universal de recursos exigem homologação adicional. Consulte `WARELINE_HOSPITAL_PHASES_2026-09-22.md` para separar evidência observada, propostas adaptadas, entrega e dependências.
