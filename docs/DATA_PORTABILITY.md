# ETHRA Hospital OS — Portabilidade de Dados 2.0

**Revisão:** 26/11/2026

## Objetivo

Separar os domínios do ETHRA da semântica de persistência do provider atual.

A regra passou a ser:

```text
PAGE / COMPONENT
      ↓
MODULE SERVICE
      ↓
ETHRA DATA PORT
      ↓
ADAPTER DE DADOS
      ↓
PROVIDER / API / BANCO
```

## Data Port v1

A fronteira fica em:

- `src/platform/data/index.js`
- `src/platform/data/contracts/dataPortContract.js`
- `src/platform/data/adapters/base44DataPort.js`

Os repositories expõem:

- `list`
- `filter`
- `get`
- `create`
- `update`
- `bulkCreate`
- `delete`

Essas operações passam a ser um contrato do ETHRA.

O adapter Base44 apenas traduz o contrato para o provider atual.

## Estado após a migração

O inventário atual tem 59 arquivos de services em `src/modules/`; services de cálculo
puro ou que chamam somente gateways não precisam usar Data Port. Os gates verificam
que não há acesso `ethraRuntime.entities` nos módulos nem SDK Base44 fora dos adapters
autorizados.

Services puramente computacionais ou que chamam somente gateways não precisam de Data Port.

## Regra arquitetural

Page/component não acessa `ethraData` diretamente.

Somente:

`src/modules/<dominio>/services/`

e a própria camada `src/platform/data/` podem usar o Data Port.

`npm run check:architecture` valida essa regra.

`npm run check:portability` falha se um módulo voltar a usar `ethraRuntime.entities`.

## Semântica atual do Data Port

A versão 1 preserva a semântica que os services já utilizam para evitar uma reescrita simultânea das regras:

- filtros por objeto;
- operadores como `$in` / `$nin`;
- sort textual;
- limit/skip;
- seleção de fields;
- operações CRUD/bulk.

Isso é deliberadamente uma camada de compatibilidade.

Uma implementação PostgreSQL/API própria deverá satisfazer esse contrato ou, em uma futura versão 2, os services poderão migrar para queries mais explícitas por domínio.

## Alvo PostgreSQL

O comando:

```bash
npm run generate:postgres-model
```

lê os schemas ativos do ETHRA e o catálogo de nomes de tabela (`server/schemas/tables.jsonc`, regras em `docs/DESENHO_MODELO_POSTGRES.md`, seção "Nomes das tabelas") e gera:

- `migration/postgres/0001_ethra_schema.sql`
- `migration/postgres/schema-manifest.json`
- `migration/postgres/rls-source.json`

O baseline atual contém **121 schemas ativos**.

### Estratégia de IDs

IDs são gerados como `text PRIMARY KEY`.

Motivo: durante a migração precisamos preservar os IDs existentes para não quebrar:

- process_id;
- contract_id;
- supplier_id;
- patient_id;
- vínculos clínicos;
- snapshots;
- auditoria;
- correlação histórica.

Converter IDs para UUID poderá ser discutido somente após a migração/reconciliação, nunca no mesmo cutover.

### Tipos

Mapeamento atual:

- string → text
- string/date → date
- string/date-time → timestamptz
- integer → bigint
- number → numeric
- boolean → boolean
- array/object → jsonb
- enum → text + CHECK
- required → NOT NULL

Valores default dos schemas são preservados quando seguros.

### Índices básicos

O gerador cria índices para campos frequentes quando presentes:

- organization_id
- unit_id
- process_id
- contract_id
- patient_id
- supplier_id
- status
- created_at
- occurred_at
- competence

Isso é baseline, não tuning final.

## O que NÃO é inferido automaticamente

### Foreign keys

Campos terminados em `_id` não são transformados automaticamente em foreign keys.

Razões:

- o JSONC atual não declara referência formal;
- existem dados legados;
- algumas relações são snapshots, não ownership;
- uma inferência errada poderia bloquear a carga de migração.

As FKs serão adicionadas explicitamente por domínio depois da análise dos dados reais.

### RLS

As políticas atuais são exportadas para:

`migration/postgres/rls-source.json`

Elas **não** viram políticas PostgreSQL automaticamente.

A RLS precisa ser redesenhada explicitamente para:

- tenant por organização;
- unidade;
- perfil;
- grants clínicos;
- break-glass;
- finalidade;
- admin/superadmin.

### Dados

O DDL não contém dados institucionais.

A exportação de dados será outra etapa, com:

1. contagem por entidade;
2. paginação completa;
3. checksums;
4. arquivos versionados;
5. manifestos;
6. validação de documentos privados;
7. reconciliação origem → destino;
8. relatório de divergências.

## Drift check

```bash
npm run check:postgres-model
```

falha quando os JSONC (schemas ou catálogo de nomes de tabela) mudam e os artefatos PostgreSQL não foram regenerados.

Isso impede que o modelo self-hosted fique silenciosamente desatualizado.

## Próximo estágio

Portabilidade 3.0 deve atacar:

1. exportador de dados por entidade;
2. manifesto de contagens/checksums;
3. tradução explícita de RLS por domínio;
4. contrato de private storage;
5. contrato de auth/session;
6. adapter PostgreSQL/API de homologação;
7. dual-read para comparar provider atual × target.

## Critério de sucesso

A camada de dados estará realmente destacada quando o mesmo conjunto de services passar os testes contra:

- Base44DataPort;
- PostgresDataPort/API própria;

sem mudança nas regras de Processos, Contratos, Estoque, Financeiro ou Clinical.
