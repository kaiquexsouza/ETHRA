# Faturamento SIA/SIH — preparação interna (15/09/2026)

## Escopo entregue

Esta etapa implementa preparação de produção, conferência e montagem interna de lotes. Não implementa um leiaute oficial, não transmite arquivos e não substitui BPA, APAC, SISAIH01 ou o processamento pelo gestor. Não foram criados pacientes, procedimentos, processos, contratos ou lotes no banco institucional durante a implementação. Os testes usam armazenamento em memória.

## Navegação e operação

A rota `/faturamento` apresenta a **Central de Faturamento**. A unidade e a competência de apresentação ficam no topo. As áreas são:

- **SIA/SUS · Ambulatorial:** BPA-I, BPA-C e APAC, com recorte por instrumento.
- **SIH/SUS · Hospitalar:** linhas AIH vinculadas ao atendimento; não são contas completas.
- **Outros pagadores:** convênio/particular separados da preparação SUS.

A área **O que falta para o piloto?** é somente leitura. Agrupa pendências, mostra referências por mês utilizado, quantidades e valores estimados. O botão **Resumo interno** gera JSON de contagens/valores e motivos, sem IDs de pacientes/atendimentos, CNS ou autorizações. Não é um arquivo importável no aplicativo oficial.

O formulário busca pacientes e atendimentos existentes; não cria cadastros implicitamente. Mudança de unidade, apresentação, instrumento ou pagador reinicia a seleção para não reaproveitar vínculos de outro recorte. Catálogo é consultado pelo mês de referência e pesquisado por código/descrição; a lista mostra até 100 correspondências e informa esse limite.

**Corrigir dados do lançamento** permite somente CBO, CNS do executante e autorização em registros ainda não vinculados a lote. Demais alterações não são autorizadas por essa ação. O backend revalida e registra auditoria.

## Competências e catálogo

`BillingEvent.competence` representa apresentação/processamento. O novo campo opcional `reference_competence` identifica a referência usada. No piloto BPA ela acompanha o mês do atendimento, calculado em America/Sao_Paulo no backend. Para APAC/AIH, o campo é informado, mas a determinação completa da referência aplicável ainda depende do adaptador específico.

O novo núcleo não substitui silenciosamente a referência ausente por outra competência. A pré-auditoria técnica antiga também deixou de aplicar fallback de competência para SIGTAP. Outras rotinas legadas de importação ainda exigem revisão específica; não confundir essa correção com homologação completa do importador.

Os valores são estimativas: o ambulatório usa SA quando disponível, inclusive zero; a estimativa hospitalar usa SH + SP quando esses componentes estão presentes. O servidor recalcula a referência SUS; não confia no preço enviado pelo navegador. Isso não reproduz a valorização completa de uma AIH nem comprova crédito ou recebimento financeiro.

O sincronizador passa a preservar `detail_codes` nos metadados do procedimento em futuras cargas; não foi executada sincronização automática nesta rodada.

## Lotes e retomada

Um lote novo exige organização, unidade, apresentação, pagador e instrumento únicos. `mixed` foi bloqueado. Só entram registros prontos e sem lote; não se deve confundir o status legado de evento `submitted` (rótulo **Em lote**) com transmissão externa.

`BillingBatch` recebeu campos opcionais `assembly_status`, `request_key` e `planned_event_ids`, sem alterar RLS nem migrar dados existentes. A montagem registra o plano; falhas deixam `partial`/`open`. **Retomar montagem** usa o lote existente e confere os vínculos. Um lote só fica `complete` depois da conferência final e da auditoria. Lotes legados sem esses metadados exigem revisão.

O identificador de tentativa reaproveita chamadas sequenciais repetidas. **Não é garantia transacional ou exactly-once em concorrência**: a plataforma de entidades exige avaliação separada de criação simultânea, reserva de eventos e compare-and-swap. A suíte reproduz falha parcial e repetição sequencial, não prova concorrência distribuída.

Limites do piloto: até 100 eventos por montagem, até 20.000 registros por leitura paginada e até 12 meses de referências numa conferência. Ultrapassar o limite gera erro explícito; não retorna total parcial como completo. O tempo de execução com volume real ainda precisa ser medido.

## Conferência estrutural e segurança

`billingGateway` verifica sessão, usuário ativo, perfil ativo, `screen.billing`, `billing.manage` para escrita, concessão clínica vigente e vínculo com a unidade para usuários comuns. A unidade e a organização devem estar ativas; consultas e alterações usam o escopo do registro. Contas administradoras continuam com acesso administrativo às unidades ativas.

