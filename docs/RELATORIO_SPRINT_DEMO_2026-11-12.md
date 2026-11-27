# ETHRA — Relatório da sprint de fechamento operacional (12/11/2026)

Base de partida: `ETHRA-DEMONSTRACAO-2026-09-28.zip` (863 arquivos, integridade conferida contra o
`EXPORT-MANIFEST.json`). A versão v3 citada nos documentos de 11/11/2026 **não estava disponível**;
pontos daquela auditoria foram tratados como pistas e reconferidos nesta base.

Ambiente: Windows 11, Node.js 24.11.1, npm 11.6.2, runtime local (SQLite), modo demonstração.
Repositório Git criado em `C:\ETHRA\ETHRA` com commit de baseline (reversão: `git revert` ou
`git checkout 6eda1dc`).

## 1. Resultado

**Validado end-to-end em um processo único, no navegador, com troca real de persona:**
protocolo **DEV-2026-000011** percorreu solicitação → devolução pela chefia → correção → liberação →
análise de Compras → 3 cotações e mapa → documentação do vencedor → **devolução pelo Financeiro** →
correção → autorização financeira prévia → recebimento parcial (NF 1001) → recebimento final com
**divergência de preço** (NF 1002) → liberação justificada → ateste → duas obrigações automáticas →
baixa integral (NF 1001) + **baixa parcial** (NF 1002) → quitação → `paid / completed`.

Evidência gravada: 24 andamentos, 36 assinaturas de sessão, 1 produto criado (sem duplicata), 2
movimentos de estoque (saldo 200), 2 recebimentos (1 conferido, 1 divergente/aceito), 2 títulos
pagos. A base desse ensaio está preservada em `.ethra-local-backup-demonstracao-2026-11-12T22-47-55-357Z`.

`npm run check`: formatação, arquitetura, portabilidade, modelo PostgreSQL, TypeScript, lint,
27/27 gateways, **1.535 testes / 0 falhas**, build.

## 2. Bloqueadores encontrados e corrigidos (por ordem de descoberta)

| #   | Sev. | Onde                    | Causa raiz                                                                                                                                | Correção                                                                                                                                 |
| --- | ---- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P0   | `secureProcessAction`   | Servidor aceitava **qualquer** etapa/status enviado pelo navegador; qualquer colega do setor ou qualquer chefia liberava via API.         | Nova política `processTransitionPolicy.ts`: chefia designada, alçada por etapa, arestas permitidas, motivo obrigatório, `expectedStage`. |
| 2   | P0   | Nova solicitação        | Campo vazio de “novo item” era `required` e **impedia enviar o formulário** após adicionar itens.                                         | Validação movida para o botão “Adicionar item”.                                                                                          |
| 3   | P0   | Análise de Compras      | Roteiro não tinha persona com alçada `purchase.approve`; comprador ficava sem ação.                                                       | Persona **Chefia de Compras** + cartão de espera explicando a alçada.                                                                    |
| 4   | P0   | Financeiro/Almoxarifado | Rota `/protocolos/:id` exige `screen.protocols`; setor era expulso para o Dashboard.                                                      | Resolvedor `/processo/:id` → rota de detalhe do setor (`/financeiro/processos/:id`…).                                                    |
| 5   | P0   | Leitura do dossiê       | `participant_*_ids` só eram gravados na criação; **Financeiro perdia o processo** ao devolvê-lo.                                          | Servidor acrescenta ator e setores a cada movimentação (cliente não pode injetar).                                                       |
| 6   | P0   | Recebimento             | Base demo sem grupos/subgrupos de estoque: item novo **não podia ser recebido**.                                                          | Taxonomia `[DEMO]` mínima na carga.                                                                                                      |
| 7   | P0   | `secureAudit`           | Assinaturas de cadastros organizacionais (produto, fornecedor, taxonomia) sem `unit_id` → erro de schema.                                 | Usa unidade ativa do ator na organização e marca `unit_scope: organization`.                                                             |
| 8   | P0   | Recebimento             | Navegador gravava `InventoryPurchaseReceipt(Line)` direto; o runtime local (corretamente) bloqueia → **recebimento de compras quebrado**. | Comandos `purchase_receipt_header/line` no `inventoryGateway` com revalidação no servidor.                                               |
| 9   | P1   | Correção do solicitante | Assunto/descrição corrigidos eram descartados pela lista branca do servidor.                                                              | Persistidos só no movimento `corrected`, com versão anterior no snapshot.                                                                |
| 10  | P1   | UI                      | Botão Cortex cobria “Aprovar resultado”; aviso de caixa abria sobre a tela de decisão.                                                    | Espaço inferior reservado; aviso não abre em detalhe de processo e fecha em 6 s.                                                         |
| 11  | P1   | Tema escuro             | `--primary` = 96% branco → botões “estourados”; seletor de arquivo nativo fora do tema; “Entrar” quase invisível.                         | Primário em azul ETHRA (contraste AA), `::file-selector-button` tematizado, `PdfFileInput` acessível.                                    |

