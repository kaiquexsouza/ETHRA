# Profissionais, PJs e catálogo de faturamento

Incremento de 15/09/2026. Objetivo: reduzir redigitação da identificação profissional, organizar procedimentos por especialidade/CBO e separar valores ausentes de valores efetivamente zerados. Nenhum profissional, paciente ou vínculo fictício foi incluído no banco para testar esta entrega.

## 1. Uso na interface

Acesso de Superadmin: **Administração → Profissionais & prestadores** (`/admin/profissionais`). A Central de Faturamento e o Catálogo também oferecem acesso a esse cadastro.

A ordem prática é configurar as especialidades institucionais, cadastrar a pessoa e registrar seus vínculos de atuação. As PJs são fornecedores já existentes; contratos e unidades também são reutilizados, sem cadastros corporativos paralelos.

### Profissional

Nome, CNS, conselho, registro/UF, RQE quando aplicável e associação opcional a um usuário já existente. A associação ao usuário não cria conta e não concede permissões ou acesso ao prontuário. Validação de CNS nesta etapa é de formato, não consulta nacional CADSUS; os registros profissionais precisam ser conferidos pela instituição.

### Vínculo de atuação

Profissional + PJ + unidade + especialidade interna + CBO + período + papel (executante e/ou solicitante). Pode existir mais de um vínculo para a mesma pessoa. Contrato é opcional; quando informado, deve pertencer à mesma PJ/unidade e cobrir a data do serviço para que seja usado na captura.

A situação ativa e a vigência do vínculo são conferidas na data do atendimento. CBO é preservado como seis caracteres, inclusive códigos alfanuméricos presentes na distribuição SIGTAP. O campo de observação da conferência CNES é somente uma anotação: não muda o estado para verificado.

### Captura

Na data e unidade selecionadas, escolher o executante preenche os dados cadastrais. O servidor resolve a identidade a partir do ID do vínculo e ignora dados de CNS, CBO, PJ ou nome forjados pelo cliente. Nome, CNS, conselho, RQE, CBO, PJ, contrato e CNES da unidade são preservados em uma cópia no lançamento.

O solicitante é separado e opcional nesta etapa. Não é automaticamente igual ao executante. Diagnóstico, indicação, justificativa clínica, conteúdo do laudo e autorização externa não são inventados.

Correções avulsas de lançamento já associado não permitem editar CNS/CBO por cima do vínculo. Troca explícita de vínculo gera nova resolução na data do serviço e auditoria. Uma simples edição do cadastro do profissional não reescreve eventos anteriores. Lançamentos já vinculados a lote permanecem protegidos pelas regras de correção anteriores.

Na produção, filtros de consulta por profissional, PJ e especialidade usam os identificadores e nomes salvos no lançamento. A montagem do lote é desabilitada enquanto esses filtros locais estiverem ativos, com mensagem para limpá-los: não se monta um lote contendo eventos ocultos sob a suposição de que o recorte visual é a seleção de envio.

## 2. Especialidade não é autorização profissional

`BillingSpecialty` é um agrupamento interno configurável. O cadastro admite códigos de procedimentos expressamente incluídos e/ou CBOs relacionados. O filtro aceita um procedimento quando o código está explicitamente mapeado ou quando há interseção entre os CBOs mapeados e a relação procedimento→ocupação carregada da referência.

Não classifica por palavras na descrição, não presume que uma especialidade legal equivale ao CBO e não transforma cadastro de especialidade em habilitação. Um procedimento pode aparecer em mais de uma especialidade.

Sem mapeamento institucional, a lista de especialidades fica vazia. Sem relações CBO carregadas, a interface informa a limitação; não inventa compatibilidade. O novo sincronizador deve ser utilizado para carregar as relações da competência. Instalar este código não equivale a reprocessar os dados antigos.

## 3. Catálogo

`/admin/procedimentos` passa a ter filtros combináveis de organização, competência, tabela, texto/código, especialidade interna, CBO, grupo/subgrupo, instrumento, situação e condição dos valores. A leitura é paginada no serviço e a apresentação tem 50 resultados por página.

Colunas financeiras do SIGTAP: SA, SH, SP e SH + SP. O valor geral legado aparece somente como informação de divergência quando não coincide com o resumo dos componentes. SP não é um cálculo automático do honorário contratual do profissional/PJ.

Condições visíveis:

- SA igual a zero com SH/SP não zerados;
- todos os componentes explicitamente zerados;
- componentes não carregados (exibidos como “Não carregado”, nunca convertidos em zero);
- resumo legado divergente dos componentes;
- relações CBO ainda ausentes.

O faturamento deixa de usar o valor-resumo genérico como substituto de componentes SUS ausentes. SA igual a zero continua zero; não é trocado pelo valor hospitalar. Ausência de componente gera valor não utilizável para a captura até conferência, em vez de um preço inventado.

## 4. Investigação de zeros e qualidade da carga

No início da análise foram observadas 23 linhas com `value = 0` no recorte consultado do cadastro, incluindo situações em que os componentes hospitalares não eram zero e descrições divergentes em relação a um pacote mais recente da mesma competência.

Pacote consultado para análise técnica, sem importação ao banco por este agente:

- competência: 2026-09;
- arquivo: `TabelaUnificada_202609_v2609111202.zip`;
- transporte: espelho técnico `ackernel.com.br`;
- tamanho: 2.155.813 bytes;
- SHA-256: `7eac16523ec5c37f50d9ab17347658af04940ebbcd752f518ea259a82e74de5e`;
- 5.023 procedimentos interpretados;
- 4.209 com relações de CBO não vazias;
- 891 com SA, SH e SP explicitamente zerados no pacote analisado.

