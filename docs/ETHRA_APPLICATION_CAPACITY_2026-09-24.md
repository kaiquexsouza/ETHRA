# ETHRA — capacidade do aplicativo — 24/09/2026

Relatório incremental; plano Builder e cotas do workspace confirmados em leitura da interface em 24/09/2026. Capacidade hospedada e concorrência ainda não medidas. App principal 6a9ff99e32235f3b1cc25f96.

## O que está demonstrado

| Dimensão                    | Evidência atual                                                                                      | Limite da conclusão                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Contas na administração     | Listagem paginada de 50, busca exata por e-mail, organização e situação no Data Port                 | Não define número máximo de contas contratadas                                                          |
| Volume de listagem          | Fixture isolada com 50.000 contas, consulta da última página, 51 registros solicitados e 50 exibidos | Mock em memória; não é teste de servidor ou banco Base44                                                |
| Tempo observado no ensaio   | 13,93 ms na execução focada e 18,68 ms dentro da suíte para a consulta no mock                       | Duas amostras locais, sem rede; não usar como SLA                                                       |
| Usuários simultâneos        | Não medido                                                                                           | Exige ambiente isolado, observabilidade, plano/API e teste autorizado                                   |
| Funcionários/profissionais  | Existem User, UserUnit, HealthProfessional e ProfessionalEngagement com finalidades distintas        | Cadastro profissional não implica conta, licença ou acesso clínico                                      |
| Registros de negócio/anexos | Não medido nesta rodada                                                                              | Limites de armazenamento, tamanho de arquivo, retenção e API precisam de confirmação oficial e do plano |
| Estrutura institucional     | UI CEMAB 2026 mostrou 33 setores e 32 com liberação, zero cargos ocupados                            | Fonte institucional integral ainda precisa ser reconciliada; não criar níveis/ocupantes por suposição   |

Nenhum teste de carga foi executado na base institucional. Nenhuma conta de demonstração foi criada.

## Gargalos e riscos confirmados

- Administração tinha consulta sem paginação e aplicação automática de convites ao carregar a tela. Corrigidos na rodada 2.
- Concessão de acessos ainda executa múltiplas escritas legadas e recria vínculos UserUnit. Necessita comando backend com autorização, idempotência, verificação de concorrência e auditoria coerente antes de homologação multiadministrador.
- Validação de convite por consulta evita depender da página atual; não substitui unicidade transacional. E-mails legados com caixa divergente requerem revisão controlada.
- Catálogos da listagem usam leitura completa limitada; formulário de edição e listAdminCatalog ainda possuem consultas legadas a revisar.
- Paginação por offset não oferece snapshot estável durante alterações simultâneas. Atualizar a lista recomeça a consulta atual; não afirmar exportação completa consistente.
- Não há ensaio de importação massiva, anexos, concorrência, filas, throughput ou recuperação após falha.

## Para concluir o relatório da manhã

Confirmar limites oficiais e plano efetivo sem contratar ou alterar assinatura; separar estimativas de evidências. Medir somente com fixtures/ambiente isolado autorizado. Registrar limites desconhecidos explicitamente. Manter funcionários, contas/licenças, simultaneidade, armazenamento e limites de API como dimensões separadas.

## Atualização da rodada 13 — limites de consulta assistencial

