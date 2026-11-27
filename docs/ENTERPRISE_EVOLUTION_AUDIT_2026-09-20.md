# ETHRA — Auditoria de evolução Enterprise (20/09/2026)

## Objetivo

Esta auditoria aplica ao estado atual do ETHRA o critério de maturidade de uma plataforma hospitalar enterprise: profundidade operacional, integração entre domínios, rastreabilidade, segurança, performance e capacidade multiunidade.

A classificação não é uma certificação de produção. Ela mede a distância até o alvo arquitetural e operacional definido para o produto.

## Critério

- **MADURO** — fluxo suficientemente consistente e integrado para operação/homologação do domínio, com controles e rastreabilidade coerentes.
- **PARCIAL** — domínio funcional com base real, mas ainda com lacunas relevantes para um ERP/HIS enterprise.
- **ESTRUTURAL** — fundação existente, porém sem profundidade/homologação suficiente para ser tratada como domínio operacional completo.

Nesta revisão nenhum domínio foi marcado como MADURO no sentido enterprise end-to-end. Alguns subsistemas são fortes, mas o objetivo agora é integrar a cadeia inteira, não declarar maturidade por quantidade de telas.

## Classificação por domínio

| Domínio       | Estado     | O que já existe                                                                                                                                              | Lacunas prioritárias                                                                                                                             |
| ------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Administração | PARCIAL    | organizações, unidades, setores, estrutura, usuários, perfis, permissões e vínculos                                                                          | alçadas contextuais por valor/categoria, gestão de sessão/MFA e revisão sistemática de menor privilégio                                          |
| Processos     | PARCIAL    | protocolo, etapas, movimentos, assinatura, roteamento e auditoria                                                                                            | motor declarativo de workflow, pré-requisitos centralizados e eliminação dos últimos caminhos de mutação não transacional                        |
| Compras       | PARCIAL    | solicitação, itens, 3 cotações, mapa, vencedor, documentos, pós-compra e fluxo até Financeiro                                                                | planejamento de demanda, múltiplos vencedores, negociação estruturada, alçadas por valor/categoria, histórico analítico de preço e performance   |
| Fornecedores  | PARCIAL    | cadastro único, vínculos, CNPJ, documentos e regularidade fiscal                                                                                             | supplier performance, dados bancários controlados, categorias, ocorrências, lead time e qualidade de atendimento                                 |
| Contratos     | PARCIAL    | Protocol-first, pesquisa de mercado, vencedor, matriz documental, formalização backend idempotente, documentos, aditivos, saldo, pagamentos e produção       | roster multi-profissional no protocolo, obrigações/fiscalização configuráveis, reajustes completos e fornecimento sob demanda                    |
| Almoxarifado  | PARCIAL    | master data Tipo→Grupo→Subgrupo→Item, UOM/localizações, saldos, lotes, recebimento fiscal e Supply Intelligence                                              | FEFO operacional, barcode, criticidade, vínculo produto ↔ contrato, saldo contratual e agregados de alto volume                                 |
| Governança    | PARCIAL    | parceria, plano de trabalho, metas, fontes, emendas, conformidade, transparência e evidências                                                                | central de prestação de contas, amarração automática de evidências e execução orçamentária/financeira por meta                                   |
| Financeiro    | PARCIAL    | títulos, baixas parciais, contas, fonte/emenda, histórico temporal de funding por contrato, idempotência e integração Compras/Contratos/Faturamento          | extrato calculado por conta, conciliação bancária, fluxo de caixa, orçamento/provisões, centros de custo e estornos/reclassificações controlados |
| Privacidade   | PARCIAL    | ROPA, casos, retenção, incidentes e infraestrutura de acesso clínico                                                                                         | operação institucional completa, métricas, legal hold, revisão periódica e governança de subprocessadores                                        |
| Integrações   | ESTRUTURAL | hub, jobs e arquitetura de conectores                                                                                                                        | conectores homologados, retries/observabilidade, adapters por provedor e monitoramento operacional                                               |
| Prontuário    | PARCIAL    | MPI, atendimento, Patient 360 NOW/HISTORY, registros assinados, alergias/diagnósticos longitudinais, break-glass, contexto profissional e Clinical → Billing | CPOE, resultados estruturados, enfermagem dedicada, prescrição/medicação produtiva, FHIR/RNDS, continuidade e homologação clínica/jurídica       |
| Regulação     | PARCIAL    | solicitações, worklists, prioridade, autorização/agendamento, próxima ação, histórico de eventos e transições server-side seguras                            | comparecimento → ClinicalVisit, conectores municipal/RIRA/RNDS homologados, documentos e indicadores operacionais completos                      |
| Faturamento   | PARCIAL    | produção, profissionais/PJ, catálogo, competência, críticas, Clinical → Billing, cockpit por exceção, importações, lotes e ciclo contratual                  | homologação de layouts oficiais, retornos/glosas completos, contas a receber automáticas por reconhecimento e operação assistida em produção     |

