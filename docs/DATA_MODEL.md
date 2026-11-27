# ETHRA Governança — Mapa de dados

Este documento agrupa as entities por domínio. Os schemas efetivos ficam em `base44/entities/*.jsonc` e continuam sendo a fonte definitiva de campos/RLS.

O catálogo do produto contém 134 schemas ativos no inventário desta revisão. Metadados aposentados que a plataforma rematerializa estão identificados em `docs/RETIRED_ARTIFACTS.md` e são excluídos do pacote de revisão. A lista abaixo descreve a organização, não atesta integridade referencial do banco.

## 1. Identidade, organização e acesso

- `Organization` — organização gestora.
- `Unit` — unidade assistencial/administrativa.
- `User` — usuário autenticado.
- `UserUnit` — vínculo usuário × unidade.
- `AccessProfile` — perfil de permissões.
- `Department` — setor/departamento.
- `OrganizationalPosition` — cargo/função institucional.
- `CurrentRoleHolder` — ocupante atual de cargo quando aplicável.
- `WorkflowRoutingRule` — destino processual configurável.
- `ApprovalPolicy` — política de aprovação.
- `UserInvitation` — convite e acesso preparado antes do aceite.
- `UserAssignmentChange` — histórico de alterações de vínculo/acesso.

## 2. Processos, assinatura e auditoria

- `Process` — processo principal de Compra ou Contratação.
- `ProcessMovement` — linha do tempo de andamentos.
- `ProcessInboxReceipt` — visualização individual de um encaminhamento setorial; não é aprovação, assinatura ou mudança de etapa. Consulte `SECTOR_INBOX_WORKFLOW.md`.
- `ActionSignature` — assinatura eletrônica interna de ações.
- `ProcessDocument` — documento vinculado ao processo.
- `ProcessDeletionLog` — log mínimo de exclusão administrativa.
- `AuditLog` — auditoria genérica legada/auxiliar.
- `AuditLedgerEvent` — eventos de ledger/auditoria encadeada quando aplicável.
- `CommandExecution` — idempotência/controle de comandos críticos.

## 3. Compras

- `PurchaseItem` — item solicitado.
- `PurchaseItemChange` — histórico de criação/correção/cancelamento de item.
- `RequestItemDraft` — rascunho de item quando aplicável.
- `UnitOfMeasure` — unidade de medida configurável.
- `Quotation` — proposta comercial de Compra.
- `QuotationItem` — preço por item da proposta.
- `QuotationMap` — mapa de cotação consolidado.

## 4. Fornecedores

- `Supplier` — cadastro corporativo único do fornecedor/prestador.
- `SupplierLink` — vínculos com processos vencedores, contratações e contratos.
- `SupplierDocument` — arquivo privado reutilizável do fornecedor ou profissional, podendo referenciar processo/contrato sem novo upload.

Regra: um fornecedor não deve ganhar cadastros paralelos só porque participa de Compras e Contratos.

## 5. Almoxarifado / Estoques

### Estrutura e catálogo

- `InventoryLocation` — estoque central, setorial ou subestoque.
- `InventoryMaterialType` — Tipo de Material, dimensão superior da classificação.
- `InventoryProduct` — produto/material, vinculado progressivamente a Tipo → Grupo → Subgrupo.
- `InventoryProductGroup` — grupo da taxonomia.
- `InventoryProductSubgroup` — subgrupo da taxonomia.
- `InventoryProductTag` — tags/classificadores auxiliares.
- `InventoryProductAlias` — aliases para conciliação de itens de Compras.
- `InventoryProductClassificationChange` — histórico DE/PARA de classificação.
- `InventoryTaxonomyMigration` — histórico/controle de migração de taxonomia.
- `InventoryProductNormalizationRule` — regra de normalização quando utilizada.

### Saldo e movimentação

- `InventoryBalance` — saldo materializado por produto/local.
- `InventoryBatch` — lote/validade por produto/local.
- `InventoryMovement` — livro de entradas, saídas, transferências e ajustes.
- `InventoryAdjustmentReason` — catálogo de motivos de ajuste.

### Requisições, recebimento e inventário

- `InventoryRequest` — requisição entre setores/estoques.
- `InventoryRequestItem` — itens da requisição.
- `InventoryPurchaseReceipt` — recebimento físico e fiscal de Compra; preserva NF, chave de acesso opcional, DANFE/XML privados, valores de comparação, divergências, status de revisão e `command_id`.
- `InventoryPurchaseReceiptLine` — linha do recebimento vinculada ao item/movimento, com quantidade solicitada/recebida/fiscal, preço cotado/fiscal e resultado da conferência.
- `InventoryCount` — sessão de inventário físico.
- `InventoryCountItem` — saldo do sistema × contagem física.

