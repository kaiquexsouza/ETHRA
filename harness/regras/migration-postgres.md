# Regra: modelo PostgreSQL gerado

Aplica-se a: `migration/postgres/**`

- Tudo aqui é gerado de `base44/entities/*.jsonc` por `npm run generate:postgres-model` (`scripts/generate-postgres-model.mjs:96`).
  Arquivos: `0001_ethra_schema.sql` (linha 3: "Do not edit"), `schema-manifest.json`, `rls-source.json`.
- Nunca editar à mão, nem com `sed`, redirecionamento ou script (guardião, item 5 de `harness/regras/guardioes.md`).
  Mudança de schema: editar a entidade (alto risco, `harness/regras/base44-entities.md`) e regenerar.
- Nunca aplicar o SQL num banco (`psql` ou equivalente): nenhum script do projeto aplica migração (guardião, item 8).
- Validação: `npm run check:postgres-model` acusa divergência entre entidades e SQL.
