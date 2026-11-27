# ETHRA — Caixas de entrada e encaminhamento entre setores

## Entrega de 22/09/2026

A tela de cada setor administrativo passa a apresentar as solicitações que dependem dele. A implementação projeta o estado e os andamentos do Process existente; não cria um segundo pedido, não aprova solicitações e não reescreve a origem processual.

## Destinatários operacionais

| Situação atual                                                                                 | Caixa responsável                                              |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Solicitação aguardando liberação hierárquica                                                   | Protocolos / responsável de origem designado                   |
| Solicitação devolvida para correção                                                            | Protocolos / solicitante e setor de origem                     |
| Compra liberada, análise, cotação, documentos e pedido formalizado                             | Compras                                                        |
| Autorização financeira e pagamento de Compra                                                   | Financeiro                                                     |
| Aguardando entrega ou recebimento parcial                                                      | Almoxarifado                                                   |
| Atestação da entrega                                                                           | Protocolos / solicitante e setor de origem                     |
| Pesquisa de mercado, documentos, minuta, formalização, assinaturas e acompanhamento contratual | Contratos                                                      |
| Análise jurídica                                                                               | Protocolos / perfil autorizado de Jurídico                     |
| Concluído, cancelado ou reprovado                                                              | Fora das caixas pendentes; acompanhamento histórico autorizado |

A matriz acima não substitui as transições e autorizações já existentes. `processConfig.js` continua sendo a fonte das etapas e dos rótulos. `processInboxGateway/policy.ts` concentra a projeção setor/etapa, compartilhada pelas respostas de listas, contadores e leitura.

As telas integradas são Compras, Contratos vigentes, processos de contratação, Almoxarifado, Financeiro e Protocolos. As filas clínicas, regulatórias, de faturamento e títulos financeiros não vinculados a um Process não foram convertidos em pedidos administrativos por esta entrega.

## Experiência de operação

A entrada do Compras apresenta Caixa de entrada, Novas e Visualizadas. O acompanhamento do tipo de processo acrescenta Em outros setores e Encerradas. A lista exibe protocolo, assunto, solicitante, unidade, origem, responsável operacional atual, etapa e horário. A entrada não herda filtros antigos de ano/status que poderiam esconder uma nova solicitação; unidade segue o seletor institucional do topo. Busca e filtro de etapa permanecem disponíveis.

O menu lateral recebe um contador de novas solicitações ao lado do nome do setor. Uma chegada abre um popover ao lado do setor no desktop, sem roubar foco automaticamente. No celular, o aviso usa o botão de caixas de entrada no topo. O aviso fecha após dez segundos ou por comando do usuário e pode ser aberto novamente pelo contador. As cinco chegadas mais recentes aparecem no resumo; a tela do setor mantém paginação da lista completa carregada.

A fonte de dados é compartilhada no shell por React Query: uma consulta para todas as caixas autorizadas, não uma consulta por botão ou setor. Há atualização automática a cada 30 segundos com o aplicativo ativo, atualização ao recuperar foco e invalidação local após `signedProcessMovement` concluído. Erros usam intervalo de 60 segundos e mensagem funcional; não são exibidos como caixas vazias ou contadores confiáveis. Não é uma assinatura WebSocket nem promessa de entrega instantânea.

## Nova solicitação versus tarefa ainda pendente

Abrir a lista ou fechar o popover não marca os pedidos como lidos. O marcador de leitura é executado somente quando o detalhe do processo carregou e seu último andamento corresponde à versão exibida na caixa de entrada.

`ProcessInboxReceipt` registra organização, unidade, processo, usuário autenticado, setor, chave do encaminhamento e data/hora da visualização. A leitura é individual: um funcionário visualizar não retira o aviso dos demais. O registro não representa assinatura, aprovação, ateste, aceite do objeto ou conclusão de tarefa.

Uma solicitação visualizada permanece em Caixa de entrada / Visualizadas até a etapa deixar aquele setor. Comentários, documentos e progressão dentro do mesmo setor não disparam um novo aviso de chegada. Uma devolução seguida de novo encaminhamento recebe uma nova chave e pode voltar a aparecer como Nova.

As chaves usam o Process e a evidência de movimentação assinada. Registros históricos sem essa evidência usam a abertura original como fallback. A confirmação de leitura antiga é recusada quando o encaminhamento atual já mudou.

## Segurança e dados

`processInboxGateway` revalida a sessão, usuário ativo, perfil ativo e organização, unidades ativas e UserUnit ativo em cada consulta e confirmação. A identificação do usuário que visualizou vem da sessão, não do payload do navegador. O cliente não pode fornecer permissões efetivas; a exceção é a prévia restritiva de perfil para um administrador real, sem escrita de recibos de leitura.

As listas e contadores respeitam o mesmo conjunto de registros autorizado. Notificações não carregam descrição integral, documentos, valores financeiros, narrativas clínicas ou snapshots completos dos andamentos. Process e documentos permanecem protegidos pelas regras e gateways já existentes.

Rotas de detalhe equivalentes foram adicionadas dentro dos grupos de permissão de Compras, Contratos, Financeiro e Almoxarifado, para não exigir artificialmente acesso à tela geral de Protocolos. Essas rotas reutilizam o detalhe original e não removem suas restrições de dados nem concedem poderes de decisão.

A leitura da caixa é paginada no servidor em lotes de 250; o limite de segurança é de 5.000 registros por coleção e 30.000 andamentos. Exceder o limite resulta em erro explícito, nunca em contagem parcial silenciosa. Consultas são sequenciais para reduzir pico de requisições.

Recibos são imutáveis por usuário e encaminhamento. Retry sequencial é idempotente. Eventuais duplicatas concorrentes são desconsideradas pelo conjunto de chaves de leitura; não há afirmação de exclusividade transacional distribuída na plataforma.

Nenhum processo, contrato, documento, paciente ou dado de estoque institucional foi criado ou alterado para implementar ou testar esta entrega. Foi criado o schema de leitura e atualizado o código. O modelo PostgreSQL foi regenerado como artefato de preparação, sem migrar o banco institucional.

## Validação e reprodução

`tests/process-inbox.test.mjs` cobre 28 cenários isolados com o gateway real e persistência em memória: destino por etapa, liberação de origem, devolução/reenvio, leitura por usuário, idempotência, falsificação de usuário/permissões, separação por organização/unidade, revogações, simulação administrativa, paginação e integração das telas.

A revisão de navegador usa `scripts/check-sector-inbox-ui.mjs`, com componentes reais, sessão e service fictícios. O script bloqueia importação do provider e requisições externas. Foram executados desktop 1440×900 e celular 390×844, em tema claro e escuro, cobrindo chegada, posição do popover, ausência de overflow horizontal da página, leitura no detalhe, manutenção da pendência, novo encaminhamento, troca de unidade, falha de atualização e ausência de erro JavaScript.

```bash
npm run check
# Opcional, com Playwright e navegador instalados em ambiente de teste:
ETHRA_PLAYWRIGHT_MODULE=/caminho/para/playwright node scripts/check-sector-inbox-ui.mjs
```

A validação isolada não comprova a sessão hospedada de usuários reais, concorrência entre computadores, entrega em tempo real, revisão formal de acessibilidade ou homologação dos fluxos assistenciais. O detalhe usado na suíte de navegador simula somente o carregamento concluído; não executa o ciclo inteiro de aprovação/recebimento/pagamento na base institucional.
