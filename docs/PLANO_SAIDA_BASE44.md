# ETHRA — Plano de saída do Base44

**Data:** 11/12/2026 · **Status:** planejamento; nenhum código foi alterado.
**Objetivo:** todo o ETHRA em PostgreSQL, sem Base44 em banco, auth, arquivos, functions, SDK, build e deploy.
**Base:** `docs/PORTABILITY_ARCHITECTURE.md` (fases 1 a 6), com `docs/DATA_PORTABILITY.md` e `docs/ETHRA_SELF_HOSTED_ROADMAP.md` (objetivo, matriz de paridade e roteiro de migração).

## Resumo

- O SDK do Base44 está bem confinado no código. A operação, não: banco, sessão, convite e recuperação de senha, arquivos privados, execução das functions, IA do Cortex e deploy ainda são dele. A pasta `base44/` também é a casa dos 134 schemas e dos 29 gateways.
- `server/local` serve de esqueleto do backend definitivo, mas não serve como está.
- O grosso do trabalho é armazenamento em PostgreSQL, autenticação completa, arquivos e, se houver, migração de dados.
- **Em conferência (18/12/2026):** estava registrado que o Base44 não tem nada a preservar, mas o painel nunca foi consultado. A contagem do `docs/PLANO_MIGRACAO_DADOS.md` (passo 1) responde. Se der zero, as etapas 12 e 13 caem e vale a ordem "sem dados reais" da seção 5.
- **Decidido:** o trabalho é feito na branch `refatoração`, tirando tudo do Base44. A remoção vem no começo (etapas 2 a 4), sem convivência entre os dois na branch.
- **Incluído:** parte do sistema pressupõe Goiás, Rio Verde e as unidades CEMAB e HMIAB. A etapa C1 trata disso, para atender outros clientes. Não faz parte da saída do Base44.

## 1. Conferência do documento de portabilidade

Executado em 11/12/2026: `check:portability`, `check:architecture`, `check:postgres-model` e `check:functions` passam; `npm test` deu 1616 testes, 1615 aprovados, 1 pulado, 0 falhas. Não rodei formato (exceto neste arquivo), tipos, lint nem build.

| Afirmação                                                             | Resultado                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fase 1 (fronteira de runtime) concluída                               | **Confirmada, com resíduos.** Nenhum import do SDK fora dos adapters. Sobram `media.base44.com` (`src/components/ui/image.jsx:112`, `image-helpers.js:2`), a chave `base44_access_token` (`src/lib/AuthContext.jsx:254`) e dois shims (`src/api/base44Client.js:5`, `src/lib/app-params.js:5`). |
| Fase 2 (Data Port) concluída                                          | **Confirmada para `src/modules`** (0 acessos a `runtime.entities`). Fora dali, `src/lib/AuthContext.jsx` e `src/lib/processDeletion.js:46` acessam entidades direto. São 29 services no Data Port, não 26. O Data Port é um CRUD genérico com a semântica do Base44.                            |
| Fase 3 (schema PostgreSQL), fundação                                  | **Confirmada só como fundação.** 134 tabelas sincronizadas com os schemas.                                                                                                                                                                                                                      |
| "O baseline preserva RLS/tenant isolation, constraints, idempotência" | **Não confere.** O SQL tem `NOT NULL`, `CHECK` e índices simples, mas 0 `POLICY`, 0 `REFERENCES` e 0 `UNIQUE`. A RLS só é exportada para `migration/postgres/rls-source.json`. Não há isolamento nem idempotência garantidos pelo banco. Não apliquei o SQL em um PostgreSQL.                   |
| 59 services, 29 gateways, 134 schemas, adapters idênticos             | **Confirmado** pelos gates.                                                                                                                                                                                                                                                                     |
| `VITE_ETHRA_RUNTIME=base44`; runtime próprio é futuro                 | **Desatualizado.** O runtime local já existe (`vite.config.js:33-41`, `src/platform/adapters/local/runtime.js`) e `npm run dev` e `build` o usam. O documento não cita `server/local`.                                                                                                          |
| Dependência: "OAuthConsent legado"                                    | **Desatualizado.** O arquivo não existe; restam referências em `.prettierignore:9`, `eslint.config.js:10`, `jsconfig.json:29` e `src/lib/app-params.js:3`.                                                                                                                                      |
| Lista "o que ainda depende de Base44"                                 | **Incompleta:** faltam e-mail de convite e recuperação, IA do Cortex, deploy e as ferramentas presas à pasta `base44/`.                                                                                                                                                                         |
| Fases 4, 5 e 6                                                        | Não iniciadas. `server/local` cobre parte da fase 4 só para uso local.                                                                                                                                                                                                                          |

