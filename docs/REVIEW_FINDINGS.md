# Achados para revisão humana

Esta é uma entrega de organização e revisão de código, não uma declaração de ausência
de bugs. A lista abaixo separa correções realizadas de riscos que continuam exigindo
validação. Não foram executados testes com pacientes nem mutações do banco nesta rodada.

## Correções incluídas na finalização

| Item                         | Evidência e alteração                                                                                                                                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cobertura dos verificadores  | ESLint passou a incluir módulos, configuração, hooks e `App.jsx`; o typecheck inclui fontes frontend e usa `noEmit`.                                                                                                    |
| Contratos de props           | Corrigidos tipos dos wrappers Radix de toast e a prop de mensagem em `ProtectedRoute`/`AccessSetupRequired`, sem mudar decisões de autorização.                                                                         |
| Número em formato brasileiro | A avaliação isolada de `numberValue('1.234,56')` retornava `0`. A normalização passou a retornar `1234.56`, mantendo compatibilidade com decimais simples. Incluídos 14 testes unitários de utilitários sem banco/rede. |
| Formulário de Regulação      | A página enviava nomes `snake_case` a um service que recebia `camelCase`. Agora o mapeamento de tipo, procedimento, resumo e destino é explícito. O fluxo completo pela tela ainda requer teste autenticado.            |
| Resíduos                     | Runtime do LAB ausente; schemas antigos rematerializados ficam identificados e fora do pacote. Veja `RETIRED_ARTIFACTS.md`.                                                                                             |
| Leitura e manutenção         | Fontes próprias formatadas; configuração reproduzível e scripts de validação adicionados.                                                                                                                               |

## Pendências prioritárias — não certificadas por build/lint

### P1 — Portabilidade ainda depende de dados, auth e storage do provider

A Portabilidade 1.0 removeu o SDK Base44 do código de negócio e a Portabilidade 2.0 retirou o acesso direto a `runtime.entities` dos módulos por meio do Data Port. Ainda permanecem provider-specific os schemas/RLS de origem, autenticação/sessão, storage privado, execução hospedada das functions e o fluxo OAuthConsent. O baseline PostgreSQL gerado não traduz automaticamente RLS, foreign keys nem dados institucionais.

O pacote portátil contém código, schemas, testes e documentação, **não os dados institucionais**. Antes de qualquer cutover é necessário implementar runtime substituto, migração versionada, reconciliação de dados, auth/storage e homologação dual-run.

### P1 — Regulação: integração externa e homologação operacional

O `regulationGateway` passou a validar usuário ativo, organização, unidade, vigência da concessão, transições permitidas e contexto do paciente/solicitação. Testes isolados cobrem grant cross-tenant, tentativa de pular estados e bloqueio de marcação manual de transmissão externa.

Isso reduz o risco identificado anteriormente, mas não constitui teste multiusuário no runtime hospedado nem integração municipal/RNDS. MIRA/RIRA continuam preparação interna; comparecimento → ClinicalVisit e retorno oficial precisam de fluxo institucional e conector homologado antes de produção.

### P1 — Legado sem origem processual continua exigindo saneamento documental

A base histórica possui contratos importados anteriores ao modelo Protocol-first. Eles foram marcados como `legacy` e não receberam processos fictícios. Um fornecedor legado (PRUMO SST) permanece sem vínculo real demonstrável na base atual e deve ser reconciliado apenas quando houver documento/processo/contrato que sustente a relação. A UI sinaliza essa exceção.

### P1 — Formalização contratual e funding temporal ainda não são transação distribuída

`contractFormalizationGateway` e a alteração temporal de fonte usam `CommandExecution`, idempotência sequencial, assinaturas e ledger. Ainda assim, Supplier/Contract/documentos/movimento e alocações financeiras são escritas múltiplas na plataforma; não há prova de atomicidade distribuída sob concorrência real. Exigir teste de duas chamadas simultâneas no runtime hospedado antes de tratar exclusividade como garantia forte.

