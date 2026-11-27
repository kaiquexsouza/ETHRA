# ETHRA — roteiro de apresentação

## Abrir e entrar

No PC preparado, abra **http://127.0.0.1:4173**. Use **apresentador@demo.ethra.local** e a senha do arquivo `.ethra-local/ACESSO-APRESENTACAO.txt`. Essa conta permite passear pelos módulos e consultar os prontuários fictícios.

Se o servidor estiver fechado, dê dois cliques em **INICIAR-DEMONSTRACAO.cmd**, dentro da pasta extraída do ETHRA. Mantenha a janela aberta. Se aparecer que o ETHRA já está funcionando, abra o endereço acima. Node.js 24 LTS é necessário. A primeira instalação também baixa as dependências.

Escolha **[DEMO] Hospital Aurora** no seletor de unidade. O **[DEMO] Centro Clínico Horizonte** demonstra o contexto de uma segunda unidade; os casos operacionais estão concentrados no Hospital Aurora.

## O que está preparado

- 37 setores, com os nomes e a relação de subordinação recuperados do Base44; 33 possuíam a marca do organograma na origem.
- 50 cargos ocupados por 50 funcionários fictícios: 37 responsáveis de setor e 13 operadores. Uma conta adicional é o apresentador. O administrador original foi preservado.
- Perfis, aprovações por chefia, vínculos de unidade, concessões clínicas e sete personas de trabalho.
- 10 processos, seis fornecedores, seis propostas, dois mapas de cotação, dois contratos e duas obrigações financeiras.
- Seis produtos, dois estoques, lotes, entradas, transferência e uma requisição pendente.
- 12 pacientes fictícios, quatro episódios, um registro assinado localmente e um rascunho, cinco agendamentos, três guias, quatro solicitações de regulação, cinco leitos e um caso cirúrgico planejado.
- Filas e senhas, produção para conferência no faturamento, patrimônio e manutenção, parcerias e metas, emenda planejada, vencimentos, transparência, conformidade e privacidade.

**Cargos e ocupantes são uma composição fictícia compatível com os setores.** A consulta online de cargos falhou; portanto não se afirma uma reprodução exata dos cargos do Base44. Nenhum funcionário, paciente, contrato ou documento real foi importado.

## Apresentação de 25 a 35 minutos