## 2. O que ainda depende do Base44

A lista completa de menções fora da pasta sai de `git grep -n -i base44 -- . ':!base44'`. Abaixo, o que tem efeito.

### 2.1 Banco e modelo de dados

- Os registros em produção ficam nas entities do Base44.
- Os 134 schemas e suas regras de RLS (133 entidades; `User` não tem) estão em `base44/entities/*.jsonc`. Leem dali: `scripts/generate-postgres-model.mjs:9,21`, `server/local/data.mjs:27,157`, `server/local/server.mjs:31`, `scripts/local-cli.mjs:34`, `scripts/check-architecture.mjs:234`, `scripts/local-readiness.mjs:161-169`.
- Porta de dados do navegador: `src/platform/data/adapters/base44DataPort.js:28-52`, `src/platform/data/index.js:1,6`.
- O navegador escreve direto em cerca de 43 entidades, em cerca de 100 chamadas (contagem por busca, aproximada). Exemplos: `purchaseService.js:29-355`, `supplierService.js:246-397`, `contractRegistryService.js:52-156`, `governanceService.js:58-324`, `userAccessService.js:186` (`User.update`). **Toda a autorização dessas escritas precisa existir no servidor novo.**

### 2.2 Autenticação e sessão

| Item                                                       | Onde                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| Cliente com token e aviso de sessão invalidada             | `src/platform/adapters/base44/runtime.js:5-13,52-66`                        |
| Token, parâmetros de URL, `VITE_BASE44_*`                  | `src/platform/adapters/base44/params.js:1,7-20`                             |
| Estado de sessão                                           | `src/lib/AuthContext.jsx:99,150,159,254,307`                                |
| Parâmetros removidos do retorno de login                   | `src/lib/authReturnTo.js:17-28`                                             |
| Login                                                      | `src/pages/Login.jsx:35,41`                                                 |
| Recuperação e troca de senha por e-mail                    | `src/pages/ForgotPassword.jsx:33`, `ResetPassword.jsx:27`, `src/App.jsx:40` |
| Convite de usuário                                         | `src/modules/administration/services/userAccessService.js:41-42,60-65`      |
| Sessão única (nos 29 gateways)                             | `base44/functions/*/runtime.ts:26,55`                                       |
| Métodos de login habilitados (só usuário e senha, sem SSO) | `base44/auth/config.jsonc:1-11`                                             |

As senhas estão no Base44. Confirmar se os hashes são exportáveis; se não forem, todos os usuários redefinem a senha no corte.

### 2.3 Arquivos privados

- Navegador: upload em `src/lib/privateFiles.js:20,40,55,67`; URL assinada em `:75`.
- Gateways: `supplierComplianceGateway/entry.ts:146,403`, `presentationCleanupGateway/entry.ts:194`.
- Referências gravadas nos registros: `file_uri` em 18 tabelas, `file_url` em duas (`0001_ethra_schema.sql:1657,2374`), `attachment_url` (`base44/entities/Quotation.jsonc:53`).
- **Os arquivos em si só existem no Base44.** Precisam ser baixados enquanto a conta estiver ativa.
- Não há upload público no `src/`.

### 2.4 Execução das functions

