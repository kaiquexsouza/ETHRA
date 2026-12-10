# Regra: testes

Aplica-se a: `tests/**`

- Um arquivo por assunto: `tests/<assunto>.test.mjs`, com `node:test` e `node:assert/strict`, sem framework extra.
  Modelo: `tests/queue-gateway.test.mjs:1-2`.
- Gateway é testado empacotando o `entry.ts` com esbuild e um banco em memória.
  Modelo: `tests/queue-gateway.test.mjs:3` (import) e `:50` (`build`).
- Testes do servidor local usam o prefixo `local-` (rodam em `npm run local:check`).
- `tests/ui-offline/` é usado só por `npm run check:ui` (revisão opcional de navegador).
- Rodar: `npm test` (todos) ou `node --test tests/<arquivo>.test.mjs`.
