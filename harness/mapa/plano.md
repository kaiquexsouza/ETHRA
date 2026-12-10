# Plano do ciclo: mapa de qualidade

> Medição de 2026-12-10 (`python harness/scripts/medir.py`, opiniões de 47 avaliadores). Tudo marcado **PROPOSTA** ainda não foi
> decidido pelo dono do projeto: aprovar, trocar ou riscar antes de começar.

## Objetivo do ciclo

**PROPOSTA**: tirar do vermelho os gateways que gravam sem conferir dados (contratos, financeiro, estoque) e eliminar os erros
engolidos, sem mudar comportamento visível além das divergências que forem decididas abaixo.

## Nota antes, vermelhos e meta

- Nota geral antes: **57** (só script: 63; as 95 opiniões tiram 6 pontos). 479 arquivos, 102.391 linhas.
- Vermelhos: **54** (amarelos 149, verdes 276). Por bairro: `base44/functions` 28, `src/modules` 10, `src/pages` 8,
  `src/components` 6, `src/lib` 1, `server/local` 1.
- Meta: **PROPOSTA** nota ≥ 65 e vermelhos ≤ 30.

## Decisões fixas

- **Regra oficial de cada regra duplicada** (**PROPOSTA**: vale a de quem grava, o gateway; a tela passa a só exibir):
  - Teto/saldo de contrato: `ContractMonthlyLimit` ou `monthly_ceiling` (`billingGateway/modules/contractFlow.ts:222`,
    `contractFinanceGateway/entry.ts:507`). Divergem: `contractFinancials.js:20`, `ContractDetail.jsx:194`,
    `ContractsRegistry.jsx:1056`, `cortexGateway/contractBalance.ts:9` (só o mês), `contractHealth.js:44-50` (sem fallback).
  - Percentual de uso: 100% (`contractFinancials.js:26`) ou 130% (`ContractFinanceDashboard.jsx:467`)? **A decidir.**
  - Contrato vencendo: ≤30 dias (`CriticalAlerts.jsx:35`, `deadlines.js:9`) ou ≤60 (`cortexGateway/overviewTools.ts:125`)? **A decidir.**
  - Vencimento de certidão: fim do dia UTC (`supplierComplianceGateway/entry.ts:8`); divergem `deadlines.js:1`, `Dashboard.jsx:142`,
    `supplierComplianceService.js:44`; e `supplierComplianceGateway/entry.ts:232` dá `expiring` para certidão vencida.
  - Total de cotação e menor valor: recalculados no service/gateway (hoje vêm da tela: `purchaseService.js:178`,
    `PurchaseQuotationManager.jsx:90-115`, `ContractQuotationManager.jsx:61-67`); arredondamento `money()` de 2 casas
    (`billingGateway/modules/contractEntries.ts:6`).
  - Competência fechada: `ensureOpen` (`billingGateway/.../batches.ts:124`) vale para todo lançamento (`contractFlow.ts:99`, `contractEntries.ts:77`).
- **O que os testes protegem e não muda** (**PROPOSTA**): `npm test` (100 arquivos `node:test` em `tests/`) e `npm run check` verdes
  antes e depois de cada grupo; o levantamento do que cada teste cobre fica para a camada 4 (caracterização).
- **Assinaturas que não mudam** (**PROPOSTA**): nomes de ação e formato de payload/resposta dos 29 gateways; `signedProcessMovement`
  (`src/lib/signedActions.js:70`); `ethraData`/`ethraRuntime`; schemas de `base44/entities/` e `migration/postgres/`; `runtime.ts`.
- **Assinaturas usadas pela caracterização** (`harness/caracterizacao/alvos.mjs`; mudar nome, parâmetros ou formato de saída quebra
  `esperado.txt`): `daysUntil(dateString)`, `deadlineLevel(days)`, `deadlineLabel(days)` de `src/lib/deadlines.js`;
  `calculateContractFinancialSummary(contract, payments)` de `src/modules/contracts/services/contractFinancials.js`, que devolve
  `{currentValue, totalPaid, totalInvoiced, pendingValue, balance, usedPct, hasCeiling}`. Alvo novo entra nesta lista.