- 29 gateways em `base44/functions/*/entry.ts`. Cada um tem um `runtime.ts` que importa `npm:@base44/sdk` (`:1`) e expõe `createRuntimeFromRequest` (`:84`).
- O backend novo precisa oferecer o mesmo contrato: `auth.me`, entidades (com e sem `asServiceRole`), `UploadPrivateFile`, `InvokeLLM` (`cortexGateway/semanticProvider.ts:24`), chamada entre gateways (`cortexGateway/entry.ts:183`, `inventoryGateway/purchaseReceiptPost.ts:377`), `Deno.serve`, `Deno.env.get` e `npm:jszip` (`susBillingGateway/modules/references.ts:2`).
- Segredos `SERPRO_*` e `INFOSIMPLES_*` lidos em `cnpjLookup/entry.ts:119-328` e `supplierComplianceGateway/entry.ts:71-297`.
- Como o Base44 empacota cada function isolada, há cópias geradas: `runtime.ts` (29), `auditLedger.generated.ts` (13) e outras, mantidas por `scripts/sync-audit-ledger.mjs`, `sync-unit-access.mjs`, `sync-clinical-access.mjs`, `sync-care-presence.mjs`, `sync-cortex-knowledge.mjs` e `sync-process-routing.mjs` (`package.json:13`).
- Não achei cron nem webhook no repositório.

### 2.5 SDK, build e deploy

| Item                                               | Onde                                           |
| -------------------------------------------------- | ---------------------------------------------- |
| Dependências `@base44/sdk` e `@base44/vite-plugin` | `package.json:38-39`                           |
| Scripts `dev:base44` e `build:base44`              | `package.json:34-35`                           |
| Runtime padrão é `base44` e carrega o plugin       | `vite.config.js:7,10,16-27`                    |
| Adapter escolhido no build padrão                  | `src/platform/adapters/providerRuntime.js:4-6` |
| Instalação, build, saída e visibilidade pública    | `base44/config.jsonc:1-10`                     |
| Variáveis de ambiente                              | `.env.example:5-8`                             |
| Ignorados                                          | `.gitignore:37`, `.prettierignore:6`           |

- `vercel.json` só tem rewrites. Não há CI no repositório.
- **Conferir:** `base44/config.jsonc` manda rodar `npm run build`, que hoje gera `dist-local/` com o runtime local, mas publica `./dist`. Vale ver no painel o que está de fato publicado.

### 2.6 Ferramentas, testes, harness e documentos

- Checks presos a caminhos: `scripts/check-architecture.mjs:17,25,100-116,234,269`, `check-portability.mjs:19-71`, `check-functions.mjs:8`, `check-module-ownership.mjs:30`, `check-ui-offline.mjs:41`, `local-readiness.mjs:11,161-169`; `scripts/retired-artifacts.json` também cita a pasta.
- **O próprio servidor local depende da pasta:** `server/local/data.mjs:27`, `gateways.mjs:15,21,25,58`, `server.mjs:31`, `gateway-context.mjs:15`, `demo/seed.mjs:40` (texto).
- Caminhos de evidência em `src/modules/clinical/config/officialClinicalReadiness.js:124-211`; texto em `src/modules/README.md:84`.
- 42 arquivos em `tests/` citam `base44` (`git grep -il base44 -- tests`).
- Proteções que perdem o alvo em silêncio se a pasta mudar: `harness/hooks/guarda.py`, `medir.py`, `testar.py`, `harness/regras/`, `.claude/rules/base44-*.md`, `.claude/settings.json:9`.
- Documentos: `README.md`, `LEIA-ME-PRIMEIRO.md`, `AGENTS.md` e 20 arquivos em `docs/`.

### 2.7 Fora do repositório (conferir no painel do Base44)

Volume de dados e arquivos, usuários, segredos configurados, automações agendadas, domínio, o que está publicado, rotina de backup, formas de exportação e prazo de retenção depois do cancelamento.

## 3. O que `server/local` já substitui

