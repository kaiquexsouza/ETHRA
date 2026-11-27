# ETHRA Clinical Oficial — Matriz regulatória e arquitetura de prontuário paperless

**Revisão:** 23/09/2026  
**Unidade-alvo inicial:** CEMAB — Centro de Especialidades Médicas Augusta Bastos, Rio Verde/GO  
**Status:** adequação técnica em andamento; ainda não é autorização de operação paperless.

## Objetivo

Preparar o ETHRA Clinical de forma incremental. A revisão de 24/09/2026 confirmou pendências internas de validação, interoperabilidade e assinatura, além de certificados, credenciamentos e decisões institucionais. A implantação ainda não pode ser reduzida a etapas externas. A situação por evidência está em [ETHRA_PEP_SUS_SESGO_READINESS_2026-09-24.md](ETHRA_PEP_SUS_SESGO_READINESS_2026-09-24.md).

O sistema não deve declarar modo paperless enquanto qualquer gate obrigatório estiver pendente.

## Fontes federais e profissionais

1. **Lei 13.787/2018** — digitalização e uso de sistemas informatizados para prontuário; integridade, autenticidade, confidencialidade e certificado ICP-Brasil ou padrão legalmente aceito no processo de digitalização.
   - https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13787.htm

2. **LGPD — Lei 13.709/2018** — dados de saúde são dados pessoais sensíveis; segurança, prevenção, necessidade, responsabilização e privacy by design.
   - https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm

3. **Resolução CFM 1.821/2007**, modificada pela Resolução CFM 2.218/2018 — digitalização, sistemas informatizados, requisitos de segurança e eliminação do papel conforme requisitos técnicos aplicáveis.
   - https://sistemas.cfm.org.br/normas/visualizar/resolucoes/BR/2007/1821

4. **Resolução Cofen 754/2024** — prontuário eletrônico e plataformas digitais na Enfermagem; responsabilidade institucional, sigilo e certificação digital.
   - https://www.cofen.gov.br/resolucao-cofen-no-754-de-16-de-maio-de-2024/

5. **Resolução Cofen 736/2024** — Processo de Enfermagem obrigatório em cinco etapas: avaliação, diagnóstico, planejamento, implementação e evolução, documentadas no prontuário.
   - https://www.cofen.gov.br/resolucao-cofen-no-736-de-17-de-janeiro-de-2024/

6. **Resolução CD/ANPD 15/2024** — comunicação de incidentes relevantes à ANPD e titulares em três dias úteis; manutenção de registro do incidente por pelo menos cinco anos.
   - https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd
   - https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis

7. **Decreto 12.560/2025** — RNDS e Plataformas SUS Digital; proteção de dados, interoperabilidade e acesso contextual aos dados de saúde.
   - https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/d12560.htm

8. **Portaria GM/MS 7.495/2025** — produção assistencial da Atenção Especializada; para estabelecimentos com prontuário eletrônico, modelos como RAC e Sumário de Alta.
   - https://bvsms.saude.gov.br/bvs/saudelegis/gm/2025/prt7495_05_08_2025.html

9. **RNDS / FHIR** — modelos nacionais estruturados e interoperabilidade HL7 FHIR.
   - https://www.gov.br/saude/pt-br/composicao/seidigi/rnds/estrutura-do-projeto

10. **SBIS S-RES v5.2 — PEP Clínica/Ambulatório** — referência técnica para maturidade, NGS1/NGS2, assinatura digital, documentação estruturada, auditoria e paperless.
    - https://sbis.org.br/certificacoes/certificacao-software/manuais-e-listas-de-requisitos/
    - https://sbis.org.br/certificacao/v5.2/Requisitos_Certificacao_SBIS_PEP_ClinicaAmbulatorio_V5.2.pdf

## Estado de Goiás

A SES-GO possui estratégia estadual de Saúde Digital, Gerência de Saúde Digital e portal próprio de Guias de Implementação FHIR. A diretriz estadual é promover interoperabilidade entre prontuários públicos e privados e coordenar o Registro Eletrônico em Saúde nos municípios.

Fontes:

- https://goias.gov.br/saude/superintendencia-de-tecnologia-inovacao-e-saude-digital/
- https://goias.gov.br/saude/iniciativas-da-ses-go-no-contexto-da-rnds/
- https://fhir.saude.go.gov.br/

### SES-GO Core

O **SES-GO Core v1.1.0**, publicado como DRAFT em 26/11/2025 (conferido em 24/09/2026), define restrições mínimas e interações FHIR R4 para perfis estaduais. O ETHRA deve tratar esse guia como perfil de interoperabilidade estadual, sem transformar o modelo interno em cópia do FHIR.

- https://fhir.saude.go.gov.br/r4/core/

### Segurança SES-GO

O Guia de Segurança SES-GO v0.1.2, publicado como DRAFT em 19/01/2026 e em desenvolvimento (conferido em 24/09/2026), descreve, para troca eletrônica de dados em saúde:

- credenciamento do estabelecimento;
- autenticação/autorização de sistema;
- comunicação segura;
- assinatura digital;
- validação de assinatura;
- auditoria;
- ICP-Brasil;
- OAuth 2.0 Client Credentials;
- mTLS;
- FHIR AuditEvent;
- armazenamento append-only de eventos críticos.

Fontes:

