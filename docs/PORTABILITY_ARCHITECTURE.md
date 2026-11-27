# ETHRA Hospital OS — Arquitetura de Portabilidade

**Revisão:** 26/11/2026
**Status:** Portabilidade 2.0 — Runtime ETHRA + Data Port implementados; alvo PostgreSQL gerado; migração de dados ainda não executada.

## Objetivo

O ETHRA é o produto. Base44 é o provedor de infraestrutura atual.

A arquitetura deve permitir substituir hospedagem, persistência, autenticação, storage e execução de gateways sem reescrever regras de Clinical, Compras, Contratos, Almoxarifado, Financeiro, Governança ou Faturamento.

A meta não é esconder dependências reais. É concentrá-las em fronteiras explícitas, testáveis e substituíveis.

## Fronteira frontend

Todo código de negócio usa:

`src/platform/runtime.js`

O runtime ETHRA expõe um contrato mínimo:

- auth;
- app;
- entities;
- functions;
- integrations.

O adapter atual está em:

`src/platform/adapters/base44/`

Somente esse diretório pode importar `@base44/sdk`.

`src/api/base44Client.js` existe apenas como shim de compatibilidade e não deve voltar a ser importado por código de negócio.

## Fronteira backend

Cada gateway possui um `runtime.ts` local.

Exemplo:

`base44/functions/financialCoreGateway/runtime.ts`

Isso ocorre porque o empacotamento Base44 não permite importar código de outra pasta de function. Todos os adapters locais são idênticos e o gate de portabilidade verifica essa igualdade.

O `entry.ts` e as regras do gateway não importam o SDK do provedor diretamente.

Em um backend próprio, esses entrypoints poderão ser portados para outro framework/runtime usando a mesma fronteira conceitual.

## Gate obrigatório

`npm run check:portability`

Falha quando:

- um service volta a importar `@/api/base44Client`;
- `@base44/sdk` aparece fora do adapter frontend;
- `npm:@base44/sdk` aparece fora dos adapters locais dos gateways;
- um gateway fica sem adapter;
- adapters server-side Base44 divergem entre si.

O `npm run check` inclui esse gate.

## Estado atual

Inventário atual:

- 59 arquivos de services em `src/modules/`;
- 29 gateways com runtime adapter local;
- 0 imports legados de `@/api/base44Client`;
- 0 imports do SDK Base44 fora dos adapters permitidos;
- os gates verificam acoplamentos de provider fora das fronteiras autorizadas.

Nem todo service precisa acessar runtime; services puramente computacionais permanecem provider-neutral por natureza.

## Kernel ERP/HIS

`src/core/erp/productKernel.js` registra os 13 domínios do produto.

`src/core/events/domainEvent.js` define um envelope canônico provider-neutral para eventos internos:

- event_id;
- type;
- source_domain;
- organization_id;
- unit_id;
- actor_id;
- correlation_id;
- entity_type/entity_id;
- occurred_at;
- payload.

Isso não implementa um event bus. Define o idioma que permitirá conectar domínios sem acoplá-los a uma tecnologia de mensageria.

## Build selecionável

`VITE_ETHRA_RUNTIME` define o provider do frontend.

Hoje:

`VITE_ETHRA_RUNTIME=base44`

O plugin Base44 é carregado dinamicamente somente nesse runtime e fora da Vercel.
Na Vercel, o runtime continua Base44, mas o plugin de edição/preview do Builder não
é incluído no bundle estático.

Um runtime futuro poderá ser registrado em `src/platform/runtime.js` sem obrigar Clinical/Finance/Contracts a conhecer sua implementação.

## Export portátil

`npm run export:portable`

Gera uma pasta e um `.tar.gz` em `portable-package/` contendo:

- código fonte;
- schemas;
- gateways;
- adapters;
- testes;
- documentação;
- configurações;
- manifesto com SHA-256 e metadados de portabilidade.

O exportador exclui:

- banco de dados;
- credenciais;
- .env reais;
- node_modules;
- .git;
- logs;
- builds;
- artefatos aposentados.

**O pacote portátil não é backup de dados nem implantação pronta.**

## O que ainda depende de Base44

1. Persistência real das entities.
2. RLS e semântica dos schemas em `base44/entities`.
3. autenticação e sessão atuais.
4. upload e signed URL de arquivos privados.
5. execução hospedada das functions.
6. OAuthConsent legado/específico do provider.
7. migração/exportação dos registros institucionais.

Portabilidade de código não significa portabilidade completa de operação.

## Sequência de destacamento

### Fase 1 — Runtime boundary — CONCLUÍDA

Código de negócio → ETHRA Runtime → adapter Base44.

### Fase 2 — Data Access / Gateway contracts — CONCLUÍDA

Foi criado o ETHRA Data Port em `src/platform/data/`.

Todos os acessos de persistência dos módulos passam por `ethraData`. O gate de portabilidade exige **0 acessos `ethraRuntime.entities` dentro de `src/modules`** e o gate de arquitetura proíbe Data Port em pages/components.

Estado atual:

- 26 services usam Data Port;
- 0 module services acessam `runtime.entities` diretamente;
- Base44 implementa o Data Port através de `base44DataPort.js`.

### Fase 3 — Schema/migration target — FOUNDATION IMPLEMENTADA

Os 134 schemas ativos são traduzidos deterministicamente para PostgreSQL por:

`npm run generate:postgres-model`

Artefatos:

- `migration/postgres/0001_ethra_schema.sql`
- `migration/postgres/schema-manifest.json`
- `migration/postgres/rls-source.json`

O gate `npm run check:postgres-model` detecta drift entre JSONC e o baseline PostgreSQL.

O baseline preserva:

- IDs;
- organização/unidade;
- timestamps;
- histórico;
- RLS/tenant isolation;
- constraints;
- snapshots;
- idempotência.

O alvo de referência desta fundação é PostgreSQL, mas **não existe cutover homologado**. O baseline não traduz automaticamente foreign keys, RLS, auth, storage nem dados institucionais. Consulte `DATA_PORTABILITY.md`.

### Fase 4 — Auth + private storage

Substituir:

- sessão;
- usuários;
- RBAC;
- arquivos privados;
- signed URLs.

Preservar as mesmas propriedades de segurança antes do cutover.

### Fase 5 — Exportação e reconciliação de dados

Criar export versionado, checksum, contagem por entidade e reconciliação origem → destino.

Não migrar PHI ou documentos privados por scripts improvisados.

### Fase 6 — Dual-run e cutover

Executar ambiente novo em homologação, comparar resultados e somente depois cortar o provider anterior.

## Regra para desenvolvimento futuro

Nova feature deve nascer provider-neutral.

É proibido adicionar SDK de infraestrutura dentro de:

- page;
- component de negócio;
- module service;
- core/domain.

Dependência de provedor pertence a:

`src/platform/adapters/<provider>/`

ou ao adapter server-side equivalente.

## Definição de sucesso

O ETHRA estará efetivamente “destacado” quando:

- outro runtime satisfizer o mesmo contrato;
- dados forem exportáveis/reconciliáveis;
- auth/storage possuírem implementação substituta;
- todos os gates passarem sem dependência operacional do Base44;
- uma cópia do projeto puder ser implantada em infraestrutura própria sem reescrever regras de negócio.