| Passo                         | Onde abrir                                                                                       | O que mostrar                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 · Estrutura                 | Administração → Estrutura organizacional (`/admin/estrutura-organizacional`)                     | Superintendência → gerências → coordenações → setores. Mostre a chefia vinculada e quem libera solicitações. Em Usuários, mostre cargo, setor, perfil e unidades.                                                                                                                                                                                                                          |
| 2 · Solicitação e autorização | Protocolos (`/protocolos`)                                                                       | Abra **[DEMO] Reposição de luvas para a Farmácia**: há uma autorização pendente. Mostre também **[DEMO] Ajustar especificação de material**, devolvido com motivo. A linha do tempo identifica quem agiu.                                                                                                                                                                                  |
| 3 · Compras                   | Compras (`/compras`)                                                                             | Abra **[DEMO] Comparativo de materiais assistenciais**. Compare três propostas e o mapa gerado. O processo de **Recebimento de material de escritório** já possui mapa selecionado para explorar o recebimento.                                                                                                                                                                            |
| 4 · Estoque                   | Almoxarifado (`/almoxarifado`)                                                                   | Mostre central e Farmácia: 500 luvas entraram, 50 foram transferidas. Há produto abaixo do mínimo, lote próximo do vencimento e requisição de 30 luvas aguardando atendimento.                                                                                                                                                                                                             |
| 5 · Contratos                 | Contratos vigentes (`/contratos/vigentes`)                                                       | Abra **APRES-001/2026**: serviço médico, valores, vigência, documento fictício e competência. O segundo contrato vence em aproximadamente 28 dias. Nos processos, mostre um caso no Jurídico e outro em Assinaturas.                                                                                                                                                                       |
| 6 · Financeiro                | Financeiro (`/financeiro`)                                                                       | A fatura médica é de R$ 20.000: R$ 5.000 foram baixados na simulação e R$ 15.000 continuam em aberto. A manutenção tem uma obrigação de R$ 5.000. Mostre origem, fonte, conta e histórico.                                                                                                                                                                                                 |
| 7 · Recepção                  | Agendamento, Atendimentos e Painel de Senhas (`/agendamento`, `/atendimentos`, `/painel-senhas`) | Mostre os horários reservados, uma vaga livre e três senhas. Faça o check-in de um agendamento e acompanhe a presença; ou chame uma senha fictícia.                                                                                                                                                                                                                                        |
| 8 · Assistência               | Prontuário (`/prontuario`)                                                                       | Abra **[DEMO] Ana Violeta** para mostrar a avaliação assinada localmente. **[DEMO] Bento Horizonte** tem rascunho de evolução, que pertence à médica fictícia. Use a conta médica para editá-lo e assiná-lo. Na aba **Histórico**, **Verificar integridade** confere hash, assinatura e livro de auditoria; **Assinar com certificado** usa um provedor simulado, sem validade ICP-Brasil. |
| 9 · Regulação e guias         | Regulação e Guias (`/regulacao`, `/guias`)                                                       | Mostre solicitações em triagem, espera e autorização. Há guia autorizada e guias pendentes. Nenhum envio para sistema externo foi realizado.                                                                                                                                                                                                                                               |
| 10 · Cirurgia e leitos        | Centro Cirúrgico e Leitos (`/centro-cirurgico`, `/leitos`)                                       | Caso planejado com sala, profissional e guia pendente; leitos disponíveis, um ocupado e um em manutenção. Mostre os pré-requisitos antes da execução.                                                                                                                                                                                                                                      |
| 11 · Faturamento              | Faturamento (`/faturamento`)                                                                     | **SIA/SUS · BPA-I**: quatro consultas com o código real 0301010072 da tabela SIGTAP oficial 11/2026, valor SUS e valor contratual separados, lote conferido e arquivo BPA-I no leiaute DATASUS (aba Lotes). Os quatro eventos internos de R$ 120 continuam em **Outros pagadores → Instrumento: Outro**. Nada é transmitido.                                                               |
| 12 · Infraestrutura           | Patrimônio e Manutenção (`/patrimonio`, `/manutencao`)                                           | Três patrimônios, planos periódicos, uma ordem aberta e outra em execução, vinculada ao contrato de manutenção.                                                                                                                                                                                                                                                                            |
| 13 · Governança               | Governança, Emendas, Vencimentos e Conformidade                                                  | Parceria, plano, três metas e prestação de contas em preparação; uma emenda planejada; documentos vencido, próximo do vencimento e regular; requisito interno fictício e evidência.                                                                                                                                                                                                        |
| 14 · Transparência e LGPD     | Transparência e LGPD (`/transparencia`, `/lgpd`)                                                 | Dois contratos aguardando revisão para publicação; atividade de tratamento em rascunho, caso de titular e exercício de incidente. Em **Retenção**, prazos de guarda do prontuário (20 anos) e guarda legal; em **Acessos ao prontuário**, quem acessou cada prontuário e a revisão dos acessos de emergência (roteiro comercial, seção D). Não há publicação nem comunicação externa.      |
| 15 · Visão de gestão          | Dashboard, Relatórios e Córtex (`/dashboard`, `/relatorios`, `/cortex`)                          | Relacione processos, contratos, pendências e estoque. O Córtex local usa análise determinística dos dados locais; uma resposta de IA externa depende de configuração separada.                                                                                                                                                                                                             |

Os cenários em etapas avançadas foram inicializados para permitir navegar sem repetir todo o cadastro. As movimentações identificam essa preparação. Isso não significa que todas as etapas anteriores foram executadas ou validadas ponta a ponta.

## Trocar de papel durante a apresentação