## Achado prioritário desta rodada

A maior lacuna segura e de alto valor estava na conexão:

**Compra aprovada → recebimento físico → Nota Fiscal → estoque → ateste → Financeiro.**

Antes desta rodada:

1. o recebimento registrava número/data de NF, mas não estruturava conferência fiscal;
2. o estoque podia ser lançado linha a linha sem uma comparação formal com pedido e NF;
3. divergências não bloqueavam o ateste;
4. o Financeiro provisionava a compra pelo valor total da cotação selecionada;
5. uma compra com mais de uma NF não possuía uma obrigação financeira independente por documento fiscal;
6. falha intermediária no recebimento exigia cuidados adicionais para não repetir movimentos.

## Evolução implementada

Foi implantada a primeira versão do **Recebimento Fiscal Integrado**:

- conferência **Pedido × Recebimento × Nota Fiscal** por item;
- quantidade recebida e quantidade da NF separadas;
- preço cotado e preço da NF separados;
- cálculo de divergência de quantidade, preço e total da NF;
- DANFE e XML em armazenamento privado;
- chave de acesso NF-e opcional com validação estrutural;
- fila de divergência no próprio fluxo pós-compra;
- ateste bloqueado enquanto houver divergência pendente;
- liberação excepcional apenas por perfil autorizado, com justificativa;
- liberação registrada com assinatura e ledger;
- command IDs determinísticos para evitar duplicidade de estoque em retry;
- retomada de recebimento parcialmente persistido;
- uma obrigação financeira por NF estruturada;
- valor do título financeiro derivado da NF recebida, e não do valor teórico da cotação;
- múltiplas NFs por compra;
- processo só encerrado quando todas as obrigações fiscais da compra estiverem pagas;
- fallback preservado para registros legados sem recepção fiscal estruturada.

## Invariantes novos

1. NF com divergência pendente não gera obrigação pagável.
2. Divergência aceita precisa de alçada e justificativa.
3. Retry da mesma entrada não duplica movimentação de estoque.
4. Uma NF estruturada gera no máximo uma obrigação financeira ativa por recebimento.
5. O pagamento de uma das NFs não encerra a compra enquanto houver outra obrigação aberta.
6. Arquivos fiscais permanecem privados.
7. O valor contabilizado no contas a pagar parte do documento fiscal recebido.
8. Registros legados continuam operáveis sem migração destrutiva.

## Próxima sequência recomendada

1. **Planejamento e reposição** — consumo, mínimo/máximo, cobertura, ponto de reposição, ABC/XYZ e sugestão de transferência/compra.
2. **Financeiro ERP** — extrato real por conta, saldo calculado, fluxo de caixa e conciliação.
3. **Supplier Performance** — prazo, atendimento, preço, divergências e regularidade.
4. **Prestação de contas** — pacote por fonte/emenda/plano/meta, ligando contrato, NF e pagamento.
5. **Central de Pendências** — exception-first UX transversal.
6. **Pesquisa global autorizada** — protocolo, contrato, fornecedor, NF, título, item e demais entidades conforme permissão.

