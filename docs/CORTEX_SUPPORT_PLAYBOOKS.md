# Cortex — playbooks de suporte

Versão: cortex-support-v1. Data-base: 2026-09-23. Aplicativo: ETHRA Governança principal.

## Contrato operacional

Pergunta → classificação → contexto autenticado → leitura autorizada → diagnóstico sustentado por evidência → orientação/remediação permitida → validação pelo usuário → encaminhamento quando necessário.
“Orientado” não significa “resolvido”. Somente feedback autenticado resolved, sem motivo de escalonamento, entra no numerador de deflexão. Falhas e casos não confirmados permanecem visíveis.

## Navegação

- Fonte: src/config/routes.jsx, permissionCatalog e rotas geradas em generatedKnowledge.ts.
- Conferir rota existente e permissão efetiva; simulação não usa privilégios administrativos.
- Exemplo: solicitação de compra começa em Protocolos → Novo protocolo → Compra.
- Oferecer somente link interno conhecido. Não criar protocolo automaticamente.
- Validação: usuário conseguiu abrir a tela e continuar.
- Escalonar somente quando a concessão requer administrador; não emitir pedido de suporte só por dúvida de navegação.

## Unidade/contexto

- Fonte: ActiveUnitContext, hostTransport, unitAccess e access.ts.
- Servidor revalida unidade solicitada contra unidades autorizadas; scopeKey inclui organização, usuário, unidade, persona, permissões e concessão clínica.
- Troca de unidade/persona remonta o Cortex, cancela respostas pendentes e remove contexto anterior.
- Orientar seletor de unidades autorizadas. Nenhuma unidade é selecionada automaticamente.
- Remediações locais disponíveis apenas se CORTEX_SAFE_REMEDIATION=true: limpar contexto ou recarregar workspace.
- Nunca afirmar que erro de outra tela foi corrigido só porque a consulta Cortex funcionou.
- Se o acesso à unidade for recusado antes de bootstrap, usar seletor/login normal; Cortex não contorna essa validação.

## Permissão

- Fonte: catálogo de permissões + rota real.
- Conferir permissão da tela e persona atual.
- Acesso à tela não implica permissão da ação nem concessão assistencial.
- Quando faltar concessão, encaminhar ao administrador com contexto mínimo. Não criar, ampliar ou simular permissões.
- Se a rota estiver autorizada, pedir o registro e a ação específica para verificar requisitos; não atribuir automaticamente culpa à permissão.

## Processo e documentação de compra

- Fonte: purchaseConfig, processConfig, secureProcessAction, PurchasePostAwardFlow.
- Selecionar processo visível pela caixa processual autorizada.
- Na etapa supplier_documents: buscar somente ProcessDocument do processo, organização/unidade e categoria purchase_supplier_document.
- Comparar tipos exigidos com documentos ativos e vencimentos. Distinguir falta, presença e validade fiscal.
- Presença de anexo não comprova regularidade do fornecedor; não inventar vencedor nem CND.
- Na etapa awaiting_attestation: consultar recebimentos posted. match_status=divergent sem review_status=accepted é bloqueio do gate fiscal existente.
- Revisão/assinatura são humanas. A ação de negócio permanece no módulo.
- Etapas sem diagnóstico implementado: informar exatamente o que não foi verificado; não dizer que o botão está liberado.

## Pagamento bloqueado

- Fonte: financialCoreGateway e financialCoreService.
- Selecionar título no Financeiro. Contexto inclui ID e filtros sem copiar anexos/dados bancários.
- Mostrar status/approval_status e origem observados.
- Emenda vinculada sem funding_destination_confirmed exige confirmação de compatibilidade da destinação antes da baixa.
- Sem parâmetros da tentativa (conta, fonte, destinação, valor, documentos), não atribuir causa definitiva a outro requisito.
- Cortex não paga, altera fonte, aprova ou assina. Encaminhar para aprovação humana quando comprovadamente necessária.

## Erro técnico transitório

- Fonte: contrato Runtime, providerResilience e hostTransport.
- Orientar atualização/repetição da leitura uma vez; ações locais opcionais ficam na allowlist.
- Não repetir mutação de negócio automaticamente.
- Não declarar integração externa indisponível sem evidência da integração.
- A versão atual não agrega um histórico global de erros de todos os gateways. Para erro de outra tela, ainda é necessário informar etapa e horário sem narrativa sensível.
- Gate admite erro reproduzível somente após tentativa segura documentada. Não produzir escalonamento automático com base apenas na palavra “erro”.
- Fallback de IA é uma degradação explícita: planejamento local, esclarecimento quando necessário, nenhum número inventado.