Os totais são do pacote consultado, não uma contagem final certificada do banco do ETHRA nem confirmação da autenticidade oficial do espelho. Um hash de recebimento não equivale à comparação com um hash publicado pelo DATASUS.

Na leitura inicial, `0301010048` aparecia zerado e `0201010496` tinha descrição divergente do pacote. Em nova consulta ao banco, durante esta mesma sessão, esses registros já passaram a indicar respectivamente SA R$ 6,30 e SA R$ 46,19, com o nome do pacote mais recente. Não foi executada chamada de sincronização ou atualização desses registros pelo agente nesta etapa; portanto, não atribuir essa mudança de dados à edição do código. A amostra final ainda não continha as novas relações `allowed_cbos`/`cbo_names`, reforçando a necessidade de verificar o estado da carga antes de usar os filtros profissionais.

Não foi demonstrada uma causa única para todos os zeros nem reproduzida a importação histórica original. As categorias de exibição e o diagnóstico evitam confundir zero de componente, ausência de dados, diferença entre revisões e divergência do cadastro.

## 5. Novo importador e diagnóstico

`base44/functions/susBillingGateway/modules/sigtapParser.ts` é um parser puro. Usa os arquivos `*_layout.txt` do próprio pacote para obter posições e tamanhos, em vez de supor offsets monetários de uma edição antiga. Interpreta procedimento, instrumentos, detalhes, ocupações, relações procedimento/ocupação, financiamento, grupo e subgrupo.

Rejeita campo monetário ausente/inválido, código duplicado, linha truncada, competência divergente, arquivo necessário ausente, coluna duplicada e sobreposição de posições. A validação do pacote ocorre antes das gravações. Nomes de CBO, componentes e proveniência ficam em `compatibility_rules`.

**Diagnosticar carga e valores** consulta um pacote disponível e compara descrição/componentes/resumo sem gravar. Informa divergências, relações ausentes e até 30 exemplos. A comparação pode envolver revisões diferentes da mesma competência; não tratar toda diferença como erro comprovado de parsing.

**Recarregar SIGTAP da competência** é uma ação explícita, com confirmação e aviso de origem em espelho técnico. A gravação integral não foi executada nesta sessão. O caminho ainda precisa ser exercitado no ambiente hospedado autorizado, incluindo limites de tempo e recuperação de falha parcial. O sync anterior continua usando lotes de upsert; não há transação única de toda a carga.

## 6. Arquivos e dados

- `HealthProfessional`, `ProfessionalEngagement`, `BillingSpecialty`: três schemas novos, com RLS restrita a admin.
- `BillingEvent`: campos opcionais de identificação, vínculo e cópias cadastrais; nenhum histórico foi migrado ou sobrescrito automaticamente.
- `billingGateway/modules/professionals.ts`: cadastro, consulta restrita, vigência e resolução de vínculos.
- `billingGateway/modules/production.ts`: preenchimento pelo servidor e correção auditada.
- `billingGateway/modules/policy.ts`: CBO alfanumérico e ausência de componente financeiro.
- `src/modules/billing/services/professionalService.js`: fronteira frontend de consulta/operação.
- `src/modules/billing/config/catalogueTools.js`: filtros e distinção visual dos componentes.
- Componentes `ProfessionalDirectory`, `BillingProfessionalSelection`, `BillingCapturePanel`, `BillingEventCorrection` e `BillingProductionPanel`.

## 7. Limites e segurança

Esta entrega não emite guias oficiais nem APAC/AIH completas. As cópias cadastrais preparam a identificação para os adaptadores futuros; não constituem assinatura clínica, autorização do gestor, validação de conselho ou confirmação de vínculo CNES. O fechamento e os envios oficiais permanecem sujeitos aos bloqueios de homologação.

Duplicidade de cadastro e sobreposição de vigências são verificadas antes da gravação. Ainda não constituem garantia transacional sob concorrência distribuída; adicionar índices/regras atômicas na plataforma e testes multiusuário antes de uso produtivo. Escrita seguida de auditoria é uma operação composta; o gateway comunica falha da auditoria após gravação sem recomendar repetir a inclusão.

A aplicação de permissões depende de RLS e gateway; esconder campos no cliente não é autorização. Não criar funcionários automaticamente a partir da PJ nem associar médico por semelhança de nome.

## 8. Validação

Os testes novos exercitam regras reais com armazenamento e SDK substituídos em memória. Incluem identidade/PJ/unidade, papéis, vigência, contrato, escopo, duplicidade, sobreposição, falha de auditoria, snapshots, proibição de sobrescrever CNS/CBO vinculados, filtros combinados, CBO alfanumérico, campos financeiros e parser orientado por leiaute. Não fazem chamadas ao banco institucional.

O parser também foi executado contra o ZIP público descrito acima fora da aplicação, sem escrever procedimentos. O caminho completo pela interface autenticada e o runtime Deno hospedado ainda exigem validação.

## Referências técnicas consultadas

- Manual BPA: https://wiki.saude.gov.br/sia/index.php/BPA
- Cadastro de profissional no CNES: https://wiki.saude.gov.br/cnes/index.php/Como_cadastrar_um_profissional_no_CNES
- Distribuição por competência SIGTAP: https://wiki.saude.gov.br/sigtap/index.php/Download

Essas referências oficiais fundamentam a separação de identificação, ocupação, estabelecimento e competência. Não autenticam o espelho utilizado no teste técnico.
