---
slug: grep-sem-look-around
vezes: 3
ultima: 2026-12-11
---

## O que aconteceu
- 2026-12-11 08:59: falha: Grep recusou o padrão `(?:\A(?![\s\S]*"organization_id")[\s\S]*\z)` sem pesquisar: "look-around, including look-ahead and look-behind, is not supported".
- 2026-12-11 09:10: falha: mesmo erro com `(?:"\$(?!or"|in")[a-z]+"|"\$[a-z]+")`.
- 2026-12-11 09:10: falha: mesmo erro com `(?:^\s{10,}"(?!role|data\.)[A-Za-z_.]+": )`.

## A causa
O Grep usa ripgrep, que rejeitou os três padrões por terem look-ahead `(?!...)`.

## O que fazer da próxima vez
Não use `(?=`, `(?!`, `(?<=` nem `(?<!` no Grep. Para excluir um termo, pesquise o padrão amplo (ex.: `"\$[a-z]+"`) com `output_mode: "content"` e descarte na leitura as linhas indesejadas. Para achar arquivos sem um termo (ex.: `"organization_id"`), liste todos os arquivos, liste os que têm o termo (`output_mode: "files_with_matches"`) e compare as duas listas.
