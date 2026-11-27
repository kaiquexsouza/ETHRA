# ETHRA — Roteiro da demonstração comercial

Ensaio completo em 14/11/2026 (seções A, C e D) com Node.js 24.11.1, base exclusivamente fictícia `[DEMO]`, no navegador, com
troca real de sessão entre personas. O protocolo de referência executado de ponta a ponta foi
**DEV-2026-000011** (ver `docs/RELATORIO_SPRINT_DEMO_2026-11-12.md`).

## Antes de apresentar (5 minutos)

1. Feche qualquer janela do ETHRA aberta.
2. Para um cenário novo diante de outro comprador: **REINICIAR-DEMONSTRACAO.cmd** → digite
   `REINICIAR`. A base anterior é guardada em `.ethra-local-backup-demonstracao-*`.
3. Abra **INICIAR-DEMONSTRACAO.cmd** e aguarde `ETHRA local: http://127.0.0.1:4173`.
4. Abra `http://127.0.0.1:4173`. Na tela de entrada aparecem os botões **Demonstração • entrar como
   persona fictícia**. Comece por **Solicitante (Farmácia)**.
5. Tenha à mão os PDFs fictícios em `docs/demo-assets/` (especificação, certidão, DANFE 1001/1002,
   comprovante). Todos trazem a marca “DOCUMENTO FICTÍCIO — SEM VALIDADE”.

**Alerta de vencimentos:** ao chegar no Dashboard com uma persona que acompanha vencimentos (Apresentador, Prestação de contas), abre-se o aviso de documentos e contratos a vencer. Use-o como gancho de venda e clique **Estou ciente**; nas demais telas ele não interrompe.

**Trocar de persona:** seletor âmbar `[DEMO] …` no topo. A troca abre uma **sessão real** da conta
fictícia (permissões verdadeiras, não “visualizar como”) e **mantém o mesmo protocolo aberto**,
levando cada setor à rota que ele pode usar (`/processo/:id`).

> O seletor só existe com `ETHRA_DEMO_MODE=1` (definido pelo INICIAR-DEMONSTRACAO.cmd) **e** se
> todas as organizações da base forem `[DEMO]`. Em instalação institucional ele não aparece.

## Legenda de maturidade (dizer ao comprador)

| Selo              | Significado                                                                         |
| ----------------- | ----------------------------------------------------------------------------------- |
| **Real**          | Executa regras e gravações do produto, com trilha e assinatura de sessão.           |
| **Piloto**        | Funciona internamente, mas depende de homologação/integração externa para produção. |
| **Simulado/DEMO** | Dados fictícios ou ação sem efeito externo (ex.: baixa em “Caixa de simulação”).    |

## A. Demo express — compra ponta a ponta (15–20 min)

Use **um único protocolo** do início ao fim.

| #   | Persona                | Onde / ação                                                                                                                                                                   | O que destacar                                                                                                             | Selo                 |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1   | Solicitante (Farmácia) | Dashboard → **Nova compra**. Assunto, justificativa, item (200 UN), fonte DEMO-CUSTEIO → **Criar e enviar para liberação**.                                                   | Número de protocolo imutável; fluxo de liberação mostra a chefia prevista.                                                 | Real                 |
| 2   | Solicitante            | No protocolo: **Documentos da solicitação → Anexar PDF** (`DEMO-especificacao-luvas.pdf`).                                                                                    | Versão, autor, data; arquivo privado; um `.pdf` falso é recusado.                                                          | Real                 |
| 3   | Chefia da Farmácia     | Mesmo protocolo. Leia o banner **Próxima ação**, abra o PDF. **Liberar e encaminhar**.                                                                                        | Só a chefia prevista decide (o solicitante recebe 403 até pela API).                                                       | Real                 |
| 4   | Chefia de Compras      | **Aprovar solicitação** (análise do setor de destino).                                                                                                                        | Alçada `purchase.approve`; o comprador sem alçada não aprova.                                                              | Real                 |
| 5   | Compras (comprador)    | **Registrar cotação** ×3 (fornecedores DEMO) → **Gerar Mapa de Cotação** → **Aprovar resultado**.                                                                             | Mapa comparativo, menor valor recomendado; escolher outro exige justificativa.                                             | Real                 |
| 6   | Compras                | Anexar os 6 documentos do vencedor → **Registrar compra realizada** → **Encaminhar ao Financeiro**.                                                                           | Checklist documental bloqueia o avanço.                                                                                    | Real                 |
| 7   | Financeiro             | **Gate financeiro prévio**: veja vencedor, valor, propostas, mapa → **Autorizar compromisso e liberar entrega**.                                                              | Autorização **não é pagamento**.                                                                                           | Real                 |
| 8   | Almoxarifado           | Almoxarifado → Recebimentos → **Receber / continuar**. NF 1001, 100 UN, R$ 38,50, DANFE; classificar Grupo/Subgrupo → **Confirmar recebimento**. Repita com NF 1002 (100 UN). | Recebimento parcial, conferência Pedido × Recebimento × NF, estoque sem dupla entrada, NF repetida recusada.               | Real                 |
| 9   | Solicitante            | **Atestar recebimento**.                                                                                                                                                      | Ateste por quem pediu.                                                                                                     | Real                 |
| 10  | Financeiro             | **Financeiro** → títulos `COMPRA-DEV-…-1001` e `COMPRA-DEV-…-1002` → **Pagar / baixar** → Conta financeira “Caixa de simulação” → **Confirmar baixa**.                        | Uma obrigação por NF, gerada automaticamente no ateste; baixa parcial mantém o processo aberto; só encerra ao quitar tudo. | Simulado (sem banco) |
| 11  | Qualquer participante  | Aba **Andamentos**.                                                                                                                                                           | Linha do tempo com autor, data e assinatura de sessão em cada passo.                                                       | Real                 |

