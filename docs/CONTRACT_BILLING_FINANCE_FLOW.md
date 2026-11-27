# ETHRA — Fluxo integrado Contrato → Faturamento → Financeiro → Pagamento

## Objetivo

Garantir uma única linha de origem para obrigações contratuais e impedir pagamentos avulsos ou valores inventados.

## 1. Fonte do preço

O ETHRA mantém duas grandezas independentes:

- **Referência SUS/TUSS:** valor utilizado no faturamento oficial (`reference_unit_value` / `reference_total_value`).
- **Remuneração contratual da PJ:** valor devido conforme tabela do contrato (`contract_unit_value` / `contract_total_value`).

O Financeiro utiliza a remuneração contratual. A referência SUS/TUSS nunca substitui o preço da PJ.

## 2. Produção assistencial

### Produção individual por paciente

1. Atendimento/paciente é selecionado.
2. Executante vem de `ProfessionalEngagement`.
3. O vínculo determina PJ, unidade, CBO, CNS e contrato.
4. O item da `ContractServiceRate` é selecionado.
5. O backend calcula referência oficial, preço contratual e total devido à PJ.
6. O lançamento fica no Faturamento até o fechamento da competência.

### Produção contratual agregada

`ContractBillingEntry` atende serviços que podem chegar consolidados ou não pertencem a uma guia individual: plantões, sobreavisos, responsável técnico, mensalidades assistenciais e produção consolidada.

O backend impede usar produção individual e agregada para o mesmo item/contrato/competência.

## 3. Fechamento da competência

A ação **Enviar competência ao Financeiro** verifica a competência inteira, bloqueia pendências e preço contratual ausente, agrupa produção por contrato, soma o valor contratual, mantém a referência SUS/TUSS separada, aplica teto quando houver, calcula excedente, cria/atualiza `ContractProductionReconciliation`, cria/atualiza uma única `ContractPayment` por contrato/competência e marca os lançamentos como enviados ao Financeiro.

A competência não é encaminhada parcialmente.

## 4. Obrigações fixas

Contratos com `billing_reconciliation_enabled = false` não dependem do Faturamento. Ao abrir o Financeiro na competência, `ensure_fixed_obligations` gera idempotentemente a obrigação a partir de `ContractMonthlyLimit` ou `Contract.monthly_value`.

## 5. Financeiro

O Financeiro não cria livremente valor, contrato ou competência. Ele recebe apenas `billing_reconciliation` ou `contract_schedule`. Para pagar são exigidos Nota Fiscal, data do pagamento e valor. NF e comprovante podem ser anexados em PDF. Pagamento parcial é acumulativo.

## 6. Retorno do pagamento

Ao registrar pagamento, `ContractPayment`, `ContractProductionReconciliation`, `BillingEvent` e `ContractBillingEntry` recebem a baixa/status correspondente; o contrato reflete o pagamento e a ação entra em assinatura eletrônica e ledger de auditoria.

## 7. Travas

- evento já enviado ao Financeiro não pode ser revalidado em lugar;
- pagamento concluído impede alteração da produção para valor diferente;
- pagamento parcial impede redução da produção abaixo do que já foi pago;
- competência com qualquer item contratual pendente não é enviada parcialmente;
- preço contratual ausente bloqueia a obrigação;
- produção individual e agregada do mesmo item/competência são mutuamente exclusivas;
- lançamento financeiro manual direto no detalhe do contrato foi descontinuado;
- rotas antigas de conciliação manual ficam reservadas ao Superadmin como recuperação técnica.

## 8. Situação atual dos dados

- HMIAB: 15 contratos vigentes, 15 com tabela contratual cadastrada, 45 itens de remuneração.
- CEMAB: 48 contratos vigentes, 1 com tabela contratual cadastrada.
- 47 contratos CEMAB ainda precisam de parametrização de preços/itens antes de gerar obrigação a partir do Faturamento.
- Não existem `ProfessionalEngagement` reais cadastrados nesta posição. A produção agregada pode ser usada de imediato, mas o faturamento individual por médico depende do cadastro profissional/CNS/CBO/vínculo correto.

O ETHRA não inventa preços nem vínculos ausentes.