## Configuração/cadastro e dúvida operacional

- Fonte: configurações/schemas/docs enumerados pelo gerador.
- Pedir entidade/tarefa quando não houver correspondência. Não inferir necessidade de novo cadastro só pela pergunta.
- Dado mestre realmente ausente requer operador autorizado no módulo; Cortex não cria cadastro.
- Conhecimento não coberto deve aparecer como indisponível, sem FAQ inventada.
- Consultas operacionais de prazo/saldo/estoque/produção usam tools autorizadas e suas evidências.

## Clinical

- Fonte: clinicalGateway, ClinicalAccessGrant e ClinicalAccessLog.
- Somente fila/projeção autorizada, com finalidade care_coordination e minimização.
- Não gerar diagnóstico, dose, prescrição, classificação de risco ou decisão assistencial.
- Dúvida clínica exige profissional responsável. Break-glass nunca automático.
- Não copiar pergunta, narrativa, identidade de paciente ou episódio para pacote de suporte técnico.

## Remediação segura

Allowlist fechada: clear_context, refresh_workspace, retry_read. Flag desligada por padrão.
Execução exige mesma sessão/escopo do início. A implementação só recebe handlers locais específicos.
Ajuste de filtros e seleção de unidade permanecem controles normais da UI; não foram automatizados.
businessActions=false e clinicalActions=false são travas independentes; executor de proposal sempre rejeita nesta versão.

## Encaminhamento

Motivos aceitos: administrative_permission, master_data, external_integration, reproducible_error, human_approval, clinical_professional.
Exigir evidência; reproducible_error exige tentativa anterior. A implementação inicial emite pacotes para permissão, aprovação fiscal/financeira e dúvida clínica.
Pacote: usuário, unidade, persona, template de rota, horário, correlação, categoria/motivo, ferramentas/status/duração. Sem texto livre da pergunta, conteúdo clínico, segredo, token, anexo ou erro bruto.
Download é local. Não há envio automático de chamado, email ou mensagem.

## Métricas e verificação

system.support_metrics é restrita a administração real, nunca a simulação.
Mostra consultas de suporte, resoluções confirmadas, encaminhamentos, pendentes e duração no recorte auditado da unidade. A taxa não é objetivo para ocultar incidentes.
Testes ficam em tests/cortex-resolver.test.mjs e tests/cortex.test.mjs. A homologação usa somente leitura; testes automatizados usam fixtures isoladas.

## Compras paradas e presença registrada — v2

- “Temos compras paradas?” → process.backlog: padrão 7 dias sem movimento; setor, etapa, datas e links. Datas inválidas são desconhecidas. “E há mais de 15 dias?” conserva tipo/etapa no mesmo scopeKey.
- “Quais compras estão em cotação/aguardando documentos?” → fila em aberto na etapa correspondente. “Por que esta compra está bloqueada?” continua no Resolver contextual; não presumir causa a partir do tempo parado.
- “Temos pacientes no hospital?” → care.presence: episódios abertos, comparecimentos em atendimento e ocupações ativas. “Internados” restringe a Leitos. Registros antigos podem estar pendentes de encerramento; zero não comprova ausência física, e indicadores não são pacientes únicos.
- Somente o perfil real pode consultar presença. Não usar simulação administrativa. Negativa de acesso, falta de concessão, leitura indisponível e dados sem data têm respostas distintas.
- Desatualização do contexto → botão manual Atualizar contexto limpa conversa/referências e revalida sessão. Não altera cadastros, permissões ou registros.
- Divergência preview/live entre funções foi reproduzida na implantação. O novo Data Port usa o mesmo núcleo autorizado do gateway, com espelhos gerados e verificados; não trocar identidade nem usar uma credencial alternativa.
- Novos testes: tests/cortex-operational.test.mjs. Somente fixtures isoladas; smoke real somente leitura e auditoria técnica.

## Atesto → Financeiro — rodada noturna 3