## 3. Implementado nesta sprint

- **Troca de persona [DEMO] com sessão real** (`server/local/demoMode.mjs`, `DemoPersonaSwitcher`):
  desligada salvo `ETHRA_DEMO_MODE=1` **e** base 100% `[DEMO]`; nunca em implantação institucional.
- **Gate financeiro prévio completo**: dossiê (vencedor, valor, nº de propostas, mapa, itens,
  justificativa quando não é o menor preço), autorizar sem pagar, **devolver a Compras** para destino
  permitido com motivo.
- **Banner “Próxima ação”** em todo processo: quem age, o que fazer, setor atual, próxima etapa e,
  em devoluções, quem devolveu e por quê.
- **Documentos da solicitação**: anexos PDF com versão, autor e trilha; validação real de PDF
  (`%PDF-`) no navegador **e** no servidor.
- **Reinício seguro**: `REINICIAR-DEMONSTRACAO.cmd` / `npm run local:demo:reset -- --confirm`
  (backup automático). PDFs fictícios: `npm run local:demo:pdfs`.
- Polimento: saudação sem “[DEMO]”, rótulos de divergência em português, seletor de persona compacto
  em celular, `INICIAR-DEMONSTRACAO.cmd` sempre recompila a interface.

Arquivos principais: `base44/functions/secureProcessAction/{entry,processTransitionPolicy}.ts`,
`base44/functions/inventoryGateway/entry.ts`, `base44/functions/secureAudit/entry.ts`,
`server/local/{demoMode,auth,server,files}.mjs`, `server/local/demo/supply.mjs`,
`src/pages/ProcessDetail.jsx`, `src/modules/purchases/components/PurchasePostAwardFlow.jsx`,
`src/modules/inventory/services/purchaseReceiptService.js`, `src/components/process/ProcessRequestDocuments.jsx`,
`src/components/common/PdfFileInput.jsx`, `src/components/app/{DemoPersonaSwitcher,ProcessRouteResolver}.jsx`,
`src/index.css`. Histórico completo: `git log`.

## 4. Mapa de transições — Compra (aplicado no servidor)

| De                   | Evento                                       | Para                                    | Quem pode                                                                         | Motivo                          |
| -------------------- | -------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------- |
| coordinator_approval | coordinator_approved                         | department_analysis (setor de destino)  | Chefia designada no protocolo + `process.approve.origin`; admin com justificativa | Opcional (obrigatório p/ admin) |
| coordinator_approval | coordinator_returned / \_rejected            | (mesma etapa) devolvido / reprovado     | Idem                                                                              | Obrigatório                     |
| (devolvido)          | corrected                                    | coordinator_approval                    | Solicitante                                                                       | —                               |
| department_analysis  | approved                                     | pricing                                 | `purchase.approve` no setor de destino (ou pai/responsável)                       | —                               |
| department_analysis  | returned / rejected                          | devolvido ao solicitante / reprovado    | Idem                                                                              | Obrigatório                     |
| pricing / quotations | stage_changed                                | supplier_documents                      | `purchase.manage`/`approve`                                                       | —                               |
| supplier_documents   | stage_changed                                | purchase_completed                      | Compras                                                                           | —                               |
| purchase_completed   | stage_changed                                | finance_processing                      | Compras                                                                           | —                               |
| finance_processing   | stage_changed                                | awaiting_delivery                       | `finance.manage`                                                                  | —                               |
| finance_processing   | returned                                     | purchase_completed / supplier_documents | `finance.manage`                                                                  | Obrigatório                     |
| awaiting_delivery    | stage_changed (recebimento)                  | receiving / awaiting_attestation        | `inventory.manage`/`approve`                                                      | —                               |
| receiving            | stage_changed                                | awaiting_attestation                    | Almoxarifado                                                                      | —                               |
| awaiting_attestation | stage_changed (ateste + projeção financeira) | finance_payment                         | Regra de ateste existente; bloqueado por divergência pendente                     | —                               |
| finance_payment      | quitação de todas as obrigações              | paid                                    | `financialCoreGateway`                                                            | —                               |

