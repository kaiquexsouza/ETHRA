# Higienização para apresentação — 15/09/2026

## Escopo confirmado no banco

Foram identificadas três organizações sintéticas aposentadas e os seus registros de propriedade. A base institucional mantém exatamente dois processos demonstrativos e um contrato demonstrativo fora desses ambientes. Nas consultas verificadas, os ambientes aposentados continham 21 processos de Compra, 24 contratos e 14 eventos de faturamento.

Preservar sem alterar conteúdo, numeração, anexos ou andamento:

- CEMAB-2026-DEMO-001;
- CEMAB-2026-DEMO-CONTRATO-001;
- DEMO-001/2026;
- usuários, cadastros institucionais e referências SIGTAP/CNES.

## Duas operações diferentes

1. **Consultas de apresentação:** `src/api/operationalScope.js` estreita consultas de entidades pelos três IDs de organizações/unidades comprovadamente sintéticas. A exclusão ocorre no filtro enviado ao banco, antes da paginação. Serviços de domínio, indicadores e exportações que usam o cliente único recebem o mesmo recorte. Não é uma regra de autorização e não altera RLS. A seleção local de uma unidade aposentada é descartada na inicialização. Referências SUS e User não recebem esse recorte.
2. **Exclusão definitiva:** Administração → Limpeza de dados antigos de teste. O endpoint `presentationCleanupGateway` exige Superadmin autenticado/ativo e confirmação explícita. Não inicia automaticamente ao abrir o app. Usa um inventário fechado de tenants e entidades, prepara cópia privada antes de qualquer exclusão, rejeita vínculos operacionais vindos da instituição, confere a integridade dos exemplos e das referências e persiste progresso no `CommandExecution`. Nenhum schema é apagado por essa ação. Usuários, catálogos SUS e arquivos administrativos originais não são apagados.

**Estado desta entrega:** as consultas foram verificadas e o código da manutenção foi instalado. A exclusão física NÃO foi executada através do conector de chat, que não disponibiliza ação de delete. Somente um resultado do endpoint com `status=completed` e `verified=true` comprova a execução; build aprovado não comprova remoção de dados.

## Manutenção e segurança

- Os IDs fixos são uma lista de migração de dados verificada, não nomes ou IDs usados para conceder acesso institucional.
- Helpers da função ficam dentro de sua própria pasta; o empacotador hospedado rejeitou imports relativos para fora dela. Isso foi corrigido neste endpoint.
- A cópia privada e o registro administrativo da limpeza são preservados para recuperação/auditoria. A limpeza não elimina silenciosamente essa trilha mínima.
- As funções de consulta clínica/faturamento já usam unidade/organização selecionadas; o adaptador de entidades não reescreve respostas de functions.
- Referências/auditoria institucionais a dados de teste bloqueiam a remoção quando comprometeriam integridade. Origem duvidosa não é motivo para apagar.
- Lotes pequenos podem ser retomados. Não há runner independente do navegador; a página explica que deve permanecer aberta ou que a operação precisa ser retomada.
- Novos registros ou alterações depois da preparação causam bloqueio/necessidade de revisão, em vez de ampliar a exclusão automaticamente.

## Verificações

Build, typecheck, lint, arquitetura, 15 bundles de backend e 33 testes unitários passaram. Os 19 novos testes verificam recorte de consultas, preservação dos exemplos/referências, política de exclusão e rejeição de chamadas anônimas, usuários comuns e administradores inativos. Testes são locais, sem banco ou rede; não constituem execução real da remoção.
