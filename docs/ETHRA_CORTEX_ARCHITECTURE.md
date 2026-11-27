# ETHRA Cortex — arquitetura operacional e Resolver v1

Data-base: 2026-09-23. App principal: `6a9ff99e32235f3b1cc25f96`.
DEMO comercial e Cortex Lab não foram alterados. Histórico e evidências da revisão em `ETHRA_FULL_CODE_REVIEW_2026-09-23.md`.

## Fronteiras e dados

`AppLayout → CortexHostShell → CortexAssistantProvider → cortexService → ETHRA Runtime → cortexGateway → adapters/gateways de domínio`.
A UI não importa SDK, Data Port ou entities. Cada backend usa o runtime local sincronizado.
Processos usam `processInboxGateway.list_protocols`; Clinical usa `clinicalGateway.cortex_worklist`;
Billing, Regulação e Care usam suas projeções `cortex_projection`.
Metadados administrativos passam pelo adapter server-side com entidade/campos em allowlist, permissão, organização e unidade explícitas.
Não há repositório exposto ao planner, SQL livre, banco de negócio paralelo nem acesso direto arbitrário.
Isso não substitui a migração gradual dos services administrativos legados, detalhada na auditoria.

## Shell e contexto

Drawer persistente no shell autenticado, rota `/cortex` com conversa e modo apresentação neural.
Contexto inclui usuário autenticado, organização, unidade, persona/permissões, rota, referência de registro e filtros permitidos.
ActiveUnitContext remonta o provider por scopeKey; transporte compara revisão antes/depois da resposta.
Troca de unidade/persona limpa histórico, contexto, preview, último plano e respostas pendentes. Backend recalcula autorização a cada chamada.
O scope do servidor também incorpora concessão assistencial e seu escopo/role.
FinanceHub fornece título selecionado e filtros; prontuário fornece episódio pelo bridge próprio. O host reconhece rotas de processo/contrato/fornecedor.
Campos aceitos de filtro: status, dateFrom, dateTo, month, origin, titleType, page.
Filtros são contexto explícito: não são silenciosamente aplicados a toda ferramenta. A resposta declara seus próprios critérios/período.
Não há captura do DOM, narrativa da página ou conteúdo de anexo.

## Registry e orquestração

39 tools somente leitura. Cada definição declara domínio, permissão, schema de entrada/saída, sensibilidade e rota interna.
Planner determinístico e planner externo usam o mesmo catálogo validado, máximo de quatro tools e argumentos limitados.
Tools independentes executam em paralelo; preparações por entidade reutilizam Promises na mesma requisição.
Fatos e cálculos são construídos pelas tools; o modelo externo somente planeja consultas, nunca fornece números hospitalares.
Facts e linhas de tabela exigem evidenceKeys válidas. Resposta distingue fato, cálculo, orientação documentada, inferência e indisponibilidade.
Links usam rotas conhecidas. Onde não existe detalhe no router, abrem o módulo correspondente sem inventar uma rota.
Continuidade contratual envia somente último plano e scopeKey; servidor revalida os dois. Outros domínios dependem de referência selecionada.

## Consultas e limites

- Atenção agora: panorama administrativo dos domínios permitidos. Fila clínica requer pedido explícito.
- Vencimentos: contratos com data cadastrada e período informado; query contratual também conta/lista sem impor vigência futura.
- Saldo baixo: teto mensal nominal e faturamento da competência, com limite administrativo de 20%. Não representa saldo global, limite histórico específico nem produção ainda não faturada.
- Ruptura: saldo versus mínimo/reposição, histórico disponível e vínculos comprovados por IDs; ausência de vínculo não prova ausência de compra ou contrato.
- Recebimento: etapas processuais e títulos vinculados somente se autorizados; não presume custo futuro ou NF liberada.
- Obrigações: documentos/ciclos/títulos dos domínios autorizados com janela explícita.
- Processos parados: ausência de movimentação como sinal administrativo; não inventa SLA.
- Parceria: instrumento e alocações por ID; alocação não comprova execução física, pagamento ou aprovação de contas.
- Clinical: fila própria autorizada, finalidade e logs; simulação não personifica profissional.
- Billing: metadados por gateway e concessões reais.
- Resolver: navegação, unidade, rota/permissão e diagnósticos de compra/ateste/título descritos nos playbooks. Outros requisitos pedem contexto.

