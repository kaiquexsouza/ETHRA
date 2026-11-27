# Simplificação de interface — ETHRA

## Escopo

Incremento de experiência de uso em 15/09/2026. Não é limpeza de banco: nenhum processo, contrato, cadastro, anexo, assinatura ou registro clínico foi excluído por esta implementação. Os gateways, schemas, serviços de persistência e regras de autorização não foram alterados nesta etapa. O LAB continua aposentado.

O pedido foi reduzir páginas longas e complexas. O trabalho mudou composição, descoberta de tarefas, formulários sob demanda e listas, em vez de apenas diminuir fontes ou esconder informação importante. A ordem das tarefas é uma hipótese de design a validar com usuários reais; não foi medida produtividade do Rogério.

## Referências e decisões

Fontes consultadas em 15/09/2026. Elas orientam decisões de design; não certificam o ETHRA.

| Fonte                                         | Princípio utilizado                                                                                              | Aplicação nesta entrega                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Nielsen Norman Group, Progressive Disclosure  | Exibir o essencial primeiro; opções especializadas devem ter acesso claro                                        | Referências técnicas, manutenção e detalhes separados da listagem operacional                             |
| Nielsen Norman Group, 10 Usability Heuristics | Consistência, visibilidade do estado, linguagem próxima da tarefa, prevenção de erro                             | Componentes comuns, estados de carregamento, busca de telas e confirmação ao sair de tarefas editadas     |
| NHS, Tabs                                     | Abas para seções relacionadas em sistemas de uso recorrente; evitar dividir informação que precisa ser comparada | Contratos e prontuário por tarefa, com indicadores/identidade/alertas fora das abas                       |
| GOV.UK, Tabs e Details                        | Simplificar antes de recolher; títulos claros; não usar abas como roteiro obrigatório                            | Seções curtas e detalhes secundários identificados, sem recriar todos os fluxos como um assistente rígido |
| W3C, Dialog Modal Pattern e WCAG 2.2          | Nome acessível, foco no diálogo, teclado, saída visível, foco retornando à origem                                | Painel lateral modal, menu móvel, pesquisa de telas, foco visível e preferência de movimento reduzido     |

URLs das fontes:

- https://www.nngroup.com/articles/progressive-disclosure/
- https://www.nngroup.com/articles/ten-usability-heuristics/
- https://service-manual.nhs.uk/design-system/components/tabs
- https://design-system.service.gov.uk/components/tabs/
- https://design-system.service.gov.uk/components/details/
- https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- https://www.w3.org/WAI/WCAG22/quickref/

## Alterações entregues

### Navegação comum

Menu lateral de 240 px, grupos recolhíveis e seção da rota atual aberta automaticamente. Rótulos encurtados sem alterar caminhos/permissões. Busca de telas por nome com Ctrl+K/Cmd+K, limitada às opções do perfil; não consulta pacientes, anexos ou conteúdos de registros. Topo sem duplicação do nome da unidade. A contagem de vencimentos reutiliza os dados carregados em vez de repetir a mesma leitura a cada troca de unidade.

Menu móvel modal com navegação de teclado. Link para pular ao conteúdo, foco visível e tratamento de `prefers-reduced-motion`. Não há afirmação de conformidade WCAG integral.

### Faturamento

Áreas Produção, Conferência, Lotes e Bases e arquivos. A listagem não renderiza o formulário de captura nem os formulários de correção de todos os registros. Novo lançamento abre tarefa lateral explícita. Detalhes/correção abrem por registro. Profissional, PJ, especialidade, quantidade/valor e pendências mantêm sua identificação; filtros e lógica de montagem permanecem.

A conferência e a área técnica só montam ao serem visitadas pela primeira vez. Não são executadas antecipadamente só para preencher a tela inicial. O bloqueio de envio oficial fica visível fora das abas. Dados derivados (CBO/CNS e referência BPA) não aparecem como campos a redigitar; a identificação permanece no resumo do profissional. Nenhuma regra de cálculo ou preenchimento do servidor foi alterada.

### Processos de Compras/Contratação

Etapa atual, Solicitação, Andamentos, Fluxo e controles. Aprovações, retornos, correções, cotações e contratação continuam usando os mesmos componentes/handlers condicionados às permissões. Etapa, status e prioridade estão no resumo visível. Exclusão administrativa fica em controles, com as confirmações originais.

### Contratos vigentes

Resumo, Pagamentos, Contrato e documentos, Aditivos. Valores, status e vigência ficam disponíveis sem alternância para comparação. Nova competência e novo aditivo são tarefas laterais, não formulários que alongam toda a página. Histórico, anexos privados e cálculos permanecem intactos.

### Prontuário

Registros, Atendimentos e Novo registro. Identificação do paciente, atendimento em consulta e alergias registradas no episódio permanecem visíveis. Ausência de registro de alergia não é apresentada como ausência de alergias. O cadastro de paciente e a abertura de atendimento são tarefas explícitas. Acesso excepcional fica identificado, com justificativa e auditoria originais.