| Capacidade                                     | Estado                                                                     | Onde                                               |
| ---------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------- |
| CRUD e filtros (`$in`, `$or`, `$regex` etc.)   | Coberta                                                                    | `data.mjs:258-303`, `data/query.mjs:86-122`        |
| Validação por schema                           | Coberta                                                                    | `data/validation.mjs:63-78`                        |
| RLS e escopo por organização e unidade         | Parcial: subconjunto; forma desconhecida nega                              | `policy.mjs:111-158`, `data.mjs:87-118`            |
| Entidades que só gateway grava (31)            | Coberta                                                                    | `policy.mjs:5-56,84-85`                            |
| Execução dos 29 gateways                       | Coberta                                                                    | `gateways.mjs:14-67`, `gateway-context.mjs:6-51`   |
| Login e sessão                                 | Parcial: scrypt, 8 h, cookie sem `Secure`, limite de tentativas em memória | `auth.mjs:24-68,131-132`                           |
| Convite, recuperação, troca de senha, MFA, SSO | Ausente (501)                                                              | `server.mjs:153-161`                               |
| Arquivos privados e URL assinada               | Coberta para um computador; disco local, chave em memória                  | `files.mjs:17-46,79-92`                            |
| `InvokeLLM`, `SendEmail`                       | Ausente; o Cortex tem modo determinístico                                  | `gateway-context.mjs:14-16`                        |
| Tempo real                                     | Ausente, e o frontend não usa (só consulta periódica)                      | —                                                  |
| Migrações, backup, logs                        | Ausente                                                                    | `data.mjs:56`, `auth.mjs:16`, `server.mjs:253-268` |

### Serve de base?

**Como esqueleto, sim.** Reaproveitar o roteamento com as verificações de Host, Origin e CSRF (`server.mjs:51-57,215`), a semântica de filtros, a validação, a política de acesso, o carregador de gateways e os testes `tests/local-*`. Os gateways rodam sem reescrita.

**Como está, não:**

- Todas as entidades ficam em uma única tabela de JSON (`data.mjs:56-61`). Isso não comporta as chaves estrangeiras para tabelas de enum nem o renome por categoria: é preciso uma tabela por entidade.
- `node:sqlite` é síncrono e o dialeto está embutido nos filtros (`data/query.mjs:37-121`). Com PostgreSQL tudo vira assíncrono, inclusive a autenticação (`server.mjs:84,112,139,148`).
- Só `bulkCreate` é transacional (`data.mjs:294-300`).
- Uma fila única processa um pedido por vez (`server.mjs:210-212,237-244`) e o servidor só escuta em `127.0.0.1`, sem TLS (`server.mjs:287-290`).

**Atenção:** a fila esconde condições de corrida. Os gateways foram escritos sem transação; tirar a fila sem tratar isso pode duplicar lançamentos.

## 4. Decisões suas

| #   | Decisão                   | Recomendação                                                                       |
| --- | ------------------------- | ---------------------------------------------------------------------------------- |
| D0  | Há dados reais no Base44? | **Em conferência:** contagem do `PLANO_MIGRACAO_DADOS.md`, passo 1.                |
| D1  | Framework do backend      | Node 24 com `node:http`, como já está, mais o driver `pg`.                         |
| D2  | Autenticação              | Própria, evoluindo `server/local/auth.mjs`.                                        |
| D3  | Arquivos                  | Disco privado do servidor, atrás de uma interface; bucket S3 se for para a nuvem.  |
| D4  | Hospedagem                | Servidor do hospital: um processo servindo API e frontend, com PostgreSQL ao lado. |
| D5  | Onde aplicar o isolamento | Na aplicação no corte; RLS no PostgreSQL depois, como segunda barreira.            |
| D6  | IA do Cortex              | Modo determinístico no corte.                                                      |

- **D1.** A superfície é pequena (saúde, auth, functions, entidades, arquivos) e já tem testes. Um framework (Fastify, Hono) traria reescrita sem ganho claro. Eu reveria se o backend ganhasse muitas rotas próprias ou API para terceiros.
- **D2.** Hoje só há usuário e senha. Falta construir convite, recuperação, troca de senha, cookie `Secure`, limite de tentativas persistente e sessões no banco. **Se o hospital exigir MFA ou SSO já no corte** (há prontuário envolvido), a recomendação muda para um provedor OIDC próprio, como Keycloak, em vez de escrever MFA na mão. D2 também pede e-mail: SMTP genérico, com o provedor que a instituição já usa. Com internet controlada, confirme que o envio é liberado; senão, a redefinição de senha fica com o administrador.
- **D3.** Mantém o contrato atual (upload e URL curta assinada), com os metadados no PostgreSQL e backup testado dos arquivos. Na nuvem, o disco do contêiner não é durável, por isso o bucket.
- **D4.** O roteiro registra o objetivo: rodar primeiro nos computadores, depois num servidor hospitalar a definir, com internet controlada (`ETHRA_SELF_HOSTED_ROADMAP.md:3-5`). **Se não houver equipe para operar backup, TLS e atualizações**, eu mudaria para nuvem em São Paulo, com PostgreSQL gerenciado, contêiner e bucket. Nos dois casos, frontend e API ficam na mesma origem (cookie `SameSite=Strict`) e a Vercel sai: o servidor é um processo contínuo.
- **D5.** Os gateways operam com `asServiceRole`, que ignora RLS; duplicar as regras no banco desde o início dobra o risco de divergência.
- **D6.** Um modelo externo recebe dado institucional; ligar só depois de avaliação de LGPD. O servidor local já aceita provedor externo por configuração.

