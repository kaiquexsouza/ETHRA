# PostgreSQL target — ETHRA Hospital OS

Esta pasta contém um **baseline gerado** para portabilidade.

Arquivos:

- `0001_ethra_schema.sql`: DDL dos schemas ativos;
- `schema-manifest.json`: hash e metadados da geração;
- `rls-source.json`: políticas RLS originais para tradução manual.

Regenerar:

```bash
npm run generate:postgres-model
```

Validar drift:

```bash
npm run check:postgres-model
```

## Importante

Este material não é um migration cutover pronto.

Ainda faltam:

- foreign keys explícitas;
- RLS PostgreSQL;
- constraints de unicidade de negócio;
- sequences concorrentes;
- data export/import;
- storage privado;
- auth;
- performance tuning;
- testes de carga;
- reconciliação.

IDs ficam em `text` para preservar referências históricas durante a migração.
