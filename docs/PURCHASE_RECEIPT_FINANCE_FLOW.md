# ETHRA — Fluxo Compra → Recebimento Fiscal → Estoque → Financeiro

## Objetivo

Transformar o recebimento de Compras em um elo transacional entre pedido, documento fiscal, estoque e obrigação financeira.

## Fluxo operacional

```text
Solicitação
  ↓
Aprovação
  ↓
Cotação / mapa / vencedor
  ↓
Ordem de compra
  ↓
Recebimento físico
  ↓
Conferência Pedido × Recebimento × NF
  ├─ sem divergência → ateste
  └─ com divergência → bloqueio → análise autorizada + justificativa
  ↓
Ateste do solicitante
  ↓
Uma obrigação financeira por NF liberada
  ↓
Baixa financeira
  ↓
Conclusão apenas quando todas as obrigações da compra estiverem pagas
```

## Conferência fiscal

Por item são preservados:

- quantidade solicitada;
- quantidade recebida anteriormente;
- quantidade recebida nesta entrada;
- quantidade indicada na NF;
- preço unitário da proposta vencedora;
- preço unitário da NF;
- divergência de quantidade;
- divergência unitária de preço;
- impacto financeiro da divergência.

No cabeçalho são preservados:

- número e data da NF;
- chave de acesso NF-e quando informada;
- valor total informado da NF;
- valor cotado dos itens recebidos;
- valor dos itens recebidos pelo preço fiscal;
- diferença financeira;
- tipos de divergência;
- DANFE privado;
- XML privado;
- status de conferência e revisão.

## Tipos de divergência

- `quantity` — quantidade da NF diferente da quantidade fisicamente recebida;
- `price` — preço da NF diferente do preço selecionado na cotação;
- `invoice_total` — soma das linhas fiscais diferente do total informado da NF.

Uma linha pode assumir:

- `matched`;
- `quantity_divergence`;
- `price_divergence`;
- `quantity_and_price_divergence`.

## Liberação excepcional

Uma divergência fiscal não é apagada.

Ela permanece no recebimento e só deixa de bloquear o fluxo quando um usuário com alçada de Compras, aprovação de Compras, Financeiro ou Administração registra uma justificativa suficiente. A mesma trava é revalidada no `secureProcessAction`: mesmo uma chamada direta ao backend não pode avançar `awaiting_attestation → finance_payment` enquanto existir recebimento divergente sem revisão aceita.

A decisão gera:

- identidade do revisor;
- data/hora;
- justificativa;
- `ActionSignature`;
- `AuditLedgerEvent`;
- `commandId` para idempotência.

## Idempotência e recuperação

O recebimento usa um command ID estável durante a tentativa.

Cada movimento de estoque usa um command ID derivado de:

```text
INV-REC-<commandId do recebimento>-<purchase_item_id>
```

Se houver falha depois de um movimento de estoque e antes da conclusão do cabeçalho/linha:

1. o usuário pode repetir a mesma tentativa;
2. o gateway reconhece o movimento já concluído;
3. a linha já persistida é ignorada;
4. apenas o trabalho faltante é retomado.

Isso reduz o risco de entrada duplicada sem apagar histórico.

## Projeção financeira

Para recebimentos novos estruturados:

- cada `InventoryPurchaseReceipt` liberado gera um `PurchasePayment`;
- `PurchasePayment.payable_value` usa o valor da NF;
- número/data/documento privado da NF acompanham a obrigação;
- o `FinancialTitle` recebe o mesmo documento e referência ao recebimento;
- duas NFs geram duas obrigações/títulos independentes;
- NF divergente pendente não é projetada ao Financeiro.

Para dados anteriores à implantação, o fallback baseado na cotação continua disponível para evitar quebra do histórico.

### Projeção automática no ateste

A passagem segura de `awaiting_attestation → finance_payment` passou a projetar a obrigação financeira no mesmo comando backend:

`InventoryPurchaseReceipt → PurchasePayment → FinancialTitle`.

O processo não depende mais de abrir o Financeiro ou executar sincronização manual para a obrigação aparecer. `sync_titles` permanece como reconciliação/fallback.

A projeção é idempotente por `purchase_receipt_id` e `origin_entity_id`. Retry do mesmo comando não duplica pagamento nem título.

## Encerramento da compra

O pagamento integral de um título de Compra atualiza a respectiva obrigação.

O processo principal só muda para `paid/completed` quando não existir outra `PurchasePayment` ativa em aberto para o mesmo processo.

## Limitações atuais

Esta versão não consulta SEFAZ nem valida autenticidade da NF-e em fonte oficial.

A chave de acesso e o XML são estruturados para futura integração, mas a existência desses campos não representa integração fiscal homologada.

Também não substitui validação contábil/fiscal externa nem escrituração oficial.
