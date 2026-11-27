# ETHRA — Benchmark funcional de HIS/PEP

**Revisão:** 21/09/2026  
**Escopo:** ETHRA Clinical, Regulação Assistencial e Faturamento

## Objetivo

Este documento registra padrões funcionais observados em documentação pública de HIS/PEPs maduros e em fontes oficiais brasileiras. O objetivo é orientar decisões próprias do ETHRA; não reproduzir telas, textos, código ou workflows proprietários.

Uma função de produto comercial é tratada como **benchmark de experiência/arquitetura**. Uma regra SUS/RNDS só é tratada como **regra oficial** quando sustentada por fonte governamental aplicável.

## Fontes principais consultadas

### Philips Tasy EMR

- Philips, material público do Tasy EMR: https://www.philips.com/c-dam/b2bhc/br/marketing/tasy_my_companion.pdf
- Philips, visão pública de processos Tasy: https://www.philips.com/a-w/about/news/archive/standard/news/press/2018/20180726-st-andrews-toowoomba-hospital-first-in-australia-to-install-philips-next-generation-emr-solution.html

Padrão observado: plataforma integrada cobrindo fluxo clínico, administração do paciente, revenue cycle, financeiro, inventário/suprimentos e reporting. O valor arquitetural para o ETHRA é a continuidade entre domínios, e não qualquer tela específica.

### MV / SOUL MV

- SOUL MV Hospitalar: https://mv.com.br/solucao/soul-mv-hospitalar
- Segmento hospitalar: https://mv.com.br/pt/segmento/hospitalar
- Material público sobre suprimentos integrados: https://mv.com.br/blog/gestao-de-suprimentos-40-como-o-rastreamento-de-insumos-evita-o-desperdicio-operacional

Padrão observado: integração entre assistência, faturamento, materiais e demais processos, com controle de faturamento, gestão de materiais e mobilidade. É uma referência estrutural importante por estar mais próxima da realidade hospitalar brasileira.

### MEDITECH Expanse

- Expanse: https://ehr.meditech.com/ehr-solutions/meditech-expanse
- Expanse for Nurses: https://ehr.meditech.com/ehr-solutions/expanse-for-nurses

Padrões observados:

- visão longitudinal dentro do próprio workflow;
- busca em informação estruturada e não estruturada;
- personalização por profissional;
- mobilidade;
- enfermagem com experiência própria;
- documentação no ponto de cuidado;
- handoff e tarefas dentro do contexto assistencial.

Decisão ETHRA: priorizar contexto, worklists e longitudinalidade em vez de transformar o prontuário em uma coleção extensa de abas.

### Oracle Health EHR

- Guia do EHR: https://docs.oracle.com/en/industries/health/oracle-health-ehr/
- Orders: https://docs.oracle.com/en/industries/health/oracle-health-ehr/ehrug/orders.html
- Medication Administration: https://docs.oracle.com/en/industries/health/oracle-health-ehr/ehrfg/medication-administration.html
- Timeline: https://docs.oracle.com/en/industries/health/oracle-health-ehr/ehrfg/timeline.html

Padrões observados:

- experiência por papel;
- agenda, ordens, resultados, problemas, visitas e timeline no contexto do profissional;
- área "Needs Attention" para trabalho pendente;
- ordem separada de execução;
- administração de medicamento tratada como tarefa assistencial própria;
- barcode/override documentado na administração de medicamentos.

Decisão ETHRA: adotar **exception-first UX** e separar, no futuro, ordem → execução → resultado. Barcode/closed-loop permanece futuro e depende de homologação institucional.

### Epic

- Access & Revenue Cycle: https://www.epic.com/software/access-and-revenue-cycle/
- Open Epic / referral data model: https://open.epic.com/EHITables/GetTable/REFERRAL.htm

Padrões observados:

- scheduling integrado;
- referral management e autorização;
- fechamento de loop entre referência, autorização e atendimento;
- revenue cycle conectado à jornada de acesso.

Decisão ETHRA: Regulação deve ser uma fila operacional com autorização/agendamento/pendência e desembocar em ClinicalVisit sem redigitação. Isso é direção de produto, não cópia do modelo Epic.

