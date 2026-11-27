# ETHRA — Histórico temporal de fontes de contratos

## Problema

A fonte de pagamento de um contrato pode mudar ao longo da execução. Exemplo: janeiro a junho recurso próprio; julho em diante Emenda Parlamentar. O ETHRA não deve reescrever janeiro–junho quando julho muda.

## Modelo

`ContractFundingAllocation` representa a vigência temporal da fonte: contrato, FundingSource, Emenda, conta, `effective_from`, `effective_to`, confirmação de destinação, motivo, ator, `command_id` e status.

Períodos ativos não podem começar na mesma data. Ao inserir nova vigência, a vigência anterior é encerrada no dia imediatamente anterior.

## Autoridade

Financeiro é o proprietário da mudança. `set_contract_funding` no `financialCoreGateway` valida permissão, organização/unidade, data, motivo, fonte ativa, Emenda compatível, destinação, conta, conta específica e ausência de pagamento postado no período afetado.

O Contrato exibe a fonte vigente e o histórico em modo de leitura.

## Snapshot de pagamentos

- ContractPayment ainda não pago usa a alocação válida para sua competência.
- FinancialTitle recebe `funding_allocation_id` no source snapshot.
- pagamento/título já liquidado congela fonte, emenda e ausência de emenda.
- mudança posterior do contrato não altera a origem histórica de títulos pagos.

## Cenário testado

Janeiro–junho: fonte própria. A partir de julho: fonte ligada à Emenda e conta específica.

O teste confirma: alocação anterior termina em 30/06; junho permanece recurso próprio e sem emenda; julho recebe nova fonte/emenda; pagamento de junho não é reescrito; retry não duplica vigência.

Também existe teste que bloqueia mudança retroativa a competência já paga.

## Interface

O detalhe do contrato mostra Protocolo de origem, Fonte vigente e histórico. A alteração é feita no Financeiro em `Fontes dos contratos`.

## Limitações

- Primeira versão assume uma fonte principal por título/competência.
- Split de um pagamento entre fontes não foi implementado.
- Correção retroativa exige futuro fluxo explícito de estorno/reclassificação.
- O modelo não substitui escrituração contábil oficial.
