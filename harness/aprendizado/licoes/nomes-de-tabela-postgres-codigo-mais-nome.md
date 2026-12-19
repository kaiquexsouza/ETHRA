---
slug: nomes-de-tabela-postgres-codigo-mais-nome
vezes: 1
ultima: 2026-12-11
---

## O que aconteceu
- 2026-12-11 14:18: correção: "Padronize os nomes das tabelas no PostgreSQL, antes de haver dado carregado. Proposta a confirmar comigo: minúsculo, código + nome (c001_supplier). c = cadastro, t = transação, l = log/histórico, s = sistema, r = relacionamento, e = tabela de enum. Número nunca é reaproveitado." O texto do item no diário terminou cortado em "Relacionamento não le", então o resto da regra não foi registrado. O pedido completo veio depois e fechou a regra (abaixo).

## A causa
O diário cortou o item no meio da regra de relacionamento. A proposta ainda precisava da confirmação do usuário, que veio no pedido completo de padronização.

## O que fazer da próxima vez
Ao nomear ou renomear tabelas no PostgreSQL, use nome em minúsculo no formato `<letra><3 dígitos>_<entidade em snake_case, em inglês>`, por exemplo `c005_supplier`, no máximo 63 caracteres. Só muda o nome da tabela no SQL gerado; entidade no código, coluna e SQLite local não mudam.

- Letras: c = cadastro (existe e é mantido), t = transação (acontece, segue situação, tem valor), l = log e histórico (só se acrescenta), s = sistema (acesso, sessão, configuração técnica), r = relacionamento (só liga tabelas), e = lista fechada de códigos (substitui o prefixo `dom_` do desenho).
- Relacionamento (r): o nome descreve a relação e nunca leva os códigos das tabelas ligadas. Certo: `r002_process_participant_user`. Errado: `r002_t001_s001`.
- Número permanente: a sequência é por letra, começa em 001 e não tem buracos. O número nunca é reaproveitado. Tabela aposentada mantém o número reservado com status `retired`; tabela nova recebe o próximo número da letra.
- O catálogo é a fonte: `server/schemas/tables.jsonc` (`entity`, `table`, `status`), com os números gravados à mão. O gerador não calcula número; ele lê o catálogo e falha se algo não bater (entidade sem entrada, entrada para entidade inexistente ou aposentada, número ou nome repetido na letra, nome fora do padrão, nome diferente do snake_case da entidade exceto em r e e, buraco na sequência sem `retired`). Para criar ou renomear tabela, edite o catálogo e rode `npm run generate:postgres-model`; nunca edite `migration/postgres/` à mão.
- Tabelas r novas (listas em jsonb que viram tabela) e e (listas de códigos) só entram no catálogo quando forem criadas, com o próximo número da letra.
- Tabela técnica do servidor (decidido em 2026-12-18): letra s, sem entidade, com `"system"` no catálogo e o nome igual a ele (ex.: `s010_sequence`, `"system": "sequence"`). A DDL fica em `SYSTEM_TABLES` de `scripts/lib/postgres-schema.mjs`.
