# Onde parei (até 60 linhas; atualizar ao fechar cada bloco)

**Atualizado:** 2026-12-19 · **Branch:** `refatoração`

## Pedido original do dono

- Banco: terminar a parte de PostgreSQL por blocos, por `docs/PLANO_TERMINO_BANCO.md`.
- Harness: fazer o `docs/PLANO_MELHORIA_HARNESS.md` inteiro de uma vez, atento ao limite de tokens (2026-12-19).

## Bloco em andamento

- Harness: Blocos 0 a 4 e 6 feitos em 2026-12-19. Falta o **Bloco 5** (medir Sonnet contra Opus), que precisa do dono abrindo duas sessões.
- Banco: nada começado depois do commit `110ad37` (`s010_sequence`).

## Próximo passo

1. Bloco 5 do harness. A tarefa medida é o **Bloco 1 do banco** (separar `server/local/data.mjs` em núcleo e motor): fazer um faz o outro.
   Worktrees prontas: `../ETHRA-medir-sonnet` e `../ETHRA-medir-opus` (branches `medir-sonnet` e `medir-opus`). O dono roda uma sessão em
   cada, uma depois da outra, com o prompt do Bloco 1 do banco; depois o `revisor` julga os dois diffs sem saber quem fez qual.
2. Depois, Bloco 2 do banco (motor PostgreSQL).

## Premissas conferidas

- O Base44 não tem dado real: não há exportação nem migração de dados (dono, 2026-12-18).
- Nada da saída do Base44 vai para a `main`; remover o Base44 só quando o dono pedir.
- PostgreSQL de teste: só com `ETHRA_TEST_DATABASE_URL`; sem ela os testes pulam.

## Decisões tomadas sozinho

- Sem Python, só `guarda`, `verificar` e chamada manual saem com código 2; os outros avisam. Porquê: em `diario` o código 2 apaga a
  mensagem do dono e no fim do turno prende a sessão. Custo se errado: trocar uma linha em `harness/hooks/rodar.mjs`.
- As regras de negócio foram para um arquivo só (`harness/regras/regras-de-negocio.md`), não espalhadas por área. Porquê: cada regra cruza
  tela e gateway. Custo se errado: recortar o arquivo.
- As provas dos hooks ficam em `harness/testes/`, fora do `npm test`. Porquê: levavam o fim de cada turno de ~25 s para ~65 s. Custo se
  errado: mover de volta para `tests/`.

## Estacionamento (fora do bloco, uma linha cada)

- O dono vai renomear os arquivos pelo padrão de códigos; o resumo dos nomes só depois.
- Comparar `avaliador` em Haiku e Sonnet em 2 pastas, na próxima rodada do `/mapa`.
