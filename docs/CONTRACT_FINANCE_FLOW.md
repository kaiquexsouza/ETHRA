# Contratos → Faturamento → Financeiro

## Objetivo

Unificar o cadastro do fornecedor, contrato vigente, vencimento, produção assistencial e execução financeira sem confundir regras diferentes entre unidades.

## Modelo financeiro salvo no contrato

- `production_no_ceiling`: produção sem teto mensal. É a configuração aplicada aos contratos CEMAB existentes e a sugestão para novos contratos da unidade.
- `monthly_ceiling`: produção com teto mensal. É a sugestão para HMIAB. O teto precisa ser informado a partir do instrumento/Termo de Colaboração; o ETHRA não inventa valor.
- `allow_overage=true`: extrapolar teto não bloqueia a produção. O excedente é destacado para conferência.

A sugestão por código de unidade é conveniência de cadastro, não regra de autorização. O modelo fica persistido em cada contrato.

## Vínculos

1. Contrato exige `supplier_id` e reaproveita o cadastro corporativo de `Supplier`.
2. `end_date` do próprio contrato alimenta automaticamente o Radar de Vencimentos; não há segundo cadastro de vencimento.
3. `ProfessionalEngagement.contract_id` vincula profissional/PJ/unidade/contrato.
4. A captura do Faturamento conserva `provider_contract_id` no `BillingEvent`.
5. A conciliação mensal lê somente eventos daquele contrato e competência em estados aptos à conferência.
6. `ContractProductionReconciliation` registra o snapshot da conferência, procedimentos, valor, teto/excedente e texto explicativo.
7. Ao encaminhar, o ETHRA cria `ContractPayment` pendente com `source_type=billing_reconciliation`, desembarcando no Financeiro sem redigitar o valor de produção.

## CEMAB

O painel mostra quantidade e valor da produção por competência e informa explicitamente que não há teto mensal. Não calcula saldo fictício a partir do valor global do contrato.

## HMIAB

O painel compara produção da competência com `monthly_ceiling`. Quando a produção excede o teto, calcula `overage_value`, destaca o mês e gera resumo textual. O excedente não é rejeitado nem apagado automaticamente.

Exemplo de leitura: “Em 07/2026, Empresa X registrou 320 procedimentos, totalizando R$ X. O teto mensal de R$ Y foi ultrapassado em R$ Z. O excedente fica sinalizado para conferência; não é bloqueado automaticamente.”

## Segurança e limites

O dashboard e as ações financeiras passam por `contractFinanceGateway`, exigem `finance.manage` (ou Superadmin), organização compatível e vínculo ativo com a unidade. A conciliação não equivale a aprovação contábil, pagamento ou homologação SUS. Valores de teto precisam vir do instrumento aplicável. O texto do painel é explicativo e derivado dos dados persistidos; não substitui conferência humana.
