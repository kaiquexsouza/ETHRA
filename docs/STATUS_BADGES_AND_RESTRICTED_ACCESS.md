# Status e perfil restrito — 16/09/2026

## Correção visual

O status em Dashboard → Processos recentes usava um `span` inline com borda e permitia quebra de linha. Em coluna estreita, texto e borda eram fragmentados (por exemplo, “Em andamento”).

`src/components/common/StatusBadge.jsx` centraliza a apresentação com inline-flex, largura intrínseca, sem encolhimento, sem quebra e sem truncamento. As cores, nomes e valores continuam nos módulos. A célula de data do Dashboard também não quebra. A tabela permanece no contêiner horizontal existente; não há overflow escondido na página para disfarçar perda de conteúdo.

Foram adotados selos nas listagens/detalhes de Dashboard, Protocolos, Compras/Contratações, contratos/pagamentos, usuários, profissionais, Regulação, Prontuário, Fornecedores, Transparência, Relatórios e componentes de Faturamento. Textos narrativos e nomes extensos de perfis não receberam uma regra global de nowrap.

## Perfil preparado, não uma conta criada

Criado um perfil novo, sem alterar os perfis já atribuídos:

**Contratos e Financeiro — restrito**

Permissões exatas: `screen.contracts`, `contract.manage`, `finance.manage`, `document.upload`.

Financeiro significa neste modelo competências, valores e pagamentos contratuais. Não inclui Faturamento SUS. Não foram concedidas permissões de Dashboard geral, Protocolos gerais, Compras, Estoque, Assistência, Faturamento SUS ou Administração. Não há wildcard.

O perfil está preparado, mas não foi criado usuário, enviado convite, atribuído vínculo ou alterada conta existente. Faltam nome, e-mail e unidades pretendidas. Um convite futuro deve usar papel comum `user`, nunca `admin`. O login e as permissões efetivas precisam ser verificados após configurar o destinatário.

O redirecionamento de `PermissionRoute` agora escolhe uma tela permitida pela configuração central em vez de voltar incondicionalmente ao Dashboard, evitando loop para perfis restritos. O primeiro destino de quem só tem Contratos é `/contratos/vigentes`. Sem telas autorizadas, é apresentada a negativa de acesso. Isso não concede permissões novas nem substitui RLS/backend.

### Limites de acesso pendentes de homologação

Os processos gerais em `/protocolos` continuam sem permissão neste perfil. O escopo desta preparação é contratos vigentes/documentos/financeiro contratual. Não foi concedido acesso geral a Protocolos apenas para liberar detalhes de contratações. Antes de ampliar o uso para todo o fluxo pré-contratual, revisar a rota e a autorização de processo por tipo/unidade. As RLS administrativas legadas baseadas em organização não foram reescritas nesta correção; restrição visual/rotas não é prova de isolamento de todas as APIs. Consultar `REVIEW_FINDINGS.md` antes de liberar produção.

## Testes reproduzíveis

- `npm run check`: formatação, arquitetura, tipos, lint, bundles, testes e build.
- `tests/status-badges.test.mjs`: texto completo, classes não fragmentáveis, template exato e destino permitido sem loop.
- `npm run check:ui`: inclui Dashboard nas páginas inspecionadas e `tests/ui-offline/status-badges.cjs`.
- Verificação específica: Dashboard real com dados fictícios e conjunto de 26 rótulos reais em tabela estreita, larguras 320/390/768/1440 pixels e escala CSS de 100%/200%. Mede linhas de texto, retângulos, conteúdo dentro da célula, ausência de selos aninhados e overflow da página.

Cenários usam Chromium e APIs em memória. Não provam comportamento de Safari/iOS, pinch-zoom real ou sessão autenticada. Não criam pacientes, contratos, compras ou dados de demonstração no banco. A confirmação de foco do teste do menu móvel aguarda o fechamento assíncrono antes de verificar a restauração, sem retirar a asserção.

## Referências

- https://developer.mozilla.org/pt-BR/docs/Web/CSS/Reference/Properties/white-space — regra nowrap.
- https://docs.base44.com/developers/references/sdk/docs/interfaces/auth — contrato do convite e papel de usuário.

## Resultado da validação

Em 16/09/2026, `npm run check` passou integralmente: 149 testes, 15 bundles, tipos, lint, arquitetura, formatação e build. A revisão isolada `check:ui` passou: 30 configurações de páginas sem overflow da página ou erro JavaScript; 18 interações; 16 combinações de largura/escala para selos, com texto completo e sem fragmentação. Nenhum usuário/convite foi criado. A única gravação de dados desta tarefa foi o novo perfil não atribuído.
