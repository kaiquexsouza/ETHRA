# ETHRA independente — plano de aceite

**Objetivo do usuário:** rodar o ETHRA com as telas, funcionalidades e Cortex existentes
fora do Base44, primeiro no próprio computador e nos computadores dos desenvolvedores.
O servidor hospitalar será definido depois; a implantação terá internet controlada.

**Ponto de partida:** snapshot do código principal de 28/09/2026, com proveniência em
`ORIGIN-MANIFEST.json`. Não é exportação do banco institucional. Esta edição
permite demonstrações a empresas com dados fictícios no próprio código do produto.
Não importa cadastros de outra aplicação comercial de demonstração.

**Revisão atual:** consulte `REVIEW_2026-09-28.md` e `MODULAR_DEVELOPMENT.md`.

As evidências técnicas obtidas com o runtime local estão em `LOCAL_VALIDATION.md`.
Há testes de HTTP, SQLite, sessão, arquivos privados e consulta auditada do Cortex;
os cenários completos de todos os domínios abaixo ainda exigem aceite próprio.

## Definição de 100% funcional

“100%” significa paridade dos fluxos explicitamente aceitos contra a versão de origem,
incluindo regras, permissões, auditoria, documentos e integrações contratadas. Não se
deduz paridade da quantidade de telas ou de testes unitários. Funcionalidades que já
estavam em homologação na origem mantêm essa condição até aceite próprio.

Cada evidência de aceite deve conter: versão/fingerprint do código, sistema operacional,
versão do Node, configuração sem segredos, cenário e perfis usados, resultado esperado,
resultado observado e responsável pela revisão. Incidentes e divergências permanecem
abertos até correção e repetição do cenário.

| Marco                         | Entrega                                                                          | Condição para encerrar                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Fonte preservada           | Código, schemas, regras, Cortex, testes e manifesto versionado                   | Origem conferida, sem segredos nem dados institucionais.                                                         |
| 2. Revisão local independente | Interface, API local, banco persistente, arquivos privados e gateways existentes | Instalação repetida em duas máquinas; login, persistência, isolamento e ausência de chamadas Base44 comprovados. |
| 3. Paridade funcional         | Cenários de ponta a ponta por domínio                                            | Matriz abaixo executada, divergências corrigidas, negativas de acesso testadas.                                  |
| 4. Infraestrutura hospitalar  | Banco/arquivos/auth próprios, operação e monitoramento                           | Concorrência, carga, recuperação, segurança e homologações aprovadas.                                            |
| 5. Migração institucional     | Dados e documentos reconciliados, implantação e retorno definidos                | Contagens/checksums/relações aprovados; ensaio de restauração e de cutover concluído.                            |

O runtime local é uma implementação para o marco 2. Não representa, sozinho, o
encerramento dos marcos 3 a 5. O relatório `npm run local:inventory` mantém os aceites
em `not_verified` para evitar aprovações inferidas de presença de código.

Os gateways TypeScript são carregados pelas APIs nativas do Node 24, com substituição
do SDK na fronteira do runtime e preservação do wrapper de sessão. O carregamento
dos 27 entrypoints não executa, por si só, todas as ações de cada gateway. Em particular,
reutilizar as regras de Financeiro, Clinical e Faturamento não prova equivalência
de transações, concorrência ou autorização em todos os cenários do banco local.

## Matriz mínima de paridade

| Domínio               | Fluxo a comprovar                                            | Evidência obrigatória                                                                               |
| --------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Administração         | Login, sessão única, perfil, unidade, convite e recuperação  | Sessão encerrada após troca; acessos negados fora do perfil/unidade; mecanismo de recuperação real. |
| Protocolos            | Abertura, encaminhamento, devolução, correção e encerramento | Histórico e assinatura mantidos; caixa do setor correta; documento privado.                         |
| Compras               | Itens, cotações, vencedor, pedido, recebimento parcial e NF  | Vínculos preservados; divergência bloqueia liberação indevida; retry sem duplicar.                  |
| Fornecedores          | Cadastro, documentos e consulta cadastral/fiscal             | Fonte e data registradas; falha externa explícita; credenciais fora do frontend.                    |
| Contratos             | Formalização por processo, aditivo, vencimento e competência | Origem preservada; cálculo financeiro igual ao de referência; documentos privados.                  |
| Estoque               | Entrada, lote, requisição, transferência e inventário        | Saldo e livro conciliados; concorrência e idempotência testadas.                                    |
| Financeiro            | Títulos, conciliação, baixas e fontes de recurso             | Pagamentos preservados; unidade/fonte/conta respeitadas; duplo envio sem dupla baixa.               |
| Governança            | Parceria, plano, metas, prestação de contas e vencimentos    | Soma e evidência por competência iguais à origem; acesso e publicação explícitos.                   |
| Patrimônio/manutenção | Cadastro, localização, OS e plano                            | Histórico, responsável e disponibilidade consistentes.                                              |
| Privacidade           | Casos, incidentes, retenção e auditoria                      | Controle no servidor; minimização e acesso documentados.                                            |
| Clinical              | Fila, paciente, episódio, registro assinado e adendo         | Autorização, purpose-of-use e log de leitura; break-glass explícito; negativa por unidade.          |
| Regulação/operação    | Agenda, recepção, senhas, guias, leitos e cirurgia           | Transições e vínculos ao episódio preservados; concorrência em recursos revisada.                   |
| Faturamento           | Produção, profissional/PJ/contrato, competência e remessa    | Referências versionadas; críticas reproduzidas; nenhuma transmissão oficial presumida.              |
| Cortex                | Pergunta → ferramenta autorizada → evidência → resposta      | Isolamento de unidade/persona, readonly, datas/filtros corretos, links, fallback sem invenção.      |