- **Codificação que se mantém**: UTF-8 sem BOM em todo arquivo versionado; cópia de trabalho com CRLF (`core.autocrlf=true`).
- **Convenção para código novo** (**PROPOSTA**): nenhum `catch {}`/`.catch(() => {})` sem log ou rethrow; toda gravação confere
  permissão **e unidade** no gateway, valida número/data (`NaN`, data inválida) e o status atual; mudança de processo só por
  `signedProcessMovement`; `CommandExecution` buscado por `command_id` + organização + ator; regra só em `config/`/`services/`.

## Itens medidos (por tipo)

- **Erro engolido** (54 em 37 arquivos): `AuthContext.jsx` 4, `supplierService.js` 3; 2 cada em `financialCoreGateway`,
  `inventoryCountGateway`, `inventoryGateway`, `inventoryRequestGateway`, `privacyGateway`, `secureProcessAction`,
  `transparencyGateway`, `workTasksGateway` (todos `entry.ts`), `server/local/server.mjs`, `CriticalAlerts.jsx`,
  `inboxNoticeMemory.js`, `purchaseAttestationClient.js`; 1 cada em mais 23 (lista: `python harness/scripts/medir.py --itens`).
- **Cópia** (4): `transparencyGateway/entry.ts` 43%, `workTasksGateway/entry.ts` 26%, `contractDocumentGateway/entry.ts` 24%
  (trechos iguais a `secureAudit/auditLedger.ts` e a outros gateways); `assetMaintenanceGateway/command.ts` 83% igual a
  `careOperationsGateway/common.ts`.
- **Rotina longa** (226 arquivos acima do limite). As 10 maiores:
  - `src/pages/ContractDetail.jsx`: `ContractDetail` (1498 linhas)
  - `src/pages/FinanceHub.jsx`: `FinanceHub` (1168 linhas)
  - `src/pages/Clinical.jsx`: `Clinical` (1089 linhas)
  - `src/pages/ContractsRegistry.jsx`: `ContractsRegistry` (860 linhas)
  - `src/pages/ContractFinanceDashboard.jsx`: `ContractFinanceDashboard` (662 linhas)
  - `src/modules/billing/components/ProfessionalDirectory.jsx`: `ProfessionalDirectory` (616 linhas)
  - `base44/functions/susBillingGateway/modules/handlers/imports.ts`: `handle` (595 linhas)
  - `src/pages/ProcessDetail.jsx`: `ProcessDetail` (560 linhas)
  - `src/pages/AdminProcedureCatalog.jsx`: `AdminProcedureCatalog` (552 linhas)
  - `src/pages/Governance.jsx`: `Governance` (536 linhas)
- **Consulta montada, acesso global fora da camada, segredo fixo**: nenhum (o SQL de `server/local` passa pelos construtores seguros).
- **Arquivo > 300 linhas**: ver `problemas` de cada arquivo no mapa.

## Opiniões dos agentes (por pasta)

95 problemas comprovados; gravidade entre colchetes. `(DIVERGE conhecido)` = já listado em `AGENTS.md`.

- **base44-functions-assetMaintenanceGateway**
  - [2] `operations`: linha 118: release_asset só barra 'disposed'; ativo 'inactive' vira 'active' sem checar status atual (create_order barra inactive, linha 175)
  - [1] `common`: linha 14: reason() só exige texto não vazio e é usada para name/location/descrição, não só justificativa
- **base44-functions-billingGateway**
  - [3] `modules/contractFlow`: linha 99: envia competência ao Financeiro sem ensureOpen; batches.ts:124 barra competência fechada, aqui grava reconciliação/pagamento
  - [2] `modules/contractEntries`: linha 77: createContractEntry/cancelContractEntry (214) gravam sem ensureOpen; competência fechada aceita lançamento (batches.ts:124 barra)
- **base44-functions-careOperationsGateway**
  - [2] `scheduling`: linha 163: set_slot_status reabre oferta cancelada (cancelled->open) sem tabela de transição nem rechecar conflito de horário (create_slot, l.126)
- **base44-functions-clinicalGateway**
  - [2] `entry`: linha 287: create_patient/update_patient (381) gravam birth_date sem validar data nem futuro; só checam que não está vazio
- **base44-functions-contractDocumentGateway**
  - [3] `entry`: linha 121: só confere organização e pula se user.organization_id vazio; nunca confere unit_id do usuário com o do contrato
  - [3] `entry`: linha 132: commandId existente concluído devolve result sem conferir contrato/ator; de outro contrato/usuário vaza resultado e não grava
  - [2] `entry`: linha 135: execução em 'processing' (falha anterior) é reexecutada; 156-173 supersede e cria novo documento sem conferir resultado das escritas