- O diagnóstico reutiliza os predicados canônicos de secureProcessAction/purchaseAttestationPolicy.ts. O gerador sync-cortex-knowledge inclui o conteúdo e o hash no conhecimento do Cortex; alteração sem sincronizar falha em check:architecture.
- Com processo selecionado e purchase.read efetiva, consultar somente metadados de recebimentos posted, mapas approved e a cotação vinculada. Organização, unidade e processo são filtros obrigatórios; limite completo de 200 mapas/recebimentos, uma cotação. Sem anexos, notas privadas ou valores bancários.
- Explicar falta de recebimento postado, mapa sem vencedor e cotação com status diferente de selected. Se a cotação vinculada não aparece no recorte autorizado, dizer exatamente isso, sem afirmar exclusão global.
- Múltiplos mapas com datas inválidas/ausentes ou empate no mais recente tornam a seleção indisponível. Não presumir o vencedor.
- Divergência fiscal não aceita exige revisão humana; próximos passos apontam para o processo em Cotação, Recebimento ou Conferência fiscal.
- Requisitos observados presentes não liberam o botão: permissão de ação, assinatura, valores e integridade de origem permanecem responsabilidade do comando.
- Expressões de impedimento combinam ação, incapacidade/causa e referência ao registro. Exemplos: “Não consigo atestar”, “PQ não consigo enviar ao Financeiro?”, “Essa compra empacou”. Continuação “E agora?” conserva apenas contexto de workflow e o mesmo scopeKey; dúvidas de outra categoria não são convertidas artificialmente em atesto.
- A avaliação curada desta rodada contém 12 expressões de workflow e 6 controles de operação/navegação/permissão/clínica. Não representa entendimento universal.

## Impedimento de integridade ao atestar uma compra

O comando secureProcessAction faz uma conferência prévia das origens em purchaseProjectionSource.ts. Se informar referência incompatível, duplicidade, mapa vigente ambíguo ou vínculo financeiro não conciliado, manter o processo na etapa atual e encaminhar o registro ao responsável pela conciliação. Não sugerir apagar títulos, trocar unidade para contornar, repetir com outro comando ou criar novo recebimento. O diagnóstico do Cortex sobre cotação e recebimento não certifica todos os vínculos financeiros; conferir a mensagem específica do comando. Valores, origens e documentos devem ser revisados por pessoa autorizada. Essa correção exige decisão/cadastro de negócio e não pertence à allowlist de remediação automática.

## Interrupção durante atesto, assinatura ou retorno da resposta

1. Consulte o estado do processo e a correlação da tentativa original. Não afirmar que houve falha da gravação só porque a resposta não chegou.
2. O gateway reconhece comandos concluídos e recupera falhas conhecidas do atesto com o mesmo conteúdo, autor e identificador, quando a origem e o estado permanecem compatíveis. O Cortex não executa essa mutação.
3. Se o comando ainda estiver processing, não presumir que expirou nem criar outro identificador. Encaminhar a correlação ao responsável técnico para conferência da execução.
4. Se processo/origem/trilha mudou, se há duplicidade, ou se falta estado de recuperação em comando legado, preservar registros e escalar para conciliação. Não excluir obrigação, assinatura ou auditoria.
5. Retentativa não oferece garantia de transação entre servidores. O suporte precisa distinguir estado concluído, falha recuperável, processamento incerto e inconsistência de origem.

## Atesto interrompido ou sem confirmação — rodada noturna 6

1. Abrir a compra na unidade e com o acesso real autorizado do responsável. A interface consulta a situação sem reenviar atesto.
2. Se concluída, atualizar o processo. Não repetir a operação por falta de atualização visual.
3. Se retomável, o próprio responsável pode escolher Retomar a mesma tentativa; o servidor repete validações e usa o mesmo identificador. O Cortex não executa essa ação.
4. Se em processamento, conferir novamente; não iniciar novo identificador. Se persistir sem confirmação, escalar com identificação, unidade, processo e horário, sem conteúdo fiscal ou clínico desnecessário.
5. Se origem mudou, há outro autor, histórico incompatível ou tentativa ausente com etapa alterada, solicitar conciliação. Não limpar o recibo para contornar o bloqueio.
6. Se o armazenamento da sessão não estiver disponível, o novo atesto não é enviado. Restabelecer a sessão/navegador antes de tentar; nunca declarar execução sem recibo confirmado.

A retomada foi verificada em fixtures com perdas de resposta e interrupções, incluindo recarga e nova sessão. Ainda requer homologação visual/hospedada em ambiente de teste apropriado; não avançar compra real apenas para validar. processing abandonado e exclusividade entre instâncias continuam dependências explícitas.

## Acesso clínico bloqueado — rodada noturna 16

