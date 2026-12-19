# Fluxo: mapa

Nota de qualidade por arquivo e por pasta, para acompanhar entre ciclos. Junta o que se mede (`harness/hooks/medir.py`)
com o que só se julga lendo (papel `avaliador`). **Não corrige código.**

## Passos

1. Liste as pastas: `node harness/hooks/rodar.mjs medir.py --pastas`. Cada linha traz a pasta e o JSON de saída;
   a última linha (`#`) lista as pastas pequenas demais para avaliar.
2. Apague `harness/mapa/opinioes/*.json`, para o mapa refletir só esta rodada (o ciclo anterior fica no git).
3. Rode um `avaliador` (`harness/papeis/avaliador.md`) por pasta, todos em paralelo numa só mensagem se a ferramenta permitir,
   senão em sequência. Mensagem para cada um: `Pasta: <pasta>. Grave em: <json>.`
   Sem subagente nativo: o papel colado numa nova sessão, uma pasta por vez.
4. Espere todos terminarem. Pasta sem JSON: rode o avaliador dela mais uma vez; se falhar de novo, siga e cite no resumo.
5. Rode `node harness/hooks/rodar.mjs medir.py`. Avisos de JSON inválido ou arquivo não encontrado aparecem no início: cite-os no resumo.
6. Abra `harness/mapa/visualizador.html` (Windows: `start "" harness/mapa/visualizador.html`; macOS: `open`; Linux: `xdg-open`).
   Funciona com duplo clique e sem internet; lê `harness/mapa/dados.js`.
7. Responda em até 10 linhas: nota geral (e a anterior, se `harness/mapa/plano.md` tiver), nº de arquivos vermelhos,
   os 3 piores arquivos com o motivo e o que fazer primeiro. Atualizar `plano.md` só se pedido; decisões são do dono do projeto.

## Como a nota é feita

`nota = max(0, 100 - pontos)`; vermelho < 50, amarelo 50 a 79, verde ≥ 80; nota geral = média ponderada por linhas.

| Achado | Pontos | Teto |
|---|---|---|
| catch vazio ou só com comentário, `.catch(() => {})` (erro engolido), por ocorrência | 28 | 56 |
| SQL ou comando montado com `${}`/`+` fora da composição segura (`fieldExpression`, `valueForSql`, `quote`, `?`, fragmentos `.sql`) | 12 | 48 |
| acesso global fora da camada: `ethraData` fora de `src/modules/*/services/` e `src/platform/`, `ethraRuntime.entities` fora de services, `@/api/base44Client`, SDK fora do adaptador | 20 | - |
| maior rotina (linhas próprias, sem as rotinas internas) acima de 80 (`.jsx`/`.tsx`) ou 50 (lógica): `(linhas - limite) // 4 + 14` | - | 35 |
| cópia: janelas de 8 linhas úteis repetidas em outro arquivo; acima de 20%: `copias * 45 // janelas` | - | 32 |
| segredo fixo em constante com nome sugestivo | 30 | - |
| arquivo com mais de 300 linhas | 10 | - |
| opinião de agente: `gravidade * 8` | 8 a 24 | - |

Fora da medição: `tests/`, configs da raiz, `src/components/ui/` (shadcn), `*.d.ts`, cópias geradas pelos `scripts/sync-*.mjs`
e o `runtime.ts` espelhado dos gateways (conferido por `npm run check:portability`).

## Calibração (ciclo 1, 2026-12-10)

- Rotina longa: o prompt base usa 28 linhas e passo 2 (código Pascal de arquivos pequenos). Aqui o componente React carrega a
  marcação JSX inteira: a maior rotina tem mediana de 106 linhas em `.jsx` e 74 em `.ts`; com 28 linhas, 309 de 479 arquivos eram
  penalizados só por convenção. Ajustado para 80 (`.jsx`/`.tsx`) e 50 (lógica), passo 4: 226 penalizados, com peso menor.
- Arquivo grande: 220 → 300 linhas (p75 do projeto é 281).
- Consulta montada: o único SQL está em `server/local` (`node:sqlite`) e passa por `fieldExpression`/`IDENTIFIER`/`valueForSql`
  com placeholders `?`; `scripts/lib/postgres-schema.mjs` usa `quote()`. Esses são seguros e não contam.
- Estado global: não há store global; o equivalente é o acesso direto a dados, restrito por `scripts/check-architecture.mjs:89-114`.
  `server/local/` é o provider local (faz a ponte do SDK) e não conta.
- Bairros: o visualizador desenha um botão e um rótulo por `pasta` e foi feito para ~10; com as 108 pastas reais a tela ficava
  coberta. O campo `pasta` é a área (`BAIRROS` no script: `base44/functions`, `src/modules`, `src/pages`, ...: 11 bairros) e o nome
  do arquivo leva só as pastas necessárias para ser único (ex.: `billingGateway/entry`).
- Limite de blocos: ~102 mil linhas não cabem rotina a rotina; o script junta as rotinas de cada arquivo num bloco
  (nome com a pior rotina) e divide as linhas dos blocos por um fator; a maior rotina de cada arquivo fica em `problemas`.
