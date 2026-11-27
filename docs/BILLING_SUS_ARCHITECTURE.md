# ETHRA — Faturamento SUS Unificado

## Objetivo

Concentrar no ETHRA o trabalho cotidiano do faturamento. Sistemas municipais, estaduais e federais passam a ser fontes/destinos de integração, evitando que o usuário precise alternar entre vários sistemas para organizar produção, críticas e remessas.

## Fluxo-alvo

Regulação municipal/estadual -> autorização -> atendimento/PEP -> produção -> pré-auditoria -> lote -> remessa -> processamento -> retorno/glosa -> reprocessamento -> fechamento.

## Sistemas e bases mapeados

- Regulação Municipal de Rio Verde: software e meio de integração ainda em levantamento com os usuários locais; não presumir tecnologia.
- Regulação Estadual de Goiás: integração progressiva, priorizando artefatos/API/FHIR oficialmente disponíveis.
- RNDS: MIRA/RIRA/FHIR para interoperabilidade regulatória.
- SIGTAP: referência de procedimentos e regras versionada por competência.
- CNES: estabelecimento, profissionais, serviços e vínculos.
- SIA/SUS: BPA-C, BPA-I e APAC.
- SIH/SUS: AIH quando aplicável.

## Regra arquitetural

Nenhum layout externo deve ser implementado de forma hardcoded em páginas React. Adaptadores e validações ficam em `src/modules/billing` e gateways backend. Versões oficiais devem ser registradas em `SusReferenceVersion`.

## Entidades

- `BillingSourceSystem`: catálogo de sistemas externos.
- `BillingImportJob`: entradas/retornos recebidos, com formato, colunas detectadas e mapeamento.
- `BillingImportProfile`: adaptadores reutilizáveis por sistema/arquivo; permite homologar gradualmente os "discos" usados pelo faturamento sem espalhar parsing pelas telas.
- `BillingValidationIssue`: críticas de pré-auditoria.
- `BillingTransmission`: remessas e protocolos externos.
- `SusReferenceVersion`: versionamento de SIGTAP/CNES/MIRA/RIRA/etc.
- `BillingEvent`: produção faturável.
- `BillingBatch`: lote por competência.
- `BillingCompetence`: consolidação operacional da competência, com produção, críticas, lotes, remessas, referências e valores.
- `BillingCompetenceEvent`: trilha de criação, avaliação, envio, processamento, fechamento e reabertura.
- `CnesEstablishmentReference`: referência CNES versionada por competência para validação do estabelecimento.

## Central de arquivos / legado

O cockpit aceita CSV, TXT, XML, JSON, XLS/XLSX, DBF e ZIP em armazenamento privado. CSV/TXT/JSON/XML podem ser pré-analisados no navegador para detectar colunas e montar o mapeamento; as linhas da prévia não são persistidas. Formatos binários ficam registrados para criação de adaptador específico depois que o fluxo real do faturamento for levantado.

Cada origem pode possuir `BillingImportProfile` próprio. Assim, quando o Rogério identificar os três sistemas atuais, cada arquivo de troca pode ser homologado uma vez e reaproveitado por competência.

A fase v0.31 adiciona processamento controlado de até 1.000 linhas por arquivo: primeiro o backend valida o DE/PARA sem criar registros; depois, mediante comando explícito, importa apenas linhas aptas. Paciente não é criado automaticamente a partir de arquivo de faturamento. O vínculo é feito por CNS/CPF já existente e, para produção, também exige atendimento conhecido. Cada linha processada gera `BillingImportRecordLink` com hash, número da linha, destino criado e códigos de erro, sem persistir uma cópia do dado clínico bruto.

## Regulação -> faturamento

`BillingEvent` pode ser vinculado a `RegulationRequest`. Ao selecionar uma solicitação/autorização do paciente, o faturamento reaproveita procedimento, especialidade, autorização e identificadores externos, permitindo rastrear a produção desde a origem regulatória até a remessa.