- Busca de pacientes: fixture isolada com 801 registros localizou resultado após a posição 500. Outro cenário com 5.000 pacientes solicitou 51 linhas ao adapter e retornou 50 com aviso de refinamento. Os filtros incluem organização/unidade/status/termo no servidor; isso elimina a varredura prévia de pacientes na aplicação, mas não prova indexação ou latência do banco hospedado.
- Até 128 caracteres por termo. Equipe assistencial consulta metadados em páginas de 250 com teto de 5.000 vínculos; ausência de vínculo evita consulta a Patient. Histórico/episódios usam orçamento próprio de 5.000 e falham explicitamente se excedido. São limites de segurança por operação, não quantidade máxima de funcionários, pacientes, contas ou registros armazenáveis.
- Busca por substring com regex pode depender de recursos/índices do provedor para grandes volumes. Compatibilidade dos operadores foi conferida no SDK instalado; sucesso e desempenho hospedados permanecem sem medição. O smoke real desta rodada verificou apenas a recusa de autorização, sem consulta a pacientes reais.
- 933 testes automatizados passaram; não são 933 usuários simultâneos. Não houve teste de carga em produção nem nova medição de licenças, armazenamento/anexos, throughput ou quotas do plano. Não inferir capacidade ilimitada dos ensaios em memória.

## Atualização da rodada 14 — geração de referências e consultas pontuais

Cadastro de paciente e abertura de episódio deixaram de carregar tabelas para contar linhas e gerar MR/ATD. As referências novas usam UUID completo com prefixo e ano; duas criações com contagens idênticas produziram números diferentes em fixtures. Não é ensaio de carga/concorrência de produção nem garantia transacional. Repetir o mesmo pedido ainda requer idempotência de comando, pendente.

Duplicidade de CPF/CNS/MR consulta no máximo 2 IDs; contexto de paciente também usa limite 2, e vínculo prévio da equipe limite 1. O resultado não devolve dados de outra unidade. Esses limites reduzem transferência/varredura na aplicação; não provam indexação, unicidade sob concorrência nem capacidade do plano. Limites oficiais de contas, simultaneidade, armazenamento e API continuam sem confirmação nesta rodada. Nenhum cadastro institucional foi criado para medir volume.

## Atualização da rodada 15 — orçamento de validação de referências

Abertura manual aceita até 25 membros únicos, incluindo o responsável e o autor quando aplicável. Usuário/setor/origem regulatória são consultados por identificador com limite 2 e campos mínimos. Cada membro usa a política central de sessão e grants; esse reuso mantém consistência de autorização, mas ainda requer medição hospedada para equipes grandes. O teto não significa 25 usuários simultâneos nem limite de contas do app. Os 50 cenários novos usam apenas fixtures; nenhuma carga, atribuição de equipe real ou limite contratual foi testado nesta rodada.

### Incremento 16 — orçamento do diagnóstico de acesso

O contexto do Cortex lê no máximo 101 metadados de concessões por usuário/unidade/organização; até 100 são processados, excesso permanece indisponível para ferramentas clínicas e é encaminhado para revisão. Suporte de acesso evita preparar registros de pacientes selecionados. Isso reduz consultas desnecessárias e limita trabalho por solicitação; não mede usuários simultâneos, limite de cadastros, licenças ou capacidade hospedada. Suíte atual: 1.123 testes. Nenhum teste de carga institucional foi executado.

## Rodada 17 — limites oficiais e plano efetivo

Fontes primárias consultadas em 24/09/2026. Configurações do workspace associado ao editor do app confirmaram **Builder**; não foi alterada assinatura, contratado serviço nem exposta credencial.