## Grafo e conhecimento

`domainGraph.ts`: 18 regiões, 11 domínios visuais. `knowledge.ts`: relações por campos reais.
Snapshots contêm somente fontes já retornadas; uma aresta exige ambas as pontas autorizadas e presentes.
Não há consulta adicional por expansão do grafo nem identificação por semelhança textual.
Trace de tool.result traz tool, domínio, duração, status, fontes e subdomínios; conexões só são emitidas após execução autorizada.
O visual reproduz execução confirmada, nunca chain-of-thought.
O cérebro existente continua lazy, com redução por hardware/mobile e prefers-reduced-motion; drawer não importa Three.js.
`sync-cortex-knowledge.mjs` deriva rotas, permissões, checklist e rótulos de etapas e referencia dez fontes com hashes, incluindo docs/playbooks.
A regra pura de cálculo financeiro é empacotada do service original porque funções Base44 não importam arquivos externos à própria pasta.
Check de arquitetura inclui verificação de drift desse conhecimento.

## Providers e configuração

Interface `CortexAIProvider`: deterministic/mock para testes, Native Runtime e OpenAI Responses.
Configuração exclusivamente no backend:
| Variável | Padrão / efeito |
| --- | --- |
| CORTEX_AI_PROVIDER | auto; aceita native, openai, deterministic |
| OPENAI_API_KEY | segredo opcional; auto usa OpenAI se disponível |
| CORTEX_AI_MODEL | gpt-6-astra em OpenAI; gpt_5_6_sol em Native |
| CORTEX_AI_TIMEOUT_MS | 18000; limite 1000–45000 |
| CORTEX_AI_RETRIES | 1; máximo 1 |
| CORTEX_AI_TEMPERATURE | 0; só para modelos compatíveis, não forçada em GPT-5/6 |
| CORTEX_AI_MAX_TOKENS | 2400; limite 256–8000 no OpenAI |
InvokeLLM aceita modelo, mas não temperatura/max tokens no contrato instalado; esses valores são null na configuração pública nativa.
Quando o modelo nativo é recusado por disponibilidade/contrato (400/403/404/422), tenta uma vez o modelo padrão da plataforma com a mesma identidade, sem elevar permissão.
Se esse padrão responder, o modelo é registrado como platform-default, pois a integração não revela o identificador.
OpenAI usa Responses com store:false e plano JSON; nenhuma credencial é enviada ao frontend.
O prompt recebe pergunta e catálogo autorizado, sem linhas do banco/respostas anteriores.
Contexto assistencial e termos sensíveis reconhecidos usam interpretação local, sem enviar texto/ID clínico ao provider.
Não há promessa de detector universal de dados pessoais em texto livre: orientação da UI e playbooks continuam necessárias.
Retry de mesma chamada apenas em 429/502/503/504; timeout não inicia chamada concorrente. Circuit breaker abre após três falhas por 60 segundos.
Plano é validado após o provider. Falha retorna interpretação local com aviso e código técnico sanitizado.
**Resultado hospedado desta revisão:** Native solicitado e padrão retornaram HTTP 403; nenhum modelo externo ficou confirmado. Capacidade funcional validada: planejamento determinístico. Astra está implementado como adapter, não ativo comprovado.

## Flags

