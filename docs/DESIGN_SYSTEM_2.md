# ETHRA Design System 2.0

**Revisão:** 22/09/2026

## Objetivo

Evoluir a interface do ETHRA de CRUD funcional para uma experiência enterprise hospitalar moderna, mantendo densidade operacional, segurança, acessibilidade e portabilidade.

As bibliotecas Origin UI, Cult UI, Skiper UI e Originkit são usadas apenas como benchmark de padrões de interação. O ETHRA não depende delas como identidade visual e não copia telas proprietárias.

## Princípios

1. **Context-first:** mostrar o que está acontecendo e qual é a próxima ação.
2. **Exception-first:** destacar pendências, divergências e riscos antes de histórico encerrado.
3. **Progressive disclosure:** contexto adicional sem obrigar troca de página.
4. **Densidade adequada ao ERP:** tabelas e worklists continuam centrais.
5. **Motion com função:** animação orienta espaço/contexto; não decora decisão crítica.
6. **Reduced motion:** toda animação respeita preferência do sistema.
7. **Sem dependência de cor:** status críticos combinam texto, ícone e estado.
8. **Provider-neutral:** componentes ficam em `src/components/ethra/` e não conhecem Base44.

## Componentes internos

### EthraMotion

`EthraReveal` e `EthraPresence`.

Usar para entrada de contexto, empty state e mudança de painel.

Não usar para alergia, prescrição, administração de medicamento, aprovação, pagamento ou ação destrutiva.

### EthraEmptyState

Estado vazio com contexto e, quando aplicável, uma próxima ação. Nunca usar um zero/empty state para mascarar falha de backend.

### EthraNextAction

Bloco orientado à ação seguinte.

Exemplo Clinical:

- Paciente sem atendimento → Abrir atendimento.
- Atendimento sem avaliação inicial → Registrar avaliação inicial.
- Atendimento com avaliação → Nova evolução.

### EthraProcessStepper

Representa etapa real do workflow a partir das configurações centrais de Process. Não altera estado e não permite pular etapas.

### EthraSectionHeader

Cabeçalho de workspace interno, com densidade menor que o PageHeader global.

## Command Center

O antigo “Buscar tela” evoluiu para **ETHRA Command Center** (`Ctrl/Cmd + K`).

Primeira versão permite:

- navegar por módulos permitidos;
- nova Compra via Protocolo;
- nova Contratação via Protocolo;
- abrir Clinical;
- abrir Recebimentos;
- abrir Financeiro.

A busca respeita permissões existentes e não procura PHI/pacientes nesta fase.

Busca clínica global só deve ser adicionada futuramente com gateway, finalidade e grants adequados.

## Clinical

O workspace possui uma próxima ação explícita:

1. abrir atendimento;
2. registrar avaliação inicial;
3. continuar evolução.

NOW/HISTORY continuam sendo conceitos próprios do domínio. A modernização não altera assinatura, grants ou decisão clínica.

## Almoxarifado

Recebimentos usa:

`Aguardando entrega → Recebimento → Aguardando ateste → Financeiro → Pago`

como orientação visual.

O stepper é representação do estado real e não executa transição.

Deep-link `/almoxarifado?tab=receipts` abre diretamente a Central de Recebimentos para usuários autorizados.

## Financeiro

Cards e empty states ganharam linguagem visual consistente.

A regra permanece:

- worklist aberta primeiro;
- histórico pago somente quando solicitado;
- ação financeira sem animação chamativa.

## Tabs e drawers

WorkspaceTabs utiliza uma superfície única compacta e horizontalmente rolável.

TaskDrawer possui transição espacial discreta.

A preferência `prefers-reduced-motion` neutraliza animações e transições globalmente.

## Regras para novas telas

Antes de criar UI nova:

1. verificar se existe componente em `components/ethra`;
2. reutilizar tokens;
3. usar StatusBadge para status;
4. não hardcodar cor sem necessidade;
5. não instalar biblioteca visual inteira para um componente;
6. adaptar padrões externos ao ETHRA;
7. manter Light/Dark/System;
8. testar responsividade e teclado.

## Próximos componentes candidatos

- EthraWorklist;
- EthraTimeline;
- EthraFilterBar;
- EthraFileDropzone;
- EthraSplitPanel;
- EthraSkeleton;
- EthraMetric;
- ClinicalPatientHeader consolidado.

A criação deve ocorrer somente quando existir reutilização real em mais de um fluxo.
