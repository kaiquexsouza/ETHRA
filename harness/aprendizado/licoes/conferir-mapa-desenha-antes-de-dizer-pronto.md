---
slug: conferir-mapa-desenha-antes-de-dizer-pronto
vezes: 1
ultima: 2026-12-10
---

## O que aconteceu
- 2026-12-10 17:08: correção: "Se nunca dependeu porque o mapa não foi gerado? Tá errado aqui, mandei na imagem". O agente disse que o mapa de qualidade "já estava gerado" e mandou abrir harness/mapa/visualizador.html sem conferir que ele desenhava. A cena 3D estava preta desde o prompt 2.

## A causa
harness/hooks/medir.py limitava a 2500 blocos contando só os prédios, sem as faíscas que montarCidade (visualizador.html) acrescenta (1 a cada 34 pontos de `ruim` por torre). O total era 4179 para um motor WebAssembly de 3000 blocos, e Blocos.mover estourava o vetor no primeiro quadro. Corrigido: medir.py conta as faíscas (agora 2499 blocos) e o visualizador descarta faíscas sem bloco livre.

## O que fazer da próxima vez
Depois de rodar `node harness/hooks/rodar.mjs medir.py`, confirme que o mapa desenha (print headless de harness/mapa/visualizador.html ou contagem de blocos <= 3000, faíscas incluídas) antes de dizer que está pronto.
