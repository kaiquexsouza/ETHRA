# Regra: schemas de entidade

Aplica-se a: `base44/entities/**`

- Um arquivo JSONC por entidade, JSON Schema com `name`, `type: "object"` e `properties`.
  Modelo: `base44/entities/Department.jsonc`.
- Alteração de schema é alto risco (`AGENTS.md`): pedido explícito, commit de checkpoint antes.
- Depois de alterar, regenerar o alvo PostgreSQL: `npm run generate:postgres-model`
  (atualiza `migration/postgres/`; `npm run check:postgres-model` acusa divergência, `README.md:137-138`).
- Entidade aposentada fica registrada em `scripts/retired-artifacts.json`; não apagar esse inventário.
- Validação: `npm run check:postgres-model` e `npm run check`.