O importador já consegue materializar, com validação prévia, arquivos de Regulação, Autorizações, Produção e Retorno de faturamento. Para origens mapeadas como SIGTAP ou CNES, arquivos de referência homologados podem alimentar `ProcedureCatalog` e `CnesEstablishmentReference` por competência e atualizar `SusReferenceVersion`. Uma carga só é marcada como sincronizada depois do processamento controlado das linhas; carregar o arquivo sem importá-lo não altera o status da referência.

## Fechamento de competência

O fechamento é um estado controlado no backend. A competência só pode ser encerrada quando SIGTAP e CNES da competência estiverem sincronizados, não houver críticas impeditivas nem produção pendente, todos os lotes estiverem fechados e existir ao menos uma remessa aceita/encerrada sem remessas pendentes. Uma competência fechada bloqueia novos lançamentos, revalidações e alterações de lotes até reabertura justificada. A reabertura gera `BillingCompetenceEvent`.

## Segurança

O frontend nunca deve gravar diretamente remessas, críticas ou importações. Use `susBillingGateway` para leitura/operação e mantenha rastreabilidade por usuário e competência. Arquivos recebidos ficam privados; prévias com dados de pacientes não devem ser persistidas apenas para conveniência visual. Operações mutáveis exigem `billing.manage`; perfis com apenas `screen.billing` ficam em modo de consulta.

## Sincronização das referências SUS

SIGTAP e CNES são os gates obrigatórios da competência nesta fase. MIRA/RIRA permanecem como integrações regulatórias planejadas e não bloqueiam o fechamento operacional do faturamento enquanto o fluxo regulatório RNDS não estiver homologado.

O gateway `susBillingGateway` possui a ação `sync_reference_data`:

- **SIGTAP:** localiza o pacote da competência, lê a Tabela Unificada em ZIP, interpreta o layout fixo de `tb_procedimento`, instrumentos de registro e detalhes, faz upsert no `ProcedureCatalog`, inativa códigos ausentes na nova versão e somente depois marca `SusReferenceVersion` como `synced`. O transporte atualmente configurado usa espelho técnico do pacote; a homologação produtiva deve confrontar arquivo/hash com a distribuição oficial DATASUS sempre que o canal oficial estiver acessível.
- **CNES:** consulta o arquivo oficial `S_UPSVAL_3_<AAAAMM>.ZIP`, valida os CNES configurados nas unidades e mantém em `CnesEstablishmentReference` apenas o recorte institucional necessário para faturamento. Não há replicação desnecessária da base nacional inteira.

O catálogo pode receber uma carga inicial para homologação, mas uma `SusReferenceVersion` SIGTAP não deve ser marcada como sincronizada enquanto a carga integral da competência não tiver sido processada.

## Homologação

Até o levantamento com o faturamento identificar os 3 sistemas atualmente usados, arquivos de entrada/saída e ordem operacional, o ETHRA não deve afirmar compatibilidade oficial com um layout específico. A camada atual prepara o cockpit, crítica estrutural e destino de remessa sem transmitir arquivos oficiais.

A matriz de homologação do cockpit permite ao Superadmin cadastrar esses sistemas reais sem alteração de código, registrar esfera/fornecedor, papel operacional, forma de integração, fluxos cobertos, URLs/documentação e avanço de status (`mapping` → `homologation` → `connected`/`production`). A UI calcula uma prontidão operacional simples para evidenciar o que ainda falta levantar antes da integração efetiva.

## Atualização: preparação SIA/SIH (15/09/2026)

O novo núcleo em `billingGateway/modules/` prevalece para captura, conferência e montagem. Apresentação e referência são separadas, os lotes exigem instrumento/pagador únicos, e remessas oficiais permanecem bloqueadas. A descrição anterior do importador representa legado técnico, não homologação. Veja `BILLING_SIA_SIH_PILOT.md` para regras, responsabilidades e limitações atuais.
