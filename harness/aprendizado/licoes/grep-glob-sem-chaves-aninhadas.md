---
slug: grep-glob-sem-chaves-aninhadas
vezes: 2
ultima: 2026-12-11
---

## O que aconteceu
- 2026-12-11 10:41: falha: Grep recusou o glob sem pesquisar: "rg: error parsing glob '{billingGateway/modules/{bpaExport,policy,professionals}.ts,clinicalGateway/{fhirDocument,physicianHome}.ts,privacyGateway/incidentL...". Havia chaves dentro de chaves.
- 2026-12-11 14:40: falha: mesmo erro com o glob `{docs/{DATA_PORTABILITY,PORTABILITY_ARCHITECTURE,PLANO_SAIDA_BASE44,LIMPEZA_MODELO,ARCHITECTURE}.md,migration/postgres/README.md,har...`. Outra vez chaves aninhadas. A correção foi usar glob simples, sem chaves aninhadas (a mensagem do ripgrep era "nested alternate groups are not allowed").

## A causa
O ripgrep não aceita grupos de alternativa `{a,b}` dentro de outro grupo `{...}` no parâmetro `glob` do Grep. O diário mostra os dois globs com chaves aninhadas.

## O que fazer da próxima vez
No parâmetro `glob` do Grep, não ponha `{...}` dentro de `{...}`. Use um glob simples (ex.: `docs/*.md`) ou um grupo de um nível só (ex.: `*.{ts,md}`). Para arquivos de pastas diferentes, faça uma chamada de Grep por pasta, ou use `path` apontando para a pasta comum e um `glob` simples.