1. Interpretar a intenção de acesso separadamente da decisão clínica: “não consigo abrir/salvar a prescrição” é suporte de acesso; “qual dose/prescreva/diagnóstico clínico” continua dependendo do profissional.
2. Confirmar sessão/unidade/persona e simulação. “Visualizar como…” não personifica profissional; orientar retorno ao perfil real, sem conceder acesso.
3. Conferir permissão da tela e concessões reais vigentes da organização/unidade/usuário, incluindo papel e escopo. Cargo administrativo não substitui concessão. Cadastro não autoriza narrativa; auditoria não autoriza autoria clínica.
4. Se a concessão estiver ausente ou incompatível, explicar o fato e encaminhar para avaliação administrativa. Link para Administração → Acessos clínicos somente quando a rota é autorizada.
5. Se houver grant compatível, não afirmar liberação do paciente ou da operação: vínculo de equipe, autoria, categoria profissional, estado e validações do registro continuam a cargo do gateway. Solicitar somente erro técnico, sem nome, CPF ou narrativa.
6. “E agora?”, “Como resolvo?” e “Qual o próximo passo?” retomam a intenção de acesso/unidade no mesmo scopeKey. Troca ou revogação de contexto impede reutilização.
7. Consulta limitada a 101 metadados para detectar excesso de 100 concessões. Excesso produz diagnóstico incompleto e revisão administrativa; nunca declarar grant ausente a partir de leitura parcial.
8. Nenhum prontuário é aberto para explicar acesso. O registro selecionado é descartado dessas consultas de suporte e dos replays equivalentes; a sintaxe da referência ainda é validada. Escalonamento mantém pacote mínimo, sem pergunta original nem ID de paciente.

A evidência factual é a sessão/concessão revalidada; a orientação deriva da política clínica espelhada automaticamente com hash. São 12 variações curadas de intenção de acesso, 4 recusas clínicas e 4 continuações avaliadas nesta rodada, não prova de compreensão universal. Não há concessão, assinatura ou break-glass automático.

## Agenda, guias, leitos ou cirurgia bloqueados — rodada 20

1. Conferir unidade e perfil real. Simulação não permite consultar identidades ou executar operação assistencial.
2. Conferir permissão da área e, para comando, sua permissão de escrita. Exigir concessão vigente na organização/unidade com papel e escopo compatíveis; grant de faturamento com escopo unit não substitui concessão clínica.
3. Cadastro usa registration/registration com tela cadastral clínica ou atendimento; regulação e faturamento usam os pares próprios e a tela de origem, somente nas áreas correspondentes. Autoria/unit pode operar se houver permissão da área; auditor/unit pode consultar, mas não comandar; care_team/audit não liberam balcão hospitalar amplo.
4. Admin conserva administração global, mas precisa da concessão real para os dados identificáveis. Listagem assistencial vazia pode significar ausência de unidade habilitada, não ausência de unidades no hospital. Encaminhar ao responsável administrativo para avaliar o acesso; nunca criar concessão pelo Cortex.
5. Excesso de grants significa recorte de autorização que requer revisão, não ausência de autorização nem falha de capacidade de funcionários. A consulta selecionada limita a 100/unidade; listagem limita a 1.000 no conjunto.
6. Comando anteriormente concluído não dispensa acesso atual. Não repetir com novo ID nem sugerir break-glass para contornar revogação.
7. Contagem agregada de presença pode continuar disponível sem acesso identificável, por ter política distinta e auditoria mínima. Não usar esse resultado para afirmar acesso a paciente ou decisão clínica.

Essas orientações documentam a proteção dos gateways; não representam novas tools de remediação nem compreensão automática irrestrita do Cortex. Escalonar com unidade, rota, horário e erro mínimo, sem nome/CPF/narrativa do paciente.

## Histórico ou projeção operacional indisponível — rodada 23

As leituras history e cortex_projection de careOperationsGateway exigem a concessão real já descrita para cada área. Após a leitura minimizada, precisam registrar a auditoria antes de devolver dados. Falha de auditoria retorna indisponibilidade de consulta; não orientar a repetir um comando de negócio, criar grant fictício ou simular administrador.

Recorte acima de 2.000 registros, referência incompatível ou páginas duplicadas não são lista vazia nem total parcial. Solicitar revisão do recorte e do acesso. O histórico operacional mostra metadados de autoria/data/ação/situação e inclui ocupações vinculadas ao leito, com orçamento total compartilhado. Textos livres de justificativa, references brutas e command_id não são devolvidos por essa consulta. Registros originais são preservados; esta interface não substitui o acesso autorizado ao documento de origem.
