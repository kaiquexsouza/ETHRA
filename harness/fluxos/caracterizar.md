# Fluxo: caracterizar

Congela o comportamento atual de UMA regra antes de mexer nela. Contrato e peças: `harness/caracterizacao/README.md`.
**Não altera código-fonte e não edita `esperado.txt` à mão.** Valor errado no esperado é achado, não conserto.

## Passos

1. **Ler a regra de verdade**: delegue ao `explorador` (`harness/papeis/explorador.md`), um assunto por vez, até 3 em paralelo.
   Anote: fórmula, faixas, `<` vs `<=`, arredondamento ou truncamento (`Math.round`, `toFixed`, `money()`, `Math.ceil`),
   fuso e fim do dia, cada lugar afetado (gravação no gateway, tela, relatório, estoque, limite, Cortex, documento) e as cópias
   divergentes (ver "Onde mora cada regra" no `AGENTS.md`). Prefira caracterizar quem grava (gateway) e cada cópia que exibe.
2. **Conferir os dados de partida**: seeds (`scripts/seed-local-demo.mjs`), fixtures de `tests/*-fixture.mjs`, banco em memória
   dos testes de gateway (`harness/regras/tests.md`). Anote valores, tipos (texto × número, data `AAAA-MM-DD` × ISO) e limites.
   Os casos rodam em sequência no mesmo processo: estado acumulado (estoque, saldo, limite) depende da ordem.
3. **Escolher 6 a 8 casos nos limites**: cada tipo, cada faixa, valor logo abaixo, EXATAMENTE no limite e logo acima; vazio/nulo
   quando a regra aceita. O nome diz o motivo (ex.: `nivel-30-exato-critical`, `contrato-teto-estourado-limita-100pct`).
4. **Escrever os casos**: se a função ainda não está em `harness/caracterizacao/alvos.mjs`, acrescente uma linha com o import
   (alias `@/` = `src/`). Gateway: exporte do alvo uma função que empacota/chama o `entry.ts` com banco em memória, como em
   `tests/queue-gateway.test.mjs`, sem rede nem SDK real. Casos só **ao final** de `casos.mjs`; inserir no meio exige regenerar
   e revisar o esperado inteiro. Nada de diálogo, entrada do usuário, rede ou relógio real (o motor fixa `2026-12-10 12:00`).
5. **Congelar**: se a regra é nova no arquivo, as linhas novas aparecem como diferença no fim; só então apague `esperado.txt`,
   rode `npm run caracterizar` (cria o esperado) e rode de novo (deve sair 0 sem diferença). Confira no `git diff` que só
   entraram linhas novas no fim.
6. **Ler o esperado e relatar achados, sem corrigir**: aponte valores estranhos (saldo com resíduo de ponto flutuante,
   percentual cortado em 100% quando passou do teto, limite estourado que mesmo assim grava, imposto diferente do relatório,
   faixa diferente da outra cópia), com o caso e o `arquivo:linha` da regra. Decisão de corrigir é do dono (`harness/mapa/plano.md`).

## Resposta

Em até 10 linhas: regra caracterizada, nº de casos novos, resultado das duas rodadas (criou / `OK: N casos sem diferença`) e os achados.
Se não compilou ou não rodou, diga isso com as primeiras linhas do erro: nunca afirme que passa sem ter rodado.
