# Caracterização: foto do comportamento atual

Congela o que o sistema FAZ hoje, inclusive o que está errado (itens DIVERGE), antes de qualquer mudança.
Não é teste de "certo": é teste de "não mudou sem querer".

## Peças

| Arquivo | O que é | Git |
|---|---|---|
| `casos.mjs` | Só dados: uma linha por caso, `Caso('nome', 'alvo', ...entradas)`. Caso novo não mexe no motor. | sim |
| `alvos.mjs` | Mapa `nome do alvo → função importada de src/`. Regra nova = uma linha aqui. | sim |
| `motor.mjs` | Fixa relógio e fuso, bloqueia rede, roda os casos e imprime uma linha por caso. | sim |
| `rodar.mjs` | Runner: empacota (esbuild), roda com limite de tempo, compara com `esperado.txt`. | sim |
| `esperado.txt` | A foto do comportamento atual. | **sim** |
| `.build/` | Pacote, log de compilação e `atual.txt` (saída da última rodada). | não (`.gitignore`) |

## Comando

- `npm run caracterizar` (ou `node harness/caracterizacao/rodar.mjs`). Também roda em `npm test` por `tests/caracterizacao.test.mjs`.
- Saída 0: sem diferença. Saída 1: `NAO COMPILOU` (com as primeiras linhas de `.build/compilacao.log`), falha ou tempo
  esgotado ao rodar, ou diferença (as linhas que mudaram aparecem com `-` esperado / `+` atual).
- Sem `esperado.txt`, a rodada cria a foto e avisa `ESPERADO CRIADO`. `--verificar` (usado no `npm test`) não cria: sai 1.

## Contrato

- `esperado.txt` é a foto do comportamento atual e vai para o git. **Nunca editar à mão, nem para passar.**
- Diferença significa uma de duas coisas:
  - **mudança pedida**: apague `esperado.txt`, rode de novo para regenerar de propósito e revise o diff no git linha por linha;
  - **regressão**: conserte o código, não a foto.
- Caso novo só entra **ao final** de `casos.mjs` (o esperado ganha linhas no fim e o resto não muda); inserir no meio ou mudar a
  ordem exige regenerar e revisar o esperado inteiro.
- Os casos rodam em sequência no mesmo processo: estado acumulado (estoque, saldo, limite) depende da ordem.
- Determinismo: relógio fixo em `2026-12-10T12:00:00-03:00` e fuso `America/Sao_Paulo` (fixados no motor e no runner);
  `fetch` bloqueado. Caso não pode abrir diálogo, pedir entrada, usar rede ou banco: se travar, o limite de tempo derruba.
- Ao caracterizar, não se altera código-fonte: valor estranho no esperado é **achado** (relatar), não conserto.

Fluxo para criar casos de uma regra: `harness/fluxos/caracterizar.md`.