- **base44-functions-contractFinanceGateway**
  - [3] `entry`: linha 520-552: reconcile_production regrava status 'reconciled' sem checar existing; conciliação paga/enviada ao financeiro volta atrás
- **base44-functions-contractFormalizationGateway**
  - [3] `entry`: linha 295: contrato já criado devolve ok idempotente sem concluir etapa/assinatura/vínculos se a 1ª execução falhou depois da linha 428
  - [3] `entry`: linhas 281-286: confere só organização (e pula se user.organization_id vazio); não confere unidade do usuário antes de gravar com service role
  - [2] `entry`: linha 413: Date.parse sem checar NaN; datas inválidas de vigência passam e são gravadas; signatureDate/startDate nem são validadas
  - [2] `entry`: linha 231: Process.update direto em vez de signedProcessMovement; resultados das escritas (linhas 428-605) não são conferidos nem revertidos
- **base44-functions-contractLifecycleGateway**
  - [3] `entry`: linha 328: checagem de organização é pulada se user.organization_id vazio; não-admin aditiva contrato de qualquer org, sem checar unidade
  - [2] `entry`: linha 375: valueChange/newContractValue não validados como número; NaN passa em 'calculated < 0' e é gravado em current_value
  - [2] `entry`: linha 326: register_addendum não confere status do contrato; aditivo pode alterar valor/prazo de contrato já com distrato (terminated)
- **base44-functions-cortexGateway**
  - [3] `contractBalance`: linha 9: filtra pagamentos só da competência; módulo Contratos soma todos (ContractDetail.jsx:194) (DIVERGE conhecido)
  - [2] `overviewTools`: linha 125: contratos vencendo em ≤60 dias; CriticalAlerts.jsx:35 usa ≤30 (DIVERGE conhecido)
- **base44-functions-financialCoreGateway**
  - [3] `entry`: linha 1019: reference_data calcula emenda só com títulos abertos; amendment_usage (linha 856) usa todos e update_title_funding (1497) também
  - [2] `entry`: linhas 1784-1816: settle cria ProcessMovement e faz Process.update direto para 'paid', sem signedProcessMovement
  - [2] `entry`: linha 1435: update_title_funding troca fonte/emenda sem checar status do título (pago/cancelado) nem assinatura; set_contract_funding (1208) bloqueia isso
  - [1] `entry`: linha 928: dashboard e amendment_usage parecem leitura, mas chamam syncTitles, que cria PurchasePayment e grava FinancialTitle
- **base44-functions-inventoryCountGateway**
  - [3] `entry`: linha 269-343: ajusta saldos item a item sem transação; erro no meio deixa saldo/movimento gravados e o retry trava na linha 286
  - [3] `entry`: linha 249-258: status lido antes do comando; dois commandId distintos em 'post' simultâneo duplicam ajustes de saldo e movimentos
  - [2] `entry`: linhas 181 e 256: confere só organização do usuário, nunca a unidade; qualquer usuário com inventory.count abre/fecha inventário de outra unidade
  - [2] `entry`: linha 197: count_number = total da unidade + 1; números repetem em abertura concorrente ou após exclusão de inventário
- **base44-functions-inventoryGateway**
  - [3] `entry`: linhas 404-411, 486-489, 549-553: issue/adjustment/transfer não conferem organização/unidade de estoque e produto (receipt confere, l.297)
  - [2] `entry`: linhas 485-503: adjustment altera saldo de produto com lote/validade sem ajustar InventoryBatch; issue e transfer exigem lote (l.413, 589)
- **base44-functions-inventoryRequestGateway**
  - [2] `entry`: linha 371: quantity_approved 0 (aceito na linha 295) cai em quantity_requested; item recusado nunca fecha e a requisição fica parcial
- **base44-functions-privacyGateway**
  - [2] `entry`: linhas 520, 571, 775: unit_id do payload gravado e usado na assinatura/ledger sem conferir que a unidade pertence à organização
  - [2] `entry`: linhas 675-679: guarda legal atualiza prontuários em laço sem checar escrita; falha no meio deixa estado parcial sem auditoria
  - [1] `entry`: linhas 717-728: retention_years só validado para domínio clinical; outros domínios gravam NaN ou negativo
