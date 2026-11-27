# AGENTS.md

## Project Context

This is the ETHRA Hospital OS repository. It currently runs on Base44 through provider adapters, but Base44 is not part of the business-domain architecture. Treat it as user-owned application code, keep changes focused on the user's request, and preserve existing project conventions.

Start with `README.md` and then read `docs/ARCHITECTURE.md`, `docs/DEVELOPER_PLAYBOOK.md`, and `docs/DATA_MODEL.md` before structural or business-rule changes.

## Base44 References

- CLI overview: https://docs.base44.com/developers/references/cli/get-started/overview.md
- Agent skills: https://docs.base44.com/developers/backend/overview/skills.md

If your agent supports Agent Skills, install or update Base44 skills before Base44-specific work:

```bash
npx skills add base44/skills
```

## Key Files

- `src/`: frontend application source.
- `src/platform/runtime.js`: provider-neutral frontend runtime boundary.
- `src/platform/adapters/base44/`: current Base44 frontend adapter.
- `base44/functions/<gateway>/runtime.ts`: local server-side provider adapter required by Base44 packaging.
- `src/api/base44Client.js`: deprecated compatibility shim; do not import it in new code.
- `vite.config.js`: Vite config with runtime-selective provider plugin loading.
- `.env.local`: local-only environment values; never commit secrets.

## ETHRA Guardrails

- Never hardcode employee names, approvers, unit names, or organization-specific IDs in authorization logic.
- New business code must depend on `ethraRuntime` for auth/functions/integrations and `ethraData` for persistence, not on `@base44/sdk`, `@/api/base44Client` or `ethraRuntime.entities`.
- Provider SDK imports belong only in `src/platform/adapters/<provider>/`, Data Port adapters, or the local server runtime adapter enforced by `npm run check:portability`.
- Pages/components must not import `ethraData`; data access belongs in module services.
- Process state changes, approvals, returns, corrections, and relevant business actions must preserve auditability through the existing signed-action pattern.
- Do not bypass `signedProcessMovement` with direct `Process.update` for auditable workflow changes.
- Administrative documents must remain in private storage unless there is an explicit public-publication workflow.
- Reuse central process rules from `src/modules/processes/config/processConfig.js`.
- Reuse central contract rules from `src/modules/contracts/config/contractConfig.js`.
- Reuse contract financial calculations from `src/modules/contracts/services/contractFinancials.js`.
- Do not duplicate status/stage/document maps inside pages.
- Changes to RLS, auth, deletion, signatures, or schemas are high-risk and require a checkpoint/commit plus build verification.
- Keep `[DEMO]` data visibly identified and never fabricate real administrative PDFs.

## Working Notes

- In the remote Base44 sandbox, resource writes auto-sync. Do not run deploy/push commands there.
- For an external static review, start with `npm ci` and `npm run check`.
- Local runtime instructions depend on whether this is a Builder app or a CLI backend project. Follow the reviewed README; do not assume local frontend means isolated data.
- Run the relevant checks from `package.json` before finishing code changes.
- Preserve the explicit retirement inventory; cloud schemas may be rematerialized. Source cleanup does not prove remote data deletion.
- Use `npm run review:package` for a source-only private handoff.
- Use `npm run export:portable` for the provider-portability package. It is code/schema only, not a database export.
- Never publish source archives in public/ or include credentials/database contents.