Só precisam de resposta antes da etapa C1:

| #   | Decisão                                                               | Recomendação                                                            |
| --- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| D7  | A certidão municipal e a estadual do fornecedor são de qual lugar?    | Da sede do fornecedor, cujo cadastro já tem cidade e UF.                |
| D8  | Integrações próprias de um estado (SES-GO, TCE-GO) para outros casos? | SES-GO segue como integração de Goiás; outros estados só quando houver. |

- **D7.** Hoje todo fornecedor precisa da certidão de Rio Verde e da de Goiás. A Lei 14.133/2021 (art. 68) pede a regularidade no domicílio ou sede do licitante, mas a instituição pode ter regulamento de compras próprio: **confirme com o jurídico.**

Novas dependências (`pg`, envio de e-mail e, na nuvem, cliente S3) precisam do seu aval, pela regra do `AGENTS.md`.

## 5. Etapas

### Trabalho na branch

- Tudo é feito em `refatoração`. Nela o Base44 não precisa continuar funcionando.
- Apagar código não apaga dados nem muda o que está publicado. A conta do Base44 fica ativa até o corte.
- A `main` está no primeiro commit. **Conferir no painel de onde o Base44 publica**; se for deste repositório, nada da remoção pode chegar a essa branch antes do corte.
- Havendo dados reais, criar antes da etapa 2 uma branch que ainda tenha o SDK. É dela que sai o exportador da etapa 12, sem trazer o Base44 de volta.
- Correção urgente na versão publicada precisa ser trazida para cá; depois da etapa 4, com os arquivos movidos, isso dá mais trabalho.

### Ordem

- **Sem dados reais:** etapas 0 a 11, com M1 → C1 → M2 → M3 depois da 7 e antes do primeiro dado real.
- **Com dados reais:** etapas 0 a 13 e só então M1 → C1 → M2 → M3, para comparar com o Base44 sem mudar valores nem nomes ao mesmo tempo.
- C1 vem antes de M2 para as tabelas de enum não nascerem com valores de um cliente. Ela não depende do PostgreSQL e pode ser antecipada, se um cliente de fora de Goiás vier antes.
- Frente às fases do documento de portabilidade: a fase 4 são as etapas 8 e 9, a fase 5 é a 12 e a fase 6 é a 13.

**Vale para todas:** `npm run check` verde ao final. Nas que tocam auth, RLS, exclusão, assinaturas, schemas ou `migration/postgres/`, commit de checkpoint antes.

### 0. Fatos e decisões (sem código)

- **Entrega:** respostas de D0 a D6 e o levantamento do item 2.7.
- **Pronto quando:** está escrito o que existe no Base44, quanto, e como se exporta (inclusive senhas e arquivos).
- **Risco:** baixo. Descobrir tarde que algo não é exportável é o que se quer evitar.

### 1. Rede de segurança

- **Entrega:** teste de execução para os 6 gateways que não têm (`cnpjLookup`, `contractDocumentGateway`, `contractLifecycleGateway`, `contractFinanceGateway`, `inventoryCountGateway`, `purchaseFinanceGateway`); suíte de contrato do armazenamento (filtros, ordenação, validação, permissões) que rode contra qualquer implementação; matriz de isolamento por organização e unidade.
- **Pronto quando:** os 29 gateways têm ao menos um teste de execução e a suíte passa no SQLite.
- **Risco:** baixo, só testes. Hoje a caracterização não cobre nenhum gateway.

