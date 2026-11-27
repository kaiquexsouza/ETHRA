# Validação da execução local do ETHRA

> Registro histórico da preparação anterior. A revisão mais recente, com correções
> e a suíte canônica completa, está em [REVIEW_2026-09-28.md](REVIEW_2026-09-28.md).

**Rodada:** 28/09/2026. **Ambiente:** Windows, Node.js 24.19.0, SQLite integrado ao Node,
runtime frontend `local` e Cortex determinístico. Dados dos testes são sintéticos;
nenhum banco institucional ou PDF real foi importado.

O trabalho foi realizado na cópia local do snapshot. O app principal hospedado no
Base44 e o ETHRA DEMO comercial não foram modificados nesta preparação.

Este registro distingue código presente, testes executados e aceite funcional.
O objetivo imediato é a revisão do ETHRA nos computadores dos desenvolvedores.
Esta rodada não certifica produção, uso assistencial, todas as telas ou todas as
integrações externas.

## Evidências observadas

| Verificação                | Resultado desta rodada                                                                                                   | Alcance da evidência                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Inventário das fontes      | 49 telas, 27 gateways, 131 schemas ativos                                                                                | Presença de código; não é aprovação de funcionalidade.                                              |
| Suíte local                | 38 testes passaram, incluindo subtestes HTTP                                                                             | Abrange adapter frontend, build isolado, persistência/políticas, servidor e inventário.             |
| Build da interface local   | Concluído; 2.329 módulos transformados                                                                                   | Build `dist-local`; não comprova todos os fluxos de negócio.                                        |
| Navegador                  | Login e dashboard abertos na instalação local                                                                            | Verificação visual da instalação usada nesta rodada.                                                |
| Cortex no navegador        | Consulta autorizada de quantidade de contratos respondeu zero na base inicial                                            | Resultado coerente com a ausência de contratos nessa base; não dado do hospital.                    |
| Cortex pelo HTTP real      | Consulta retornou um contrato persistido da unidade selecionada, excluiu contrato de outra unidade e registrou auditoria | Cenário automatizado com fixtures `[DEMO]`, evidência e referência à tela.                          |
| Reinício do servidor       | Registro e URI de arquivo continuaram disponíveis                                                                        | Persistência testada em diretório temporário; não teste de desastre/backup.                         |
| Gates estáticos            | Passaram: formatação, arquitetura e sincronizações, portabilidade, modelo PostgreSQL, typecheck e lint de `src`          | Verificações executadas; não equivalem ao aceite funcional por domínio.                             |
| Build padrão de referência | Concluído; 2.469 módulos, com carregador nativo de configuração                                                          | Compilação do runtime Base44 sem appId; não teste operacional conectado ao Base44.                  |
| Bundles complementares     | 27/27 gateways compilados em processo com Rolldown, mantendo os limites de imports                                       | O comando original com esbuild ficou bloqueado por `spawn EPERM`; compilador complementar distinto. |
| Suíte ampla complementar   | 1.505 testes observados passando; um teste de subprocesso bloqueado                                                      | Resultado combinado de execuções descritas abaixo; não aprovação da execução canônica completa.     |
| Ensaio do pacote           | Extração em pasta separada, instalação de dependências, preparação/build local e 38/38 testes locais concluídos          | Mesmo computador; não substitui instalação no PC de outro desenvolvedor.                            |

O build selecionado para `local` carrega o adapter local. O teste específico de build
verifica que o bundle do Runtime ETHRA não contém o SDK Base44 nem seus parâmetros de
autenticação. Isso não equivale a uma captura completa de rede de todos os fluxos:
CNPJ, certidões, referências SUS, Google Fonts e o provider de IA configurado ainda
podem depender de serviços externos.

## Cobertura automatizada local

