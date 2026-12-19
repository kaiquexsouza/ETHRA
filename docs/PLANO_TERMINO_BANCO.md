# ETHRA — Plano para terminar a parte de banco (PostgreSQL)

**Data:** 18/12/2026 · **Branch:** `refatoração` · **Base:** etapas 5, 6, 7 e 11 de `docs/PLANO_SAIDA_BASE44.md` e `docs/DESENHO_MODELO_POSTGRES.md`.
**Como usar:** cada bloco tem um prompt pronto. Rode um bloco por vez, na ordem. Cada bloco termina com testes verdes e um commit (sem coautor, sem push).

## 1. Onde paramos

- **Feito e commitado:** banco de teste PostgreSQL (`tests/postgres-test-database.mjs`), catálogos `server/schemas/relations.jsonc` (alvo das 696 colunas `*_id`, 50 exceções, ON DELETE) e `server/schemas/constraints.jsonc` (unicidade), conferidos por `tests/schema-catalogs.test.mjs`. O gerador ganhou a tabela técnica `s010_sequence` e passou a calcular hash com LF.
- **Não há dados no Base44.** A `main` fica ligada a ele só para demonstração; nada da remoção vai para a `main`.
- **Remover o Base44 (etapas 2 a 4):** só quando o dono pedir.

### Decisões do dono (não reabrir)

| Tema           | Decisão                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Banco de teste | PostgreSQL 18 local, `ETHRA_TEST_DATABASE_URL` (banco `ethra_test`); sem a variável, os testes de PostgreSQL pulam. O teste pode aplicar o SQL gerado em schema temporário. |
| Concorrência   | Trava global por transação de escrita (`pg_advisory_xact_lock`), igual ao SQLite de hoje. Leituras em paralelo.                                                             |
| Sequências     | Tabela `s010_sequence` (técnica, sem entidade).                                                                                                                             |
| Campo nulo     | O adaptador devolve `null` nas colunas que aceitam nulo.                                                                                                                    |
| Escopo agora   | Chaves estrangeiras, unicidade, NOT NULL, precisão e colunas de usuário. Enums como tabelas (M2) e listas jsonb como tabelas `r` ficam para depois.                         |

### Ambiente desta cópia (Windows, `core.autocrlf=true`)

- Sem `node_modules`: rode `npm ci` (é livre).
- Falham só por CRLF, não por regressão: o teste "Knowledge generation stays synchronized", `format:check` em arquivos antigos e `sync-care-presence --check` / `sync-audit-ledger --check`. Não regenerar esses arquivos nesta cópia.
- `check:postgres-model` passa (o hash já é com LF).

## 2. Blocos

### Bloco 1 — Núcleo comum do armazenamento (etapa 5)

Separar `server/local/data.mjs` em núcleo comum + motor SQLite, sem mudar comportamento.

- Núcleo (`server/local/data/repository.mjs`): `entitiesFor`, `access`, escopo de organização e unidade, política de filhos de processo, `find`, `create`, `update`, `delete`, `bulkCreate`, validação e metadados. Tudo assíncrono.
- Motor (interface): `compile(schema, query)`, `field(schema, campo)`, `readRaw`, `selectDocs`, `rowMatches(entidade, linha, sql, params)`, `insert`, `update`, `remove`, `activeUnits(userId, orgId)`, `processChildSql(sqlDoPai)`, `atomic(work)`, `transaction`, `nextSequence`.
- O núcleo recebe `guard.read` e `guard.write`. No SQLite, os dois são o `guarded` atual. Parâmetros continuam `?`; o motor PostgreSQL troca por `$n` fora de aspas.
- `policy.mjs` continua igual (já recebe o compilador como parâmetro).
- **Pronto quando:** `npm test` igual ao de antes (só a falha de CRLF), sem `node:sqlite` fora dos motores SQLite.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 1: separe server/local/data.mjs em núcleo comum (server/local/data/repository.mjs) e motor SQLite, sem mudar comportamento. Rode npm test antes e depois; o resultado tem de ser o mesmo. Commit ao fim.

### Bloco 2 — Motor PostgreSQL (etapa 7)

