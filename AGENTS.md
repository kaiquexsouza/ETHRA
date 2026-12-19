# AGENTS.md

ETHRA Hospital OS: gestão hospitalar (compras e contratações, contratos, estoque, fornecedores, governança, LGPD; prontuário, regulação e faturamento SUS em homologação). Frontend React + Vite em `src/`; backend em gateways Deno (`base44/functions/`); roda em Base44 ou localmente (`server/local/`). Visão completa: `README.md` e `docs/ARCHITECTURE.md`.

## Como começar toda sessão

- Leia `harness/aprendizado/INDICE.md` (lições aprendidas, uma por linha) e abra a lição de `harness/aprendizado/licoes/` relacionada à tarefa.
- Ao fim do trabalho, se `harness/aprendizado/diario/` tiver itens `- [ ]`, acione o papel `aprendiz` (`harness/papeis/aprendiz.md`) antes de encerrar.
- `harness/estado/ATUAL.md` (até 60 linhas) diz onde paramos: pedido do dono, bloco, próximo passo, decisões tomadas sozinho (`Decisão: X; porquê; custo se errado`) e assuntos fora do bloco. O `lembrar` mostra no início e após compactação; atualize ao fechar cada bloco.
- Antes de criar módulo novo ou passar de ~30 chamadas: escreva até 3 premissas que, se falsas, jogam o trabalho fora; confira no código as que der e pergunte as outras ao dono.
- Percebeu que o dono corrigiu você e o diário não registrou (o `diario` só reconhece algumas palavras): acrescente `- [ ] HH:MM correção: "<frase do dono>"` no arquivo do dia em `harness/aprendizado/diario/`.
- Decisão de projeto mora no repositório (`ATUAL.md`, `docs/`, `harness/`); a memória automática do Claude guarda só preferência pessoal do dono.
- Um bloco por sessão: ao fechar, sugira ao dono abrir outra. Assunto novo, sessão nova.
- Três tentativas sem avanço no mesmo erro: pare, registre em `ATUAL.md` e mude de abordagem ou pergunte.

## Não mexer sem pedido explícito

- Projeto legado: duplicação e código morto existentes são conhecidos. Não corrigir nada fora do pedido.
- Alto risco (exige commit de checkpoint e `npm run check`): RLS, auth, exclusão, assinaturas, schemas em `base44/entities/`, `migration/postgres/`, `server/local/data*`. Só commite com o `revisor` aprovando (parecer em `harness/revisoes/`; até 2 novas revisões, depois o dono decide). Ao pedir a revisão, diga o que revisar, nunca a sua conclusão.
- Base44 será substituído (fases em `docs/PORTABILITY_ARCHITECTURE.md:123-186`): código novo não amplia o acoplamento; SDK só em `src/platform/adapters/base44/` e `base44/functions/*/runtime.ts` (`npm run check:portability`).
- Mudança de estado de processo só via `signedProcessMovement` (`src/lib/signedActions.js:70`), nunca `Process.update` direto.
- Nunca alterar código-fonte ao caracterizar: diferença é mudança pedida (regenerar e revisar o diff) ou regressão (consertar o código).
- Nunca fixar nomes de pessoas, unidades ou IDs em autorização. Dados `[DEMO]` sempre identificados; documentos administrativos em storage privado.
- Comentário no código em PT-BR, de uma ou duas linhas, só quando o porquê não é óbvio; sem enrolação.

## Nunca

Motivos e mecanismos: `harness/regras/guardioes.md`. Barrados por hooks do Claude (`.claude/settings.json`), permissões, `.gitattributes` e hooks do git (ligar em cada clone: `git config core.hooksPath harness/git-hooks`). Bloqueio é para respeitar, nunca para contornar pelo shell (`sed -i`, `>`/`>>`, `tee`, `Set-Content`/`Out-File`, `cp`/`mv`, `node -e`/`python` gravando em arquivo protegido).

