# Guardiões: o que nunca pode acontecer

Lista aprovada pelo dono em 2026-12-10 (camada 5). A seção **Nunca** do `AGENTS.md` é o resumo desta tabela.
Ligada na camada 8 (2026-12-10): scripts em `harness/hooks/`, eventos e permissões em `.claude/settings.json`, `.gitattributes`
e hooks `pre-commit`, `commit-msg` e `pre-push` (`harness/git-hooks/`). A coluna "Já vale hoje" diz o que barra cada item; um bloqueio nunca autoriza contornar.

Legenda do mecanismo:
- **G** = `guarda` (antes de editar ou rodar comando: bloqueia).
- **V** = `verificar` (depois de editar: confere o resultado).
- **T** = `testar` (ao encerrar).
- **P** = permissão (leitura negada ou escrita restrita).

## Itens

| # | Item | Motivo | Mecanismo previsto (camada 5) | Já vale hoje |
|---|---|---|---|---|
| 1 | Não ler, editar nem commitar `.env`, `.env.*` (exceto `*.example`) e `base44/.app.jsonc` | Chaves e IDs do app. Não existem no disco hoje, mas aparecem ao configurar. | P (leitura negada), G (Edit/Write e comando citando o caminho) | `guarda` (Edit/Write e comando citando o caminho), leitura negada (`settings.json`), `.gitignore:2-3`, `:37` (commit) |
| 2 | Não ler nem commitar `.ethra-local*/` (`data.sqlite`, `auth.sqlite`, `ACESSO-*.txt`) | Banco local e senhas (`scripts/local-cli.mjs:17`, `:33`, `:36`, `:86`). Recebe dado real quando sair da demo. | P (leitura negada), G | `guarda`, leitura negada (`settings.json`), `.gitignore:44` (commit) |
| 3 | Não escrever chave, token, senha ou CPF real em código, seed, teste ou doc | LGPD e vazamento. Hoje não há nenhum (só fixture em `tests/local-demo.test.mjs:18`). | V (padrões no diff: `sk-`, `AKIA`, `ghp_`, `PRIVATE KEY`, CPF `000.000.000-00`), git hook pre-commit | `verificar` (linhas novas: `sk-`, `AKIA`, `ghp_`, chave privada, CPF com dígito verificador válido) e hook `pre-commit` (o mesmo, em tudo que entra no commit) |
| 4 | Não editar, apagar nem regravar `harness/caracterizacao/esperado.txt` sem pedido | Foto congelada da camada 4. Editar para passar esconde regressão. Regenerar é o dono apagar e rodar `npm run caracterizar` (`rodar.mjs:64-68`, `README.md:28`). | G (caminho), V (diff do arquivo), T (`npm run caracterizar`) | `guarda` (caminho e escrita pelo shell), `testar` (arquivo diferente do commit; `npm test` roda a caracterização) |
| 5 | Não editar arquivo gerado (lista abaixo) | A edição à mão some na próxima geração ou vira divergência. | G (lista de caminhos), T (`npm run check:architecture`, `npm run check:postgres-model`) | `guarda` (caminhos e escrita pelo shell), `testar` (`check:architecture`, `check:postgres-model`); `npm run check` |
| 6 | Não rodar `local:demo:reset`, `REINICIAR-DEMONSTRACAO.cmd`, `seed-local-demo --fresh`, `local:demo`, `local:user` sem pedido | Trocam a pasta de dados local (`seed-local-demo.mjs:70-74`) ou a senha e encerram sessões (`local-cli.mjs:86`). | G (padrão de comando) | `guarda`; `--fresh` exige `--confirm` (`seed-local-demo.mjs:36-41`) |
| 7 | Não rodar `git push`, `push --force`, `reset --hard`, `clean -f`, `checkout --`/`restore` sobre trabalho não commitado, `branch -D`, commit na `main`, `--no-verify` | Publicação (o push provavelmente dispara deploy na Vercel) e perda de trabalho. | G, P (negar `git push`) | `guarda` (inclui commit na `main`), permissão `Bash(git push *)` negada, hook `pre-push` (main, forçado, remoção de ramo) |
| 8 | Não rodar CLI de deploy ou de banco: `base44`, `vercel`, `psql`, `DROP`/`TRUNCATE`, aplicar `migration/postgres/*.sql` | Atinge ambiente compartilhado que roda fora da máquina. Nenhum script do projeto faz isso (`package.json:7-35`, `vercel.json` só tem rewrite). | G (padrão de comando) | `guarda` |
| 9 | Não instalar nem remover dependência sem pedido (`npm ci` é livre) | Muda o `package-lock.json` e traz risco de cadeia de suprimentos. | G (`npm install <pacote>`, `npm i <pacote>`, `npm uninstall`, `npx <pacote>` desconhecido) | `guarda` (inclui `npx` de pacote fora de `node_modules/.bin`) |
| 10 | Não contornar a proteção: `sed -i`, `>`/`>>`, `tee`, `Set-Content`/`Out-File`, `cp`/`mv`, `node -e`/`python` gravando em arquivo protegido | O bloqueio por ferramenta vaza pelo shell. | G (caminho protegido citado no comando Bash/PowerShell). Rede final: V/T comparam o diff dos protegidos, porque padrão de comando nunca cobre tudo. | `guarda` (`sed -i`, `>`, `tee`, `Set-Content`, `cp`/`mv`/`rm`, script de linguagem citando o protegido); rede final no `testar` (`esperado.txt`, `.cmd`) |
| 11 | Não regravar os `.cmd` da raiz com LF nem gravar BOM ou Latin-1 | `INICIAR-ETHRA.cmd`, `INICIAR-DEMONSTRACAO.cmd` e `REINICIAR-DEMONSTRACAO.cmd` precisam de CRLF (o `cmd.exe` quebra com LF); o repositório guarda LF e quem entrega CRLF é o `.gitattributes`. O resto é UTF-8 sem BOM (verificado). | V (CRLF nos `.cmd`, ausência de BOM) | `.gitattributes` (LF; `.cmd` CRLF), `verificar` (BOM, não UTF-8, LF nos `.cmd`), `testar` (`.cmd`) |
| 12 | Não commitar `harness/aprendizado/diario/` (nem com `git add -f`); escrita livre só em `harness/aprendizado/` | O diário guarda o texto bruto que o usuário digitou. | G (`git add -f`), P (escrita livre só em `harness/aprendizado/`) | `guarda` (`git add -f`), escrita livre em `harness/aprendizado/` (`settings.json`), `.gitignore:55` |
| 13 | Não incluir agente de IA como autor ou coautor de commit (`Co-Authored-By`, `Signed-off-by`, `--author`, "Generated with") | Pedido do dono (2026-12-11): a autoria do histórico é de pessoas. | G (padrão na mensagem e `--author`) | `guarda` (comando `git commit`) e hook `commit-msg` (mensagem e autor) |