Qualquer outra transição: **409**. Administrador pode mover fora do fluxo só com justificativa (≥10
caracteres), marcada `administrative_override` na trilha. Processo encerrado não aceita movimento.

## 5. Matriz de testes

| Camada                           | Cobertura                                                                                                                                                                                                               | Resultado   |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Gateway — transições (13 testes) | alçada da chefia, colega/solicitante, outra chefia, redirecionamento, motivo, override, salto de etapa, gate financeiro por perfil, devolução Fin→Compras, `expectedStage`, correção, participantes, processo encerrado | 13/13       |
| Gateway — recebimento (5)        | perfil/etapa, idempotência e NF duplicada, auto-aprovação de divergência, preço cotado no servidor, saldo e reuso de movimento                                                                                          | 5/5         |
| Suíte do projeto                 | 1.535 testes (inclui ateste, carga demo, segurança, faturamento, clínico)                                                                                                                                               | 1.535/1.535 |
| API com sessão real (navegador)  | solicitante libera → 403; comprador aprova análise → 403; ateste com divergência → 409; PDF falso → recusado                                                                                                            | Conforme    |
| Navegador com troca de persona   | E2E completo do DEV-2026-000011 (seção 1)                                                                                                                                                                               | Validado    |
| Visual                           | anexos/arquivo: claro e escuro, 1366 px e 375 px; sem rolagem horizontal                                                                                                                                                | Validado    |

Não executado: concorrência real multiusuário, pentest, carga/volume (≥1.000 processos), Linux/macOS.

## 6. Matriz SUS (estado real nesta base)

| Item                                     | Situação                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Captura de produção BPA-I / BPA-C / APAC | **Piloto interno** (gateway + validações de formato)                                                                   |
| Linhas AIH (SIH)                         | **Piloto interno** — não são contas completas                                                                          |
| SIGTAP por competência                   | **Pacote oficial DATASUS 11/2026 carregado na demo (13/11/2026)**, 5.068 procedimentos; referência exata, sem fallback |
| Crítica CNS/CBO/CNES/CID                 | Formato e compatibilidade carregada — **não** é validação nacional                                                     |
| Lotes internos                           | **Real** (montagem, retomada, limites explícitos)                                                                      |
| Exportação em leiaute oficial            | **BPA-I implementado (13/11/2026)** pelo Layout_Exportacao_BPA.pdf (DATASUS, 09/07/2026); BPA-C, APAC e AIH ausentes   |
| Transmissão/remessa oficial              | **Bloqueada no gateway** (inclusive Superadmin)                                                                        |
| Retorno/glosa/conciliação                | **Ausente**                                                                                                            |

Discurso: “produção conferida e lote interno prontos; remessa depende de exportador homologado.”

## 7. Matriz de prontidão paperless (PEP)

| Requisito                                      | Estado                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Identificação e vínculo profissional           | Parcial (vínculos/concessões; categoria de Enfermagem não diferenciada)                      |
| Autenticação e sessão única                    | Implementado e testado (local)                                                               |
| Assinatura qualificada ICP-Brasil              | **Ausente** — assinatura de sessão; `paperless_eligible: false`                              |
| Provedor de assinatura / cadeia / revogação    | **Depende de fornecedor**                                                                    |
| Integridade (hash), versão e adendo            | Parcial (hash de sessão, versionamento e adendos testados)                                   |
| Carimbo do tempo / longa duração               | Ausente                                                                                      |
| Auditoria de acesso e ações                    | Parcial (ledger encadeado; documentos/andamentos restritos a participantes no runtime local) |
| NGS2 / S-RES SBIS                              | **Depende de validação/certificação externa**                                                |
| Guarda 20 anos, backup e recuperação           | Parcial (política impede prazo < 20 anos; restauração não testada)                           |
| LGPD / segregação por finalidade               | Parcial (gateways clínicos restritos; revisão ampla pendente)                                |
| Digitalização de legado / comissão             | **Depende da instituição**                                                                   |
| Interoperabilidade RNDS / SES-GO               | Exploratório, `readyForTransmission: false`                                                  |
| Homologações, políticas e aceite institucional | **Depende da instituição / jurídico-regulatório**                                            |

Discursos: **hoje** — “prontuário eletrônico com autoria, versão, rascunho/assinatura de sessão e
trilha”; **para contratar sem papel** — certificado + adaptador de assinatura qualificada, carimbo,
certificação/adequação S-RES, políticas de guarda e aceite institucional, validados por especialistas.