### 2. Frontend, build e deploy sem Base44

- **Entrega:** apagar `src/platform/adapters/base44/`, `base44DataPort.js`, `src/api/base44Client.js`, `src/lib/app-params.js`, a escolha de runtime no `vite.config.js`, os scripts `*:base44`, `vercel.json`, `base44/config.jsonc`, `base44/auth/`, as variáveis `VITE_BASE44_*` e os resíduos da seção 1; ajustar os gates. Remover `@base44/sdk` e `@base44/vite-plugin` pede seu aval na hora (`AGENTS.md`).
- **Pronto quando:** não há `@base44` em `package.json` nem em `src/`, e o build e a demonstração funcionam.
- **Risco:** médio. Toca `AuthContext`. Convite e recuperação de senha seguem indisponíveis, como já são no modo local, até a etapa 8.

### 3. Gateways sem o SDK

- **Entrega:** trocar os 29 `runtime.ts` por um contexto único do servidor, preservando a sessão única, e retirar a ponte de `server/local/gateways.mjs:25`.
- **Pronto quando:** nenhum código importa `npm:@base44/sdk` e os testes de gateway e de sessão passam.
- **Risco:** **alto.** Mexe nos 29 gateways e nos testes que hoje simulam o SDK.

### 4. Apagar a pasta `base44/`

- **Entrega:** mover schemas para `server/schemas/` e gateways para `server/gateways/`; trocar as cópias geradas por imports e apagar os scripts `sync-*` que só servem para isso; atualizar `server/local`, scripts, testes, documentos, `AGENTS.md` e as proteções do harness (mudança que precisa do seu aval); regenerar o modelo PostgreSQL.
- **Pronto quando:** a pasta não existe, `git grep -i base44` só acha registro histórico, uma instalação limpa passa no `check` e as proteções bloqueiam o mesmo nos caminhos novos.
- **Risco:** médio. Muitos arquivos movidos; as proteções do harness podem deixar de valer sem avisar.

### 5. Interfaces de dados, auth e arquivos

- **Entrega:** as três atrás de interfaces assíncronas, ainda com SQLite e disco.
- **Pronto quando:** nenhum `node:sqlite` fora das implementações SQLite e a suíte passa igual.
- **Risco:** médio-alto: um `await` esquecido em autenticação vira brecha.

### 6. Esquema PostgreSQL de produção

- **Entrega:** migrações versionadas a partir do `0001`, com `UNIQUE` de negócio e de idempotência, chaves estrangeiras, precisão nos valores monetários (hoje `numeric` sem escala), índices compostos, modelo de usuários e remoção de `noop_temp_for_test`. Mudanças pela fonte e pelo gerador, nunca no SQL gerado. IDs continuam `text`; havendo dados reais, as chaves estrangeiras são definidas depois de analisá-los (`DATA_PORTABILITY.md:99-162`).
- **Pronto quando:** aplica do zero em um PostgreSQL descartável (precisa da sua autorização, pois o harness bloqueia) e o gate de divergência cobre as migrações.
- **Risco:** médio. Dados antigos podem violar as restrições novas; na etapa 12, validar antes de importar.

### 7. Armazenamento em PostgreSQL

- **Entrega:** implementação da interface sobre as tabelas tipadas, com mapa entidade → tabela (isso permite renomear depois sem tocar nas telas).
- **Pronto quando:** a suíte passa em SQLite e PostgreSQL, os testes de gateway passam e a demonstração roda sobre PostgreSQL.
- **Risco:** **alto.** Diferenças sutis: campo ausente contra `null`, texto vazio em data, número como texto, ordenação de acentos, dialeto de expressão regular.

### 8. Autenticação completa

- **Entrega:** itens de D2, incluindo convite, recuperação, troca de senha e sessão única.
- **Pronto quando:** `ForgotPassword`, `ResetPassword` e o convite funcionam de ponta a ponta no backend novo, com testes de expiração, bloqueio e reuso de link.
- **Risco:** **alto**, é a porta de entrada. Pede revisão de segurança dedicada.

