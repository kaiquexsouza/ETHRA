# ETHRA — Desenho da correção do modelo PostgreSQL

**Data:** 11/12/2026 · **Status:** aprovado em 11/12/2026 com todas as recomendações da tabela de dúvidas, inclusive a dependência `@electric-sql/pglite` só de desenvolvimento; nada foi implementado.
**Base:** os 121 schemas atuais e a etapa 6 e M2 de `docs/PLANO_SAIDA_BASE44.md`.
**Limite:** os números vêm de leitura dos schemas e de busca no código. O SQL nunca foi executado em um PostgreSQL.

## 0. Antes dos seis itens: o modelo está incompleto

- **Campos automáticos.** Todo registro tem `created_date`, `updated_date` e `created_by` (`server/local/data/constants.mjs:2-7`), e a ordenação padrão é `-created_date` (`data.mjs`). Nenhuma tabela do SQL tem essas colunas.
- **Usuário.** A tabela `user` não tem e-mail, nome nem papel: eram da plataforma. Sem eles não há login.

**Proposta:** o gerador acrescenta os três campos a todas as tabelas (`created_by` continua texto, pois recebe e-mail ou `local-service`) e `email` (único), `full_name`, `role` e `is_verified` ao usuário. Senha e sessão ficam para a etapa 8.

## 1. Onde ficam as definições

```
server/schemas/
  entities/*.jsonc     os 121 schemas, com a RLS dentro, como hoje
  tables.jsonc         catálogo dos nomes das tabelas (ver "Nomes das tabelas")
  domains.jsonc        listas: nome, códigos, rótulo, ordem, ativo, editável
  relations.jsonc      alvo de cada *_id, ON DELETE, exceções com motivo
  constraints.jsonc    unicidade, precisão, índices, listas em tabela
```

- A lógica fica em `scripts/`; esses arquivos são só declaração, lidos também pelo servidor.
- O gerador **falha** se um `*_id` não tiver alvo nem exceção, ou se um enum divergir do domínio. Campo novo não entra sem decisão.
- Muda junto: `generate-postgres-model.mjs`, `server/local/data.mjs` e `server.mjs`, `local-cli.mjs`, `check-architecture.mjs`, `local-readiness.mjs`, `retired-artifacts.json`, `.prettierignore`, os testes que leem schemas e as proteções do harness (`guarda.py`, `harness/regras/`, `.claude/rules/`), que precisam do seu aval.
- Os gateways continuam em `base44/functions/` até a etapa 4. Depois da mudança, a branch não publica mais no Base44.

## 2. Enums como tabelas de domínio

```sql
CREATE TABLE ethra.e001_registration_status (
  codigo text PRIMARY KEY,
  rotulo text NOT NULL,
  ordem  integer NOT NULL,
  ativo  boolean NOT NULL DEFAULT true
);
```

- Hoje são 237 campos e **182 listas distintas**. Com as uniões que você aprovou na limpeza, ficam perto de 165 (estimativa).
- O campo vira chave estrangeira. Quando usa só parte de uma lista unida, mantém também um `CHECK` com a parte permitida.
- Letra `e` no nome da tabela (`e001_...`, ver "Nomes das tabelas"), para não confundir com as entidades.
- **Bloqueio das não editáveis:** gatilho que recusa incluir, apagar, desativar ou trocar o código. Só migração altera.
- **Classificação:** 138 listas são comparadas pelo código ou são de situação e etapa. As outras 44 não aparecem em comparação, mas a busca só vê texto literal. Por isso o padrão é **bloqueada**.
- **Candidatas a editável:** forma de pagamento da baixa, categoria de documento institucional, tipo de instrumento de parceria, tipo e modalidade de emenda, nível hierárquico do cargo, tipo de documento de fornecedor, tipo de fonte de recurso, tipo de demanda, tipo de caso LGPD, tipo de conta financeira.
- `''` em `salutation`, `from_stage` e `to_stage` vira nulo.
- **Efeito na tela:** nenhum por enquanto. As telas têm rótulos e opções fixos, e a validação lê o `enum` do schema. Editar a tabela só terá efeito quando a aplicação passar a lê-la.
- **Rótulos:** dos 464 códigos, a busca achou um rótulo único para cerca de 200, rótulos divergentes para 116 e nenhum para 148. Eu preencho todos e você revisa o arquivo.

## 3. Chaves estrangeiras