- Ler, editar ou commitar `.env`, `.env.*` (exceto `*.example`), `base44/.app.jsonc` ou `.ethra-local*/` (`data.sqlite`, `auth.sqlite`, `ACESSO-*.txt`).
- Escrever chave, token, senha ou CPF real em código, seed, teste ou doc.
- Editar, apagar ou regravar `harness/caracterizacao/esperado.txt` sem pedido; regenerar é o dono apagar e rodar `npm run caracterizar`.
- Editar arquivo gerado (`migration/postgres/`, cópias em `base44/functions/`, `harness/mapa/dados.js`, `package-lock.json`, `dist*/`, `.build/`, `node_modules/`): edite a fonte e rode o gerador.
- Sem pedido: `local:demo:reset`, `REINICIAR-DEMONSTRACAO.cmd`, `seed-local-demo --fresh`, `local:demo`, `local:user`; instalar ou remover dependência (`npm ci` é livre).
- `git push` (com ou sem `--force`), `reset --hard`, `clean -f`, `checkout --`/`restore` sobre trabalho não commitado, `branch -D`, `--no-verify`, commit na `main`.
- CLI de deploy ou de banco: `base44`, `vercel`, `psql`, `DROP`/`TRUNCATE`, aplicar `migration/postgres/*.sql`.
- Regravar os `.cmd` da raiz com LF (são CRLF) ou gravar BOM ou Latin-1 em qualquer arquivo (tudo é UTF-8 sem BOM).
- Commitar `harness/aprendizado/diario/` (nem com `git add -f`); escrita livre só em `harness/aprendizado/`.
- Agente de IA como autor ou coautor de commit: nada de `Co-Authored-By`, `Signed-off-by`, `--author` ou assinatura "Generated with", mesmo que a ferramenta sugira por padrão.

## Mapa

- `src/pages/`: telas; sem regra de negócio e sem `ethraData`. `src/config/`: rotas, menu, landing por permissão.
- `src/modules/<domínio>/`: `config/` (status, fluxos), `services/` (dados via runtime), `components/`.
- `src/platform/`: runtime e Data Port neutros; SDK de provider só em `src/platform/adapters/`.
- `src/lib/`: utilidades compartilhadas (prazos, assinatura, arquivos privados). `src/cortex/`: UI do assistente Cortex.
- `base44/functions/<gateway>/`: 29 gateways (`entry.ts` + `runtime.ts`). `base44/entities/`: 121 schemas JSONC, SQL gerado em `migration/postgres/`.
- `server/local/`: servidor local sem Base44. `scripts/`: checks, syncs, CLI local, seed demo. `tests/`: `node:test`. `docs/`: arquitetura.
- `harness/regras/`: regra por área, carregada ao abrir arquivo da pasta (`.claude/rules/`); sem essa carga, leia a da área antes de editar. Guardiões em `guardioes.md`.
- Regras de negócio (etapas de processo, teto de contrato, vencimentos, certidão de fornecedor, documentos obrigatórios): quem grava e quem só exibe está em `harness/regras/regras-de-negocio.md`. Itens marcados DIVERGE são bugs conhecidos, com correção planejada: não corrigir sem pedido.
- Papéis em `harness/papeis/`, fluxos em `harness/fluxos/`: mapa de qualidade (`/mapa`; plano do ciclo em `harness/mapa/plano.md`, decisões só do dono), promoção de lições (`/promover`, só com aprovação), caracterização.
- Hooks em `harness/hooks/`, chamados por `rodar.mjs`: `lembrar` (início), `diario` (mensagem e falha), `guarda` (antes de editar ou rodar comando), `verificar` (depois de editar), `cobrar` e `testar` (fim do turno). Sem hooks, siga "Como começar toda sessão" à mão.

## Comandos (Node 24)

- `npm ci`; `npm run dev` (local); `npm run local:setup` e `npm run local:start`; demo: `npm run local:demo`; `npm run build` (`dist-local/`); `npm run build:base44` (`dist/`, Vercel).
- `npm run testar:resumo`: os mesmos testes do `npm test` com saída curta; prefira este. `npm run local:check`: só os do servidor local. `npm run testar:harness`: provas dos hooks.
- `npm run check`: formato, referências, arquitetura, portabilidade, tipos, lint, functions, testes e build.
- Caracterização (foto do comportamento atual, inclusive o errado): `npm run caracterizar` (também roda nos testes); contrato em `harness/caracterizacao/README.md`, novos casos pelo fluxo `harness/fluxos/caracterizar.md`.

## Quem faz o quê

Um só escritor por vez; em paralelo, só quem lê; agente não chama agente. Não delegar: edição de até ~15 linhas, tarefa sem "pronto quando", arquitetura, login, permissão e exclusão.

- Planejar, checar premissa, decidir com o dono, alto risco: janela principal.
- Código do ETHRA: `explorador`. Repositório, site ou documentação externa: `pesquisador` (uma fonte cada, até 3).
- Laço longo (mais de ~30 chamadas) já especificado: `executor`, com ordem de serviço. Antes de aceitar, leia o `git diff` inteiro e rode os testes.
- Diário em lições: `aprendiz`. Nota por pasta: `avaliador`. Rodar teste e conferir referência: script, não agente.

## Como investigar (obrigatório)

Pergunta ou levantamento sobre o sistema se responde delegando ao papel `explorador` (`harness/papeis/explorador.md`): no máximo 3 em paralelo, um assunto cada, respondendo só com o que eles devolverem, sem ler código na janela principal nem reconferir os arquivos. Sem suporte a delegação, buscar só o necessário. Para alterar código, ler só os arquivos que vai editar.
