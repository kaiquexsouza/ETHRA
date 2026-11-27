# Desenvolvimento modular da edição independente

## Começar

Com Node.js 24 instalado, execute `npm ci` e `npm run dev`. Esse comando prepara
uma base inicial vazia quando necessário e abre a interface e a API no mesmo
endereço: `http://127.0.0.1:4173`. Leia a senha gerada em
`.ethra-local/ACESSO-LOCAL.txt`. Mudanças em React/CSS aparecem automaticamente;
reinicie o comando depois de alterar o backend.

Para demonstrar a versão compilada, execute `npm run local:setup` e
`npm run local:start`. Pare uma execução antes de abrir outra na mesma porta.
O comando `npm run build` agora produz a interface local em `dist-local`.
`dev:base44` e `build:base44` preservam os comandos de referência da plataforma;
eles exigem configuração explícita do ambiente remoto.

## Responsabilidades e pastas

| Módulo                           | Pasta principal                     | Backend responsável                                                                                                                            |
| -------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Administração                    | `src/modules/administration`        | sessionGateway; presentationCleanupGateway                                                                                                     |
| Protocolos e auditoria           | `src/modules/processes`             | secureProcessAction; processInboxGateway; secureAudit                                                                                          |
| Compras                          | `src/modules/purchases`             | purchaseFinanceGateway                                                                                                                         |
| Fornecedores                     | `src/modules/suppliers`             | cnpjLookup; supplierComplianceGateway                                                                                                          |
| Contratos                        | `src/modules/contracts`             | contractDocumentGateway; contractFinanceGateway; contractFormalizationGateway; contractLifecycleGateway                                        |
| Estoque, patrimônio e manutenção | `src/modules/inventory`             | inventoryGateway; inventoryCountGateway; inventoryRequestGateway; inventoryPlanningGateway; inventoryWorkspaceGateway; assetMaintenanceGateway |
| Governança                       | `src/modules/governance`            | Serviços e Data Port existentes                                                                                                                |
| Financeiro                       | `src/modules/finance`               | financialCoreGateway                                                                                                                           |
| Privacidade                      | `src/modules/privacy`               | privacyGateway                                                                                                                                 |
| Integrações                      | `src/modules/integrations`          | Serviços de integração existentes                                                                                                              |
| Assistência                      | `src/modules/clinical`              | clinicalGateway; careOperationsGateway                                                                                                         |
| Regulação                        | `src/modules/regulation`            | regulationGateway                                                                                                                              |
| Faturamento                      | `src/modules/billing`               | billingGateway; susBillingGateway                                                                                                              |
| Filas                            | `src/modules/queues`                | queueGateway                                                                                                                                   |
| Cortex                           | `src/modules/cortex` e `src/cortex` | cortexGateway                                                                                                                                  |

O catálogo verificável está em `scripts/module-ownership.json`. O verificador
confere os 15 domínios do kernel, as pastas de módulos e todos os 29 gateways.
Cada gateway tem um responsável principal; outros módulos podem consumir seu
contrato público. Não significa isolamento total entre os domínios.

## Direção das dependências

```text
Página → componente → service/config do módulo
                         ├→ ethraData → adapter de dados
                         └→ ethraRuntime → autenticação, arquivos e gateways

Gateway → regras e políticas do domínio → adapter do servidor → SQLite local
```

As funções permanecem em `base44/functions` para preservar os mesmos pontos de
entrada e facilitar comparação com a origem. O Node substitui o SDK somente na
fronteira de infraestrutura. Nenhuma renomeação cosmética dos módulos foi feita.

O servidor local foi dividido por responsabilidade:

| Caminho                                                | Responsabilidade                                      |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `server/local/server.mjs`                              | HTTP, proteção de origem, composição e modo de edição |
| `server/local/auth.mjs`                                | Senhas, sessões e bloqueio de tentativas              |
| `server/local/files.mjs`                               | Arquivos privados e links temporários                 |
| `server/local/gateways.mjs`                            | Carregamento dos gateways TypeScript no Node          |
| `server/local/gateway-context.mjs`                     | Contexto autenticado entre funções                    |
| `server/local/data.mjs`                                | Persistência SQLite e fronteira pública de dados      |
| `server/local/data/query.mjs`                          | Filtros, operadores e ordenação                       |
| `server/local/data/validation.mjs`                     | Validação de campos e registros                       |
| `server/local/data/jsonc.mjs`                          | Leitura dos schemas com comentários                   |
| `server/local/data/constants.mjs`                      | Metadados, propriedades e limites                     |
| `server/local/policy.mjs`                              | Políticas de acesso e restrições de escrita           |
| `base44/functions/supplierComplianceGateway/access.ts` | Permissões, organização e paginação fiscal            |

## Como acrescentar funcionalidade

1. Defina o módulo responsável e o comportamento esperado, incluindo acesso negado.
2. Coloque consultas no service do módulo; não consulte banco diretamente na página.
3. Coloque decisões críticas no gateway e preserve assinaturas, autoria e auditoria.
4. Reutilize as configurações centrais de permissões, rotas e etapas.
5. Para um domínio novo, registre pasta, kernel e responsabilidade dos gateways.
6. Rode `npm run check`. Para mudanças na infraestrutura local, rode também o
   cenário de login, persistência e documentos no navegador.
7. Gere o envio com `npm run local:package` e confira com `npm run check:package`.

Não copie `.ethra-local`, `.env.local-server` nem `node_modules` para os colegas.
O ZIP redistribuível é gerado por lista permitida de arquivos e inclui hashes.

## Crescimento posterior

Os gates de arquitetura verificam imports, ciclos, fronteiras, rotas/permissões e
schemas, incluindo agora o servidor local. Eles não substituem testes de jornadas.
Gateways e páginas extensos da origem continuam candidatos a divisão incremental
por caso de uso. Faça isso junto a uma mudança concreta e seus testes, evitando
reescrever simultaneamente regras financeiras, assistenciais e de estoque.

SQLite é a implementação de desenvolvimento. O baseline PostgreSQL em `migration`
é ponto de partida para outro adapter, não um backend PostgreSQL já implementado.
Agendador, e-mail, IA configurada e operação multiusuário continuam fronteiras com
aceite próprio, descritas no relatório desta revisão.