Saia da conta atual e entre com a conta desejada. As senhas individuais estão em `.ethra-local/ACESSOS-DEMO.txt`. Não é necessário alterar permissões.

| Papel               | E-mail                           | Exemplo                                                |
| ------------------- | -------------------------------- | ------------------------------------------------------ |
| Apresentador        | apresentador@demo.ethra.local    | Percorrer o sistema com visão ampla.                   |
| Solicitante         | solicitante@demo.ethra.local     | Criar solicitação e corrigir o pedido devolvido.       |
| Chefia da Farmácia  | chefia.farmacia@demo.ethra.local | Aprovar, devolver ou rejeitar a solicitação da equipe. |
| Compras             | compras@demo.ethra.local         | Propostas, mapa e andamento da compra.                 |
| Contratos           | contratos@demo.ethra.local       | Cadastro contratual e competências.                    |
| Financeiro          | financeiro@demo.ethra.local      | Conferência e baixa de valores fictícios.              |
| Almoxarifado        | almoxarifado@demo.ethra.local    | Saldos, lotes, requisições e movimentos.               |
| Recepção            | recepcao@demo.ethra.local        | Agendamento, check-in e senhas.                        |
| Médica              | medica@demo.ethra.local          | Prontuário, integridade e assinatura com certificado.  |
| Enfermagem          | enfermeiro@demo.ethra.local      | Processo de Enfermagem (assina como Enfermeiro).       |
| Regulação           | regulacao@demo.ethra.local       | Solicitação, análise e programação assistencial.       |
| Faturamento         | faturamento@demo.ethra.local     | Conferência de produção e pendências.                  |
| Prestação de contas | governanca@demo.ethra.local      | Parcerias, metas e transparência.                      |
| Privacidade         | privacidade@demo.ethra.local     | Casos, ROPA, guarda legal e auditoria de acessos.      |
| Manutenção          | manutencao@demo.ethra.local      | Patrimônio e ordens de serviço.                        |

As contas comuns continuam sujeitas às permissões do produto. O solicitante, por exemplo, não pode acessar o financeiro nem o prontuário.

## Dados e limites da simulação

Nomes de pessoas e empresas, casos assistenciais, valores, anexos e identificadores são sintéticos. Os CNPJs de demonstração têm dígitos para permitir a validação local de formulários, mas **não foram consultados nem verificados**. O CNS e o registro profissional são deliberadamente fictícios. Anexos de texto exibem “DOCUMENTO FICTÍCIO — SEM VALIDADE”. Assinaturas locais registram ações dos usuários de teste; não são assinaturas ICP-Brasil. O “Certificado simulado” também não tem validade jurídica.

Não utilize os cenários para realizar consultas cadastrais oficiais, transmitir faturamento, publicar em portais ou enviar e-mails. A carga não aciona esses serviços. Demonstrações de etapas oficiais devem terminar na conferência e nas pendências locais.

## Para os desenvolvedores

```powershell
npm ci
npm run local:setup
npm run local:demo
npm run local:start
```

Pare o servidor antes de executar `local:demo`. A carga prepara uma cópia, só substitui a instalação após o término e preserva a pasta anterior em `.ethra-local-backup-demonstracao-*`. Reexecutar a carga **não reinicia** a apresentação: mantém IDs, senhas e alterações dos registros existentes. Para um cenário novo, extraia o pacote em outra pasta e rode novamente; as datas serão calculadas na primeira carga.

O pacote compartilhável contém código, documentação e gerador dos cenários. A pasta `.ethra-local`, suas cópias e os arquivos de acesso ficam somente nesta instalação. Cada colega recebe novas senhas ao preparar o próprio ambiente.

Implementação modular em `server/local/demo/`: organização, governança, suprimentos e assistência. Processos, aprovações, entradas e transferências de estoque, baixa financeira, senhas da fila e assinatura clínica usam os gateways existentes. Cadastros e posições iniciais dos cenários usam carga local controlada. Nenhuma regra de autenticação ou autorização foi afrouxada.
