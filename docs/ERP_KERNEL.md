# ETHRA — ERP/HIS Kernel

## Objetivo

O kernel registra conceitos que pertencem ao produto ETHRA, não ao framework, banco ou provedor de cloud.

## Domínios oficiais

1. administration
2. processes
3. purchases
4. suppliers
5. contracts
6. inventory
7. governance
8. finance
9. privacy
10. integrations
11. clinical
12. regulation
13. billing

A lista canônica fica em:

`src/core/erp/productKernel.js`

Testes comparam essa lista aos diretórios reais de `src/modules`.

## Eventos canônicos

O ETHRA passa a reservar contratos internos como:

- process.created;
- purchase.received;
- contract.formalized;
- contract.funding.changed;
- patient.encounter.started;
- clinical.order.placed;
- clinical.procedure.performed;
- medication.dispensed;
- medication.administered;
- material.consumed;
- clinical.visit.closed;
- billing.production.generated;
- finance.title.settled.

Eles descrevem fatos de negócio.

Não significam que existe hoje Kafka, RabbitMQ, fila distribuída ou event sourcing.

## Envelope

`createDomainEvent()` exige:

- tipo `dominio.acao`;
- domínio de origem;
- organização;
- ID/correlação;
- horário;
- entidade quando aplicável;
- payload mínimo.

O envelope é independente do provider.

## Uso futuro

Exemplo:

Clinical registra procedimento executado.

Em vez de Clinical editar Billing diretamente, a arquitetura poderá materializar:

`clinical.procedure.performed`

e um adapter/orquestrador criar a produção candidata no domínio Billing.

A mesma direção vale para:

- administração de medicamento → consumo;
- material consumido → estoque;
- produção validada → faturamento;
- competência contratual → financeiro.

## Princípio

Eventos representam o que aconteceu.

Cada domínio continua dono da decisão sobre como materializar o efeito em seus próprios dados.

Isso preserva o princípio do ETHRA:

**os módulos conversam, mas não invadem a responsabilidade uns dos outros.**