As verificações incluem formato da competência, data de execução, quantidade inteira positiva para SUS, CNES da unidade, código SIGTAP, referência exata, metadados de instrumento, CBO/CNS e autorizações quando aplicáveis. CNS/CBO são checagens de formato e compatibilidade carregada, não validação nacional de identidade ou vínculo profissional. BPA-I aceita procedimentos elegíveis para apresentação consolidada, conforme o manual BPA. O conflito de BPA-C e BPA-I no mesmo procedimento/competência/estabelecimento é apontado.

`AuditLog` registra os comandos implementados. Não foi convertida a auditoria genérica em ledger imutável, nem certificado todo o controle de acesso assistencial. As pendências de Regulação e de outros gateways permanecem em `REVIEW_FINDINGS.md`.

## Remessa e legado técnico

**Bases, arquivos e integrações** preserva a área técnica existente, inicialmente recolhida para não sobrecarregar a tela de trabalho. Preparar remessa cria somente rascunho de lote completo/conferido. A ação de alterar transmissão oficial foi bloqueada no gateway, inclusive para Superadmin. Não há botão de aceite/envio fictício habilitado.

Imports, sincronização de referências e fechamento técnicos são funções legadas, ainda sujeitas a revisão de escopo, proveniência, paginação e falhas parciais. A nova conferência de preparação não muta esses estados nem certifica as referências apenas por `synced`.

## Organização de código e empacotamento

Frontend: `src/modules/billing/config`, `services`, `components`; `src/pages/Billing.jsx` compõe o fluxo.

Backend:

- `base44/functions/billingGateway/entry.ts`: autenticação/dispatch.
- `billingGateway/modules/access.ts`: escopo, concessões e paginação.
- `billingGateway/modules/policy.ts`: regras puras da preparação.
- `billingGateway/modules/production.ts`: catálogo, captura, correção/auditoria.
- `billingGateway/modules/batches.ts`: montagem, retomada e validação interna.
- `billingGateway/modules/preflight.ts`: conferência agregada somente leitura.
- `base44/functions/susBillingGateway/modules/`: referências e handlers técnicos existentes.

Durante esta etapa a plataforma recusou imports `../_shared/...` fora da pasta de uma função. Os módulos foram movidos para dentro de cada gateway. `check:functions` agora verifica essa fronteira além da sintaxe/bundle. O sucesso anterior do esbuild, sozinho, não demonstrava compatibilidade com o empacotamento hospedado.

## Validação e limites da evidência

A suíte ficou com 70 testes: 37 novos casos de faturamento e os 33 anteriores. Eles executam as regras e handlers reais com SDK/banco substituídos em memória, incluindo falha de gravação na montagem, controle de escopo, catálogo exato, correção limitada e bloqueio das transições oficiais. Não acessam dados institucionais.

`npm run check` foi executado no estado final com código de saída 0: formatação, arquitetura, frontend typecheck, lint, bundles, testes e build. O resultado não substitui teste autenticado da interface, execução em Deno hospedado, concorrência nem importação real de arquivo no captador oficial.

Os templates aposentados `Register.jsx` e `OAuthConsent.jsx`, rematerializados pela plataforma, ficam explicitamente fora de lint/typecheck. O verificador de arquitetura falha se código ativo importar esses templates. As exclusões não atingem os componentes ativos de faturamento.

## Fontes oficiais consultadas

Consultadas em 15/09/2026; o manual BPA se identifica como versão 12/2020. Referência conceitual não equivale a homologação do leiaute de 2026.

- https://wiki.saude.gov.br/sia/index.php/BPA — modalidades de BPA, apresentação versus atendimento, referência mensal, importação de sistemas proprietários e geração de remessa pelo captador.
- https://wiki.saude.gov.br/sih/index.php/P%C3%A1gina_principal — AIH, captação e processamento hospitalar.
- https://wiki.saude.gov.br/sigtap/index.php/Download — tabela e documentação de referência por competência.

## Próximo aceite operacional

Obter com o faturamento os nomes/versões dos executáveis, competências usadas e nomes de arquivos de entrada/saída. Em ambiente separado, trabalhar com amostra fictícia ou desidentificada, implementar um adaptador por instrumento e confrontar importação, quantidades e críticas no captador oficial. Não reenviar produção já faturada nem liberar envio sem validação institucional.

## Incremento de cadastro profissional e catálogo

O novo fluxo de captura exige a escolha de vínculo executante em `HealthProfessional`/`ProfessionalEngagement`. O servidor preenche a identidade, CBO, PJ, contrato e CNES; o solicitante é separado. A produção permite consulta por profissional/PJ/especialidade; os filtros não são uma autorização de execução. O catálogo agora separa SA/SH/SP e usa relações carregadas ou mapeamentos institucionais explícitos para as especialidades. Consulte `BILLING_PROFESSIONALS_CATALOG.md` para uso, diagnóstico de zeros, proveniência e limites. Nenhum formulário oficial APAC/AIH passou a ser emitido por este incremento.