- **base44-functions-purchaseFinanceGateway**
  - [2] `entry`: linha 156: dashboard cria PurchasePayment sem exigir recebimento (eligiblePurchase, l.41), ao contrário de pay
  - [2] `entry`: linha 213: paymentDate/competence só checados como não vazios; data inválida é gravada em PurchasePayment
  - [2] `entry`: linha 252: Process.update direto para 'paid' sem signedProcessMovement; auditoria (l.258) vem depois, sem checar escrita
  - [1] `entry`: linha 115: ação 'dashboard' (leitura) grava PurchasePayment pendentes como efeito colateral
- **base44-functions-queueGateway**
  - [2] `entry`: linha 480: transition idempotente devolve a senha do evento sem conferir se pertence à unidade autorizada (só organização)
  - [2] `entry`: linha 296: weight/targetWaitMinutes não validam NaN; Math.max(1,NaN) grava NaN e quebra a ordenação da fila
  - [1] `entry`: linha 199: summary.total_48h conta rows já filtradas por fila/status/busca, não o total de 48h
- **base44-functions-regulationGateway**
  - [3] `entry`: linha 35: grant 'audit' passa em scopedUnit e permite create/transition (linhas 216, 277); auditoria grava sem autorização
  - [3] `entry`: linha 246: request_number usa all.length+1; concorrência ou exclusão geram número duplicado de solicitação
  - [2] `entry`: linha 290: mesmo status é permitido (policy.ts:25), então 'attended'/'cancelled' terminais têm campos alterados sem barrar
  - [2] `entry`: linhas 247-250: request_type e priority gravados sem validar contra valores permitidos; só entram strings livres
  - [2] `entry`: linha 318: mira_status gravado sem validar valor (só bloqueia sent/confirmed); aceita qualquer texto
- **base44-functions-secureAudit**
  - [3] `entry`: linha 58: não-admin sem organization_id na sessão passa e assina auditoria em qualquer organizationId informado no corpo
  - [2] `entry`: linhas 97-100: com unitId informado só confere unidade×organização, não o vínculo UserUnit do usuário (só o ramo sem unitId confere)
- **base44-functions-secureProcessAction**
  - [2] `processTransitionPolicy`: linha 224: aprovação da análise não valida patch.status nem responsável; aceita status/campos de decisão arbitrários
  - [2] `processTransitionPolicy`: linha 301: avanço de etapa só valida status; coordinator_approval_status, closed_at e rejection_reason do patch passam
- **base44-functions-supplierComplianceGateway**
  - [1] `entry`: linha 232: federal marca 'expiring' mesmo vencida (days<0); persistInfoSimples (l.502) e certificateStatus (l.16) dão 'expired'
  - [1] `entry`: linha 687: ação daily_status grava certidões e consulta APIs externas; o nome sugere só leitura (como 'status', l.596)
- **base44-functions-susBillingGateway**
  - [3] `entry`: linha 60: unitId vem do body e nunca é conferido com as unidades do usuário; fechar/avaliar/importar vale para qualquer unidade da org
  - [2] `modules/handlers/imports`: linha 563: retorno de faturamento sobrescreve valores e põe lote em 'processed' sem checar status atual (lote fechado) nem unidade
  - [2] `modules/handlers/imports`: linha 138: commit_import_rows não confere status do job (já processado/em processamento) nem a unidade do job antes de gravar
  - [2] `modules/handlers/competence`: linha 150: resolve_issue marca crítica como resolvida sem checar status atual 'open', unidade nem competência fechada
- **base44-functions-transparencyGateway**
  - [2] `entry`: linha 162: busca CommandExecution só por command_id, sem organização/ator/tipo; devolve resultado salvo de outra org ou usuário (l.164-169)
  - [2] `entry`: linha 277: queue grava source_entity_id e unit_id do payload sem conferir que o documento existe nem que a unidade pertence à organização
- **base44-functions-workTasksGateway**
  - [2] `entry`: linha 173: CommandExecution buscado só por command_id, sem org/usuário; outro usuário reusa commandId e recebe o resultado alheio
  - [2] `entry`: linha 402: unit_id da demanda vem do payload sem validar unidade/organização; é usado para assinar a auditoria (linha 422)
  - [2] `entry`: linha 296: orgViewer ignora tasks.manage/cargo de escopo organização, que actorScope (taskRules.ts:31) trata como orgWide; visão e encerramento divergem
