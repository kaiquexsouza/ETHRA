# ETHRA — Política de sessão única por usuário

**Data:** 24/09/2026  
**Aplicação:** ETHRA Governança  
**Escopo:** autenticação e autorização de sessão concorrente  
**Estado:** ativo por padrão

## Objetivo

O ETHRA permite somente uma credencial de login ativa por usuário.

Se a mesma conta for autenticada novamente em outro navegador, computador ou dispositivo, o novo login passa a ser a sessão ativa e a anterior perde imediatamente autorização nos limites do ETHRA. O navegador antigo é encerrado assim que detectar a substituição.

A política se aplica também a administradores. Cargo, persona simulada ou unidade selecionada não concedem bypass.

## Comportamento esperado

### Novo login em outro computador

1. O usuário está autenticado no dispositivo X.
2. O mesmo usuário conclui um novo login no dispositivo Y.
3. O login Y registra uma nova sessão ativa.
4. A sessão X é marcada como `replaced`.
5. Qualquer nova chamada de gateway feita por X é recusada antes da lógica de negócio.
6. Qualquer escrita via ETHRA Data Port em X também revalida a sessão antes de executar.
7. O frontend de X detecta a substituição por atividade, foco/visibilidade ou heartbeat e executa logout local.
8. O usuário vê:

> Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.

O dispositivo Y permanece autenticado.

### Múltiplas abas no mesmo navegador

Abas que compartilham a mesma credencial Base44 representam a mesma sessão ETHRA. Abrir duas abas no mesmo navegador não cria duas sessões concorrentes nem expulsa uma delas.

### Logout normal

O logout marca a sessão ETHRA corrente como `logged_out`, limpa cache/contexto local e depois executa o logout do provider.

Uma credencial antiga que já possui histórico encerrado não pode usar refresh para se registrar novamente por `bootstrap`.

## Modelo de dados

A fonte de estado da política é `UserSession`.

Campos principais:

- `user_id`: usuário autenticado;
- `organization_id`: organização de referência;
- `session_hash`: SHA-256 da credencial recebida pelo backend;
- `session_ref`: referência curta para auditoria, sem armazenar o token;
- `status`: active, replaced, logged_out, revoked ou superseded;
- `claim_source`: login ou bootstrap;
- `claimed_at`, `last_seen_at`, `ended_at`;
- `replaced_by_ref`;
- `reason`;
- `device_summary`: descrição genérica de SO/navegador;
- `ip_hash`: hash reduzido do IP quando disponível;
- `credential_issued_at`;
- `fresh_login_verified`.

O token bruto nunca é persistido em `UserSession`.

## Registro de uma sessão

### claim

`claim` só é chamado imediatamente após `loginViaEmailPassword`.

O backend exige que a credencial seja um JWT com `iat` recente. Uma credencial antiga, ou uma credencial cuja emissão recente não possa ser comprovada, não pode usar `claim` para substituir a sessão atual.

A janela atual é de 180 segundos, com tolerância de relógio de 60 segundos para o futuro.

O objetivo desta regra é impedir que uma credencial antiga ainda tecnicamente aceita pelo provider seja reutilizada para "roubar" a posição de sessão ativa.

### bootstrap

`bootstrap` existe para duas situações:

- carregamento normal de uma sessão que já é a sessão ativa;
- migração inicial desta política.

Na migração, uma sessão existente pode ser registrada automaticamente apenas quando o usuário nunca teve qualquer `UserSession` anterior. Depois que há histórico, uma sessão sem registro ativo precisa de novo login.

## Validação no backend

Todos os adapters server-side `base44/functions/<gateway>/runtime.ts` usam a mesma política.

Por padrão, `auth.me()`:

1. autentica a requisição no provider;
2. deriva o fingerprint SHA-256 da credencial recebida;
3. consulta a sessão ativa do usuário;
4. compara a credencial atual à sessão ativa;
5. rejeita a requisição antes da lógica do gateway quando houver divergência.

Códigos de falha:

- `ETHRA_SESSION_REQUIRED`;
- `ETHRA_SESSION_INACTIVE`;
- `ETHRA_SESSION_REPLACED`.