| Dimensão                                  | Confirmação                                                                                                                                     | Aplicabilidade e limite da conclusão                                                                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plano efetivo                             | Interface autenticada: Builder, 250 créditos de mensagens e 10.000 de integrações por ciclo                                                     | Cotas do workspace, compartilhadas entre apps; não são licenças nem usuários simultâneos                                                                                               |
| Saldo observado às 08:06 UTC              | 247,33/250 mensagens usadas, 2,67 disponíveis; 33/10.000 integrações usadas                                                                     | Fotografia do momento; não reserva saldo e pode mudar com outros usos                                                                                                                  |
| Renovação indicada                        | 08/10/2026 às 12:00 UTC (09:00 America/Sao_Paulo)                                                                                               | Não houve compra, resgate nem alteração do ciclo                                                                                                                                       |
| Itens por consulta                        | Base44 documenta máximo de 5.000 itens por requisição e recomenda paginação                                                                     | Não é máximo de linhas da coleção nem máximo de funcionários; ETHRA usa limites menores por operação. [Dados do app](https://docs.base44.com/Building-your-app/Managing-your-app-data) |
| Armazenamento agregado                    | Documentação não fixa teto total por app/plano                                                                                                  | Isso não comprova desempenho ilimitado, retenção contratual, backup ou SLA. [Planos](https://docs.base44.com/Account-and-billing/Billing-and-plans)                                    |
| Créditos de execução                      | Leituras/escritas comuns do banco não consomem créditos de integração; serviços como IA possuem consumo variável                                | Não confundir créditos com chamadas máximas por segundo ou garantia de disponibilidade. [Créditos](https://docs.base44.com/Account-and-billing/Credits)                                |
| Upload do app publicado, referência geral | UploadFile: 50 MB para imagens/documentos/dados/áudio e 100 MB para vídeo                                                                       | Limites variam por tipo/serviço; não aplicar automaticamente ao upload privado. [Mídia](https://docs.base44.com/Building-your-app/Using-media)                                         |
| Anexo privado no ETHRA                    | src/lib/privateFiles.js rejeita acima de 20 × 1024 × 1024 bytes, usa UploadPrivateFile; importador ZIP de contratos aplica o mesmo teto por PDF | 20 MiB por arquivo nos helpers revisados, exibidos como “20 MB”. Leitura do código; upload no limite não foi executado nem capacidade total medida                                     |
| Contas de acesso/licenças                 | Não foi localizado nesta consulta um teto contratual verificável de usuários finais                                                             | Membros de workspace são colaboradores da construção, distintos de contas do ETHRA; não declarar ilimitado                                                                             |
| Funcionários/profissionais                | Os cadastros e vínculos existentes são distintos de contas autenticadas                                                                         | Máximo hospedado não medido; 50.000 contas sintéticas em memória não são 50.000 funcionários homologados                                                                               |
| Simultaneidade e taxa de API              | QPS, throughput, concorrência e latência hospedada não confirmados                                                                              | Não extrapolar limites de APIs administrativas para as entidades/runtime do app                                                                                                        |

As cotas observadas são coerentes com o catálogo Builder, mas a prova do plano é a interface autenticada. O saldo de mensagens pertence à construção na plataforma; não é evidência de disponibilidade do provider do Cortex. O Cortex continua determinístico após a indisponibilidade 403 documentada anteriormente. Não foi repetida chamada externa nesta rodada.

Próximo ensaio recomendado em ambiente isolado: medir listagens filtradas/paginadas e anexos sintéticos com latência p50/p95, erros, limites de requisição e observabilidade; depois variar concorrência gradualmente conforme autorização e limites do provedor. Não foi realizado nesta noite. Não há base para prometer número de usuários simultâneos ou capacidade institucional máxima.

### Incremento 18 — limites de validação da recepção

A conferência da recepção reutiliza a política central de sessão/grants, inclusive no replay de comandos. A busca por episódios da marcação pede até 2 linhas e somente metadados para detectar duplicidade; conta do responsável também usa limite 2 e campos de autorização. Essas mudanças reduzem leitura desnecessária e evitam varredura dos episódios na operação revisada. Consultas centrais de unidades/vínculos continuam paginadas com os orçamentos existentes; outras áreas operacionais ainda têm leituras amplas. 55 cenários adicionais usam fixtures isoladas; não medem QPS, latência hospedada ou usuários simultâneos. Plano/cotas e limites oficiais são os confirmados na rodada 17, sem nova alteração contratual.

### Incremento 19 — leituras pontuais de recepção

Patient, guia e regulação no check-in usam somente campos necessários, com limite 2 por referência; recuperação de ticket procura comando/vínculo de marcação também com limite 2 para detectar ambiguidade. A releitura de regulação antes da conciliação mantém a projeção. Onze falhas artificiais foram recuperadas sequencialmente sem duplicar episódio/senha nas fixtures. Isso não mede throughput, p95, simultaneidade ou bloqueio distribuído; consultas de outras operações ainda podem ser amplas. Nenhuma carga de produção ou nova estimativa de usuários foi realizada.

## Atualização R20 — limites de autorização operacional

careOperationsGateway consulta metadados de grants no recorte de usuário/organização/unidade com detector de excesso: 101 solicitados para limite 100. Na listagem de unidades, 1.001 solicitados para limite 1.000 no conjunto e 100/unidade. Excesso exige revisão e não entrega lista parcial; não significa limite de funcionários, contas ou registros do hospital. Admin sem grant continua administrativo, mas não abre dados identificáveis assistenciais por esse papel isolado. O agregado autorizado de presença do Cortex foi preservado.

100 testes novos de acesso, 292 direcionados e 1.329 totais passaram com checks/build; são validações de comportamento isolado, sem novas medições de carga/latência hospedada. Busca ampla de pacientes, workspaces e concorrência distribuída seguem gargalos pendentes. Cotas Builder e demais limites oficiais/observados registrados acima não mudaram. Nenhum provider externo ou capacidade ilimitada foi habilitado.

## Atualização R21 — volume retornado na busca de pacientes

O seletor operacional deixou de paginar todos os pacientes da unidade antes de filtrar. Agora pede uma página de **31 identidades mínimas**, mostra até **30** e solicita refinamento quando há mais. Em fixture isolada com 5.000 correspondências: uma chamada de Patient.filter, 31 linhas retornadas e 30 exibidas. Em 801 cadastros: nome alvo encontrado com grafia simples/acentuada sem percorrer páginas no gateway. Não foram medidos tempo de banco, índice, QPS ou concorrência hospedada. O servidor do provedor ainda pode fazer varredura interna para regex; limite de retorno não prova custo constante.

39 testes novos; total 1.368 aprovado. O volume da fixture não define quantidade de funcionários, contas/licenças ou usuários simultâneos. Demais leituras amplas de workspace e limites oficiais já registrados permanecem pendentes. Não houve carga em produção, novos usuários ou upload de dados reais.

## Atualização R22 — disponibilidade da interface

As cinco telas assistenciais passaram a exigir contexto carregado/completo antes de habilitar comandos e a descartar a subárvore de campos/resultado na troca de unidade/persona/área. Respostas atrasadas não iniciam reload de uma página desmontada. A trava de envio é local ao formulário; não constitui exclusão distribuída entre usuários.

28 testes novos, total 1.396 aprovado; prévia móvel de 358 px sem rolagem horizontal no fluxo conferido. Estes ensaios verificam comportamento e acabamento, sem medir simultaneidade, latência hospedada, capacidade de cadastro, licenças ou volume total. Cotas e limites confirmados na R17 permanecem a referência; nenhum novo usuário, grant, carga ou serviço foi criado.

## Atualização R23 — orçamento de leitura e auditoria

Projeções operacionais do Cortex e histórico usam páginas de até 250, com máximo de 2.000 linhas e detector de excesso; histórico de leito aplica o mesmo teto ao conjunto de eventos diretos e de ocupações. Referência do pai pede no máximo 2 linhas de metadados. Campos livres e referências de paciente desnecessárias não são carregados nesses caminhos. A auditoria grava uma ocorrência de metadados por consulta bem-sucedida, inclusive vazia.

Fixtures de 0/250/2.000/2.001 linhas verificaram completude, limites e recusa sem parcial; 57 testes novos, 165 direcionados aprovados. Isto limita trabalho/retorno por consulta, não o total de funcionários, contas ou capacidade hospedada. Índices, latência, QPS, concorrência e crescimento do registro de auditoria não foram medidos. No histórico ainda falta filtro por período/cursor na UI para navegar conjuntos maiores sem exceder orçamento. Não houve carga de produção nem contratação de infraestrutura.