- **src-components**
  - [2] `contracts/ContractQuotationManager`: linhas 61-67,115: menor valor global escolhido na tela e enviado ao service, que grava recommended_quotation_id sem recalcular (contractProcessService.js:87)
  - [2] `purchases/PurchaseQuotationManager`: linhas 90-100,108-115: total (subtotal+frete-desconto) e recomendada calculados na tela; service grava total_value recebido (purchaseService.js:200)
  - [2] `contracts/ContractQuotationManager`: linhas 83-147: sem checar permissão; service grava mapa/proposta via ethraData sem gateway (contractProcessService.js:137-148); só o pai valida contract.manage
  - [2] `contracts/ContractProcessFlow`: linhas 654-659: ContractSteps mapeia renewal/closed para contract_monitoring; getProcessDisplayStage (processConfig.js:206) os mantém; etapas redefinidas localmente
- **src-lib**
  - [2] `deadlines`: linha 1-7: daysUntil usa meia-noite local; supplierComplianceGateway/entry.ts:6 usa 23:59:59Z e ceil, dando dias/vencido diferentes
  - [2] `processDeletion`: linha 68-80: exclui o processo antes dos vinculados; falha na limpeza só vira console.warn e deixa registros órfãos, sem verificar vínculos
- **src-modules-administration**
  - [2] `services/userAccessService`: linha 83: protege o perfil Superadmin pelo nome fixo 'Superadmin ETHRA'; saveAccessProfile/saveAdminCatalog (77,128) editam sem essa trava
  - [2] `services/userAccessService`: linha 175: assignUserAccess grava User/UserUnit sem validar que unit_ids e organization_id do form pertencem à organização do actor
  - [2] `services/userAccessService`: linha 213: apaga todos os UserUnit antes do bulkCreate sem transação; falha no meio deixa o usuário sem unidades e sem registro
  - [2] `services/userAccessService`: linha 130: AccessProfile.permissions vira lista de texto livre sem validar contra permissionCatalog; permissão inválida é gravada
  - [2] `services/userAccessService`: linha 245: deactivateUserAccess não confere permissão do actor, conta mestre nem auto-desativação; checagem só na tela
- **src-modules-billing**
  - [2] `components/ContractBillingPanel`: linha 72: total = qtd*preço sem arredondar; gateway usa money() 2 casas (contractEntries.ts:6) e mostra 'valor que irá ao Financeiro'
  - [1] `components/ContractBillingPanel`: linha 307: rótulo 'agregado' vai em requires_patient !== false, mas isso é taxa com produção por paciente (production.ts:113)
- **src-modules-clinical**
  - [2] `clinicalAccessService`: linha 15-37: concessão revoga vigentes e cria sem validar clinical_role, access_scope nem ends_at>starts_at; falha no create deixa sem acesso
- **src-modules-contracts**
  - [3] `services/contractRegistryService`: linha 104: Contract.create direto do front; permissão só em ContractsRegistry.jsx:283 (canManage), sem gateway nem validação de datas/número
  - [3] `services/contractFinancials`: linhas 21-23: saldo do teto mensal = teto - faturado de todos os meses; gateway apura teto por competência (contractFlow.ts:220)
  - [2] `services/contractHealth`: linhas 44-50: sem limite mensal planejado vale 0; gateway usa contract.monthly_ceiling como fallback (contractFlow.ts:220), projeção diverge
- **src-modules-governance**
  - [3] `services/amendmentService`: linha 44: cria emenda e fonte sem checar permissão; accountability.manage só na tela e RLS só exige responsible_user_id=eu
  - [2] `services/amendmentService`: linha 115: atualiza emenda/fonte (valor aprovado, status) sem permissão nem validar número; RLS libera só por responsible_user_id
  - [2] `services/governanceService`: linha 58: createPartnership/WorkPlan/Goal/Cycle/Funding gravam sem checar permissão ou existência do vínculo; só a tela filtra canManage
  - [2] `services/governanceService`: linha 280: vínculo de execução grava allocated_value sem validar parceria existente, unidade do usuário, nem valor negativo ou NaN
  - [2] `services/complianceService`: linha 12: cria exigência e registra evidência sem checar permissão no serviço; Compliance.jsx só usa effectiveIsAdmin e não valida campos
- **src-modules-inventory**
  - [3] `inventoryService`: linha 303: quantity_approved 0 cai em quantity_requested (||) e entrega o pedido; approve (l.296) usa ?? e grava 0; gateway l.371 igual