A formalização profissional suporta documentos por `HealthProfessional`, mas o protocolo ainda não possui um roster multi-profissional explícito por proposta. Os vínculos dos profissionais ao contrato continuam sendo administrados em `ProfessionalEngagement`.

### P1 — Concorrência, idempotência e operações parciais

`src/modules/processes/services/processService.js` calcula sequência a partir de
registros existentes; duas criações simultâneas podem disputar o mesmo número.
A criação de processo, itens e auditoria ocorre em etapas. Services de fornecedores,
contratos e recebimentos também precisam de revisão de repetição e falha parcial.

O recebimento de Compras passou a usar command IDs determinísticos por item, retomada de linhas já concluídas e testes de idempotência financeira/fiscal. Isso reduz duplicidade em retry, mas não equivale a uma transação distribuída entre todos os registros do fluxo. A criação de processos, itens, fornecedores e outras rotinas multietapas ainda precisa de testes de concorrência e falha parcial em runtime real.

### P1 — Regras financeiras e importações SUS

O normalizador de números mantém retorno zero para valores inválidos por compatibilidade.
Validadores de negócio precisam distinguir valor inválido/ausente de zero legítimo.
O `numberValue` corrigido não substitui validação de valores, quantidades e competências.

Revisar `base44/functions/susBillingGateway/modules/handlers/imports.ts`: paginação, limite
por lote, repetição de linhas, reprocessamento de rejeições, consistência de contadores,
retorno financeiro e comportamento quando uma escrita falha após outra ter ocorrido.

### P1 — Referências e homologação externa

`references.ts` utiliza um espelho técnico no caminho de sincronização SIGTAP. Confirmar
proveniência e integridade do pacote com a fonte oficial antes de produção. A referência
CNES institucional não constitui, por si só, validação completa de serviços, profissionais
e habilitações. `synced` é estado interno de carga e não deve ser apresentado como uma
homologação institucional completa ou confirmação de integração externa.

Conferir estado de remessas, comprovação de transmissão/retorno e gates antes de permitir
que ações manuais representem eventos externos oficialmente confirmados.

### P1 — Auditoria, acesso e exclusão

Revisar `src/lib/AuthContext.jsx`, `processDeletion.js`, `signedActions.js`, os gateways
`secureAudit`/`secureProcessAction` e as regras RLS. O service frontend organiza o código,
mas não impede um cliente de tentar chamadas diretas. Validar conta/perfil inativo,
revogação de concessões, vigência das permissões e retenção da auditoria.

### P1 — Clinical e Supply Intelligence ainda dependem de homologação operacional

O Patient 360, o vínculo Clinical → Billing e a fila de candidatas possuem testes isolados de autorização, longitudinalidade, vínculo profissional, minimização de dados, idempotência e tabela contratual. Isso não substitui teste assistencial com profissionais, validação jurídica/CFM/SBIS, teste de carga, contingência, RNDS, CPOE ou circuito fechado de medicação. O Clinical permanece em homologação controlada.

Supply Intelligence utiliza até 5.000 movimentos por recálculo e regras explicáveis de consumo/ABC/XYZ. A ausência de vínculo estruturado produto ↔ item contratual impede recomendação automática de cobertura por contrato. Antes de uso para planejamento crítico, validar parâmetros de mínimo/máximo, qualidade dos movimentos, volumes reais, lead time e política institucional.

### P2 — Cobertura de testes, paginação e operação

A suíte atual possui 271 testes isolados, incluindo Protocol-first, formalização contratual, funding temporal, documentos profissionais, Almoxarifado, Faturamento, Financeiro, recebimento fiscal, Clinical, Regulação, tema, Supply Intelligence, Data Port, alvo PostgreSQL, Runtime ETHRA e kernel ERP/HIS. Ainda faltam suíte integrada/end-to-end, testes multiusuário, concorrência distribuída, carga e validação operacional no runtime Deno hospedado. Não há estimativa de cobertura percentual.