`server/local/data-postgres.mjs`: `createPostgresDataStore({ pool | connectionString, schema = 'ethra' })`, com o mesmo contrato do SQLite. Mapa entidade → tabela por `server/schemas/tables.jsonc`.

- **Consulta** (`server/local/data/query-postgres.mjs`), com coluna tipada `t."col"`:
  - igualdade `IS NOT DISTINCT FROM ?::tipo`. Em coluna `*_id`, data, número ou booleano, `''` vira `IS NULL`;
  - `$gt/$gte/$lt/$lte` com cast do tipo da coluna;
  - `$in/$nin`: `= ANY(?::tipo[])`, mais `OR IS NULL` se a lista tiver `null`;
  - lista em jsonb: `EXISTS (SELECT 1 FROM jsonb_array_elements_text(col) e WHERE e = ANY(?::text[]))`; `$all`: `col @> ?::jsonb`. Nunca usar os operadores jsonb `?`, `?|` ou `?&`, que colidem com o marcador `?`;
  - `$exists`: `IS [NOT] NULL`;
  - `$regex`: `col::text ~ ?` (o `safeRegex` já limita a sintaxe).
- **Ordenação:** texto com `COLLATE "C"`; `ASC NULLS FIRST` e `DESC NULLS LAST`, como no SQLite; desempate por `id`.
- **Leitura:** `SELECT to_jsonb(t) FROM tabela t`. `date-time` sai como `new Date(v).toISOString()`; `numeric` e `bigint` saem como número; colunas que aceitam nulo voltam como `null`.
- **Escrita:** padrões aplicados como hoje. `''` vira nulo em `*_id`, data, número e booleano, e em enum que não tem `''`. jsonb vai com `JSON.stringify`. Na entrada, nulo em campo não anulável vale como "ausente", porque a coluna não distingue os dois (comentar). Violação de unicidade (`23505`) vira 409 `ETHRA_CONFLICT`.
- **Conferência de permissão linha a linha:** `SELECT 1 FROM jsonb_populate_record(NULL::"schema"."tabela", ?::jsonb) AS t WHERE <política>`.
- **Transação:** `AsyncLocalStorage` guarda o cliente do pool. `BEGIN` e depois `SELECT pg_advisory_xact_lock(1416, hashtext(schema))`; reentrante. Toda escrita avulsa roda dentro de `transaction`. `bulkCreate` usa `SAVEPOINT`.
- **`nextSequence`** em `s010_sequence`, dentro da transação: `initial()` só quando a chave não existe; grava o último número emitido.
- **Pronto quando:** a suíte de contrato (Bloco 3) passa nos dois motores.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 2: o motor PostgreSQL sobre o núcleo do Bloco 1, seguindo as regras do plano. Teste contra ETHRA_TEST_DATABASE_URL. Commit ao fim.

### Bloco 3 — Suíte de contrato nos dois bancos

- `tests/data-store-contract.mjs`: os casos de `tests/local-data.test.mjs` e `tests/local-transaction.test.mjs` viram uma função `runContract(nome, fábrica)`. Rodam com SQLite sempre e com PostgreSQL quando houver `ETHRA_TEST_DATABASE_URL` (schema temporário por teste).
- `tests/local-inventory-concurrency.test.mjs` também roda no PostgreSQL. A trava global tem de passar sem a latência simulada.
- Diferenças aceitas, com teste explícito: `$exists` em campo nulo e nulo devolvido nas colunas anuláveis.
- **Pronto quando:** tudo verde nos dois.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 3: suíte de contrato rodando contra SQLite e PostgreSQL, inclusive a concorrência de estoque. Commit ao fim.

### Bloco 4 — Servidor sobre PostgreSQL, auth e arquivos

- `server/local/server.mjs`: com `ETHRA_DATABASE_URL`, usa o motor PostgreSQL; sem ela, o SQLite. A demonstração tem de rodar nos dois.
- `auth.mjs` (credenciais e sessões) e `files.mjs` (metadados) ganham versão PostgreSQL em tabelas técnicas `s` (`"system"` novo no catálogo e DDL em `SYSTEM_TABLES`). Blobs continuam em disco (D3).
- Risco alto (login): um `await` esquecido vira brecha. Testes de sessão e de arquivo nos dois bancos.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 4: servidor escolhendo PostgreSQL por ETHRA_DATABASE_URL, e auth e metadados de arquivo em PostgreSQL. Commit ao fim.