## 8. UX — auditoria e resultado

- Corrigido e verificado no navegador: contraste do primário no escuro, seletor de arquivo
  (claro/escuro, desktop/celular), botão “Entrar”, Cortex sobre ações, aviso de chegada sobre a
  decisão, saudação, rótulos em inglês na divergência.
- **Tela médica — jornada reorganizada (13/11/2026).** Avisos de conformidade em uma linha (detalhes
  a um clique); com paciente aberto, a busca recolhe e uma faixa fixa mostra paciente, alergias,
  atendimento e rascunho pendente; trilho Paciente → Atendimento → Registrar → Revisar e assinar →
  Histórico; abas em português na ordem do trabalho; cartões duplicados removidos; **revisão
  obrigatória antes de assinar** com prévia exata e aviso de assinatura de sessão; lista do que
  falta para assinar; o botão "Próxima ação" não substitui mais um rascunho aberto. Medido a
  1024 px: paciente de 1.298 px → 390 px do topo; abas de 2.064 px → 894 px. Regras clínicas,
  concessões, rascunho e assinatura inalterados. `check:ui` (Playwright) não executado: navegadores
  não instalados.

## 9. Próximos cinco bloqueadores (prontos para a próxima sprint)

1. **~~Leitura organizacional de documentos e andamentos~~ — resolvido no runtime local
   (12/11/2026, sprint seguinte).** `ProcessDocument`, `ProcessMovement` e `ActionSignature` com
   `process_id` só são lidos/alterados por quem lê o processo pai (participantes, setores e
   responsáveis); links assinados de PDF seguem a mesma regra. Medido no servidor real: Faturamento e
   Financeiro (não participantes) passaram de 24 andamentos visíveis para 0; link do PDF → 403.
   **Pendente:** a RLS Base44 não expressa esse relacionamento — exige leitura via gateway no
   provedor hospedado; assinaturas organizacionais (sem processo) seguem legíveis na organização;
   `uploaded_by_*` de `ProcessDocument` ainda é informado pelo cliente.
2. **~~Recebimento atômico no servidor~~ — resolvido (12/11/2026).** Um único comando
   `purchase_receipt_post` no `inventoryGateway` grava entradas de estoque, NF, linhas,
   assinatura e a mudança de etapa (via `secureProcessAction`), com plano registrado antes da
   primeira gravação. Uma falha no meio é retomada pelo mesmo `commandId` sem duplicar estoque nem
   NF; uma nova tentativa da mesma NF é direcionada à tentativa original. O `secureProcessAction`
   recusa mudar a etapa de recebimento se ela não refletir o que foi efetivamente recebido. Testado
   com falha injetada e no navegador (DEV-2026-000004, duas NFs). O SQLite local não oferece
   transação entre entidades nesta camada: a garantia é por idempotência e retomada, não rollback.
   Texto anterior, para referência: **Recebimento atômico no servidor (P1).** Hoje o navegador orquestra produto → estoque →
   cabeçalho → linhas → etapa (cada passo idempotente). Tarefa: um único comando
   `purchase_receipt_post` no `inventoryGateway` que execute tudo com diário de recuperação, como o
   ateste já faz.
3. **~~Jornada da tela médica~~ — primeira etapa feita (13/11/2026).** Pendente: extrair o
   formulário de registro e o histórico de `Clinical.jsx` (ainda ~2.600 linhas) para componentes
   próprios e cobrir a jornada com o teste `check:ui` em ambiente com Playwright.
4. **~~Caixas de entrada em escala~~ — resolvido (13/11/2026).** Benchmark reproduzível
   (`npm run bench:inbox`, base temporária, 25% de processos ativos). Antes → depois, servidor local:

   | Processos | Admin — caixa  | Compras — caixa | Protocolos     |
   | --------- | -------------- | --------------- | -------------- |
   | 1.000     | 486 ms → 49 ms | 91 ms → 19 ms   | 37 ms → 34 ms  |
   | 4.000     | 27 s → 0,5 s   | 3,4 s → 0,2 s   | 0,9 s → 0,4 s  |
   | 5.000     | 52 s → 0,3 s   | 6,5 s → 0,13 s  | 1,4 s → 0,4 s  |
   | 10.000    | recusa → 1,0 s | recusa → 0,4 s  | recusa → 0,9 s |
   | 20.000    | recusa → 3,4 s | recusa → 1,5 s  | recusa → 2,1 s |

   O que mudou: a regra de visibilidade (`canSee`) virou consulta (`visibilityQuery`) — teste prova
   equivalência exata em 250 combinações de perfil sobre 1.500 processos —, a caixa lê só processos
   ativos, encerrados limitados aos 200 mais recentes com aviso na tela, andamentos em lotes, `$in`
   com índice e índice por `process_id` no SQLite local, páginas de 1.000. Protocolos: ano, tipo,
   situação e ordem no servidor, teto de 2.000 linhas com aviso explícito. Limites que permanecem:
   mais de 5.000 processos **ativos** numa unidade é recusado explicitamente; busca por texto e
   intervalo de datas ainda filtram no navegador dentro do recorte; paginação continua por
   deslocamento (sem cursor) e o desempenho no banco hospedado precisa de medição própria.

