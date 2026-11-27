# Wareline W1/W2 → ETHRA: implantação de jornadas hospitalares

## Base de decisão e fotografia inicial

**Data:** 22/09/2026. **App existente:** ETHRA Governança, `6a9ff99e32235f3b1cc25f96`.

O usuário autorizou implementar os complementos, substituindo a orientação anterior de apenas planejamento. A referência documental efetivamente disponível nesta sessão foi **ETHRA-x-Wareline-mapeamento-consolidado.pdf**, 12 páginas, consolidando W1 e W2. Os arquivos originais `wareline-mapeamento-para-ethra.md` e `wareline-fluxos-ampliados-para-ethra.md` foram citados pelo PDF, mas não recuperados separadamente na busca desta sessão. Não atribuir ao agente inspeção direta do Wareline ou execução das suas transações.

A classificação do PDF foi preservada: **tela aberta**, **item visto no menu**, **descrição de capacidade** e **proposta funcional** não constituem a mesma evidência. As setas entre módulos nas páginas 7–9 são propostas de evolução do ETHRA, não prova de integração técnica no Wareline. A implementação usa o código e os dados-modelo do ETHRA; não copia código, cadastro ou conteúdo clínico do Wareline.

O ponto inicial `e9b7d7c4627d4bfcc9820c621ef6462c93a1148a` já continha scaffolds de agenda, atendimento, guias, cirurgia/leitos e ativos vindos da outra conversa. Foram aproveitados, mas não considerados homologados. Antes da consolidação, as telas ainda não estavam integradas às rotas principais e os gateways precisavam de restrições de contexto, validação de referências e tratamento de estados. As caixas de entrada setoriais previamente entregues e os fluxos de Protocolo, Compras, Contratos, Estoque e Financeiro foram preservados.

## Etapa 1 — Identidade e permissão antes de novas rotinas

**Base do relatório:** páginas 4 e 7; Patient e ClinicalVisit já existiam e deveriam continuar distintos.

O cadastro mestre `Patient` foi reutilizado. Agenda, guia, episódio, senha, ocupação e caso cirúrgico se referenciam por IDs, preservando organização e unidade. Não foi criado um segundo cadastro de pacientes. O modelo atual do ETHRA continua vinculando o paciente à unidade; a entrega não faz fusão MPI entre unidades nem resolve automaticamente duplicidades de identidade históricas.

Os gateways conferem sessão, usuário ativo, perfil ativo da organização, permissão da tela e da ação, Unit/Organization ativas e vínculo UserUnit. Áreas que manipulam identidade assistencial exigem adicionalmente concessão ClinicalAccessGrant vigente e adequada à rotina. A concessão `care_team` sozinha não abre uma central hospitalar inteira. Permissão de recepção não resulta em acesso automático à narrativa clínica, prescrições, contas ou outras áreas.

As novas tabelas operacionais possuem RLS direto restritivo. Usuários operam por gateways que revalidam o contexto; não recebem acesso CRUD direto por abrir a tela. As respostas de recepção/agenda usam projeções mínimas de paciente e episódio, sem copiar motivo clínico, narrativa, CPF/CNS ou prontuário integral. Buscas e consultas assistenciais operacionais registram metadados em `CareOperationEvent`, sem repetir nomes ou narrativas no evento de auditoria.

**Dependência concreta:** configurar perfil, unidade, concessão e vínculos profissionais para cada funcionário autorizado. Nenhum usuário real recebeu novas permissões ou concessões durante esta implantação.

## Etapa 2 — Oferta, agenda, origem regulatória e recepção

**Evidência Wareline:** grade de agenda aberta; bloqueios, cotas e encaixes identificados em menus. **Proposta do relatório:** ligar comparecimento, senha e episódio sem redigitar a identidade.

A rota `/agendamento` inclui:

- recursos cadastrados: consultório, sala cirúrgica, sala de exame, equipamento ou outro recurso institucional;
- ofertas de horário com início/término, fuso explícito, capacidade informada, vínculo profissional opcional, abertura/bloqueio/encerramento;
- validação de conflito entre ofertas do mesmo recurso/vínculo;
- marcação vinculada ao paciente existente e à oferta;
- cota por oferta; encaixe somente com `scheduling.override` e justificativa;
- consulta por período, busca, paginação e separação entre marcações, ofertas e recursos;
- confirmação, cancelamento e ausência com estados delimitados e justificativas quando necessárias.

Uma origem `RegulationRequest` somente é vinculada se já estiver autorizada/agendada e pertencer ao mesmo paciente/unidade. O vínculo registra appointment_id, data e evento na Regulação. A recepção registra visit_id e comparecimento na mesma solicitação. Não altera `mira_status`, não declara remessa, retorno ou confirmação externa. Reagendar uma solicitação já vinculada exige conciliação explícita; não se cria automaticamente outra marcação para a mesma origem.

Em `/atendimentos`, o usuário confirma os identificadores do paciente. A ação cria ou recupera a ClinicalVisit associada àquela marcação. Referências a outro paciente, outra unidade, outro agendamento ou episódios duplicados são recusadas. O responsável/equipe inicial pode ser derivado do vínculo profissional válido, mas isso não cria uma concessão de acesso clínico.

