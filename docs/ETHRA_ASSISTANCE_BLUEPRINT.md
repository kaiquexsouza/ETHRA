# ETHRA — Blueprint Assistencial Enterprise

**Revisão:** 21/09/2026  
**Domínios:** Clinical, Regulação, Billing  
**Status:** blueprint evolutivo; módulos assistenciais seguem em homologação

## Princípio

O usuário não deve trabalhar pensando na estrutura interna do banco. Cada workspace responde a uma pergunta operacional:

- Clinical: **Quem precisa de mim agora?**
- Regulação: **Quem está parado, por quê e qual é a próxima ação?**
- Billing: **O que impede esta produção de avançar?**

## 1. ETHRA Clinical

### 1.1 Home Clínica — IMPLEMENTADA NESTA RODADA

**Usuário principal:** médico, enfermagem, multiprofissional, farmácia clínica conforme grant.  
**Entrada:** /prontuario.  
**Dados de origem:** ClinicalVisit, Patient, ClinicalRecord, RegulationRequest.  
**Backend:** ação clinical_home do clinicalGateway.

Worklists atuais:

- meus atendimentos abertos;
- atendimentos abertos da unidade dentro do escopo;
- episódios sem registro assinado;
- agenda visível originada da Regulação;
- resultados recentes.

Invariantes:

- respeitar ClinicalAccessGrant;
- care_team só enxerga pacientes/visitas atribuídos;
- nenhum algoritmo cria prioridade clínica;
- volume truncado é identificado como incompleto.

A busca MPI continua disponível como ferramenta lateral, mas deixa de ser o único ponto de entrada.

### 1.2 Patient 360 — EXISTENTE E PRESERVADO

**Objetivo:** identificar paciente e atendimento de forma inequívoca e mostrar contexto atual + longitudinal.

- NOW: contexto atual;
- HISTORY: timeline longitudinal;
- alergias e problemas ativos;
- sinais recentes;
- prescrições documentais;
- regulação;
- vínculo profissional.

### 1.3 Próxima vertical Clinical

Prioridade:

1. ClinicalOrder estruturada;
2. resultado associado à ordem;
3. workspace dedicado de enfermagem;
4. MedicationRequest/dispensação/administração;
5. consumo assistencial por evento → Inventory.

Não implementar closed-loop ou CDS sem validação clínica/institucional.

## 2. Central de Regulação — IMPLEMENTADA NESTA RODADA

### 2.1 Home / Worklists

**Usuário principal:** operador/regulador autorizado.  
**Entrada:** /regulacao.  
**Fonte:** RegulationRequest + RegulationEvent + Patient.  
**Backend:** ação workspace do regulationGateway.

Worklists:

- Ativas;
- Novas;
- Triagem / fila;
- Autorizadas;
- Agendadas;
- Devolvidas;
- Concluídas.

Métricas acionáveis:

- ativas;
- urgentes/emergência;
- agendamentos vencidos;
- devolvidas.

A prioridade exibida é a prioridade já registrada; o ETHRA não cria classificação clínica.

### 2.2 Detalhe lateral

Ao selecionar uma solicitação:

- paciente mínimo;
- prontuário/CNS;
- tipo;
- especialidade;
- procedimento;
- autorização;
- agenda;
- tempo na Regulação;
- próxima ação;
- resumo regulatório;
- motivo de devolução;
- preparação de integração;
- histórico RegulationEvent;
- ações válidas.

### 2.3 Máquina de estados server-side

Transições atuais:

- requested → triage | waiting | cancelled
- triage → waiting | authorized | returned | cancelled
- waiting → authorized | returned | cancelled
- authorized → scheduled | returned | cancelled
- scheduled → attended | returned | cancelled
- returned → triage | waiting | cancelled
- attended/cancelled → terminal

Metadados podem ser atualizados mantendo o mesmo estado.

### 2.4 Integração externa

MIRA/RIRA continuam **preparação interna**.

Nesta rodada o backend passou a bloquear a alteração manual para sent/confirmed quando não existe conector homologado.

### 2.5 Próxima vertical Regulação

Implementar de forma segura:

scheduled → comparecimento confirmado → ClinicalVisit

sem redigitar paciente, especialidade/procedimento, autorização e regulation_request_id.

Não confundir marcar atendido no fluxo regulatório com criar retroativamente um atendimento clínico sem confirmação operacional.

## 3. Central de Faturamento — COCKPIT POR EXCEÇÃO IMPLEMENTADO

### 3.1 Entrada

**Usuário principal:** faturista/coordenador.  
**Pergunta:** O que impede esta produção de avançar?

A competência, instrumento e pagador continuam sendo parâmetros técnicos do recorte, mas deixam de ser a única organização visual da tela.

### 3.2 Worklists acionáveis

Filtros atuais:

- Produção;
- Candidatas clínicas;
- Cadastro / vínculo;
- Contrato / tabela;
- Autorização;
- Referência SUS;
- Prontas;
- Em lote;
- Rejeitadas / glosas.

Os filtros classificam validation_errors e estados já calculados pelo Billing. Eles não criam regra de faturamento no frontend.

### 3.3 Progressive disclosure

Detalhes BPA/APAC/AIH/SIGTAP/CNES/CBO/competência/lote permanecem nas áreas técnicas. O cockpit apresenta primeiro a exceção operacional.

### 3.4 Clinical → Billing

Preservado:

ClinicalRecord procedure → candidata clínica → mapeamento contratual inequívoco → BillingEvent → validação Billing

Narrativa clínica permanece fora da fila administrativa.

## 4. Design System / aparência

### Light / Dark / System — IMPLEMENTADO NESTA RODADA

Infraestrutura:

- next-themes;
- ThemeProvider global;
- chave ethra_theme persistida;
- detecção de prefers-color-scheme;
- aplicação do tema antes do primeiro paint;
- controle no Topbar;
- ciclo Claro → Escuro → Sistema;
- tokens semânticos para success/warning/info/danger;
- camada de compatibilidade para componentes legados;
- documentos/print continuam claros.

O dark mode é uma propriedade do Design System, não um conjunto de componentes duplicados.

## 5. Fronteiras entre domínios

- Clinical registra cuidado.
- Regulação controla solicitação/autorização/agendamento.
- Billing decide faturabilidade.
- Contracts define remuneração contratual.
- Inventory controla estoque.
- Finance controla dinheiro.
- Governance recebe somente evidência adequada/minimizada.
- Privacy controla acesso e proteção.

## 6. Critério de aceite deste ciclo

- home clínica orientada a trabalho;
- Regulação orientada a worklists e estado válido;
- Billing orientado a exceção;
- Light/Dark/System global;
- nenhuma regra clínica inventada;
- nenhuma transmissão RNDS/MIRA simulada como oficial;
- testes isolados;
- npm run check verde;
- checkpoint final.
