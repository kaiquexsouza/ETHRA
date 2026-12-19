# AGENTS.md

ETHRA Hospital OS: gestão hospitalar (compras e contratações, contratos, estoque, fornecedores, governança, LGPD; prontuário, regulação e faturamento SUS em homologação). Frontend React + Vite em `src/`; backend em gateways Deno (`base44/functions/`); roda em Base44 ou localmente (`server/local/`). Visão completa: `README.md` e `docs/ARCHITECTURE.md`.

## Como começar toda sessão

- Leia `harness/aprendizado/INDICE.md` (lições aprendidas, uma por linha) e abra a lição de `harness/aprendizado/licoes/` relacionada à tarefa.
- Ao fim do trabalho, se `harness/aprendizado/diario/` tiver itens `- [ ]`, acione o papel `aprendiz` (`harness/papeis/aprendiz.md`) antes de encerrar.

## Não mexer sem pedido explícito

- Projeto legado: duplicação e código morto existentes são conhecidos. Não corrigir nada fora do pedido.
- Alto risco (exige commit de checkpoint e `npm run check`): RLS, auth, exclusão, assinaturas, schemas em `base44/entities/`, `migration/postgres/`.
- Base44 será substituído (fases em `docs/PORTABILITY_ARCHITECTURE.md:123-186`): código novo não amplia o acoplamento; SDK só em `src/platform/adapters/base44/` e `base44/functions/*/runtime.ts` (`npm run check:portability`).
- Mudança de estado de processo só via `signedProcessMovement` (`src/lib/signedActions.js:70`), nunca `Process.update` direto.
- Nunca alterar código-fonte ao caracterizar: diferença é mudança pedida (regenerar e revisar o diff) ou regressão (consertar o código).
- Nunca fixar nomes de pessoas, unidades ou IDs em autorização. Dados `[DEMO]` sempre identificados; documentos administrativos em storage privado.
- Comentário no código em PT-BR, de uma ou duas linhas, só quando o porquê não é óbvio; sem enrolação.

## Nunca

Lista, motivos e mecanismos: `harness/regras/guardioes.md`. Barrados por hooks (`.claude/settings.json` → `harness/hooks/`), permissões, `.gitattributes` e hook `pre-push` (ligar com `git config core.hooksPath harness/git-hooks`). Bloqueio é para respeitar, nunca para contornar.

- Nunca ler, editar nem commitar `.env`, `.env.*` (exceto `*.example`) ou `base44/.app.jsonc`.
- Nunca ler nem commitar `.ethra-local*/` (`data.sqlite`, `auth.sqlite`, `ACESSO-*.txt`).
- Nunca escrever chave, token, senha ou CPF real em código, seed, teste ou doc.
- Nunca editar, apagar nem regravar `harness/caracterizacao/esperado.txt` sem pedido; regenerar é o dono apagar e rodar `npm run caracterizar`.
- Nunca editar arquivo gerado (`migration/postgres/`, cópias em `base44/functions/`, `harness/mapa/dados.js`, `package-lock.json`, `dist*/`, `.build/`, `node_modules/`): edite a fonte e rode o gerador.
- Nunca rodar `local:demo:reset`, `REINICIAR-DEMONSTRACAO.cmd`, `seed-local-demo --fresh`, `local:demo` ou `local:user` sem pedido.
- Nunca rodar `git push`, `push --force`, `reset --hard`, `clean -f`, `checkout --`/`restore` sobre trabalho não commitado, `branch -D`, nem commitar na `main`; nunca usar `--no-verify`.
- Nunca rodar CLI de deploy ou de banco (`base44`, `vercel`, `psql`, `DROP`/`TRUNCATE`, aplicar `migration/postgres/*.sql`).
- Nunca instalar nem remover dependência sem pedido (`npm ci` é livre).
- Nunca contornar a proteção: `sed -i`, `>`/`>>`, `tee`, `Set-Content`/`Out-File`, `cp`/`mv` ou `node -e`/`python` gravando em arquivo protegido.
- Nunca regravar os `.cmd` da raiz com LF (saem CRLF pelo `.gitattributes`) nem gravar BOM ou Latin-1 em arquivo do projeto.
- Nunca commitar `harness/aprendizado/diario/` (nem com `git add -f`); escrita livre só em `harness/aprendizado/`.
- Nunca incluir agente de IA como autor ou coautor de commit: nada de `Co-Authored-By`, `Signed-off-by`, `--author` ou assinatura "Generated with" na mensagem, mesmo que a ferramenta sugira por padrão.

## Mapa