## Fontes oficiais brasileiras

### RNDS / FHIR

- Ministério da Saúde — Estrutura do Projeto RNDS: https://www.gov.br/saude/pt-br/composicao/seidigi/rnds/estrutura-do-projeto
- Guia de Implementação FHIR: https://rnds-fhir.saude.gov.br/
- Guia RNDS: https://rnds-guia.saude.gov.br/

A RNDS é a infraestrutura nacional de interoperabilidade. A documentação oficial descreve FHIR e modelos como RAC, REL e RIRA, além de serviços e processos de integração/credenciamento.

**Regra ETHRA:** preparar adapters e mapeamentos; nunca apresentar o sistema como integrado à RNDS sem implementação, credenciamento/homologação aplicável, testes e autorização institucional.

### SIA / BPA

- Portal do SIA: https://wiki.saude.gov.br/sia/index.php/Portal_do_SIA
- BPA: https://wiki.saude.gov.br/sia/index.php/BPA
- Downloads BPA: https://sia.datasus.gov.br/documentos/listar_ftp_bpa.php

Em 21/09/2026 o portal de downloads lista, entre outros artefatos, o layout de exportação BPA atualizado em 09/07/2026. A documentação pública reforça a centralidade de CNES, competência, profissional, procedimento, críticas e tratamento explícito de registros com erro.

**Regra ETHRA:** detalhes técnicos permanecem no domínio Billing, mas a home operacional deve priorizar exceções acionáveis.

## Síntese por módulo

### Clinical

Padrão convergente entre Tasy, MV, MEDITECH e Oracle:

1. registro longitudinal;
2. informação relevante dentro do workflow;
3. experiência orientada ao papel;
4. tarefas/pendências;
5. ordens/resultados/medicação como fluxos próprios;
6. integração ao restante da operação.

**Decisão ETHRA nesta rodada:**

- home de trabalho antes da busca MPI;
- worklists reais de atendimentos;
- Patient 360 preservado;
- NOW/HISTORY preservado;
- agenda regulatória aparece na jornada clínica;
- nenhuma prioridade clínica nova é inferida.

### Regulação

Padrão convergente entre referral/authorization workflows de HIS maduros e necessidade brasileira de RIRA:

1. fila com estados explícitos;
2. pendência e próxima ação visíveis;
3. autorização e agenda no mesmo contexto;
4. histórico de transições;
5. integração futura com atendimento.

**Decisão ETHRA nesta rodada:**

- Central de Regulação por worklist;
- detalhe lateral sem abandonar a fila;
- tempo na Regulação e próxima ação;
- máquina de transições server-side;
- bloqueio de simulação de transmissão externa;
- contexto do paciente minimizado.

### Faturamento

Padrão convergente entre revenue cycle de HIS maduros e o SIA:

1. workflow integrado à origem assistencial;
2. fila por exceção;
3. dados técnicos permanecem disponíveis;
4. erro deve ser tratável sem o operador entender a arquitetura interna;
5. autorização, cadastro, vínculo e referência são causas operacionais distintas.

**Decisão ETHRA nesta rodada:**

- cockpit por exceção;
- filtros Cadastro/Vínculo, Contrato/Tabela, Autorização, Referência SUS, Prontas, Rejeitadas/Glosas;
- candidatas clínicas continuam separadas;
- filtros organizam as validações já existentes e não criam regra SUS.

## O que deliberadamente NÃO foi copiado

- layout ou identidade visual dos fornecedores;
- nomenclaturas exclusivas;
- sequência pixel a pixel;
- regras clínicas proprietárias;
- algoritmos de decisão clínica;
- modelos comerciais fechados.

## Limitações do benchmark

Documentação pública não revela todos os workflows, configurações locais ou requisitos contratuais dos produtos. Quando uma decisão não puder ser sustentada por fonte pública ou norma aplicável, ela deve ser tratada como hipótese e validada institucionalmente.

A realidade do CEMAB, SUS, OSC/OSS, médicos/PJ, contratos e recurso público continua sendo a camada de adaptação do ETHRA.