A emissão opcional de senha usa QueueDefinition/QueueTicket/QueueEvent existentes e exige `queue.manage`. Ticket, marcação e episódio mantêm referências recíprocas. Repetições e falhas intermediárias específicas foram testadas para não duplicar atendimento nem senha. O código da senha é opaco; não representa classificação de risco nem painel público.

**Ainda parcial:** calendário gráfico completo dia/semana/mês, marcação recorrente/múltipla, remarcação automática e arbitragem universal de recursos entre todas as agendas. A implementação entregue usa ofertas e listas filtradas por período. Fuso do navegador e política institucional de agenda precisam ser validados na implantação local.

## Etapa 3 — PEP, documentos e encerramento do episódio

O botão **Abrir episódio no PEP** encaminha patientId, visitId e unitId. O PEP verifica a correspondência e solicita os dados pelas rotinas clínicas já existentes; não abre apenas o primeiro episódio do paciente por conveniência. O acesso ainda depende das regras clínicas do gateway.

Registros, assinatura, adendo, histórico e documentos clínicos existentes foram preservados. Não foi criado um editor paralelo nem uma cópia do prontuário para a recepção. A receita/documento existente não foi transformada em prova de dispensação ou administração de medicamento.

O encerramento clínico assinado pode atualizar a marcação correspondente para concluída, sem copiar o resumo clínico. Erro de projeção retorna aviso de conciliação e não é apresentado como sucesso completo. A repetição de encerramento exige autorização antes de retornar dados de episódio já encerrado. O fechamento do atendimento não libera automaticamente leito, sala ou equipamento.

**Limites:** não há nova homologação CFM/SBIS/RNDS, editor equivalente ao Wareline, novos modelos oficiais de documentos, CPOE produtivo ou circuito fechado de medicação nesta entrega. O teste de navegador validou o link para o episódio; a assinatura/fechamento foi validada em testes isolados do gateway real, não por atendimento clínico institucional na prévia.

## Etapa 4 — Guias e produção, sem confundir autorização com recebimento

**Base:** páginas 4, 5 e 8. A observação de guias/SP-SADT/APAC/AIH/TISS não comprova autorização ou transmissão executada no Wareline.

Em `/guias`, cada CareAuthorization controla um procedimento/item: paciente, episódio opcional, código, quantidade solicitada, pagador e instrumento. Novos registros começam pendentes. A decisão recebida é registrada por usuário autorizado com número, quantidade autorizada, vigência, referência documental e justificativa. Não é uma autorização concedida pelo ETHRA em nome do pagador.

`CareAuthorizationUsage` vincula a guia à produção já existente, reservando/registrando quantidade. No Faturamento, o painel **Guias → produção do episódio** verifica paciente, unidade, episódio, eventual marcação, procedimento, pagador, instrumento, data e saldo. Registro em lote, competência fechada ou obrigação financeira já encaminhada impede alteração silenciosa. O vínculo retorna a produção à validação normal; não cria uma realização clínica, não altera preços e não cria recebimento financeiro.

Revalidar produção já vinculada exige coerência com a guia; o número não pode ser trocado no cliente para escapar do vínculo. Guia com uso registrado não pode ser cancelada como se estivesse livre.

**Ainda parcial:** uma guia é representada por um item/procedimento, não por formulário oficial multiprocedimento completo. Não houve emissão de SP/SADT, arquivo APAC/AIH/TISS, processamento de retornos oficiais ou validação de convênio. Cancelamento/substituição de guia após uso requer fluxo institucional de conciliação ainda não ampliado. Quantidades sob concorrência distribuída exigem homologação adicional.

## Etapa 5 — Leitos e cirurgia

**Evidência:** mapa de leitos e agenda de sala observados; reserva, transferência, higienização, equipe, recurso e recuperação identificados em menus. **Proposta adaptada:** estados físicos rastreáveis ligados ao episódio.

`/leitos` separa disponível, reservado, ocupado, bloqueado, manutenção e higienização. Há cadastro, reserva por episódio, ocupação, transferência com duas ocupações históricas, saída e liberação após confirmação da limpeza. Um episódio não pode ganhar uma segunda ocupação ativa pelo caminho de ocupação simples. Leito reservado para outro episódio ou ainda em limpeza não é oferecido como disponível. O histórico do leito reúne registro físico, ocupações, transferências/saídas e liberação.

`/centro-cirurgico` programa caso por episódio, intervalo de tempo, sala, equipe e equipamentos. O cirurgião indicado é uma seleção explícita; o primeiro integrante da equipe não é automaticamente declarado cirurgião. Vínculos e vigências são verificados. Conflitos entre casos no mesmo período consideram sala, equipamento e identidade profissional, inclusive quando o mesmo profissional aparece com outro vínculo. Bloqueios de sala e manutenção impeditiva são reavaliados na confirmação/entrada em sala.

As transições distinguem planejamento, confirmação, sala, recuperação, conclusão e cancelamento. Motivos e confirmações humanas são registrados; nenhuma aptidão clínica, preparo anestésico ou protocolo assistencial foi inventado. O fim do caso cirúrgico não equivale a alta do episódio.

