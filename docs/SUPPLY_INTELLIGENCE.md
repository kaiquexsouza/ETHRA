# ETHRA Supply Intelligence — Foundation

## Objetivo

A Foundation de Supply Intelligence transforma o livro de estoque do ETHRA em apoio explicável à reposição.

Ela não executa transferências, não abre Compras, não escolhe fornecedor e não aprova aquisição automaticamente.

A primeira versão foi implementada em 21/09/2026 no inventoryPlanningGateway e na aba Inteligência & Reposição do Almoxarifado.

## Fontes utilizadas

A análise reutiliza InventoryProduct, InventoryLocation, InventoryBalance, InventoryMovement, InventoryRequest, InventoryRequestItem, Process de Compra, PurchaseItem, InventoryPurchaseReceipt, InventoryPurchaseReceiptLine e InventoryProductAlias.

Não foi criada tabela paralela de saldo.

## Escopo e autorização

O gateway valida sessão, usuário ativo, permissão de estoque, organização e UserUnit.

Transferência entre unidades só é considerada quando a unidade de origem está dentro do escopo autorizado do usuário.

## Consumo

A janela analítica atual é de até 180 dias.

Quando os dados sustentam a leitura, o ETHRA calcula:

- consumo diário médio;
- consumo mensal médio;
- cobertura em dias;
- consumo dos últimos 30 dias;
- comparação com os 30 dias anteriores;
- tendência;
- histórico observado.

Média de consumo só é apresentada quando existem ao menos 30 dias de histórico. Sem base suficiente, a interface informa explicitamente:

> Dados insuficientes para previsão confiável.

Ausência de histórico não é transformada artificialmente em consumo zero.

## Estoque

A análise apresenta:

- saldo disponível;
- saldo total da unidade;
- quantidade comprometida;
- quantidade solicitada;
- quantidade em processo de Compra;
- quantidade em trânsito;
- mínimo configurado;
- máximo configurado;
- ponto de reposição;
- estoque de segurança quando representado pelo mínimo configurado.

## Lead time

O lead time observado deriva de Process.opened_at até InventoryPurchaseReceipt.received_at para recebimentos que conseguem ser relacionados ao produto.

O painel informa também a quantidade de amostras. Risco por cobertura versus lead time só é ativado com pelo menos duas amostras e média de consumo válida.

## ABC

ABC usa valor de consumo observado: quantidade da saída multiplicada pelo custo do movimento.

Faixas atuais:

- A: itens que formam aproximadamente os primeiros 80% do valor;
- B: faixa seguinte até aproximadamente 95%;
- C: restante.

O item que cruza uma fronteira permanece na faixa que estava sendo formada. Isso evita, por exemplo, classificar como C o único item responsável por 100% do valor consumido.

## XYZ

XYZ usa variabilidade do consumo em janelas de 30 dias e só é emitido com pelo menos 90 dias de histórico.

Coeficiente de variação atual:

- X: CV menor ou igual a 0,5;
- Y: CV acima de 0,5 e menor ou igual a 1;
- Z: CV acima de 1.

Sem base suficiente, XYZ permanece ausente.

## Risco

A Foundation identifica:

- ruptura;
- ponto de reposição atingido;
- cobertura inferior ao lead time observado;
- excesso acima do máximo configurado;
- saldo sem consumo recente.

São regras operacionais explicáveis, não um modelo de IA.

## Ordem de recomendação

Quando existe risco, a busca segue:

1. excedente em outro estoque da mesma unidade;
2. excedente em outra unidade autorizada;
3. cobertura contratual;
4. Compra já aberta ou em trânsito;
5. nova Compra.

### Limitação contratual atual

O ETHRA ainda não possui vínculo estruturado confiável produto ↔ item do contrato de fornecimento.

Por isso a Foundation marca a checagem contratual como não mapeada e não afirma automaticamente que um contrato cobre o item por semelhança de nome ou categoria.

Enquanto esse vínculo não existir, recomendação de nova Compra orienta conferência manual de contrato vigente.

## Compra aberta

PurchaseItem é relacionado ao catálogo por InventoryProductAlias e, na ausência dele, descrição normalizada exata.

Quantidade já recebida é subtraída. Etapas awaiting_delivery e receiving são tratadas como trânsito.

## Worklist

A interface é exception-first e prioriza:

- ruptura;
- cobertura crítica;
- ponto de reposição;
- oportunidade de transferência;
- compra já aberta;
- excesso;
- item sem consumo recente;
- dados insuficientes.

Cada linha mostra a justificativa da recomendação.

## Performance

O gateway pagina leituras e aplica limites.

InventoryMovement usa atualmente teto de 5.000 movimentos por unidade por recálculo. Quando o limite é atingido, a metodologia sinaliza leitura limitada e o sistema não apresenta a previsão como confiável.

A evolução futura deve criar agregados periódicos para operações de alto volume.

## Próximos incrementos

1. vínculo estruturado produto ↔ contrato/tabela de fornecimento;
2. saldo contratual por item;
3. pedidos contra contrato;
4. estoque de segurança configurável por política;
5. criticidade assistencial separada de ABC;
6. inventário cíclico orientado por ABC/XYZ;
7. FEFO e validade na recomendação;
8. sazonalidade com histórico suficiente;
9. previsão estatística versionada e explicável;
10. criação assistida de solicitação, sempre sujeita a aprovação humana.

## Limites

Supply Intelligence é apoio à decisão. Não constitui previsão garantida, planejamento farmacêutico validado ou ordem automática de aquisição.