Fala de fechamento: “mesmo número, cinco setores, nenhum status alterado à mão — cada passo foi
revalidado no servidor.”

## B. Demo aprofundada (45–60 min)

Faça a express e acrescente:

1. **Devolução pela chefia** (passo 3): escreva o motivo e clique **Devolver para correção**. Sem
   motivo os botões ficam desabilitados e o servidor recusa. Volte como Solicitante: o banner mostra
   o motivo; **Salvar correções e reenviar** (o texto anterior fica no histórico).
2. **Devolução do Financeiro a Compras** (passo 7): **Devolver a Compras** → destino “documentação do
   fornecedor” → motivo (ex.: CND vencida). Compras anexa **Nova versão** e reencaminha; o banner do
   Compras mostra quem devolveu e por quê. Destinos fora da lista são recusados no servidor.
3. **Divergência fiscal** (passo 8): na NF 1002 use R$ 39,00. O ateste fica bloqueado (inclusive pela
   API). A **Chefia de Compras** libera com justificativa; o desvio continua registrado.
4. **Baixa parcial**: pague R$ 1.900 da NF 1002 e mostre o processo ainda em “Recebido total •
   Financeiro”; depois quite os R$ 2.000 restantes.
5. **Teste de alçada ao vivo** (opcional, técnico): com o Solicitante logado, abra o console e mostre
   que a liberação pela API devolve **403**.
6. Faça a **volta pelos setores** (seção C).
7. Para comprador hospitalar (diretoria clínica, TI, DPO), feche com a seção D.

## C. Volta pelos setores (ensaiada em 14/11/2026)

Executada no navegador com troca real de persona, sobre a base recriada. Use o seletor âmbar no topo;
se a persona não tiver acesso à tela atual, ela abre no Dashboard.