**Dependências:** cadastro real de salas/leitos, equipes, vigências e critérios institucionais de prontidão. Conflitos foram verificados no domínio de oferta e entre casos cirúrgicos; reserva universal e atômica de toda a capacidade hospitalar entre módulos permanece fora do escopo. Registros legados sem sala estruturada ou término precisam ser conciliados, não reinterpretados silenciosamente.

## Etapa 6 — Patrimônio, manutenção e suprimentos

**Base:** páginas 3, 6 e 9. A identidade do ativo e a movimentação física não substituem valorização/depreciação.

`/patrimonio` registra código único, nome, fabricante/modelo/série, localização e responsável válido na unidade. O ativo pode apontar para a unidade física de um item de recebimento já conferido e lançado: recibo, linha, produto e processo de compra ficam rastreáveis. O índice dentro da quantidade recebida impede que a mesma unidade física seja registrada duas vezes por repetição sequencial. Divergência fiscal pendente impede essa vinculação.

Transferência de localização/responsável produz histórico físico. Não gera baixa de estoque, depreciação, pagamento, lançamento contábil ou transferência entre unidades automaticamente. Os caminhos existentes Compra → recebimento → NF → estoque → ateste → Financeiro continuam sendo os responsáveis por essas operações.

`/manutencao` trata OS corretiva, preventiva, calibração, inspeção e outra categoria informada. Inclui atribuição, execução, espera por peças, conclusão/cancelamento e justificativas. Uma OS pode bloquear explicitamente o uso do ativo, tornando-o indisponível na programação cirúrgica. Concluir uma OS não libera silenciosamente o equipamento, sobretudo se houver outra OS impeditiva. A liberação é uma ação patrimonial explícita e documentada.

Planos preventivos exigem periodicidade e referência informadas pela unidade. O ciclo vencido gera OS pelo botão específico, com chave por plano/data para evitar duplicação em retry. Não foi criada tarefa de fundo ou periodicidade presumida. A conclusão de um ciclo avança a data pelo intervalo configurado.

**Preservado, não duplicado:** catálogo, requisições, estoque/subestoques, recebimento fiscal, caixas setoriais e Supply Intelligence. FEFO ampliado, vínculo produto–item contratual e outras exceções de suprimentos descritas no PDF não foram considerados automaticamente concluídos por esta entrega.

## Validação executada

A sequência integral `npm run check` retornou código 0: formatação, arquitetura, portabilidade, alvo PostgreSQL, typecheck, lint, 24/24 bundles, **406/406 testes** e build frontend. Inventário: **368 arquivos de fonte, 48 services, 129 schemas ativos e 55 rotas protegidas**. Os avisos legados e Browserslist permanecem explícitos.

Foram adicionados **70 testes** em três suítes, usando os gateways reais com persistência em memória e validação dos schemas do app. Cobrem isolamento, permissões/grants, fontes incompatíveis, dados minimizados, comando e payload, quota/encaixe, idempotência sequencial, falhas parciais específicas, vínculos de regulação/episódio/fila, guias/quantidades, recebimento/ativo, manutenção, limpeza e projeção de fechamento clínico.

A prévia isolada de navegador usou componentes, services e gateways reais, substituindo apenas identidade, transporte e banco por fixtures TEST ONLY. Dez etapas percorreram a jornada e verificaram o registro após recarga. A origem regulatória permaneceu ligada à marcação/episódio e `mira_status` permaneceu pendente. O cenário manteve **1 paciente, 1 episódio de origem agendada e 1 senha**, inclusive após repetição de recepção.

As sete páginas foram verificadas em **28 configurações**: desktop 1440×1000/celular 390×844, claro/escuro. Não houve erro JavaScript nem transbordamento horizontal da página nos cenários. As capturas e `report.json` foram produzidos em diretório temporário privado, não em `public/`.

```bash
npm run check
node scripts/check-hospital-operations-ui.mjs
# Playwright pode ser indicado por ETHRA_PLAYWRIGHT_MODULE.
```

A suíte de navegador impede importação do SDK real e bloqueia tráfego fora do servidor local de teste. O teste de vínculo de faturamento usa produção fictícia explicitamente semeada; não simula realização clínica verdadeira nem transmissão a um pagador. A ligação completa com a tela PEP e toda a edição documental continua exigindo testes autenticados próprios.

## O que esta validação não comprova

Não houve sessão autenticada de funcionário real na prévia hospedada, consulta/transação clínica institucional, carga, recuperação de desastre, teste de múltiplos computadores ou concorrência distribuída. Comandos com múltiplas gravações não são transações atômicas. A falha parcial é preservada e deve ser conciliada; somente as retomadas cobertas nos cenários foram demonstradas.

Não foram criados ou alterados pacientes, contratos, compras, estoque, documentos clínicos ou permissões institucionais para testar. As mudanças persistentes da implantação são código, schemas e documentação; o baseline PostgreSQL foi atualizado como artefato de preparação, sem migrar o banco.
