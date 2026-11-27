# ETHRA Clinical — Arquitetura da Foundation 2.0

## Objetivo

O ETHRA Clinical é a camada assistencial longitudinal do ETHRA. A fundação de 21/09/2026 organiza o prontuário existente para acompanhar o cuidado e conversar com os domínios administrativos sem permitir invasão de responsabilidade entre módulos.

Esta entrega não representa liberação clínica produtiva, certificação SBIS/CFM, integração RNDS homologada ou substituição do prontuário oficial.

## Princípios de domínio

1. Clinical registra o que aconteceu no cuidado.
2. Billing decide o que é faturável e aplica competência, instrumento, catálogo, autorização e validações.
3. Contracts interpreta a produção contratual.
4. Inventory controla saldos e movimentações.
5. Finance controla obrigações, recebimentos e caixa.
6. Governance recebe somente evidência agregada/minimizada quando pertinente.
7. Privacy controla acesso, finalidade, retenção e evidência.

Nenhum evento clínico edita diretamente saldo financeiro ou de estoque.

## Modelo preservado

A Foundation 2.0 reutiliza Patient, ClinicalVisit, ClinicalRecord, ClinicalAccessGrant, ClinicalAccessLog, BreakGlassAccess, HealthProfessional, ProfessionalEngagement, Supplier, Contract, BillingSpecialty, RegulationRequest e BillingEvent.

Não foram criados prontuários, pacientes ou cadastros profissionais paralelos.

## Patient 360

A ação patient_summary do clinicalGateway produz visão longitudinal autorizada com:

- atendimento atual e atendimentos anteriores visíveis;
- últimos sinais vitais;
- diagnósticos/problemas ativos;
- alergias longitudinais;
- prescrições documentadas;
- procedimentos e resultados;
- evoluções recentes;
- última alta;
- contexto mínimo da Regulação;
- vínculos profissionais vigentes do próprio usuário.

A UI separa NOW • Agora, para contexto atual, e HISTORY • Histórico, para timeline longitudinal. Logs técnicos e eventos de auditoria não são misturados na timeline assistencial.

## Longitudinalidade

ClinicalRecord permanece como fonte dos registros assinados. A camada longitudinal interpreta os registros existentes, sem migrá-los para outra tabela.

Regras atuais:

- entered_in_error não entra no resumo ou timeline;
- a versão mais recente de alergia por substância prevalece na visão corrente;
- diagnóstico marcado como resolved sai da lista ativa sem apagar histórico;
- sinais vitais mais recentes podem vir de outro atendimento;
- cada item da timeline mantém o atendimento de origem.

## Performance e recorte

O Patient 360 usa paginação server-side. A leitura atual limita-se a até 5.000 atendimentos e 5.000 registros por consulta, e envia inicialmente até 200 eventos longitudinais à UI, paginados visualmente de 12 em 12.

Quando o recorte é incompleto, history_complete e timeline_complete ficam falsos e a interface avisa que a visão não representa o prontuário inteiro.

## Contexto profissional histórico

ClinicalRecord recebeu campos opcionais retrocompatíveis para profissional, vínculo profissional, PJ, contrato, especialidade, CBO, snapshot profissional e regulação.

Para assinar procedimento estruturado, o gateway exige profissional ativo, vínculo executor vigente, unidade correta, PJ e especialidade ativas e contrato compatível/vigente quando houver. O snapshot preserva o contexto da execução mesmo que cadastros mudem depois.

## Clinical → Billing

Procedimento clínico assinado exige código, descrição, sistema de codificação, quantidade e vínculo profissional executante vigente.

A assinatura gera metadados de produção candidata, mas não transmite produção, não reconhece receita e não cria pagamento.

O billingGateway possui as ações clinical_candidates e capture_clinical_candidate. A fila expõe apenas identificação mínima do paciente, atendimento, execução, procedimento e snapshot administrativo do vínculo. Evoluções, hipóteses e narrativas clínicas livres não são copiadas.

A captura passa pelo mesmo captureEvent do Billing. Portanto continuam valendo escopo de unidade, competência, profissional/PJ, contrato, tabela contratual, catálogo, SIGTAP quando aplicável, CNES, CBO, autorização e regras do instrumento.

O Clinical não decide o que é faturável.

### Mapeamento contratual

A promoção de candidata só ocorre quando existe exatamente um item contratual ativo explicitamente mapeado para o procedimento.

- zero mapeamentos: bloqueia e solicita regularização;
- dois ou mais: bloqueia por ambiguidade;
- um: usa o item e executa a validação normal do Billing.

Retry do mesmo clinical_record_id retorna o BillingEvent existente.

## Regulação

Quando ClinicalVisit possui regulation_request_id, o Patient 360 mostra somente contexto administrativo mínimo: número, tipo, especialidade, procedimento, prioridade, status, autorização, datas e identificador externo. O resumo clínico da Regulação não é propagado a módulos administrativos.

## Segurança

O clinicalGateway rejeita usuário inativo antes de acesso privilegiado, exige concessão vigente, exige organização da concessão compatível com a organização do usuário, amarra Patient e ClinicalVisit à mesma organização/unidade, registra leitura em ClinicalAccessLog e preserva break-glass temporário/justificado.

Perfis com escopo billing, regulation e registration não podem consumir o resumo clínico longitudinal.

Conhecer um ID de paciente não concede acesso.

## FHIR e RNDS

O modelo interno não foi convertido em cópia do FHIR. Adapters futuros poderão mapear Patient, Practitioner, PractitionerRole, Encounter, Observation, Condition, AllergyIntolerance, MedicationRequest, MedicationAdministration, ServiceRequest, DiagnosticReport, Procedure, CarePlan, DocumentReference e Composition quando apropriado.

Campos FHIR existentes são referências técnicas, não evidência de integração homologada.

O ETHRA não está integrado à RNDS nesta fase. RAC, REL, RIRA e demais modelos nacionais dependem de adapter, requisitos institucionais, credenciamento quando aplicável, segurança, testes e homologação.

## Próximos incrementos clínicos

1. CPOE/ordens clínicas estruturadas;
2. resultados diagnósticos;
3. workspace específico de enfermagem;
4. problemas e alergias com ciclo de vida estruturado;
5. prescrição estruturada validada institucionalmente;
6. dispensação e administração;
7. evento de consumo assistencial para Inventory;
8. alta e continuidade montadas a partir do histórico e revisadas pelo profissional;
9. adapters FHIR;
10. CDS somente com regras clínicas validadas.

## Limites

Ainda não estão certificados ou homologados: prescrição eletrônica produtiva, CPOE produtivo, circuito fechado de medicação, CDS, assinatura ICP-Brasil, RNDS, LIS/RIS/PACS, dispositivos, ambient documentation, IA clínica e contingência offline formal.

O ETHRA Clinical permanece em homologação controlada.