- **src-modules-processes**
  - [2] `processRequestDocumentService`: linha 29: grava ProcessDocument direto; status aberto e autor/admin só checados na tela (ProcessRequestDocuments.jsx:34-36)
- **src-modules-purchases**
  - [2] `services/purchasePostAwardService`: linha 93: menor valor inclui cotações desclassificadas/rascunho; mapa usa só válidas (purchaseService.js:244), alerta pode divergir
  - [2] `services/purchaseService`: linha 247: marca mapas como superseded antes de usar recommended.id (l.294); sem recomendada, falha após invalidar mapas
  - [2] `services/purchaseService`: linha 178: subtotal e total vêm da tela e são gravados sem recalcular; frete/desconto sem validação (negativo, total<0)
  - [2] `services/purchaseService`: linha 341: aprova mapa/cotações sem conferir status do mapa nem permissão; só a movimentação final é assinada
- **src-modules-suppliers**
  - [2] `supplierComplianceService`: linha 131: regularity_status gravado trata pending/unavailable como regular; certificateOperationalStatus (linha 44) dá pending
  - [2] `supplierComplianceService`: linha 126: marca certidões ativas como superseded antes do create (139) sem conferir escrita; falha deixa fornecedor sem certidão ativa
  - [2] `supplierService`: linha 237: saveSupplierRecord força status 'active' ao atualizar, reativando fornecedor inativo sem checar o status atual
- **src-pages**
  - [3] `ContractDetail`: linha 194: calculateContractFinancialSummary soma todos os pagamentos; Cortex soma só o mês (contractBalance.ts:9) (DIVERGE conhecido)
  - [3] `ContractsRegistry`: linha 1056: saldo/uso somando todos os pagamentos, ignora ContractMonthlyLimit; Cortex usa só o mês (contractBalance.ts:9) (DIVERGE conhecido)
  - [2] `ContractFinanceDashboard`: linha 467: percentual de uso limitado a 130%; contractFinancials.js:26 limita a 100% (DIVERGE conhecido)
  - [2] `Dashboard`: linha 142: vencimento de certidão por meia-noite local (deadlines.js:1); gateway usa fim do dia UTC (supplierComplianceGateway/entry.ts:8) (DIVERGE conhecido)

Sem problema comprovado: `base44-functions-cnpjLookup`, `base44-functions-inventoryPlanningGateway`, `base44-functions-presentationCleanupGateway`, `base44-functions-processInboxGateway`, `base44-functions-sessionGateway`, `scripts`, `server-local`, `src-config`, `src-cortex`, `src-modules-finance`, `src-modules-privacy`, `src-platform`.

## Achados das auditorias de 2026-11-28 que ainda valem

Cruzados com o código atual em 2026-12-10 (artefatos "Auditoria do frontend/backend/banco ETHRA"). Só entra aqui o que foi
conferido (VALE) e **não** está no mapa; o mapa não mede `base44/entities/` nem `migration/`. Gravidade entre colchetes.

- **Backend** (18 achados: 17 valem, 15 fora do mapa)
  - [3] Idempotência lê e depois cria `CommandExecution`, sem unicidade (`assetMaintenanceGateway/command.ts:26-47`,
    `financialCoreGateway/entry.ts:1089-1113`); escrito à mão em cada gateway.
  - [3] Superadmin global por papel, sem admin restrito à organização (`processInboxGateway/unitAccess.ts:54`).
  - [2] `supplierComplianceGateway/entry.ts:385`: `fetch` de URL vinda de terceiro sem timeout nem lista de domínios.
  - [2] Erro 500 devolve `error?.message` ao cliente (`clinicalGateway/entry.ts:1829`, `contractFinanceGateway/entry.ts:649`).
  - [2] Sem typecheck em `base44/functions`; 4 gateways sem nenhum teste (`contractDocument`, `contractLifecycle`, `inventoryCount`, `purchaseFinance`).
  - [2] `regulationGateway/entry.ts:85`: workspace sem limite/paginação; `billing_event`/`contract_payment`/`purchase_payment` com vários gateways escrevendo.