- https://fhir.saude.go.gov.br/r4/seguranca/
- https://fhir.saude.go.gov.br/r4/seguranca/caso-de-uso-credenciamento.html
- https://fhir.saude.go.gov.br/r4/seguranca/caso-de-uso-obtencao-token.html
- https://fhir.saude.go.gov.br/r4/seguranca/assinatura.html
- https://fhir.saude.go.gov.br/r4/seguranca/caso-de-uso-registrar-auditoria.html

O guia estadual descreve assinatura avançada com FHIR Bundle + Provenance, JWS/JAdES, cadeia ICP-Brasil, revogação CRL/OCSP, LTV e TSA quando aplicável. O ETHRA ainda deve implementar e validar o adaptador compatível, além de obter certificado/provedor e credenciamento. A configuração atual não comprova adaptador pronto nem payload aceito. A aplicabilidade e a versão do guia precisam ser confirmadas com a SES-GO.

### Política de Segurança da Informação SES-GO

A Portaria SES-GO 544/2024 estabelece Política de Segurança da Informação da Secretaria e reforça LGPD, responsabilidade de usuários, proteção de recursos e comunicação de incidentes.

- https://goias.gov.br/saude/lei-geral-de-protecao-de-dados/
- https://goias.gov.br/saude/wp-content/uploads/sites/34/files/acesso_a_informacao/portarias/2024/politica-de-seguranca-da-informacao.pdf

A política da SES-GO é referência relevante para integrações com o Estado. O CEMAB deve manter política própria compatível com sua natureza jurídica e contratos vigentes.

## Rio Verde/GO

A pesquisa no portal municipal localizou evidência de uso institucional de prontuário eletrônico na rede municipal e editais de gestão de serviços de saúde exigindo sistema informatizado com prontuário eletrônico, registros dos atendimentos e procedimentos e acesso gerencial/fiscalizador pela SMS.

Fontes:

- https://www.rioverde.go.gov.br/?p=40516
- https://www.rioverde.go.gov.br/secretaria-de-saude/wp-uploads/sites/10/2021/09/Edital-CHAM-PUBL-001-2019-ORGANIZACAO-SOCIAL.pdf
- https://www.rioverde.go.gov.br/secretaria-de-saude/wp-uploads/sites/10/2021/11/RIO-VERDE-EDITAL-CH-PUBL-008-2021-UPA-vers%C3%A3o-corrigida-05-11-2021-1.pdf

Não foi localizada, nesta pesquisa, norma municipal autônoma que substitua os requisitos federais de prontuário/assinatura ou estabeleça padrão técnico próprio mais restritivo para PEP do CEMAB. Isso deve ser revisto novamente antes do go-live e confrontado com o contrato de gestão/termo de parceria do CEMAB, normas e ofícios vigentes da Secretaria Municipal de Saúde de Rio Verde, regras de regulação/faturamento municipais e eventuais exigências de integração ao sistema municipal vigente.

## Arquitetura alvo do ETHRA

### Fonte de verdade

- Patient = identidade longitudinal;
- ClinicalVisit = episódio;
- ClinicalRecord = fato/documento clínico;
- ActionSignature = evidência de assinatura;
- AuditLedgerEvent = trilha append-only encadeada por hash;
- ClinicalAccessLog = leitura/acesso ao prontuário;
- BreakGlassAccess = acesso excepcional justificado;
- ProfessionalEngagement = profissional/PJ/contrato;
- IntegrationJob = fila de interoperabilidade externa.

### Regras obrigatórias de prontuário

1. Registro assinado nunca é editado silenciosamente.
2. Correção clínica usa adendo/nova versão.
3. Registro lançado em erro é inativado com justificativa e assinatura/auditoria; não é apagado.
4. Registro retroativo preserva momento do evento, momento do registro, justificativa e autor.
5. Leitura do prontuário gera log.
6. Acesso excepcional usa break-glass com justificativa, prazo e revisão.
7. Narrativa clínica não é propagada para Billing, Finance ou Governance sem necessidade.
8. Procedimento estruturado preserva executante, vínculo, CBO, PJ e contrato.
9. Retenção e legal hold impedem descarte automático indevido.
10. Exclusão física de registro clínico oficial não deve existir na UI de produção.

## Processo de Enfermagem

Tipos estruturados alvo:

- nursing_assessment;
- nursing_diagnosis;
- nursing_plan;
- nursing_implementation;
- nursing_evolution;
- nursing_annotation.

Diagnóstico e planejamento/prescrição de Enfermagem devem ser restritos ao enfermeiro. O sistema não deve gerar diagnóstico, prescrição ou classificação clínica automaticamente sem política clínica validada.

## Paperless Gate

O modo paperless deve permanecer bloqueado até que todos os gates críticos estejam atendidos.

### Software / implementação interna

- prontuário longitudinal;
- imutabilidade;
- adendo;
- inativação por erro;
- registro retroativo;
- auditoria de leitura/escrita;
- break-glass;
- Processo de Enfermagem;
- retenção/legal hold;
- resposta a incidentes;
- mapeamento FHIR/RNDS/SES-GO;
- exportação e portabilidade.

### Dependências externas

- certificados ICP-Brasil;
- módulo/provedor de assinatura digital NGS2;
- CRL/OCSP/LTV/TSA conforme política adotada;
- credenciamento SES-GO;
- credenciamento/homologação RNDS;
- eventual certificação/auditoria SBIS;
- política institucional aprovada, Comissão de Revisão de Prontuários e decisão formal de go-live.

## Princípio de segurança

Nenhum botão administrativo isolado pode transformar o ETHRA em paperless. O estado oficial deve ser consequência de requisitos comprovados.

PAPERLESS_MODE permanece false até conclusão dos gates.