São **696** colunas `*_id` (as cerca de 730 eram antes da limpeza). **646 recebem chave; 50 não podem.**

- Declaradas no fim do SQL, `DEFERRABLE INITIALLY IMMEDIATE`. Há 5 ciclos e 8 autorreferências, mas nenhum ciclo só de colunas obrigatórias.
- **Mapas de cotação:** desde a união, `QuotationMap.recommended_quotation_id`, `selected_quotation_id` e `SupplierLink.quotation_id` apontam para `Quotation` ou para `ContractQuotation`, conforme `process_type`. Solução sem mudar o código: duas colunas geradas pelo banco a partir de `process_type`, cada uma com sua chave.
- **Alvo deduzido pelo nome:** parte das 646 foi confirmada no código; o restante vem do nome. Antes de gerar, confiro cada alvo que não for óbvio.

### As 50 sem chave

| Motivo                                      | Qtd | Colunas                                                                                                                                                                                                                                                        |
| ------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apontam para tabelas diferentes por linha   | 12  | `entity_id` (ActionSignature, AuditLedgerEvent, CareOperationEvent, ClinicalAccessLog, CommandExecution, ComplianceEvidence); `source_entity_id` (GovernanceAllocation, IntegrationJob, PublicationQueue); `origin_entity_id`; `target_entity_id`; `source_id` |
| Chave de repetição enviada pelo cliente     | 23  | `command_id` (20 tabelas); `release_command_id`; `formalization_command_id`; `creation_command_id`                                                                                                                                                             |
| Identificador de fora ou texto gerado       | 9   | `external_id` (IntegrationJob, RegulationRequest); `regulation_external_id`; `fhir_resource_id`; `movement_group_id`; em CortexQueryAudit: `request_id`, `persona_id`, `provider_id`, `reference_id`                                                           |
| Histórico que sobrevive ao registro apagado | 6   | `process_id` (ActionSignature, AuditLedgerEvent, ProcessDeletionLog); `unit_id` (ActionSignature, AuditLedgerEvent); `ActionSignature.movement_id`                                                                                                             |

### Texto vazio no lugar de nulo

Alguns gateways gravam `''` quando não há referência (`batch_id`, `finance_payment_id`, `reconciliation_id`, `priority_id`, `destination_unit_id`, `signature_id`, entre outros). A chave estrangeira recusa. **Proposta:** o gerador lista as colunas e a camada de armazenamento (etapa 7) converte `''` em nulo, também nas datas vazias dos formulários. Os filtros que procuram `''` entram na mesma etapa.

### ON DELETE

- Padrão: **recusar** (`NO ACTION`).
- A exclusão de processo apaga o processo **antes** dos filhos (`src/lib/processDeletion.js:4-18`). Com o padrão, ela passaria a falhar. **Cascata** para os tipos da lista dela (cotações, mapas, itens, contrato, aditivos, pagamentos, documentos, movimentos) e para `ProcessInboxReceipt`.
- **Anular** nos cadastros que só lembram a origem: `Supplier.created_from_process_id`; `process_id`, `contract_id` e `quotation_map_id` de `SupplierLink`; `process_id` e `contract_id` de `SupplierDocument`; `InventoryProduct.source_purchase_item_id`.
- `SupplierLink.quotation_id` usa coluna gerada, que o banco não deixa anular: o vínculo é apagado junto com a cotação.
- Todo o resto recusa. Processo com título financeiro, pagamento de compra, recebimento de estoque, ou contrato com tetos, tarifas ou produção lançada, deixa de poder ser apagado.
- A limpeza de apresentação (`presentationCleanupGateway`) precisará apagar na ordem das dependências.

## 4. Listas em jsonb

São 41. **Viram tabela (14)**, com `posicao` para manter a ordem:

- Ids (12): `BillingBatch.planned_event_ids`; `billing_event_ids` e `contract_billing_entry_ids` de ContractPayment e de ContractProductionReconciliation; `ClinicalVisit.care_team_user_ids`; `Process.participant_user_ids` e `participant_department_ids`; `QuotationMap.quotation_ids` (duas colunas, como acima); `SurgicalCase.equipment_asset_ids` e `team_engagement_ids`; `UserInvitation.unit_ids`.
- Listas fechadas (2): `Supplier.business_scopes` e `Department.workflow_scope`, ligadas ao domínio de tipo de processo.