| Flag lógica              | Configuração            | Padrão |
| ------------------------ | ----------------------- | ------ |
| cortex.enabled           | CORTEX_ENABLED          | true   |
| cortex.aiProvider        | CORTEX_AI_PROVIDER      | auto   |
| cortex.immersive3d       | CORTEX_IMMERSIVE3D      | true   |
| cortex.safeRemediation   | CORTEX_SAFE_REMEDIATION | false  |
| cortex.businessActions   | trava de código         | false  |
| cortex.clinicalActions   | trava de código         | false  |
| cortex.clinicalNarrative | trava de código         | false  |
| cortex.semanticPlanner   | CORTEX_SEMANTIC_PLANNER | true   |
| cortex.cacheTtlMs        | sem cache compartilhado | 0      |

Requisições não podem sobrepor flags. Remediação local exige flag, allowlist e a mesma sessão.
Allowlist: clear_context, refresh_workspace, retry_read. Seleção de unidade/filtros permanece manual.
Executor de negócio rejeita sempre. Contrato futuro: proposal → preview → confirmação humana → comando idempotente → assinatura/auditoria.

## Resolver, auditoria e suporte

Ver `CORTEX_SUPPORT_PLAYBOOKS.md`. Orientação não equivale a resolução.
Diagnósticos concretos: permissão de rota, unidade validada, checklist/vencimento documental de compra, divergência fiscal no ateste e destinação de emenda no título.
Etapas não cobertas não recebem conclusão inventada.
CortexQueryAudit registra usuário/unidade/persona, fingerprint da pergunta, tools, latência, evidências administrativas, trace mínimo, categoria/outcome/motivo, provider/modelo se usado e confirmação.
Pergunta/resposta integrais, narrativa, referência clínica e chain-of-thought não entram na auditoria técnica.
Módulo persistido é template conhecido da rota. Fontes administrativas seguem allowlist positiva.
ClinicalAccessLog preserva o vínculo mínimo de leitura assistencial em seu domínio. Falha na auditoria impede liberar resposta.
Feedback revalida dono, organização, unidade, persona e unicidade; só altera auditoria técnica.
Métricas exigem administração real. Deflexão confirmada = resolved sem motivo de escalonamento; orientados/não confirmados/erros continuam visíveis.
Tempo da consulta não é apresentado como tempo de resolução. Não há taxa operacional de produção comprovada.
Pacote de suporte: usuário, unidade, persona, template da rota, horário, correlação, categoria/motivo e tool trace. Sem pergunta, narrativa clínica, segredo ou erro bruto.
Download local; não envia chamado/email/mensagem. Coleta global de erros de outros gateways ainda não existe.

## Segurança e performance

Clinical exige concessão vigente real, permissão assistencial e finalidade; nem administrador/simulação dispensam essas condições.
Sem break-glass automático, diagnóstico, classificação de risco, prescrição, assinatura ou ação clínica autônoma.
Cortex não altera contrato, compra, financeiro, estoque, prontuário ou permissões.
Bootstrap não lê negócio. Preview administrativo busca ID+escopo sem contaminar coleções de consultas seguintes.
Cache é restrito à requisição. Adiar cache compartilhado evita servir resultados após revogação; futura ativação exige invalidação/revalidação completas.
Coleções são paginadas, com teto de 2.000 por entidade e recusa de totais truncados. Consultas grandes ainda precisam de agregações específicas.
Processos e saúde continuam usando projeções dos gateways, preservando suas regras.

## Verificação

Testes Cortex cobrem limites de permissão/unidade/persona, minimização clínica, readonly, schemas, grafo, evidências, remediação, escalonamento, feedback, provider/fallback e lazy load.
Checks completos: format, architecture, portability, postgres-model, typecheck, lint, functions, npm test e build.
Modelo PostgreSQL gerado não é migração executada do banco real.
Smokes autenticados verificaram navegação de compra/feedback, troca de unidade, negativa de contrato em persona de Compras e modo 3D com consulta/trace reais.
Não foram realizados pagamentos, importações, assinaturas ou mutações clínicas para teste. Homologação multiusuário e integrações oficiais permanecem próprias.

## Evolução operacional v2 — 24/09/2026