- **Frontend** (14 achados: 11 valem, 10 fora do mapa; `React.lazy` já corrigido)
  - [3] `contractRegistryService.js:104`: `Contract.create` direto do navegador, sem gateway nem validação.
  - [2] `src/lib/signedActions.js:42`: `signedAt` vem do relógio do navegador e vira `signed_at`/`occurred_at` no ledger (`secureAudit/entry.ts:47`).
  - [2] Vencedor de cotação gravado direto (`purchaseService.js:341`, `contractProcessService.js:137`); acesso clínico concedido direto (`clinicalAccessService.js:23`).
  - [2] Competência por `toISOString().slice(0,7)` (UTC), 21 ocorrências (ex.: `ContractDetail.jsx:197`).
  - [2] `src/lib` fora do lint e do typecheck (`eslint.config.js:21`, `jsconfig.json:28`); 15 dependências nunca importadas.
- **Banco** (23 achados; 20 valem, todos fora do mapa)
  - [3] `migration/postgres/0001_ethra_schema.sql`: nenhum `REFERENCES`, nenhum `UNIQUE` (inclusive `command_execution` e
    `audit_ledger_event.sequence`), nenhuma `CREATE POLICY` (RLS só em `rls-source.json`); gerador sem `created_date`/`created_by`.
  - [3] RLS de `InventoryBalance.jsonc:61` libera create/update a toda a organização; `server/local/policy.mjs:41` bloqueia; sem teste de paridade.
  - [2] Imutabilidade do ledger via `{"id":"{{user.id}}"}` (`AuditLedgerEvent.jsonc:97`); `status` sem enum (ex.: `ClinicalVisit.jsonc:20`);
    `numeric` e `competence` sem CHECK; `organization_id` opcional em tabelas de acesso (`AccessProfile.jsonc:39`).
- **Padrão de nomes**: é proposta, nada aplicado (0 de 50 telas e 0 de 29 gateways com prefixo; sem catálogo nem checagem).
  **PROPOSTA**: não entra como decisão fixa; para o avaliador vale só "gateway que não diz o que é" (`cnpjLookup`, `secureAudit`,
  `secureProcessAction`) e `BillingEvent` (nome de evento, conteúdo de transação). `_NoopTempForTest*.jsonc` não aposentadas.

**PROPOSTA**: banco e RLS são alto risco (`AGENTS.md`): ficam fora dos grupos A-F, num grupo próprio com checkpoint e `npm run check`.

## Grupos de trabalho

**PROPOSTA**: conjuntos de pastas sem sobreposição, para trabalhar em paralelo sem conflito. Divergência entre tela e gateway
fica com o grupo da pasta que muda (a tela), depois que o grupo do gateway fechar a regra oficial.

| Grupo | Pastas | Foco |
|---|---|---|
| A. Contratos (backend) | `base44/functions/{contractFormalizationGateway,contractLifecycleGateway,contractDocumentGateway,contractFinanceGateway,billingGateway}` | unidade/organização, `ensureOpen`, `NaN`, `Process.update` direto, idempotência |
| B. Financeiro e processos (backend) | `base44/functions/{financialCoreGateway,purchaseFinanceGateway,secureProcessAction}` | `Process.update` direto, leitura que grava, erros engolidos |
| C. Estoque e patrimônio (backend) | `base44/functions/{inventoryGateway,inventoryCountGateway,inventoryRequestGateway,inventoryPlanningGateway,assetMaintenanceGateway}` | unidade, lote, cópia de `careOperationsGateway/common` |
| D. Demais gateways | `base44/functions/{transparencyGateway,workTasksGateway,privacyGateway,queueGateway,regulationGateway,secureAudit,susBillingGateway,clinicalGateway,careOperationsGateway,supplierComplianceGateway,cortexGateway}` | `CommandExecution` por ator, auditoria copiada, validação de valores |
| E. Serviços do frontend | `src/modules/**`, `src/lib/**` | permissão/validação nos services, regra oficial, erros engolidos |
| F. Telas | `src/pages/**`, `src/components/**` | regra na tela → service/config, DIVERGE decididos |

Cópias geradas (`*.generated.ts`, `unitAccess.ts`, ...) só mudam pela fonte + `scripts/sync-*.mjs`: quem muda a fonte roda o sync.

## Resultado esperado nos testes

- **Não muda** (**PROPOSTA**): todo teste existente continua verde; respostas dos gateways para entradas válidas e autorizadas.
- **Muda** (**PROPOSTA**): entradas inválidas (`NaN`, data inválida, status terminal, competência fechada, outra unidade) passam a ser
  recusadas com erro; valores exibidos onde houver DIVERGE decidido passam a bater com o gateway. Cada mudança entra com teste
  novo que a cobre.