**Ficam em jsonb (27):** texto livre (LGPD, erros, colunas de importação), códigos externos (CBO, procedimentos, CNAE), detalhamentos calculados e `tool_ids`/`evidence_refs` do Cortex. `AccessProfile.permissions` também fica: o catálogo de permissões mora no código.

A aplicação continua enxergando listas: quem monta é a camada de armazenamento (etapa 7).

## 5. Unicidade

"Só ativos" = o registro cancelado libera o valor. Campos vazios ficam fora do índice.

| Valor                            | Escopo proposto                      | Cancelado libera? | Hoje no código                             |
| -------------------------------- | ------------------------------------ | ----------------- | ------------------------------------------ |
| Número de contrato               | organização                          | não               | igual                                      |
| Protocolo do processo            | unidade                              | não               | igual (código da unidade, ano e sequência) |
| Sequência do processo            | unidade e ano                        | não               | igual                                      |
| Aditivo                          | contrato                             | sim               | igual                                      |
| CNPJ de fornecedor               | organização                          | não               | igual                                      |
| CNPJ da organização              | sistema inteiro                      | não               | sem conferência                            |
| CPF e CNS de paciente            | organização                          | não               | igual                                      |
| Prontuário                       | organização                          | não               | digitado ou gerado                         |
| CNS e conselho + número + UF     | organização                          | não               | igual                                      |
| E-mail de usuário                | sistema inteiro                      | não               | login                                      |
| Usuário e unidade                | par                                  | sim               | sem conferência                            |
| Saldo de estoque                 | local e produto                      | —                 | igual                                      |
| Lote                             | local, produto e número              | não               | igual                                      |
| Teto mensal                      | contrato e competência               | sim               | igual                                      |
| Competência SUS                  | unidade e competência                | não               | igual                                      |
| Remessa (`request_key`)          | unidade, competência, pagador e tipo | não               | igual                                      |
| `CommandExecution.command_id`    | sistema inteiro                      | —                 | igual                                      |
| Sequência da trilha de auditoria | organização, só elos `valid`         | —                 | colisão marcada `void`                     |
| Números gerados (`*_number`)     | unidade                              | não               | quase nenhum conferido                     |
| `code` de cadastro com unidade   | unidade (conta financeira: só ativa) | não               | parte confere                              |
| `code` de cadastro sem unidade   | organização                          | não               | quase nenhum conferido                     |

- **Sem unicidade:** protocolo copiado em pagamento, contrato e log de exclusão; número de nota fiscal; número do título financeiro (derivado, regra não confirmada); senha de fila (o número reinicia por dia e falta uma coluna de data).
- CNPJ e CPF ganham `CHECK` de formato, sem máscara. O de CNPJ aceita letras, como `normalizeCnpj` já faz.
- Pedido de estoque, caso LGPD e outros geram número pelo relógio ou por contagem. O índice transforma a repetição silenciosa em erro.

## 6. Índices, dinheiro e obrigatórios

**Índices**

- Toda chave estrangeira, menos as 81 de autoria (`*_by_id`).
- Compostos no lugar dos simples de hoje: `(organization_id, unit_id, created_date)`, `(unit_id, status)` e `(unit_id, competence)`, onde as colunas existem.
- Os demais vêm depois, medindo as consultas reais.

**Precisão**

| Tipo de campo          | Campos (aprox.) | Tipo            |
| ---------------------- | --------------- | --------------- |
| Dinheiro               | 60              | `numeric(15,2)` |
| Preço e custo unitário | 13              | `numeric(18,6)` |
| Quantidade             | 26              | `numeric(18,6)` |
| Percentual             | 2               | `numeric(7,4)`  |

O código arredonda dinheiro em 2 casas e quantidade em 6. O custo médio hoje não é arredondado e passará a ter 6. Cada campo é declarado um a um, sem adivinhar pelo nome.

**Obrigatórios**

- `NOT NULL` nas 155 colunas que têm valor padrão e hoje aceitam nulo.
- `created_date` e `updated_date` obrigatórias.
- `CHECK (col <> '')` nos textos obrigatórios, como a validação local já exige.
- `organization_id` continua opcional em `AccessProfile`, `ProcessDeletionLog`, `User`, `UserAssignmentChange` e `UserSession`.
- Não acrescento obrigatório que o código não preencha hoje.

## Nomes das tabelas