| #   | Persona             | Onde / ação                                                                                                                                                         | O que destacar                                                                                                                                                                    | Selo                  |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| 1   | Recepção            | **Agendamento** → DEMO-AG-2 → **Confirmado** (motivo). **Recepção/Atendimentos** → **Recepcionar e abrir atendimento** com fila.                                    | Episódio `ATD-2026-…` e senha na mesma sequência do painel (`D-004`…); identidade conferida.                                                                                      | Real                  |
| 2   | Recepção            | **Painel de Senhas** → **Chamar**.                                                                                                                                  | Prioridade, espera e tempo acima do configurado.                                                                                                                                  | Real                  |
| 3   | Médica              | **Prontuário** → Bento Horizonte → **Revisar e assinar** → **Confirmar e assinar registro**.                                                                        | Rascunho da própria autora; depois de assinado só adendo ou inativação auditada.                                                                                                  | Real (não paperless)  |
| 4   | Regulação           | **Regulação** → DEMO-REG-2 (urgente) → **Autorizar** (nº da autorização) → **Agendar** (data e hora).                                                               | Worklist por exceção; histórico “Triagem → Autorizado → Agendado”; nenhuma transmissão externa.                                                                                   | Real (interno)        |
| 5   | Apresentador        | **Guias** → **Registrar decisão recebida**. **Leitos** → **Ocupar leito** com episódio.                                                                             | Decisão documentada com evidência e vigência; leito vinculado ao episódio.                                                                                                        | Real                  |
| 6   | Faturamento         | **Faturamento** (SIA/SUS · BPA-I) → 4 consultas **0301010072** da tabela SIGTAP oficial 11/2026 → aba **Lotes** → **Gerar arquivo BPA-I** (destino municipal, INE). | Valor SUS (R$ 10,00, tabela oficial) separado do valor contratual (R$ 45,00); arquivo no leiaute DATASUS; nada é transmitido. Sem INE, o arquivo não sai e a pendência é listada. | Piloto                |
| 7   | Faturamento         | **Catálogo** → 5.068 procedimentos SIGTAP 11/2026.                                                                                                                  | Componentes SA/SH/SP, CBOs e instrumentos vindos do pacote oficial.                                                                                                               | Real (carga)          |
| 8   | Manutenção          | **Manutenção** → OS → **Em execução** (responsável). **Patrimônio** → **Registrar liberação do ativo**.                                                             | A liberação é recusada enquanto houver OS impeditiva aberta.                                                                                                                      | Real                  |
| 9   | Prestação de contas | **Conformidade** → **Evidência**. **Transparência** → **Aprovar** → **Registrar publicação**.                                                                       | Evidência com histórico próprio; publicação controlada, sem envio automático ao portal.                                                                                           | Real                  |
| 10  | Privacidade (LGPD)  | **LGPD** → ROPA, Casos/RIPD, Incidentes e Retenção.                                                                                                                 | Tratamentos, risco e prazos; incidente com indicação de comunicação à ANPD.                                                                                                       | Real                  |
| 11  | Qualquer persona    | **ETHRA Córtex** → perguntas sugeridas (“Temos compras paradas?”, “O que precisa da minha atenção agora?”).                                                         | Respostas com fontes verificáveis e limites declarados; somente consulta.                                                                                                         | Real (determinístico) |

Lote SUS: depende do pacote `TabelaUnificada_AAAAMM_v*.zip` do mês da demonstração em
`referencias/sigtap/` (FTP público do DATASUS). CNES e CNS da demo são fictícios (zeros): o arquivo
demonstra o leiaute, não serve para importação real.

## D. Prontuário eletrônico confiável e LGPD (15–18 min, validada em 14/11/2026)

Caminho para o “sem papel”: mostra que o registro não pode ser adulterado sem detecção, quem assina,
quanto tempo é guardado e quem acessou. Faça na ordem: o passo 3 gera o caso que os passos 4 e 5
revisam. O prazo do incidente do passo 8 corre desde a carga da base: reinicie a demonstração no dia.

