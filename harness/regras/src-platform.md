# Regra: plataforma (runtime e Data Port)

Aplica-se a: `src/platform/**` e `src/api/**`

- `src/platform/runtime.js` é a fronteira neutra de auth, functions e integrações (`ethraRuntime`);
  `src/platform/data/index.js` expõe a persistência (`ethraData`).
- SDK de provider só em `src/platform/adapters/<provider>/` e `src/platform/data/adapters/`.
  Modelos: `src/platform/adapters/base44/runtime.js`, `src/platform/adapters/local/runtime.js`,
  `src/platform/data/adapters/base44DataPort.js`, `src/platform/data/adapters/localDataPort.js`.
- `src/api/base44Client.js` é shim legado: não importar em código novo (`scripts/check-portability.mjs:36`).
- Validação: `npm run check:portability` e `npm run check`.