Regra: `InventoryBalance`, `InventoryBatch` e `InventoryMovement` não devem ser mutados diretamente por páginas.

## 6. Contratos

- `ContractQuotation` — proposta da pesquisa de mercado contratual.
- `ContractQuotationMap` — mapa consolidado da contratação.
- `Contract` — contrato/instrumento vigente; novos registros operacionais exigem `process_id` e preservam protocolo/origem da formalização.
- `ContractDocument` — documentos do contrato vigente.
- `ContractAddendum` — termo aditivo.
- `ContractPayment` — competência, NF, pagamento e execução financeira; pode nascer de conciliação com a produção.
- `ContractProductionReconciliation` — snapshot mensal Faturamento × contrato, procedimentos, teto/excedente e encaminhamento ao Financeiro.
- `ContractFinanceInsight` — insight textual/operacional persistível para leitura financeira por competência.

## 7. Governança, obrigações e transparência

- `Partnership` — parceria/instrumento público.
- `WorkPlan` — plano de trabalho.
- `WorkPlanGoal` — meta do plano.
- `FundingSource` — fonte/recurso.
- `GovernanceAllocation` — vínculo entre execução e parceria/plano/meta/fonte.
- `AccountabilityCycle` — ciclo/competência de prestação de contas.
- `InstitutionalDocument` — alvará, licença, certidão e obrigação institucional.
- `ExpirationAlertAcknowledgement` — ciência de alerta de vencimento.
- `PublicationQueue` — fila/evidência de transparência e publicação.
- `LegalComplianceRequirement` — requisito de conformidade.
- `ComplianceEvidence` — evidência vinculada ao requisito.

## 8. Financeiro

- `FinancialTitle` — título a pagar ou receber, sempre com origem operacional preservada (Compra, Contrato, Faturamento ou outra origem controlada), valores bruto/líquido/baixado/em aberto e vínculo opcional a fonte/emenda.
- `FinancialSettlement` — baixa parcial ou integral de título, com conta financeira, meio, referência bancária, documentos privados e autoria.
- `FinancialAccount` — conta corrente, poupança, caixa, aplicação ou conta vinculada; pode ser restrita por unidade, fonte de recurso e emenda.
- `ContractFundingAllocation` — vigência temporal de fonte/emenda/conta do contrato, preservando períodos anteriores.
- `CommandExecution` — controle de idempotência para comandos críticos, inclusive baixas financeiras, impedindo repetição lógica por retry.

Regras: títulos derivados não perdem pagamentos já postados durante sincronização; emendas com conta específica exigem a conta vinculada; baixa deve respeitar organização, unidade, fonte, emenda e disponibilidade do recurso. Em Compras novas com recebimento fiscal estruturado, `PurchasePayment` é projetado por `InventoryPurchaseReceipt` liberado e o título usa o valor da NF; divergência fiscal pendente não gera obrigação pagável.

## 9. Privacidade / LGPD

- `ProcessingActivity` — atividade de tratamento/ROPA.
- `DataProtectionCase` — caso de titular, RIPD, revisão etc.
- `DataRetentionPolicy` — política de retenção.
- `SecurityIncident` — incidente de segurança/privacidade.

## 10. Prontuário / Assistência

- `Patient` — cadastro mestre do paciente/MPI.
- `ClinicalVisit` — episódio/atendimento.
- `ClinicalRecord` — registro clínico assinado/adendo; pode preservar snapshot opcional do profissional, vínculo, PJ, contrato, especialidade, CBO e regulação da execução.
- `ClinicalAccessGrant` — concessão clínica contextual.
- `ClinicalAccessLog` — trilha de consulta ao dado de saúde.
- `BreakGlassAccess` — acesso excepcional justificado e auditado.

Regras: registro clínico assinado não deve ser sobrescrito silenciosamente; correções usam adendo/trilha. A visão longitudinal é derivada dos registros existentes. Procedimento estruturado exige contexto profissional executor vigente e pode originar candidata para Billing, mas não cria `BillingEvent` fora do domínio de Faturamento.

## 11. Regulação

- `RegulationRequest` — solicitação/fila regulatória.
- `RegulationEvent` — histórico de transições/eventos regulatórios.