Ver ETHRA_CORTEX_OPERATIONAL_V2_2026-09-24.md. O registry agora possui 41 ferramentas.
process.backlog adiciona linguagem cotidiana, tipo/etapa/janela de movimento, nomes de setores, distribuição de etapas, links e continuação escopada. Não determina causa de bloqueio nem atraso de SLA.
care.presence retorna agregados de Atendimento/Leitos sem identidade nem prontuário. Usa exatamente accessFor/unitFor/census do careOperationsGateway por um Data Port empacotado no Cortex. Isso evita divergência entre versão preview/live em invocações aninhadas observada no ambiente real (HTTP 400: ação não suportada), sem contornar autorização. As declarações de leitura são geradas de common.ts e census.ts por sync-care-presence.mjs; check:architecture recusa divergência. Nenhuma rotina de mutação de negócio é copiada.
Administrador real mantém apenas o acesso operacional que já possui no gateway; demais perfis precisam de permissão de área, vínculo e concessão operacional vigentes. Simulação é recusada. Acesso individual ao prontuário continua exigindo a política clínica própria.
Census consulta status ativos e campos mínimos, paginas de 250/teto 2000; não retorna totais truncados. Audit CareOperationEvent sem paciente/episódio antecede a resposta. As áreas incompletas aparecem indisponíveis, nunca como zero. Indicadores não são somados e não comprovam presença física. Regiões neurais refletem as entidades consultadas sem criar nós fictícios de pacientes.

## Evolução noturna 3 — diagnóstico de atesto

A fonte de verdade das condições básicas de atesto é base44/functions/secureProcessAction/purchaseAttestationPolicy.ts, importada pelo comando processual. O Cortex recebe os mesmos predicados por geração verificada (sync-cortex-knowledge.mjs), sem manter uma política editável separada. A extração preserva os critérios anteriores de mapa/vencedor, cotação selecionada, recebimento e divergência fiscal.

adapter.prepare carrega metadados mínimos somente para o processo já autorizado, condicionado a purchase.read, filtrando organização/unidade/processo e recusando conjuntos maiores que 200 mapas/recebimentos. A cotação é lida pelo ID vinculado, com o mesmo escopo. A proteção pick remove campos não solicitados mesmo se o repositório retornar extras. attestationDiagnostic emite fatos, orientação, limitações e evidências com links para o processo que contém os subregistros.

workflowQuestionFrame combina indícios de ação, impedimento/causa e referência singular antes de escolher Resolver. O planner permanece determinístico para essas perguntas; o adapter de IA não recebe esses dados. Continuação de suporte é revalidada por escopo e se restringe a workflow/configuração anteriores. Essa ampliação é delimitada; não é compreensão irrestrita da linguagem.

Não foram adicionadas mutações ao Cortex, alteradas concessões ou habilitadas flags de businessActions/clinicalActions. Valores, assinaturas, autorização de negócio, concorrência e integridade de origem não são certificados pela leitura diagnóstica.

## Retomada processual e limite do Resolver — rodada noturna 5

O gateway processual preserva um estado mínimo do atesto em CommandExecution.result e marca o movimento por comando/hash. O mesmo comando pode retomar uma falha conhecida sem criar outro movimento/assinatura, desde que escopo, ator, estado e origem continuem válidos. A assinatura é de sessão autenticada e não equivale a ICP-Brasil. Processos alterados, duplicidade, trilha divergente, comandos antigos sem estado confiável ou ainda processing exigem conciliação.

Essa recuperação pertence ao comando de negócio autenticado. O Cortex continua somente leitura e não reenvia atestos, não aprova compras e não executa pagamentos. A fila local por processo não substitui transação/lock distribuído. O diagnóstico de suporte deve informar esses limites e preservar a correlação do comando.

## Integração com suporte ao atesto — rodada noturna 6

A interface de Compras agora oferece consulta de situação e retomada humana de uma tentativa de atesto. PurchaseAttestationPanel chama purchaseAttestationService, que usa o ETHRA Runtime; o controlador não acessa entidades. No backend secureProcessAction, purchase_attestation_status é somente leitura, minimizado e autorizado. purchase_attestation mantém as validações de origem, a recuperação e a auditoria já existentes, com corpo canônico e correlação estável.