Somente `sessionGateway` utiliza `skipSingleSessionGuard`, porque é o componente responsável por criar, validar e encerrar o próprio estado de sessão.

Não existe bypass para administrador.

## Validação no frontend

### Chamadas de gateway

O adapter frontend observa respostas de `functions.invoke`. Se um gateway sinalizar sessão substituída/inativa, o app dispara `ethra:session-invalidated` e encerra a sessão local.

### ETHRA Data Port

Leituras usam uma validação de sessão com cache curto de 5 segundos para evitar tráfego excessivo.

Escritas — create, update, bulkCreate e delete — revalidam a sessão com `maxAgeMs: 0` antes de executar.

O caminho administrativo legado de exclusão de processo também faz revalidação imediata antes da exclusão.

### Monitoramento proativo

Enquanto a sessão está ativa, o `AuthContext` executa validação:

- a cada 20 segundos;
- quando a janela volta a receber foco;
- quando a aba volta ao estado visível;
- quando há mudança observável nas chaves locais de autenticação.

Assim, um navegador antigo sem qualquer atividade é encerrado automaticamente no próximo heartbeat. Se tentar executar uma ação antes disso, o backend já o bloqueia imediatamente.

## Limite do provider

A Base44 fornece a autenticação primária e o token de acesso, mas a API disponível ao ETHRA não expõe uma operação documentada para revogar remotamente, no provider, um JWT emitido para outro navegador.

Por isso, a garantia implementada é:

- a credencial antiga deixa de ser autorizada em todos os gateways ETHRA;
- escritas pelo ETHRA Data Port são bloqueadas;
- o navegador antigo recebe logout do provider quando detecta a substituição.

Não se deve descrever essa implementação como "revogação criptográfica remota do JWT Base44". A política de exclusividade é aplicada nas fronteiras de autorização do ETHRA.

## Privacidade e minimização

A sessão persiste apenas metadados necessários à proteção de acesso.

- token bruto: não armazenado;
- IP: quando disponível, apenas hash reduzido;
- user-agent: convertido em descrição genérica de sistema/navegador;
- fingerprint invasivo de hardware: não utilizado;
- geolocalização: não coletada para esta finalidade.

## Corridas de login

Dois logins quase simultâneos passam por reconciliação após a criação. O estado final é limitado a uma sessão ativa; sessões concorrentes perdedoras ficam como `superseded`.

Essa proteção reduz condições de corrida no nível de aplicação. Ela não é apresentada como transação serializável do banco do provider.

## Compatibilidade de testes

Os gateways são testados isoladamente em Node com SDK substituído e sem uma credencial HTTP real. O runtime contém um bypass estritamente limitado a esse ambiente de teste Node quando não há fingerprint.

Produção Base44 executa no runtime Deno e continua fail-closed quando a credencial não pode ser identificada.

## Evidência automatizada

`tests/single-session.test.mjs` cobre:

- bootstrap inicial;
- segundo login substituindo o primeiro;
- múltiplas abas com a mesma credencial;
- refresh sem ressuscitar sessão revogada;
- novo login após logout;
- rejeição de credencial sem emissão recente comprovável;
- rejeição de JWT antigo;
- corrida de dois logins;
- bloqueio server-side antes da lógica de negócio;
- ausência de bypass administrativo;
- claim antes da navegação pós-login;
- heartbeat/foco/visibilidade;
- revalidação de escrita no Data Port;
- sincronização do guard em todos os runtimes;
- bypass exclusivo do `sessionGateway`.

## Critério operacional

A política é considerada corretamente instalada quando:

- existe no máximo uma `UserSession` com status `active` por usuário;
- login novo invalida a sessão anterior;
- gateway chamado pela sessão antiga rejeita antes da regra de negócio;
- sessão antiga é redirecionada ao login automaticamente;
- refresh da credencial antiga não recupera autorização;
- logout encerra o registro ativo;
- todos os runtimes server-side possuem o mesmo guard;
- testes, arquitetura, portabilidade, modelo PostgreSQL, typecheck, lint, bundles e build permanecem aprovados.
