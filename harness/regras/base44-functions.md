# Regra: gateways backend

Aplica-se a: `base44/functions/**`

- Cada gateway é uma pasta com `entry.ts` (handler `Deno.serve`) e `runtime.ts` (adaptador do provider).
  Modelo: `base44/functions/transparencyGateway/entry.ts:2` (importa o runtime) e `:247` (`Deno.serve`).
- `runtime.ts` é idêntico nos 29 gateways (mesmo hash); `npm run check:portability` confere. Não editar um só.
- Gateway grande se divide em `modules/`, sem concentrar fluxo novo em `entry.ts`.
  Modelo: `base44/functions/susBillingGateway/modules/` (`src/modules/README.md`, seção "Backend SUS").
- `entry.ts` e módulos não importam SDK de provider; só `runtime.ts` importa `npm:@base44/sdk` (`scripts/check-portability.mjs:53-56`).
- As cópias abaixo existem porque o Base44 empacota cada gateway separadamente (`scripts/sync-unit-access.mjs:3`).
  Não editar cópias; editar a fonte e rodar o sync (sem `--check`):
  - `*/auditLedger.generated.ts` ← `secureAudit/auditLedger.ts`, `node scripts/sync-audit-ledger.mjs`;
  - `*/unitAccess.ts` ← `processInboxGateway/unitAccess.ts`, `node scripts/sync-unit-access.mjs`;
  - `careOperationsGateway/{readPolicy,clinicalGrantPolicy,patientSearchPattern}.ts` ← `clinicalGateway/`, `node scripts/sync-clinical-access.mjs`;
  - `secureProcessAction/processRouting.ts` ← `src/modules/processes/config/processRouting.js`, `node scripts/sync-process-routing.mjs`;
  - `cortexGateway/careCensus.generated.ts`, `carePolicy.generated.ts` ← `careOperationsGateway/common.ts`, `node scripts/sync-care-presence.mjs`;
  - `cortexGateway/generatedKnowledge.ts` ← `node scripts/sync-cortex-knowledge.mjs`.
- Guardião (item 5 de `harness/regras/guardioes.md`): nem `sed`, redirecionamento ou script gravando nessas cópias.
  A linha 1 das cópias de `unitAccess.ts` diz "Authoritative", mas é cópia.
- `AuditLedgerEvent.create` direto fora do protocolo é reprovado (`scripts/sync-audit-ledger.mjs:3`).
- Autorização usa permissão e unidade do usuário, nunca nomes ou IDs fixos (`AGENTS.md`).
- Validação: `npm run check:functions`, `npm run check:architecture`, `npm test`.