### 9. Arquivos privados

- **Entrega:** implementação definitiva da interface (disco ou S3, conforme D3), chave de assinatura persistida, URL de vida curta com verificação de permissão.
- **Pronto quando:** upload e download funcionam após reiniciar o servidor, e um usuário de outra organização não consegue baixar.
- **Risco:** médio-alto (documentos administrativos e clínicos).

### 10. Servidor de produção

- **Entrega:** escuta configurável atrás de proxy com TLS, logs, health check, backup e restauração, empacotamento, CI, ambiente de homologação e liberação das saídas externas (CNPJ, certidões, referências SUS, e-mail, IA). Uma instância, mantendo a fila.
- **Pronto quando:** homologação no ar a partir do repositório, uma restauração de backup foi testada e a matriz de paridade (`ETHRA_SELF_HOSTED_ROADMAP.md:47-71`) foi executada, com ou sem dados reais.
- **Risco:** médio.

### 11. Transações e concorrência

- **Entrega:** transação ou trava por comando, começando por financeiro, estoque, assinaturas e a cadeia de auditoria; só então remover a fila.
- **Pronto quando:** testes com pedidos paralelos não duplicam nem bifurcam nada.
- **Risco:** **alto.** Uma transação em volta do gateway inteiro pode desfazer registros que hoje sobrevivem a um erro; tratar caso a caso. Pode ficar depois do corte se a carga for pequena e a fila for mantida.

### 12. Exportação e reconciliação (só com dados reais)

- **Entrega:** exportador (na branch com o SDK) e importador (aqui) versionados para registros, usuários e arquivos, com contagem por entidade, checksum e conversão de `file_uri`. Segue os passos de `ETHRA_SELF_HOSTED_ROADMAP.md:116-125`. Nada de script improvisado com dado de paciente.
- **Pronto quando:** dois ensaios completos seguidos terminam com diferença zero.
- **Risco:** **alto:** perda de dado, exposição de dado pessoal, limites de exportação do Base44.
- **Andamento:** exportação, relatório, importação, reconciliação e ensaio prontos; procedimento e pendências em `docs/PLANO_MIGRACAO_DADOS.md`.

### 13. Homologação comparada e corte (só com dados reais)

- **Entrega:** usuários-chave repetem a matriz de paridade sobre os dados migrados; corte em janela com o Base44 congelado, sem escrita dupla; plano de volta.
- **Pronto quando:** aceite por área, reconciliação final zerada e volta ensaiada. O Base44 fica somente leitura por um prazo combinado, e a conta só é cancelada depois de um backup verificado.
- **Risco:** **alto.** Depois que houver escrita no ambiente novo, voltar custa caro.
- **Andamento:** roteiro de corte e plano de retorno em `docs/PLANO_MIGRACAO_DADOS.md`, seções 4 e 5.

### M1. Limpeza de enums

- **Entrega:** lista de valores duplicados e sem uso, aprovada por você, e migração de dados e código.
- **Pronto quando:** nenhum valor removido aparece em banco, schema ou código.
- **Risco:** médio-alto: gateways e telas comparam esses textos.

### C1. Atender clientes de outros municípios e estados

O cadastro da unidade já tem município (código IBGE, cujos dois primeiros dígitos indicam a UF), CNES e fuso (`base44/entities/Unit.jsonc`). Os caminhos abaixo são os de hoje; depois da etapa 4, os de `base44/` mudam.