Rascunho do registro preservado em memória ao trocar abas. Troca de paciente/atendimento/unidade/tipo pergunta antes de descartar um rascunho preenchido. O navegador é avisado ao recarregar/fechar com rascunho. Isso não é salvamento automático nem garantia de recuperação após perda de sessão. Não foram implementados todos os bloqueios possíveis de navegação interna. Homologação e bloqueio de escrita em episódio encerrado permanecem.

### Regulação, Almoxarifado, cadastros e Governança

Regulação prioriza fila com pesquisa/situação/prioridade; criação abre em painel. Preparação de integração é secundária, sem esconder prioridade do pedido. Cancelamento pede confirmação; cancelar a pergunta de autorização não deve prosseguir com a ação.

Almoxarifado mantém áreas funcionais; seletor de área em telas menores. Estoque, produto, movimento e requisição abrem sob demanda. Saldos, validade e alertas não foram removidos. Governança e Privacidade deixam os formulários de criação atrás de ações explícitas. Cadastros de fornecedor/contrato usam o mesmo padrão lateral.

Catálogo mantém busca, competência e especialidade; filtros adicionais estão identificados, com aviso quando ativos. Diagnóstico/recarga ficam na área de manutenção. Componentes financeiros continuam lado a lado na tabela, inclusive zero e não carregado; explicações detalhadas ficam disponíveis por linha.

### Listas

Paginação de registros já carregados em processos, protocolos, contratos, fornecedores, faturamento, andamentos, pagamentos, aditivos, resultados de pacientes, registros clínicos, produtos e movimentos. O catálogo reduz a quantidade por página. Os limites de consulta existentes no backend não foram ampliados: contagens de paginação não são prova de varredura integral do banco.

## Componentes de manutenção

- `WorkspaceTabs`: abas Radix, ativação manual por teclado, primeira montagem sob demanda e preservação do conteúdo visitado na memória. Não implementa persistência da aba na URL.
- `TaskDrawer`: tarefa modal com título, descrição, foco inicial, restauração de foco, bloqueio de fechamento durante gravação, confirmação por alterações de campos e aviso antes de descarregar a página.
- `TaskAction`: reutiliza o formulário/handler existente, sem criar caminho alternativo de gravação.
- `PageNavigation` e `usePagination`: paginação delimitada; não removem registros da fonte.
- `PageFinder`: busca apenas rotas permitidas e conhecidas.
- `workspaceUX.js`: normalização de busca, paginação e visibilidade de navegação. Não substitui autorização de servidor.

## Validação isolada de interface

O cenário em `tests/ui-offline` usa componentes e services reais com substituição explícita do cliente Base44 e do contexto de sessão. Todas as entidades são fixtures fictícias em memória, com prefixo DEMO UX. Nenhuma credencial é carregada. Requisições de navegador para fora do servidor loopback são bloqueadas. Métodos de gravação dos fixtures lançam erro e nunca acessam banco real.

O script inspeciona 14 rotas em duas dimensões (1440×900 e 390×844), verifica erros JavaScript, transbordamento horizontal e gravações; também realiza 18 cenários de interação: foco/teclado, fechamento com e sem rascunho, busca, menu móvel, paginação, carga sob demanda, contexto clínico e formulários explícitos. Resultados e capturas ficam em diretório temporário local, não em `public/`.

Para executar em ambiente com Playwright e Chromium instalados:

```bash
npm run check
npm run check:ui
```

O Playwright é opcional e não foi incluído como dependência produtiva. Nesta revisão foi instalado em diretório temporário; o caminho pode ser indicado sem mudar o projeto:

```bash
npm install --prefix /tmp/ethra-ux-browser playwright --no-audit --no-fund
/tmp/ethra-ux-browser/node_modules/.bin/playwright install --with-deps chromium
ETHRA_PLAYWRIGHT_MODULE=/tmp/ethra-ux-browser/node_modules/playwright npm run check:ui
```

Instalar navegador/dependências exige permissões adequadas. O comando não publica a aplicação, não abre um runner de simulação hospitalar e não serve arquivos fora do loopback.

## Limites e próximo aceite

As verificações não equivalem a teste com Rogério, certificação de acessibilidade, teste real de leitor de tela, desempenho sob carga ou validação dos backends hospedados. Tabelas largas mantêm rolagem horizontal dentro do próprio quadro; a página inteira não deve transbordar. Documentos extensos e tarefas com muitos campos ainda podem exigir rolagem, mas deixam de ocupar todas as consultas.

Antes de liberação institucional, observar tarefas reais: localizar um lançamento por médico/PJ, lançar produção com cadastro existente, registrar pagamento, consultar um aditivo e alternar prontuário sem perder contexto. Confirmar terminologia, prioridade das ações e acessibilidade com usuários representativos. Não suprimir validações/alertas apenas para reduzir altura da tela.