## 12. Faturamento e referências SUS

### Profissionais e prestadores

- `HealthProfessional` — pessoa profissional, CNS e conselho/registro; não cria usuário.
- `ProfessionalEngagement` — vínculo por profissional, PJ, unidade, CBO, especialidade, contrato opcional, vigência e papel executante/solicitante.
- `BillingSpecialty` — agrupamento interno por códigos de procedimento e relações CBO carregadas; não é habilitação oficial.

`BillingEvent` conserva identificadores e cópias cadastrais do executante e, quando informado explicitamente, do solicitante. Alteração do cadastro não reescreve o lançamento histórico. Campos novos são opcionais para preservar eventos legados; nova captura via gateway exige vínculo válido.

### Produção e lotes

- `ProcedureCatalog` — catálogo versionado (SIGTAP/TUSS/interno).
- `BillingEvent` — produção assistencial capturada para faturamento.
- `BillingBatch` — lote de faturamento.
- `BillingValidationIssue` — crítica de pré-auditoria/validação.

### Competência e remessa

- `BillingCompetence` — estado consolidado da competência por unidade.
- `BillingCompetenceEvent` — histórico de avaliação/fechamento/reabertura.
- `BillingTransmission` — remessa/destino/retorno.

### Importação e sistemas externos

- `BillingSourceSystem` — origem/destino mapeado.
- `BillingImportProfile` — mapeamento reutilizável de arquivo.
- `BillingImportJob` — execução de importação.
- `BillingImportRecordLink` — linha importada × entidade criada/rejeição.

### Referências SUS

- `SusReferenceVersion` — versão/competência sincronizada de referência.
- `CnesEstablishmentReference` — recorte CNES versionado usado em validação.

## 13. Integrações

- `IntegrationJob` — fila/estado de comunicação com sistemas externos.

## 14. Incremento hospitalar — 22/09/2026

Os registros permanecem nos domínios existentes; não foi criado outro cadastro de paciente.

- `CareResource` e `CareScheduleSlot`: recursos, ofertas, cotas e bloqueios, com vínculo profissional opcional.
- `CareAppointment`: marcação ligada a Patient, origem regulatória, oferta, ClinicalVisit e QueueTicket.
- `CareAuthorization` e `CareAuthorizationUsage`: decisão documental por procedimento, vigência/quantidade e uso vinculado à produção existente.
- `BedResource` e `BedOccupancy`: disponibilidade física, reserva, ocupação, transferência, saída e higienização.
- `SurgicalCase`: caso ligado ao episódio, sala, equipe explicitamente selecionada, equipamentos e guia opcional; recuperação distinta de conclusão.
- `CareOperationEvent`: histórico e metadados de leitura das rotinas operacionais, sem duplicar narrativa clínica.
- `HospitalAsset`, `HospitalAssetEvent`, `MaintenanceWorkOrder` e `MaintenancePlan`: identidade física, localização/responsável, OS, plano informado e disponibilidade de equipamento.

ClinicalVisit conserva referências a agendamento, senha, ocupação e autorização. RegulationRequest conserva appointment_id/visit_id; estados de transmissão externa não são inferidos do comparecimento. BillingEvent conserva care_authorization_id quando há vínculo explícito. HospitalAsset pode apontar à unidade física de uma linha de recebimento, sem baixa automática de estoque ou lançamento financeiro.

Os novos schemas têm acesso direto restritivo; as rotinas dos usuários passam por gateways autorizados. O baseline PostgreSQL foi regenerado sem migração do banco institucional. Consulte `WARELINE_HOSPITAL_PHASES_2026-09-22.md` para fluxos, evidências e limites.

## 15. Regras de manutenção do modelo

1. IDs são referências; nomes de pessoas não são chaves de autorização.
2. Processos, contratos e dados clínicos devem apontar corretamente para organização/unidade.
3. Entidades de auditoria não devem ser tratadas como dados descartáveis.
4. Alterar schema exige verificar leitores, escritores, RLS, dados existentes e integrações.
5. Documentos administrativos permanecem privados quando não houver publicação explícita.
6. Identificadores externos ficam em campos próprios; não substituem IDs internos.
7. Catálogo movimentado deve ser inativado/reclassificado em vez de apagado destrutivamente.
8. Referências SUS são versionadas por competência e não devem ser consideradas homologadas sem confirmação do processo de sincronização.
9. Novas entities devem pertencer a um domínio documentado; não criar schemas `noop`, `probe` ou placeholder no app persistido.