5. **~~Exportador SUS~~ — BPA-I implementado (13/11/2026).** Leiaute oficial baixado do FTP do
   DATASUS (Layout_Exportacao_BPA.pdf, 09/07/2026) e transcrito campo a campo (cabeçalho 130 + CRLF;
   BPA-I 351 + CRLF; campo de controle; 99 linhas por folha). Gera arquivo só para lote SUS BPA-I
   conferido e só se todas as linhas estiverem completas; caso contrário lista as pendências por
   lançamento. Paciente identificado por CNS ou CPF, nunca os dois; campos opcionais de contato em
   branco (minimização). Geração auditada; lote não é marcado como enviado e a transmissão continua
   bloqueada. Para viabilizar o leiaute, o cadastro do paciente ganhou **raça/cor autodeclarada**
   (01–05). Pendente: coletar etnia (quando raça 05), município IBGE, CID e caráter de atendimento
   quando o procedimento exigir; validar o arquivo importando-o no aplicativo BPA oficial (não
   feito aqui); BPA-C, APAC e AIH.

6. **SIGTAP oficial na demo (13/11/2026).** Pacote `TabelaUnificada_202611_v2611051737.zip`
   (05/11/2026) baixado do FTP público do DATASUS (`ftp2.datasus.gov.br/pub/sistemas/tup/downloads/`)
   e carregado pela nova ação `import_sigtap_package` do gateway SUS: o responsável envia o ZIP
   oficial, o nome deve ser o original e bater com a competência, toda linha é conferida contra a
   competência do pacote, e a origem fica registrada como declarada (o SHA-256 registra integridade,
   não autentica a origem). Elimina a dependência do espelho técnico de terceiros para quem baixa o
   pacote do DATASUS. A demo captura 4 consultas SUS fictícias com o código real **0301010072**
   (Consulta médica em atenção especializada, valor SA da tabela), pelos gateways, monta o lote BPA-I
   e o confere ("pronto"). CNES da unidade e CNS dos pacientes são fictícios e visivelmente
   inválidos (só zeros): o arquivo serve para demonstrar o leiaute, não para importação real. O ZIP
   não é versionado: vai em `referencias/sigtap/` (sem ele, a demo é criada sem o lote SUS).
   **Ambiguidade do leiaute:** o PDF marca o INE como obrigatório ("Obr" X) mas descreve "quando
   preenchido" com padrão em branco; o exportador segue o "Obr" e não gera arquivo sem INE, enquanto
   a tela diz "quando aplicável". Decidir com o gestor qual regra vale.

Pendências menores observadas: caixa da chefia lista processo já devolvido ao solicitante;
`DEV-2026-000005` (cenário semeado em “recebimento”) não aparece na fila de recebimentos por não ter
recebimento anterior; campos de valor unitário na cotação sem rótulo acessível; ausência de
_error boundary_ (um erro de componente apaga a página inteira).

## 10. Classificação

| Módulo / fluxo                                     | Classificação                                  |
| -------------------------------------------------- | ---------------------------------------------- |
| Compra ponta a ponta (5 setores)                   | **Validado end-to-end em um processo único**   |
| Devoluções chefia/Financeiro, divergência, parcial | **Validado no navegador com troca de persona** |
| Alçadas negativas                                  | **Validado por API** (403/409 com sessão real) |
| Contratos, Recepção, Regulação, Leitos             | Código existe; não reexecutado nesta sprint    |
| Faturamento SUS                                    | Piloto interno; **não homologado**             |
| Prontuário                                         | Código e testes existentes; **não paperless**  |
| Qualquer módulo                                    | **Não homologado para produção hospitalar**    |
