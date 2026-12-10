# Regra: telas

Aplica-se a: `src/pages/**`

- Página coordena estado de tela, compõe componentes e chama services de `src/modules/<domínio>/services/`.
  Modelo: imports de `src/pages/ContractsRegistry.jsx:1-31` (config e services do módulo, nada de `ethraData`).
- Proibido `ethraData`, `ethraRuntime.entities`, `@base44/sdk` ou `@/api/base44Client` aqui (`scripts/check-architecture.mjs:89`).
  Precisando de dado, adicione função ao service do domínio.
- Não duplicar mapas de status, etapa ou documento: importar de `src/modules/<domínio>/config/`.
- Nova tela: rota em `src/config/routes.jsx`, menu em `src/config/navigationConfig.js`,
  permissão em `src/modules/administration/config/permissionCatalog.js` (`src/modules/README.md`, seção "Onde estão rotas e menu").
- Componentes visuais base vêm de `src/components/ui/` (shadcn, `components.json`) e `src/components/common/`
  (ex.: `PageHeader`, `StatusBadge` em `src/pages/Dashboard.jsx:1,17`).
- Validação: `npm run check`.
