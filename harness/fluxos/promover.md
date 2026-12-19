# Fluxo: promover

Lição que se repete deixa de depender de alguém ler o índice: vira regra, guardião automático ou caso de teste.
**Este fluxo só propõe. Não grava, não edita e não apaga nada até o dono aprovar item por item.**

## Passos

1. Leia `harness/aprendizado/INDICE.md` e o frontmatter (`slug`, `vezes`, `ultima`) de cada `harness/aprendizado/licoes/*.md`.
2. Selecione as lições com `vezes >= 2` e as que o dono apontar na mensagem. Nenhuma selecionada: diga isso em uma linha e pare;
   "não criar nada" é resultado válido.
3. Para cada lição selecionada, leia o arquivo inteiro e proponha **UMA** destinação:
   - **Regra**: texto a acrescentar em `harness/regras/<área>.md` (área já existente, ou nova com o invólucro em `.claude/rules/`),
     quando a lição vale para quem edita um caminho específico.
   - **Nunca / guardião**: item em "Não mexer sem pedido explícito" do `AGENTS.md`, ou checagem automática em `scripts/check-*.mjs`
     (rodada por `npm run check`), quando o erro é detectável por script ou não pode acontecer nunca.
   - **Caso de teste**: arquivo em `tests/` seguindo `harness/regras/tests.md`, quando a lição protege um comportamento do código.
   Mostre o arquivo de destino, o conteúdo exato a gravar e o porquê (em uma frase, citando os casos de **O que aconteceu**).
   Teto de 15 itens por arquivo de `harness/regras/` (menos `guardioes.md`): cheio, proponha qual sai para esta entrar.
4. Aponte lições velhas (`ultima` com mais de 90 dias e `vezes` = 1, ou que citam arquivo/comando que não existe mais) e
   duplicadas (mesma ação em duas lições), com o motivo, propondo apagar ou fundir.
5. Pergunte item por item. Para cada item aprovado:
   - grave a destinação exatamente como mostrada (ajuste só se o dono pedir);
   - apague a lição promovida de `licoes/` e a linha dela do `INDICE.md` (o histórico fica no git);
   - se for guardião ou teste, rode o comando que o executa (`npm run check` ou `node --test tests/<arquivo>.test.mjs`) e relate o resultado.
   Item recusado: não mexa nele.

## Formato da proposta

Uma seção por lição, nesta ordem: `### <slug> (vezes N, última AAAA-MM-DD)`, **Destino**, **Conteúdo exato** (bloco),
**Por quê**. Depois, **Velhas ou duplicadas** em lista. No fim, a pergunta com a lista numerada dos itens a aprovar.
