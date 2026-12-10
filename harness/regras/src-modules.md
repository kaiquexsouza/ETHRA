# Regra: módulos de negócio do frontend

Aplica-se a: `src/modules/**`

- Estrutura por domínio: `config/` (status, labels, fluxos), `services/` (consultas e comandos), `components/` (UI do domínio).
  Modelo: `src/modules/contracts/` e a descrição em `src/modules/README.md`.
- Labels, status e fluxos vivem em `config/` e são importados, nunca redefinidos.
  Modelo: `src/modules/contracts/config/contractConfig.js` e `src/modules/processes/config/processConfig.js`.
- Só `services/` pode usar `ethraData` (Data Port); `scripts/check-architecture.mjs:89` reprova o uso fora dele.
  Modelo: `src/modules/contracts/services/contractRequirementService.js:1`.
- Mutação crítica (estado de processo, assinatura, estoque, dado clínico) vai para um gateway via runtime.
  Modelo: `signedProcessMovement` em `src/lib/signedActions.js:70`, usado em `contractRequirementService.js:3`.
- Nenhum SDK de provider (`@base44/sdk`, `@/api/base44Client`) aqui; `npm run check:portability` reprova.
- Arquivos espelhados em gateways: depois de editar, rode o sync correspondente (sem `--check`):
  - `src/modules/processes/config/processRouting.js` → `node scripts/sync-process-routing.mjs`;
  - `processConfig.js`, `purchases/config/purchaseConfig.js`, `administration/config/permissionCatalog.js`,
    `contracts/services/contractFinancials.js` → `node scripts/sync-cortex-knowledge.mjs` (lista em `scripts/sync-cortex-knowledge.mjs:9`).
- Validação: `npm run check`.