Essa é uma melhoria do fluxo operacional normal de Compras; não é uma ferramenta de mutação do Cortex. O Cortex não envia, retoma nem aprova atestos. BusinessActions e ClinicalActions continuam desligadas. Pode orientar o responsável a conferir a situação na tela do processo, sem afirmar conclusão ausente de evidência. O recibo local guarda somente IDs escopados; o diário do comando existente continua autoritativo. Não foi criada fonte de verdade paralela.

## Diagnóstico de acesso assistencial — rodada 16 (24/09/2026)

hostContext consulta ClinicalAccessGrant por organização, unidade e usuário, com campos mínimos e limite 101/100, revalidando status e vigência. O mapeamento de ferramentas clínicas usa a mesma função pura de papéis/escopos de clinicalGateway, espelhada em generatedKnowledge pelo gerador com hash. Simulação não mapeia clinical.own/care.own. Concessões combinadas são avaliadas por compatibilidade; o scopeKey inclui permissões originais e conjunto vigente, invalidando continuação quando muda o acesso subjacente.

clinicalAccessDiagnostic recebe somente o resumo servidor de capacidades da sessão. Distingue ausência/incompatibilidade, cadastro, auditoria, simulação e equipe. Não consulta pacientes, não resolve vínculo específico e não afirma que uma escrita é permitida; próxima ação clínica continua humana e revalidada pelo gateway. Fatos de acesso apontam para metadados da sessão e orientação para conhecimento versionado. Link administrativo passa pela autorização da rota.

O enquadramento local separa intenção de acesso, operação desejada e decisão clínica. Suporte contextual de permissão/unidade/navegação/limites clínicos descarta a referência de registro antes da preparação de dados. Replay faz o mesmo somente para planos integralmente desse suporte; planos operacionais preservam validação/leitura autorizada. Continuações curtas de permissão/unidade retomam a consulta validada no mesmo escopo; não enviam contexto clínico ao provider. Provider efetivo continua determinístico; esta mudança não integra Astra externo.

## Fronteira entre agregado e dados assistenciais — rodada 20

careOperationsGateway conserva cortex_census no caminho existente de presença operacional: contagens sem identidade/narrativa, limites de completude e auditoria de leitura. Os demais acessos, inclusive cortex_projection, passam pelo novo operationalContext antes de consultar dados. Papel administrativo real autoriza o agregado conforme a política existente; não cria concessão clínica nem permite acessar workspace ou retornar comando em cache.

operationalContext usa a sessão/unidade central e a política clínica de pares de papel/escopo, além das permissões da área. Não habilita mutações do Cortex. Ausência/incompatibilidade de grant, simulação ou organização conflitante produz negativa; uma negativa não deve ser convertida em zero pacientes ou ausência de pendências. A política gerada de presença não foi alterada. Provider segue determinístico; Astra externo não foi ativado.

## Projeções operacionais auditadas — rodada 23

careOperationsGateway/cortex_projection usa readViews.ts: autorização efetiva permanece em operationalContext; consulta por organização/unidade com campos explícitos e páginas de até 250, limite total de 2.000. Cada retorno é revalidado por escopo, ID único e tipo escalar, e é reprojetado antes da resposta. Quantidades exigem número não negativo. A projeção conserva somente as colunas usadas pelas respostas atuais de agenda, leitos, cirurgia e guias; não consulta patient_id, narrativa, procedure_name nem lista de equipamentos desnecessária. O agregado cortex_census não mudou.

CareOperationEvent recebe care_cortex_projection_read com área, entidade de origem, quantidade, unidade/organização, autor e instante. Nenhuma linha clínica ou texto da pergunta é copiado ao log. A resposta complete=true só sai depois da auditoria; erro, excesso, duplicidade ou inconsistência não produz resultado parcial. A auditoria e a consulta não são uma transação/snapshot distribuído. Não há provider externo novo nem mudança nas flags de ações.