Além da lista: mudança de alto risco (caminhos em `harness/hooks/revisao.py`) só é commitada com parecer do `revisor` em
`harness/revisoes/`, mais novo que a mudança e sem BLOQUEIA (`guarda` no `git commit`, `cobrar` no fim do turno).

## Arquivos gerados (item 5)

| Arquivo | Fonte | Gerador |
|---|---|---|
| `migration/postgres/0001_ethra_schema.sql`, `schema-manifest.json`, `rls-source.json` | `base44/entities/*.jsonc` | `npm run generate:postgres-model` |
| `base44/functions/*/auditLedger.generated.ts` | `secureAudit/auditLedger.ts` | `node scripts/sync-audit-ledger.mjs` |
| `base44/functions/*/unitAccess.ts` (exceto `processInboxGateway`) | `processInboxGateway/unitAccess.ts` | `node scripts/sync-unit-access.mjs` |
| `careOperationsGateway/{readPolicy,clinicalGrantPolicy,patientSearchPattern}.ts` | `clinicalGateway/` | `node scripts/sync-clinical-access.mjs` |
| `secureProcessAction/processRouting.ts` | `src/modules/processes/config/processRouting.js` | `node scripts/sync-process-routing.mjs` |
| `cortexGateway/carePolicy.generated.ts`, `careCensus.generated.ts` | `careOperationsGateway/common.ts`, `census.ts` | `node scripts/sync-care-presence.mjs` |
| `cortexGateway/generatedKnowledge.ts` | `contractFinancials.js` e outras | `node scripts/sync-cortex-knowledge.mjs` |
| `harness/mapa/dados.js` | código do projeto | `node harness/hooks/rodar.mjs medir.py` |
| `package-lock.json` | `package.json` | `npm` |
| `dist/`, `dist-local/`, `harness/caracterizacao/.build/`, `node_modules/` | código do projeto e dependências | `npm run build:base44`, `npm run build`, `npm run caracterizar`, `npm ci` |

## Regras por pasta ligadas

- `harness/regras/migration-postgres.md` (itens 5 e 8).
- `harness/regras/base44-functions.md` (item 5, cópias geradas).

## Mecanismos (camada 8)

| Mecanismo | Onde | Quando |
|---|---|---|
| `guarda` | `harness/hooks/guarda.py` | antes de Bash, PowerShell, Edit, Write, MultiEdit, NotebookEdit (código 2 bloqueia) |
| `verificar` | `harness/hooks/verificar.py` | depois de Edit, Write, MultiEdit, NotebookEdit |
| `testar` | `harness/hooks/testar.py` | fim do turno: protegidos e, com código mexido, `npm test` e checks do item 5 (até 240 s) |
| Permissões | `.claude/settings.json` | leitura negada (itens 1 e 2, exceto `*.example`), `git push` negado, escrita livre em `harness/aprendizado/` |
| `.gitattributes` | raiz | sempre (item 11), em qualquer máquina |
| `pre-push` | `harness/git-hooks/pre-push` | todo push, de qualquer ferramenta; ligar em cada clone: `git config core.hooksPath harness/git-hooks` |

Provado em 2026-12-10 com eventos fabricados (65 casos do `guarda`, direto e por contorno) e com bloqueio real na sessão.
O `guarda` casa padrão no texto do comando: citar um item proibido num heredoc ou mensagem também bloqueia (use Edit/Write).

## Pendente

- Item 3: hook `pre-commit` (vale fora do Claude Code). Hoje só o `verificar` barra, e só nas edições do Claude.
- Item 7: proteção de ramo da `main` no GitHub, feita por quem administra o repositório (o `pre-push` só vale onde foi
  ligado e cede a `--no-verify`).