Consultas com `.list()`/`.filter()` e limites fixos precisam ser avaliadas com volume
realista. `inventoryQueryService`, `procedureCatalogService` e carregamentos de
Dashboard/relatórios são pontos iniciais para essa revisão. Confirmar a competência
financeira dos indicadores e os efeitos da troca de unidade na tela.

## Critério de aceite desta entrega

A organização pode ser enviada para revisão quando formatação, imports/camadas,
rotas/permissões, typecheck, lint, bundles, os testes unitários delimitados e build
passarem. Isso não encerra as pendências acima nem autoriza uso clínico oficial.

## Incremento SIA/SIH — 15/09/2026

O núcleo `billingGateway` recebeu verificação de unidade, perfil, início/fim de concessões e listas permitidas de correção; 37 testes isolados foram adicionados, totalizando 70 na suíte. As pendências dos outros gateways, especialmente Regulação/importações técnicas, continuam abertas. A montagem suporta retomada de falha parcial e repetição sequencial, mas não constitui transação distribuída ou prova de concorrência. A restrição hospedada de imports por pasta de função foi identificada e incorporada ao verificador. Consulte `BILLING_SIA_SIH_PILOT.md`.

## Incremento de profissionais/PJs e referências

O cadastro e resolução do executante agora passam pelo `billingGateway` com escopo por unidade, PJ/contrato, papéis e vigência. Testes específicos cobrem negação por escopo, repetição cadastral e sobreposição temporal. Persistem os riscos de concorrência distribuída e falha entre persistência e auditoria; não há garantia de exclusividade atômica dos registros. O catálogo utiliza parser orientado pelo leiaute de cada pacote e passa a preservar relações CBO, componentes e origem. Isso não autentica o espelho técnico nem homologa as regras completas. Leituras repetidas durante a sessão mostraram atualização externa do cadastro: não atribuir essa atualização à alteração do código. Consulte `BILLING_PROFESSIONALS_CATALOG.md`.

## P1 — Jornadas hospitalares integradas, ainda em homologação (22/09/2026)

Agenda/recepção, guias, leitos/cirurgia e ativos/manutenção passaram a ter rotas e comandos efetivos. Os testes agora incluem 70 novos cenários com gateways reais e banco em memória, além de prévia funcional isolada. Isso não comprova sessão real no Deno hospedado, permissões reais de cada funcionário, transação distribuída ou concorrência entre computadores.

Antes do uso institucional, conferir: cadastro mestre por unidade (sem fusão automática MPI), concessões ClinicalAccessGrant adequadas, vínculos profissionais e contratos, recursos/grades/leitos e política de encaixe; referências de periodicidade preventiva e liberação de equipamentos; decisões documentadas de guias por pagador, instrumento, vigência e quantidade. Não conceder acesso a prontuário integral para contornar falta de configuração da recepção.

A agenda usa ofertas/listas por período, não a grade visual completa dia/semana/mês nem arbitragem universal entre todas as agendas. Guias representam um item/procedimento por registro e não emitem formulários ou leiautes oficiais. Cancelamentos/substituições após vínculo financeiro ou regulatório exigem conciliação. Patrimônio registra movimentos físicos internos sem depreciação ou lançamento contábil automático.

Os comandos possuem idempotência sequencial e retomadas específicas testadas, mas múltiplas gravações ainda podem deixar uma operação parcialmente concluída se o provedor falhar. Não presumir exclusividade simultânea de cotas, leitos, salas ou saldo de autorização. Requer teste de concorrência, recuperação e mecanismos mais fortes antes de liberar operação crítica. Preservar mensagem de erro e evidências; não avançar manualmente estados para simular conclusão.

O fechamento clínico assinado atualiza a marcação correspondente, mas não certifica alta física, limpeza ou liberação de equipamento. Registro operacional não equivale a assinatura clínica, autorização do pagador ou integração externa. Relatório detalhado: `WARELINE_HOSPITAL_PHASES_2026-09-22.md`.