| Arquivo de testes                    | O que foi exercitado                                                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/local-runtime.test.mjs`       | Cookie na mesma origem, tratamento de erros, contrato de queries/gateways, nomes de recursos, arquivos multipart e destinos de logout. Usa transportes controlados para testar o adapter.                              |
| `tests/local-runtime-build.test.mjs` | Seleção do provider local no build e falha explícita para runtime desconhecido.                                                                                                                                        |
| `tests/local-data.test.mjs`          | Leitura dos schemas, persistência SQLite, RLS, organização/unidade antes de paginação, revogação de vínculo, proteções clínicas/financeiras, metadados, filtros, injeção, validação e atomicidade do bulk.             |
| `tests/local-server.test.mjs`        | Servidor HTTP real, credenciais e claim de sessão, seleção de unidade, upload/consulta/download privado, `secureAudit`, Cortex auditado sobre SQLite, rejeições de acesso, reinício e revogação de ticket após logout. |
| `tests/local-readiness.test.mjs`     | Inventário determinístico, proveniência, alteração de fingerprint e ausência de conteúdo/valores de segredos no relatório.                                                                                             |

O teste integrado carrega os 27 gateways e exercita diretamente `sessionGateway`,
`processInboxGateway`, `secureAudit` e `cortexGateway`, além dos acessos locais de
dados/arquivos. Esse teste não percorre cada ação dos demais gateways. A proteção
de acesso direto a `Patient` é testada; atendimento clínico completo, concessões,
adendos e break-glass ainda precisam de execução funcional específica.

As fontes dos gateways permanecem reutilizadas: um bridge substitui o SDK Base44
somente na fronteira de infraestrutura. O carregador usa `registerHooks` e
`stripTypeScriptTypes` do Node 24, preservando a verificação de sessão existente.
O servidor local não depende de subprocesso esbuild para executar esses entrypoints.
Os verificadores gerais de bundles continuam sendo uma verificação separada.

## Verificações gerais e bloqueio do ambiente

Passaram os gates de formatação, arquitetura, portabilidade, drift do modelo PostgreSQL,
typecheck e lint. A arquitetura incluiu as sincronizações de unidade, acesso clínico,
roteamento, conhecimento do Cortex e presença assistencial. Os 38 testes locais
passaram após a correção de logout idempotente.

A tentativa da suíte original, ainda usando esbuild, registrou 174 testes aprovados
e 44 falhas de carregamento de arquivos por `spawn EPERM`. O verificador original
das functions também teve as 27 compilações bloqueadas ao iniciar o subprocesso.
**A execução canônica de `npm run check` não está registrada como aprovada.**

Para ampliar a evidência neste ambiente, uma verificação temporária redirecionou
somente o compilador usado pelos testes para Rolldown em processo, preservando as
afirmações e os stubs dos testes existentes. Foram executadas 1.506 entradas:

- 1.487 passaram na execução conjunta.
- 18 testes de interface foram afetados por um `window` global parcial deixado por
  outros arquivos sem isolamento. Executados separadamente, os mesmos 18 passaram.
- Um teste permaneceu bloqueado ao chamar `execFileSync` para o verificador de
  conhecimento do Cortex. O comando subjacente, executado diretamente, passou com
  56 rotas e 12 fontes com hash; o teste bloqueado não foi contado como aprovado.

Assim, **1.505 testes foram observados passando entre as execuções complementares**.
Esse número inclui os 38 locais, não deve ser somado novamente a eles e não representa
uma única execução canônica sem falhas. Os 27 bundles complementares também passaram,
preservando a verificação de imports locais limitados à pasta de cada gateway.
Não foi homologada execução Deno ou integração externa por consequência desse resultado.

Os auxiliares e logs temporários ficaram em `.review/`, fora do pacote distribuído.
Não houve alteração de código de negócio, permissões ou afirmações dos testes para
obter esses resultados. A execução original completa deve ser repetida na máquina
de desenvolvimento em que o bloqueio de subprocessos não ocorra.

O pacote foi extraído em `work/local-package-review/ETHRA`, em pasta separada no mesmo
Windows. A instalação de 652 dependências foi realizada com `--ignore-scripts` devido
ao ambiente restrito; a preparação, o build local e os 38 testes locais passaram. Esse ensaio comprova
uma instalação separada nesta máquina, não portabilidade já validada em outro PC,
Linux ou macOS.

## Pendências de paridade e operação

Continuam **não verificados de ponta a ponta**, nesta rodada: Compra → recebimento/NF
→ estoque → financeiro; Processo → contrato → competência → prestação de contas;
fluxos completos assistenciais e de faturamento; manutenção/patrimônio; todos os
perfis e combinações de unidade; cargas concorrentes e instalação por outro
desenvolvedor em outra máquina. A matriz de aceite está em
`ETHRA_SELF_HOSTED_ROADMAP.md`; seus status `not_verified` não são substituídos pela
contagem de testes deste relatório.

Limitações explícitas da implementação local:

- Convites por email e recuperação pela interface retornam `501`; `local:user`
  provisiona contas ou troca senhas de desenvolvimento com revogação das sessões.
- Cortex usa interpretação determinística por padrão. Provider LLM configurado,
  qualidade semântica ampla, falhas/quota e saída controlada exigem validação própria.
- Google Fonts permanece externo, com fallback. O favicon ETHRA é servido localmente.
- Arquivos usam URI local, autorização e ticket temporário. O ticket é um acesso
  temporário transferível enquanto válido e ligado a uma sessão ainda ativa; não
  exige o cookie do mesmo navegador para download. Escopo e regras de acesso a
  documentos clínicos exigem homologação específica antes de uso real.
- SQLite e a serialização das requisições de domínio atendem revisão individual;
  não são comprovação de transações/concorrência para operação hospitalar.
- Importação institucional, migração de documentos, backup/restauração operacional,
  transmissão oficial e certificações permanecem etapas separadas.

## Reproduzir e completar o aceite

Na cópia privada, use `npm run local:check`, `npm run local:build` e
`npm run local:inventory`; o fluxo de instalação está em `LOCAL_DEVELOPMENT.md`.
Para o conjunto geral, execute `npm run check`. Preserve o relatório de cada rodada
com o fingerprint das fontes, ambiente e resultados reais, incluindo falhas.

No ambiente restrito desta revisão, o runner padrão de testes encontrou `spawn EPERM`.
O runner do Node com `--test-isolation=none` permite verificar os testes no mesmo
processo sem enfraquecer as regras do produto. Isso é uma alternativa de execução
de testes; não justifica ignorar um teste falho. Os verificadores que dependem de
subprocessos precisam de resultado separado no ambiente em que forem executados.

A aprovação de paridade exige um segundo desenvolvedor instalar a partir do pacote,
executar os cenários com os perfis previstos e registrar os resultados. A aprovação
para o servidor do hospital exige ainda os marcos operacionais e de migração do plano.
