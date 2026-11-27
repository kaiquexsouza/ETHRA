# ETHRA Governança — Guia rápido para Code Review

Este documento foi preparado para uma revisão externa do código. Ele descreve onde estão as regras, quais fronteiras são intencionais e quais áreas ainda estão em homologação.

## 1. Ordem recomendada de leitura

1. `README.md`
2. `docs/ARCHITECTURE.md`
3. `docs/DATA_MODEL.md`
4. `docs/DEVELOPER_PLAYBOOK.md`
5. `src/config/routes.jsx`
6. `src/config/navigationConfig.js`
7. `src/modules/README.md`
8. `src/modules/processes/config/processConfig.js`
9. `src/lib/signedActions.js`
10. gateways backend relevantes em `base44/functions/`

## 2. Stack e estrutura

- React + Vite no frontend.
- Base44 SDK para auth, entities, functions e storage.
- React Router para rotas.
- TanStack Query disponível para cache/queries.
- Tailwind/utilitários visuais e componentes em `src/components/ui/`.
- Backend serverless em TypeScript/Deno-style dentro de `base44/functions/`.
- Schemas persistidos em `base44/entities/*.jsonc`.

## 3. Fronteira arquitetural esperada

```text
route/page
   ↓
component do domínio
   ↓
service/config do módulo
   ↓
ETHRA Runtime → adapter do provider ou backend function
   ↓
entity/schema
```

Páginas e componentes de negócio **não devem manipular entities diretamente**. Depois da reorganização, os acessos diretos a `base44.entities` fora de `src/modules/*/services` ficaram restritos a infraestrutura deliberada:

- `src/lib/AuthContext.jsx` — carrega perfil/unidades da sessão;
- `src/lib/processDeletion.js` — exclusão administrativa especial com log;
- `src/lib/signedActions.js` — assinatura/auditoria transversal;
- `src/lib/privateFiles.js` — armazenamento privado;
- páginas de autenticação usam `base44.auth`, não regra de negócio.

Se uma nova tela precisar buscar/gravar dados de domínio, crie ou amplie um service do módulo.

## 4. Fontes centrais de regra

- Processos: `src/modules/processes/config/processConfig.js`
- Permissões: `src/modules/administration/config/permissionCatalog.js`
- Navegação: `src/config/navigationConfig.js`
- Rotas protegidas: `src/config/routes.jsx`
- Contratos: `src/modules/contracts/config/contractConfig.js`
- Financeiro contratual: `src/modules/contracts/services/contractFinancials.js`
- Compras: `src/modules/purchases/config/purchaseConfig.js`
- Estoque: `src/modules/inventory/config/inventoryConfig.js`
- Prontuário: `src/modules/clinical/config/clinicalConfig.js`
- Regulação: `src/modules/regulation/config/regulationConfig.js`
- Faturamento SUS: `src/modules/billing/config/susBillingConfig.js`

Evitar recriar mapas de status, etapas, documentos obrigatórios ou permissões em páginas.

## 5. Segurança e auditoria — áreas críticas

Revisar com atenção especial:

- `src/lib/AuthContext.jsx`
- `src/components/ProtectedRoute.jsx`
- `src/components/PermissionRoute.jsx`
- `src/components/AdminOnlyRoute.jsx`
- `src/lib/signedActions.js`
- `src/lib/processDeletion.js`
- `src/lib/privateFiles.js`
- `base44/functions/secureProcessAction/`
- `base44/functions/secureAudit/`
- schemas com RLS em `base44/entities/`

Mudanças de estado processual relevantes devem gerar trilha/assinatura. Documentos administrativos devem continuar privados até um fluxo explícito de publicação.

## 6. Backend do Faturamento SUS

O endpoint público continua sendo:

`base44/functions/susBillingGateway/entry.ts`

Ele foi reduzido a autenticação, autorização, contexto e dispatch. A implementação está separada em:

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

Isso evita que o gateway volte a concentrar sincronização SIGTAP/CNES, pré-auditoria, competência, importação e remessas em um único arquivo.

## 7. Estado dos módulos assistenciais

`clinical`, `regulation` e `billing` estão marcados como **homologação**. O código já possui fundações funcionais, mas não deve ser tratado como substituto de sistemas assistenciais oficiais sem validação clínica, jurídica, LGPD, continuidade/backup e homologação das integrações.

O Faturamento SUS mantém referências por competência. SIGTAP/CNES precisam ser versionados e validados; integração externa não deve ser marcada como produção apenas por existir um adaptador técnico.

## 8. O que foi deliberadamente removido

- runtime do ETHRA LAB (página/rota/runner). Schemas antigos podem ser rematerializados pela plataforma e são excluídos do pacote; veja `docs/RETIRED_ARTIFACTS.md`;
- páginas legadas/duplicadas;
- schemas `noop`, probes e placeholders não pertencem ao produto revisado; a exclusão física de metadados na nuvem não foi concluída por remoção de arquivos;
- regras duplicadas que estavam dentro de páginas.

Não reintroduzir esses artefatos sem uma necessidade real e documentada.

## 9. Testes e validação atual

```bash
npm ci
npm run check
```

O comando verifica formatação, fronteiras/imports/ciclos/rotas, tipos frontend, lint,
bundles locais de todos os backends, a suíte automatizada atual e build. Em 21/09/2026,
a validação contém 20 entrypoints e 271 testes isolados, além dos gates de portabilidade e drift PostgreSQL.
Resultados desta entrega: `docs/VALIDATION_REPORT.md`.

Os testes unitários não usam banco/rede. Não há suíte integrada/end-to-end nem
homologação de execução Deno nesta entrega. Dependências externas dos backends ficam
fora do bundle; a validação não certifica o SDK em execução.

Antes de testar mutações, leia `docs/REVIEW_FINDINGS.md`. Para uma cópia privada das
fontes sem credenciais ou artefatos aposentados, use `npm run review:package`.

## 10. Pontos úteis para o reviewer questionar

- RLS dos schemas e coerência com a autorização feita pelos gateways.
- Idempotência e concorrência nas funções críticas.
- Cobertura de auditoria/assinatura para cada transição importante.
- Estratégia de testes automatizados para processos, estoque e módulos assistenciais.
- Paginação em consultas que podem crescer muito.
- Separação entre regra institucional configurável e regra hardcoded.
- Resiliência/timeout/retry de integrações externas.
- Observabilidade de functions em produção.

## 11. Princípios do produto que não devem ser quebrados

- Nenhum nome de funcionário em lógica de autorização.
- Nenhuma regra deve assumir que existem apenas CEMAB e HMIAB.
- Um fornecedor possui um cadastro corporativo e múltiplos vínculos.
- Saldo de estoque não é alterado diretamente por telas.
- Registros clínicos assinados não são sobrescritos silenciosamente.
- Processos auditáveis preservam quem fez, quando fez e o estado relacionado.
- Dados `[DEMO]` devem permanecer inequivocamente identificados.

## Manutenção de dados para apresentação

Consulte `docs/PRESENTATION_CLEANUP.md` para o adaptador de consultas e a manutenção autenticada adicionados após a entrega de organização modular. A ferramenta de limpeza não é o antigo simulador e não executa automaticamente.
