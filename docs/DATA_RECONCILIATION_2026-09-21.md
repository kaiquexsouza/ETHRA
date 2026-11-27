# ETHRA — Reconciliação de integridade de origem — 21/09/2026

## Objetivo

Revisar cadastros históricos que apareciam sem vínculo entre Fornecedores, Contratos e Processos, sem fabricar protocolos retroativos.

## Contratos históricos

A base continha contratos importados anteriormente sem `process_id`.

Foi feita tentativa conservadora de recuperação da origem usando:

- `Process` de contratação existente;
- `SupplierLink` do tipo `winner`;
- fornecedor do contrato;
- vínculos reais já persistidos.

Resultado da tentativa: não havia Process/SupplierLink vencedor histórico suficiente para reconstruir a origem dos contratos importados.

Por isso, os contratos sem origem processual foram marcados explicitamente com:

`origin_mode = legacy`

Nenhum protocolo fictício foi criado.

A regra para novos contratos permanece:

`Process de contratação → formalização → Contract`.

## Fornecedores

Foram encontrados fornecedores com Contract real, mas sem `SupplierLink` correspondente.

Foram reconstruídos **16 vínculos `contracted`** usando somente:

- Contract existente;
- Supplier existente;
- unidade;
- número e valor já registrados.

O campo `process_id` permaneceu vazio quando o contrato era legado, para não inventar origem.

Após a reconciliação, apenas um fornecedor legado ativo permaneceu sem vínculo real disponível na base:

- PRUMO SST ENGENHARIA DE SEGURANCA DO TRABALHO LTDA.

Não foi criado vínculo artificial. A UI o identifica como **Legado sem vínculo — revisar**.

## Prevenção futura

- `Contract` exige `process_id` em novos registros.
- `Supplier` exige `created_from_process_id` em novos registros.
- A tela de Fornecedores não cria mais um fornecedor avulso; faz consulta/manutenção de cadastros existentes.
- Novos fornecedores nascem de Compra/Contratação.
- Testes de regressão verificam essas invariantes.

## Limite

Esta reconciliação corrige relações que podem ser demonstradas pelos dados existentes. Não converte automaticamente legado em fluxo Protocol-first.