### Bloco 5 — Esquema de produção (etapa 6)

Tudo pelo gerador (`scripts/lib/postgres-schema.mjs` e `npm run generate:postgres-model`), nunca no SQL à mão. Commit de checkpoint antes.

- **Chaves estrangeiras** a partir de `relations.jsonc`, no fim do SQL, `DEFERRABLE INITIALLY IMMEDIATE`, com ON DELETE do catálogo (padrão `NO ACTION`). As colunas de cotação com dois alvos (`QuotationMap.recommended_quotation_id`, `selected_quotation_id`, `SupplierLink.quotation_id`) ganham duas colunas geradas por `process_type`, cada uma com sua chave (desenho, item 3).
- **Unicidade** a partir de `constraints.jsonc`, como índice único parcial: `WHERE` todas as colunas não nulas e não vazias, mais o filtro de situação (`except_status`/`only_status`).
- **NOT NULL** nas colunas com padrão; `CHECK (col <> '')` em texto obrigatório; `created_date`/`updated_date` já são.
- **Usuário:** `email` (único no sistema), `full_name`, `role`, `is_verified`. Entram também no `constraints.jsonc` (e-mail).
- **Precisão:** criar `server/schemas/precision.jsonc` com cada campo declarado (dinheiro `numeric(15,2)`, preço e quantidade `numeric(18,6)`, percentual `numeric(7,4)`). O dono revisa a lista.
- **Índices compostos** `(organization_id, unit_id, created_date)`, `(unit_id, status)`, `(unit_id, competence)`; índice em toda FK, menos as `*_by_id`. Remover `noop_temp_for_test`.
- A semente da demonstração precisa respeitar as chaves (rodar a demo no PostgreSQL).
- **Pronto quando:** aplica do zero no `ethra_test`, a suíte de contrato e a demonstração passam no PostgreSQL, e o teste do gerador cobre cada regra.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 5: o gerador emite chaves estrangeiras, unicidade, NOT NULL, colunas de usuário, precisão e índices a partir de server/schemas/. Me mostre a lista de precisão para revisar. Commit de checkpoint antes e commit ao fim.

### Bloco 6 — Concorrência por domínio (etapa 11)

Uma correção por vez, cada uma com teste que falha no código antigo (base `tests/local-gateway-fixture.mjs`):

1. Estoque: `purchase_receipt_post` atômico junto com Compras e `secureProcessAction`.
2. Regulação: numeração por contagem em `base44/functions/regulationGateway/entry.ts:246` e `susBillingGateway/modules/handlers/imports.ts:211,262` → `nextSequence`.
3. Teto de contrato e pagamento duplicado: `billingGateway/modules/contractFlow.ts:209-244` e `contractFinanceGateway/entry.ts:493-522`.
4. Compras: `src/lib/processDeletion.js` apaga o Process antes dos filhos e só avisa no console; faltam `FinancialTitle`, `PurchasePayment`, `ProcessInboxReceipt` e `SupplierLink`. `purchase_process_id` sem cascata em `InventoryBatch`, `InventoryMovement`, `InventoryPurchaseReceipt`, `InventoryPurchaseReceiptLine` e `HospitalAsset`.
5. Mais numeração por contagem: `workTasksGateway/entry.ts:403,462` e `secureProcessAction/processCreate.ts:168`.

> **Prompt:** Leia docs/PLANO_TERMINO_BANCO.md e faça o Bloco 6, item por item, com teste que falha no código antigo antes de cada correção. Commit por item.

## 3. Ao terminar

- `npm run check` verde (fora as falhas de CRLF desta cópia).
- Atualizar o andamento das etapas 5, 6, 7 e 11 em `docs/PLANO_SAIDA_BASE44.md`.
- Depois disso, o que segue é remover o Base44 (etapas 2 a 4), quando o dono pedir.
