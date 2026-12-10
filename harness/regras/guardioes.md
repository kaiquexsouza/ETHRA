# Guardiões: o que nunca pode acontecer

Lista aprovada pelo dono em 2026-12-10 (camada 5). A seção **Nunca** do `AGENTS.md` é o resumo desta tabela.
O prompt 8 usa esta lista para criar e ligar `guarda`, `verificar`, `testar` e as permissões, e é lá que se prova que cada item bloqueia.

Legenda do mecanismo:
- **G** = `guarda` (antes de editar ou rodar comando: bloqueia).
- **V** = `verificar` (depois de editar: confere o resultado).
- **T** = `testar` (ao encerrar).
- **P** = permissão (leitura negada ou escrita restrita).

## Itens

| # | Item | Motivo | Mecanismo previsto | Já vale hoje |
|---|---|---|---|---|
| 1 | Não ler, editar nem commitar `.env`, `.env.*` (exceto `*.example`) e `base44/.app.jsonc` | Chaves e IDs do app. Não existem no disco hoje, mas aparecem ao configurar. | P (leitura negada), G (Edit/Write e comando citando o caminho) | `.gitignore:2-3`, `:37` (só commit) |
| 2 | Não ler nem commitar `.ethra-local*/` (`data.sqlite`, `auth.sqlite`, `ACESSO-*.txt`) | Banco local e senhas (`scripts/local-cli.mjs:17`, `:33`, `:36`, `:86`). Recebe dado real quando sair da demo. | P (leitura negada), G | `.gitignore:44` (só commit) |
| 3 | Não escrever chave, token, senha ou CPF real em código, seed, teste ou doc | LGPD e vazamento. Hoje não há nenhum (só fixture em `tests/local-demo.test.mjs:18`). | V (padrões no diff: `sk-`, `AKIA`, `ghp_`, `PRIVATE KEY`, CPF `000.000.000-00`), git hook pre-commit | Só instrução |
| 4 | Não editar, apagar nem regravar `harness/caracterizacao/esperado.txt` sem pedido | Foto congelada da camada 4. Editar para passar esconde regressão. Regenerar é o dono apagar e rodar `npm run caracterizar` (`rodar.mjs:64-68`, `README.md:28`). | G (caminho), V (diff do arquivo), T (`npm run caracterizar`) | Só instrução |
| 5 | Não editar arquivo gerado (lista abaixo) | A edição à mão some na próxima geração ou vira divergência. | G (lista de caminhos), T (`npm run check:architecture`, `npm run check:postgres-model`) | `npm run check` acusa divergência das cópias e do SQL |
| 6 | Não rodar `local:demo:reset`, `REINICIAR-DEMONSTRACAO.cmd`, `seed-local-demo --fresh`, `local:demo`, `local:user` sem pedido | Trocam a pasta de dados local (`seed-local-demo.mjs:70-74`) ou a senha e encerram sessões (`local-cli.mjs:86`). | G (padrão de comando) | `--fresh` exige `--confirm` (`seed-local-demo.mjs:36-41`) |
| 7 | Não rodar `git push`, `push --force`, `reset --hard`, `clean -f`, `checkout --`/`restore` sobre trabalho não commitado, `branch -D`, commit na `main`, `--no-verify` | Publicação (o push provavelmente dispara deploy na Vercel) e perda de trabalho. | G, P (negar `git push`) | Só instrução (alternativa: hook `pre-push` barrando a `main`) |
| 8 | Não rodar CLI de deploy ou de banco: `base44`, `vercel`, `psql`, `DROP`/`TRUNCATE`, aplicar `migration/postgres/*.sql` | Atinge ambiente compartilhado que roda fora da máquina. Nenhum script do projeto faz isso (`package.json:7-35`, `vercel.json` só tem rewrite). | G (padrão de comando) | Só instrução |
| 9 | Não instalar nem remover dependência sem pedido (`npm ci` é livre) | Muda o `package-lock.json` e traz risco de cadeia de suprimentos. | G (`npm install <pacote>`, `npm i <pacote>`, `npm uninstall`, `npx <pacote>` desconhecido) | Só instrução |
| 10 | Não contornar a proteção: `sed -i`, `>`/`>>`, `tee`, `Set-Content`/`Out-File`, `cp`/`mv`, `node -e`/`python` gravando em arquivo protegido | O bloqueio por ferramenta vaza pelo shell. | G (caminho protegido citado no comando Bash/PowerShell). Rede final: V/T comparam o diff dos protegidos, porque padrão de comando nunca cobre tudo. | Só instrução |
| 11 | Não regravar os `.cmd` da raiz com LF nem gravar BOM ou Latin-1 | `INICIAR-ETHRA.cmd`, `INICIAR-DEMONSTRACAO.cmd` e `REINICIAR-DEMONSTRACAO.cmd` são CRLF e o `cmd.exe` quebra com LF. O resto é UTF-8 sem BOM (verificado). | V (CRLF nos `.cmd`, ausência de BOM) | Só instrução (alternativa: `.gitattributes` com `*.cmd text eol=crlf`, não existe hoje) |
| 12 | Não commitar `harness/aprendizado/diario/` (nem com `git add -f`); escrita livre só em `harness/aprendizado/` | O diário guarda o texto bruto que o usuário digitou. | G (`git add -f`), P (escrita livre só em `harness/aprendizado/`) | `.gitignore:55` |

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
| `harness/mapa/dados.js` | código do projeto | `python harness/scripts/medir.py` |
| `package-lock.json` | `package.json` | `npm` |
| `dist/`, `dist-local/`, `harness/caracterizacao/.build/`, `node_modules/` | código do projeto e dependências | `npm run build:base44`, `npm run build`, `npm run caracterizar`, `npm ci` |

## Regras por pasta ligadas

- `harness/regras/migration-postgres.md` (itens 5 e 8).
- `harness/regras/base44-functions.md` (item 5, cópias geradas).

## Pendente para o prompt 8

- Criar e ligar `guarda`, `verificar` e `testar` a partir da coluna "Mecanismo previsto", e as permissões: leitura negada para os itens 1 e 2, escrita livre só em `harness/aprendizado/`.
- Decidir se entram também o `.gitattributes` (item 11) e o hook `pre-push` (item 7), que funcionam sem o Claude Code.
- Provar que cada item bloqueia: tentativa direta e tentativa por contorno (item 10).