| Ponto preso a um cliente                                                                                                | Onde                                                                                                                                                                                                                                   | O que fazer                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Certidões exigidas de fornecedor são fixas: Rio Verde, Goiás, federal e trabalhista, com emissor, site e consulta paga  | `supplierComplianceGateway/entry.ts:24,265-273,348-358,615-649`, `supplierComplianceService.js:7-17`, `SupplierComplianceCertificate.jsonc:20-21`, `Dashboard.jsx:136-137`, `Expirations.jsx:115-116`, `SupplierRegularity.jsx:73,246` | Tipos genéricos (municipal, estadual), definidos conforme D7. Emissor e consulta por município e UF; sem consulta configurada, registro manual. |
| Órgãos TCE-GO, SES-GO e SMS Rio Verde; esfera "Goiás" como padrão                                                       | `LegalComplianceRequirement.jsonc:12,28-30`, `Compliance.jsx:23-25,34,53,104`                                                                                                                                                          | Órgãos como cadastro por organização. A troca de `goias` por `state` já está na limpeza.                                                        |
| Campos que já vêm preenchidos ou com exemplo local                                                                      | `Clinical.jsx:92-93`, `Governance.jsx:44`, `ContractsRegistry.jsx:854`                                                                                                                                                                 | Preencher com o cadastro da unidade ou deixar vazio.                                                                                            |
| Regras e textos escolhidos pelo código da unidade (CEMAB, HMIAB): modelo financeiro, "Liquidado" ou "Pago", explicações | `contractConfig.js:37-38`, `ContractDetail.jsx:192,1173,1254`, `ContractsRegistry.jsx:204,428,498,809,999,1038,1109`, `ContractFinanceDashboard.jsx:413`                                                                               | Virar configuração da unidade ou do contrato.                                                                                                   |
| "CEMAB" nas telas de entrada                                                                                            | `Login.jsx:56`, `AuthLayout.jsx:49`                                                                                                                                                                                                    | Texto neutro ou nome definido na instalação.                                                                                                    |
| Protocolos de apresentação escondidos pelo número                                                                       | `processService.js:5-9`, `contractRegistryService.js:36`, `oversightService.js:10`                                                                                                                                                     | Remover: não há dado a preservar.                                                                                                               |
| Integrações e textos de Goiás (perfis FHIR da SES-GO, SGH, TCE/GO)                                                      | `fhirDocument.ts:6`, `clinicalGateway/entry.ts:696`, `IntegrationJob.jsonc:15,17`, `Integrations.jsx:11,13,70`, `Transparency.jsx:149`, `officialClinicalReadiness.js:7,72,102,206,223`                                                | Conforme D8: ativar pela UF da unidade; fora de Goiás, não aplicar o perfil nem mostrar o texto.                                                |
| Fuso de Brasília fixo no faturamento e no texto do documento clínico                                                    | `bpaExport.ts:27`, `billingGateway/modules/policy.ts:25`, `professionals.ts:22`, `fhirDocument.ts:73`                                                                                                                                  | Usar o fuso da unidade. O prazo da ANPD (`privacyGateway/incidentLifecycle.ts:7`) segue em Brasília.                                            |

- **Entrega:** os pontos da tabela, com o município da unidade exigido onde a regra depender dele. Resolver junto qual cadastro de certidão vale (`docs/LIMPEZA_MODELO.md`, item 6c).
- **Pronto quando:** uma unidade de outro estado, na demonstração, usa o sistema sem ver nem exigir nada de Goiás, Rio Verde, CEMAB ou HMIAB, e uma de Goiás continua funcionando.
- **Risco:** médio-alto: muda quais certidões são exigidas, o cálculo financeiro de contratos e a competência do faturamento. Toca schemas: commit de checkpoint antes.
- **Limite:** a lista veio de busca por esses nomes, pelas siglas dos órgãos e pelo fuso. Premissa local escrita de outro jeito pode ter ficado de fora; a etapa começa conferindo isso.

### M2. Enums como tabelas com chave estrangeira

- **Entrega:** tabelas de enum e FKs no lugar dos `CHECK`.
- **Pronto quando:** o banco recusa valor inexistente e a validação da aplicação usa a mesma fonte.
- **Risco:** médio.

### M3. Renome das tabelas por categoria

- **Entrega:** renome por migração, atualizando o mapa entidade → tabela. Depende de fechar as categorias.
- **Pronto quando:** suíte verde e nenhuma tela ou gateway precisou mudar.
- **Risco:** baixo, se o mapa da etapa 7 existir.

## 6. Limites deste levantamento

Vem de buscas e leitura parcial do código. São aproximadas as contagens de escritas diretas e de cobertura de testes. Nada do painel do Base44 foi consultado, e não li `.env`, `base44/.app.jsonc` nem os dados locais.