Só o nome da tabela no SQL muda. O nome da entidade no código, os nomes de coluna e o SQLite local ficam como estão. O esquema do banco continua `ethra`.

- **Formato:** `<letra><3 dígitos>_<nome da entidade em snake_case, em inglês>`, tudo minúsculo, por exemplo `c005_supplier`. Expressão `^[ctlsre][0-9]{3}_[a-z0-9_]+$`, no máximo 63 caracteres.
- **Letras:**
  - `c` cadastro: algo que existe e é mantido ao longo do tempo.
  - `t` transação: algo que acontece e segue fluxo de situação, com valor.
  - `l` log e histórico: só se acrescenta.
  - `s` sistema: acesso, sessão e configuração técnica.
  - `r` relacionamento: só liga tabelas. O nome descreve a relação e **nunca** leva os códigos das tabelas ligadas (`r002_process_participant_user`, nunca `r002_t001_s001`).
  - `e` lista fechada de códigos (tabela de domínio do item 2).
- **Número:** sequência por letra, a partir de 001, sem buracos. É permanente e nunca é reaproveitado. A tabela aposentada mantém o número reservado, com status `retired`. A tabela nova recebe o próximo número da letra.
- **Fonte:** `server/schemas/tables.jsonc` (`{ "entity", "table", "status" }`, com os números escritos no arquivo). O gerador não calcula números: lê o catálogo e **falha** se uma entidade ativa não tem entrada, se uma entrada aponta para entidade inexistente ou aposentada, se há número ou nome repetido na letra, se o nome não bate com a expressão ou passa de 63 caracteres, se o nome depois do código difere do snake_case da entidade (menos em `r` e `e`) ou se a sequência de uma letra tem buraco sem entrada `retired`.
- **Hoje:** 121 tabelas, uma por entidade (44 `c`, 50 `t`, 17 `l`, 9 `s`, 1 `r`). As tabelas `r` novas (listas em jsonb do item 4) e as `e` (item 2) entram no catálogo quando forem criadas, com o próximo número da letra e sem entidade.

## Dúvidas

| #   | Pergunta                                                                                                 | Recomendação                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| P1  | `server/schemas/` serve? Movo agora e ajusto as proteções do harness?                                    | Sim.                                                                                              |
| P2  | Em lista bloqueada, rótulo e ordem podem ser alterados?                                                  | Sim; só o código, a inclusão, a exclusão e o ativo ficam travados.                                |
| P3  | A lista de candidatas a editável está certa?                                                             | Começar com ela.                                                                                  |
| P4  | Onde um código tem rótulos diferentes por tela ("Ativo", "Vigente"), um rótulo só por lista basta?       | Sim. As telas seguem com os textos delas por enquanto.                                            |
| P5  | Processo com financeiro, estoque ou produção deixa de poder ser apagado. Pode?                           | Sim.                                                                                              |
| P6  | Número de contrato é único na organização, ou pode repetir por unidade ou por ano?                       | Organização, como o código faz hoje.                                                              |
| P7  | Códigos de cadastro, que hoje podem repetir, passam a ser únicos?                                        | Sim, no escopo da tabela acima.                                                                   |
| P8  | A chave deve impedir também referência a registro de outra organização (chave composta)?                 | Não agora: o isolamento fica na aplicação (D5).                                                   |
| P9  | Posso instalar `@electric-sql/pglite` (só desenvolvimento) e aplicar o SQL gerado em memória nos testes? | Sim. Sem isso ninguém verifica que o SQL roda. Pede seu aval por ser dependência e aplicar o SQL. |
| P10 | O plano punha a etapa C1 (Goiás e Rio Verde) antes das tabelas de enum. Sigo sem ela?                    | Sim: não há dado, e a C1 depois só muda os valores iniciais.                                      |
| P11 | Enquanto não houver banco real, o gerador continua reescrevendo o `0001`, sem migrações numeradas?       | Sim.                                                                                              |

## Ordem de implementação

Um commit de checkpoint antes e `npm run check` ao fim de cada passo.

1. Mover as definições (item 1).
2. Campos automáticos e usuário (item 0).
3. Domínios (item 2).
4. Chaves estrangeiras e listas em tabela (itens 3 e 4).
5. Unicidade, índices, precisão e obrigatórios (itens 5 e 6).

O que muda comportamento só aparece quando o armazenamento em PostgreSQL existir (etapa 7); até lá o sistema segue no SQLite, sem essas restrições.