| #   | Persona            | Onde / ação                                                                                                                                                                                                                                                                                       | O que destacar                                                                                                                                                                                                                                                                                                        | Selo                     |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 1   | Médica             | **Prontuário** → Ana Violeta (DEMO-PR-001) → **Abrir episódio** → aba **Histórico** → **Verificar integridade**.                                                                                                                                                                                  | Recalcula o SHA-256 de cada registro e confere assinatura, livro de auditoria encadeado, adendos e inativações. Selo **Íntegro** por registro; uma alteração direta no banco aparece como violada.                                                                                                                    | Real                     |
| 2   | Médica             | No mesmo registro: **Assinar com certificado** → **Assinar**.                                                                                                                                                                                                                                     | Assinatura criptográfica sobre o hash do registro já assinado; só a autora assina; registro violado é recusado. Chip **Certificado simulado**.                                                                                                                                                                        | Simulado (provedor demo) |
| 3   | Enfermagem         | **Prontuário** → buscar DEMO-PR-003 (Cora Primavera) → **Acesso excepcional (justificado)** → justificativa → **Solicitar acesso excepcional**.                                                                                                                                                   | “Quebra de vidro”: acesso de emergência por 2 horas, com justificativa obrigatória e registro no livro de auditoria.                                                                                                                                                                                                  | Real                     |
| 4   | Privacidade (LGPD) | **Privacidade e LGPD** → aba **Acessos ao prontuário**.                                                                                                                                                                                                                                           | O acesso do passo 3 já está em **Acessos excepcionais a revisar**, com justificativa e acessos na janela.                                                                                                                                                                                                             | Real                     |
| 5   | Privacidade        | **Validar** (ou **Questionar**) → análise → **Validar**.                                                                                                                                                                                                                                          | Revisão assinada e no livro de auditoria; quem usou o acesso não pode revisá-lo; a decisão não é sobrescrita.                                                                                                                                                                                                         | Real                     |
| 6   | Privacidade        | **Quem acessou o prontuário** → DEMO-PR-003 → **Consultar**. Repita com DEMO-PR-001.                                                                                                                                                                                                              | Resumo por pessoa e lista com data, tipo e finalidade (inclusive a verificação de integridade do passo 1). A própria consulta também fica registrada. Só metadados, nunca conteúdo clínico.                                                                                                                           | Real                     |
| 7   | Privacidade        | Aba **Retenção** → prazos de guarda → **Aplicar guarda legal** em DEMO-PR-001 com justificativa (ex.: ação judicial fictícia) → **Confirmar**.                                                                                                                                                    | Guarda mínima de 20 anos (CFM e Lei 13.787/2018); prontuário sob guarda legal nunca entra em avaliação de descarte; descarte nunca é automático. O aviso de política em rascunho é esperado.                                                                                                                          | Real                     |
| 8   | Privacidade        | Aba **Incidentes** → DEMO-INC-002 (já contido e avaliado) → **Registrar comunicação** → ANPD, protocolo fictício → depois **Titulares** → **Encerrar incidente** (causa raiz e ações corretivas).                                                                                                 | Prazo de 3 dias úteis contado da detecção e calculado pelo servidor; etapas na ordem (contenção → avaliação → comunicação → encerramento), cada uma assinada; atraso exige justificativa. O ETHRA não envia nada à ANPD.                                                                                              | Real                     |
| 9   | Enfermagem         | **Prontuário** → Ana Violeta → aba **Resumo agora** → painel **Processo de Enfermagem** (avaliação e diagnóstico já assinados) → **Registrar Planejamento** → objetivos e prescrição → **Revisar antes de assinar** → **Confirmar**. Depois tente um diagnóstico na Cora Primavera (DEMO-PR-003). | Cinco etapas encadeadas (COFEN 736/2024); cada etapa se apoia na anterior assinada; avaliação, diagnóstico, prescrição e evolução só com vínculo de Enfermeiro (COREN, CBO 2235); próxima evolução em 24 h. Na Cora, o diagnóstico é recusado: falta a avaliação.                                                     | Real                     |
| 10  | Médica             | **Prontuário** → Ana Violeta → aba **Histórico** → **Exportar FHIR R4** → **Gerar**. Abra o arquivo baixado para mostrar a estrutura.                                                                                                                                                             | Documento FHIR R4 (tipo document) do atendimento: paciente, atendimento, estabelecimento, profissionais, cada registro assinado com hash e proveniência. Identificadores e perfis SES-GO Core aplicados só quando os dados atendem (a demo avisa que falta CPF). Estrutura conferida no servidor; nada é transmitido. | Piloto                   |

Fala de fechamento: “o hospital consegue provar que o registro é o mesmo de quando foi assinado, quem
o viu e por quê — e nada é apagado sem decisão formal.”

## O que NÃO afirmar

- **Faturamento SUS:** preparação interna (BPA-I/BPA-C/APAC/AIH) e lotes internos. **Não há
  transmissão oficial**; a ação está bloqueada no gateway. Valores são estimativas.
- **Prontuário sem papel:** a assinatura oficial é de **sessão autenticada**, `paperless_eligible: false`.
  O “Certificado simulado” demonstra o fluxo criptográfico, **sem validade jurídica nem cadeia
  ICP-Brasil**. Falta contratar um provedor ICP-Brasil em nuvem e homologar; comprar certificado
  **não basta**. Ver requisitos e pendências no topo do Prontuário.
- **LGPD:** auditoria de acessos e guarda legal são controles internos; não equivalem a certificação
  de conformidade nem substituem o parecer do Encarregado de Dados.
- **Escala:** a demo roda em SQLite local, um servidor. Não é prova de capacidade multiusuário.
- **FHIR:** o documento é conferido estruturalmente no servidor, mas **não** foi validado pelo validador oficial HL7 nem aceito por SES-GO/RNDS; o guia SES-GO Core 1.1.0 está em rascunho e os modelos RNDS dependem de credenciamento.
- **NF-e:** não há consulta à SEFAZ; chave e XML são estruturados para integração futura.

## Contas e reinício

- Senhas individuais (se precisar entrar sem o seletor): `.ethra-local/ACESSOS-DEMO.txt`.
- Reinício seguro: `REINICIAR-DEMONSTRACAO.cmd` (ou `npm run local:demo:reset -- --confirm`).
- PDFs fictícios: `npm run local:demo:pdfs` → `docs/demo-assets/`.
