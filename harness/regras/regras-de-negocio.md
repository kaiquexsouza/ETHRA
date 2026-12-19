# Regra: onde mora cada regra de negócio

Aplica-se a: `src/modules/**`, `src/pages/**`, `src/components/**`, `src/lib/**`, `base44/functions/**`

- Itens marcados DIVERGE são bugs conhecidos, com correção planejada para depois do harness: não corrigir sem pedido.
- Etapas de processo: transições e permissões gravadas em `base44/functions/secureProcessAction/processTransitionPolicy.ts:44`; ordem e labels só exibidos em `src/modules/processes/config/processConfig.js:53` (mapa de etapas em :206).
- Teto de contrato: excedente gravado em `base44/functions/billingGateway/modules/contractFlow.ts:222` e `base44/functions/contractFinanceGateway/entry.ts:507` (mesma fórmula: `ContractMonthlyLimit` ou `monthly_ceiling`).
  - DIVERGE: `src/modules/contracts/services/contractFinancials.js:20` (só exibe) ignora `ContractMonthlyLimit` e soma todos os pagamentos em `ContractDetail.jsx:194` e `ContractsRegistry.jsx:1056`; o Cortex soma só os do mês (`cortexGateway/contractBalance.ts:9`). Uso limitado a 100% (`contractFinancials.js:26`) vs 130% (`ContractFinanceDashboard.jsx:467`).
- Vencimentos: faixas 30/60/90 em `src/lib/deadlines.js:9`; recopiadas em `src/pages/Dashboard.jsx:413`. DIVERGE: Cortex lista contrato vencendo em ≤60 dias (`cortexGateway/overviewTools.ts:125`); o alerta crítico usa ≤30 (`src/components/app/CriticalAlerts.jsx:35`).
- Certidão de fornecedor: status gravado em `base44/functions/supplierComplianceGateway/entry.ts:11`, fim do dia em UTC (:8). DIVERGE: `src/modules/suppliers/services/supplierComplianceService.js:44` usa fim do dia local (:40) e `Dashboard.jsx:142` usa meia-noite local (`deadlines.js:1`): pode diferir 1 dia.
- Documentos obrigatórios de contrato: `src/modules/contracts/config/contractConfig.js:84`. Modelo financeiro sugerido por código de unidade: `contractConfig.js:33`.