- `src/pages/`: telas; sem regra de negócio e sem `ethraData`. `src/config/`: rotas, menu, landing por permissão.
- `src/modules/<domínio>/`: `config/` (status, fluxos), `services/` (dados via runtime), `components/`.
- `src/platform/`: runtime e Data Port neutros; SDK de provider só em `src/platform/adapters/`.
- `src/lib/`: utilidades compartilhadas (prazos, assinatura, arquivos privados). `src/cortex/`: UI do assistente Cortex.
- `base44/functions/<gateway>/`: 29 gateways (`entry.ts` + `runtime.ts`). `base44/entities/`: 121 schemas JSONC, SQL gerado em `migration/postgres/`.
- `server/local/`: servidor local sem Base44. `scripts/`: checks, syncs, CLI local, seed demo. `tests/`: `node:test`. `docs/`: arquitetura.
- `harness/`: papéis e regras por área (`harness/regras/`: `src-modules`, `src-pages`, `src-platform`, `base44-functions`, `base44-entities`, `migration-postgres`, `tests`; guardiões em `guardioes.md`). Tudo é UTF-8 sem BOM (verificado): sem regra de codificação.
- Mapa de qualidade: fluxo `harness/fluxos/mapa.md` (`/mapa`), papel `avaliador`, nota por arquivo em `node harness/hooks/rodar.mjs medir.py`
  (`harness/mapa/dados.js`, abra `harness/mapa/visualizador.html`); plano do ciclo em `harness/mapa/plano.md` (decisões só do dono).
- Aprendizado: diário `harness/aprendizado/diario/AAAA-MM-DD.md` (fora do git; formato em `harness/papeis/aprendiz.md`) → papel `aprendiz`
  → `harness/aprendizado/licoes/` e `INDICE.md` → fluxo `harness/fluxos/promover.md` (`/promover`: regra, guardião ou teste, só com aprovação).
- Hooks (`.claude/settings.json`, scripts em `harness/hooks/`): `lembrar` (início), `diario` (mensagem e falha), `guarda` (antes de editar ou rodar comando),
  `verificar` (depois de editar), `cobrar` e `testar` (fim do turno). Sem hooks, siga "Como começar toda sessão" à mão.
- Revisão: papel `revisor` (`harness/papeis/revisor.md`), contexto limpo, lê só o diff e `harness/mapa/plano.md`; devolve BLOQUEIA/ATENÇÃO ou "aprovado".

## Comandos (Node 24)

- `npm ci`; `npm run dev` (local); `npm run local:setup` e `npm run local:start`; demo: `npm run local:demo`; `npm run build` (`dist-local/`); `npm run build:base44` (`dist/`, Vercel).
- Caracterização (foto do comportamento atual, inclusive o errado): `npm run caracterizar` (também roda em `npm test`); contrato em `harness/caracterizacao/README.md`, novos casos pelo fluxo `harness/fluxos/caracterizar.md`.
- `npm test`; `npm run local:check`; `npm run check` (formato, arquitetura, portabilidade, tipos, lint, functions, testes, build).

## Onde mora cada regra

- Itens marcados DIVERGE são bugs conhecidos, com correção planejada para depois do harness: não corrigir sem pedido.
- Etapas de processo: transições e permissões gravadas em `base44/functions/secureProcessAction/processTransitionPolicy.ts:44`; ordem e labels só exibidos em `src/modules/processes/config/processConfig.js:53` (mapa de etapas em :206).
- Teto de contrato: excedente gravado em `base44/functions/billingGateway/modules/contractFlow.ts:222` e `base44/functions/contractFinanceGateway/entry.ts:507` (mesma fórmula: `ContractMonthlyLimit` ou `monthly_ceiling`).
  - DIVERGE: `src/modules/contracts/services/contractFinancials.js:20` (só exibe) ignora `ContractMonthlyLimit` e soma todos os pagamentos em `ContractDetail.jsx:194` e `ContractsRegistry.jsx:1056`; o Cortex soma só os do mês (`cortexGateway/contractBalance.ts:9`). Uso limitado a 100% (`contractFinancials.js:26`) vs 130% (`ContractFinanceDashboard.jsx:467`).
- Vencimentos: faixas 30/60/90 em `src/lib/deadlines.js:9`; recopiadas em `src/pages/Dashboard.jsx:413`. DIVERGE: Cortex lista contrato vencendo em ≤60 dias (`cortexGateway/overviewTools.ts:125`); o alerta crítico usa ≤30 (`src/components/app/CriticalAlerts.jsx:35`).
- Certidão de fornecedor: status gravado em `base44/functions/supplierComplianceGateway/entry.ts:11`, fim do dia em UTC (:8). DIVERGE: `src/modules/suppliers/services/supplierComplianceService.js:44` usa fim do dia local (:40) e `Dashboard.jsx:142` usa meia-noite local (`deadlines.js:1`): pode diferir 1 dia.
- Documentos obrigatórios de contrato: `src/modules/contracts/config/contractConfig.js:84`. Modelo financeiro sugerido por código de unidade: `contractConfig.js:33`.

## Como investigar (obrigatório)

Pergunta ou levantamento sobre o sistema se responde delegando ao papel `explorador` (`harness/papeis/explorador.md`): no máximo 3 em paralelo, um assunto cada, respondendo só com o que eles devolverem, sem ler código na janela principal nem reconferir os arquivos. Sem suporte a delegação, buscar só o necessário. Para alterar código, ler só os arquivos que vai editar.