Reexecutar os exemplos de Cortex acordados: atenção agora; contratos nos próximos
60 dias e em ano explícito; risco de ruptura com compras abertas; compras aguardando
recebimento/impacto financeiro; obrigações da semana; processos parados/setor;
execução de parceria; fila clínica própria; produção pendente de faturamento.
Testar também perguntas conversacionais, resultados vazios, dados insuficientes,
indisponibilidade do provider e troca de escopo durante uma consulta.

## Pendências técnicas por fronteira

### Runtime, identidade e dados

Preservar UI → service/domínio → Runtime/Data Port → adapter. A cópia local reutiliza
os gateways existentes; o adapter não pode conceder `asServiceRole` a chamadas diretas
do navegador. Comparar as políticas dos schemas, os filtros de gateway e os perfis
efetivos, especialmente onde a RLS original é ampla. Esconder menu não é autorização.

O SQLite local atende desenvolvimento individual. Antes da operação hospitalar,
implementar e testar o adapter de banco escolhido, transações, constraints, índices,
concorrência, idempotência e políticas de acesso. O DDL PostgreSQL gerado é baseline:
não traduz sozinho RLS, foreign keys, usuários, arquivos nem dados reais.

### Documentos e serviços externos

Validar upload, limites, acesso privado, expiração de URLs, autorização de leitura,
isolamento e cópia/restauração dos arquivos. URLs privadas existentes não substituem
a migração dos bytes dos documentos. Mapear convites, recuperação de senha e email
para serviços próprios; qualquer caminho não implementado deve retornar erro claro.

Inventariar e autorizar saída para CNPJ, certidões, referências SUS e IA. O importador
SIGTAP contém referência a mirror externo, que exige análise de origem e integridade;
um download bem-sucedido não é homologação da referência. Documentar timeout, quota,
retry e comportamento indisponível. Substituir assets visuais remotos quando necessário.

### Cortex

Preservar registry de ferramentas, schema de argumentos, contexto, autorização,
auditoria mínima e separação de fato/inferência/indisponibilidade. O provider
determinístico é útil para testes e consulta coberta; não prova qualidade semântica
equivalente à de um modelo. O adapter LLM configurado deve ser validado com perguntas
representativas, falhas de rede e tentativas de romper escopo. Chaves permanecem no
backend, e ações mutáveis continuam desligadas.

### Segurança e operação

Antes de publicar na rede: autenticação e recuperação revisadas, senha/segredos
rotacionados, TLS, origem/CSRF, limites de requisição/upload, gestão de usuários,
logs sem dados sensíveis desnecessários e monitoramento. Testar cargas concorrentes,
falha de processo/disco/rede, recuperação e consistência depois de interrupção.
Registrar avaliação independente dos riscos assistenciais e financeiros.

## Migração dos dados institucionais

1. Planejar exportação autenticada por entidade, paginada, com corte temporal e IDs preservados.
2. Gerar manifesto de contagens, hashes, relacionamentos e documentos; manter export privado.
3. Preparar mapeamento explícito de usuários, organização, unidades, perfis e referências.
4. Importar em homologação, reconciliar valores financeiros, saldos, vínculos e histórico.
5. Reconciliar os bytes e permissões dos documentos; listar arquivos ausentes e duplicados.
6. Executar os fluxos da matriz sobre cópia controlada e validar com responsáveis dos domínios.
7. Ensaiar backup/restauração, indisponibilidade planejada e retorno à origem sem dupla escrita.
8. Autorizar o corte somente após aceite registrado; manter a origem preservada pelo prazo definido.

Essa etapa não está incluída na preparação dos PCs. Dados de pacientes, PDFs reais e
segredos não entram no pacote dos desenvolvedores por consequência da exportação do código.

## Backup, restauração e distribuição

Na revisão local, parar o servidor antes de uma cópia manual consistente de
`.ethra-local`; guardar a cópia em local privado, fora do pacote de fontes. Antes de
qualquer alteração destrutiva, preservar o banco e os arquivos. Validar uma restauração
em pasta separada antes de substituir a base em uso.

Para o hospital, definir objetivos de recuperação e perda de dados com a equipe,
automatizar backup de banco e arquivos com controle de acesso, testar restauração
regularmente e documentar responsáveis. Uma cópia de código não é backup operacional.

O aceite final requer evidência de instalação por outro desenvolvedor a partir apenas
do pacote, instruções e dependências declaradas. Manter um relatório versionado de
pendências e uma lista explícita de funcionalidades não homologadas até a aprovação.