## Incremento de 21/09/2026 — Supply Intelligence + ETHRA Clinical Foundation 2.0

A recomendação de planejamento/reposição foi aplicada sem criar saldo paralelo. O `inventoryPlanningGateway` calcula consumo, cobertura, tendência, ABC/XYZ, lead time observado, compromissos, Compras abertas e oportunidades de transferência, sempre marcando dado insuficiente e sem automatizar decisões formais. Cobertura contratual permanece não inferida enquanto não houver vínculo estruturado produto ↔ item contratual.

O Prontuário evoluiu de fundação estrutural para domínio **PARCIAL** na régua enterprise por passar a possuir Patient 360 longitudinal, NOW/HISTORY, acesso server-side endurecido, snapshots de profissional/PJ/contrato e um fluxo real Clinical → Billing. Procedimento assinado vira candidata mínima; o Faturamento só captura quando o vínculo contratual é inequívoco e reaplica as regras existentes do Billing. Narrativa clínica não é propagada à fila administrativa.

A mudança de classificação não significa produção clínica oficial. CPOE, circuito fechado de medicação, RNDS, CDS, continuidade formal e homologação clínica/jurídica permanecem gates obrigatórios.

## Incremento de 21/09/2026 — benchmark HIS, worklists assistenciais e Dark Mode

Foi criado `HIS_MARKET_BENCHMARK.md` a partir de documentação pública de Tasy, MV, MEDITECH, Oracle Health, Epic e fontes oficiais RNDS/SIA, distinguindo benchmark comercial de regra oficial. O `ETHRA_ASSISTANCE_BLUEPRINT.md` registra as decisões aplicadas.

Clinical ganhou home de trabalho orientada a atendimentos reais; a busca MPI permanece como ferramenta. Regulação passou a worklists, detalhe contextual e máquina de estados server-side com isolamento organizacional reforçado. Billing passou a cockpit por exceção que apenas organiza as críticas já calculadas pelo domínio. A Regulação sobe de ESTRUTURAL para **PARCIAL** nesta régua, sem implicar integração externa homologada.

O Design System ganhou Light/Dark/System global, persistência, aplicação antes do primeiro paint, tokens semânticos, controle no Topbar e impressão clara. Isso é evolução de UX, não mudança de regra de negócio.

## Incremento de 21/09/2026 — Operating Model 3.0

Foi reforçado o modelo **Protocol-first**: Compras/Contratações iniciam em Protocolo; a UX de Contratos direciona nova contratação ao protocolo e a formalização operacional usa `contractFormalizationGateway`. O contrato nasce do vencedor e documentos do processo, com Supplier reutilizado por CNPJ, `CommandExecution`, assinatura/ledger e navegação por protocolo/contrato.

Documentação profissional passou a ser vinculada ao `HealthProfessional` sem conceder `ClinicalAccessGrant`. O Dashboard de usuários não-admin ganhou `Meu Trabalho Administrativo`, enquanto o Clinical exibe o contexto profissional/PJ/contrato vigente sem revelar valores financeiros.

Almoxarifado ganhou separação Operação/Cadastros e a hierarquia Tipo de Material → Grupo → Subgrupo → Item, preservando grupos legados sem tipo durante saneamento.

Financeiro ganhou `ContractFundingAllocation`: a fonte do contrato passa a ter vigência temporal. O cenário recurso próprio até junho → Emenda a partir de julho está coberto por teste; títulos/pagamentos liquidados não são reclassificados silenciosamente.

As regressões de erro 400 em Clinical/Regulação passaram a distinguir fila vazia de falha de carregamento, reconciliar unidade persistida e traduzir erro técnico em mensagem funcional.

## Regra de continuidade

Evoluções futuras devem preferir fortalecer o fluxo existente a criar novas telas isoladas. A ordem permanece:

**integridade e segurança → fluxo completo → integração de dados → automação → rastreabilidade → UX → analytics → acabamento visual.**
