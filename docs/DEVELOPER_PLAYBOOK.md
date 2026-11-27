# ETHRA Governança — Guia de manutenção segura

Este é o procedimento recomendado para qualquer desenvolvedor que assumir manutenção do ETHRA.

## 1. Antes de alterar qualquer coisa

Leia, nesta ordem:

1. `README.md`
2. `docs/ARCHITECTURE.md`
3. `docs/DATA_MODEL.md`
4. `docs/CODE_REVIEW_GUIDE.md`
5. `src/modules/README.md`

Depois:

- identifique o módulo dono da regra;
- procure usos existentes antes de renomear status/campo/entity;
- crie checkpoint/commit antes de mudanças estruturais ou de segurança;
- prefira dados `[DEMO]` para validação manual não destrutiva.

## 2. Preparação para revisão local

```bash
npm ci
npm run check
```

Essa sequência revisa código sem conectar o banco nem executar functions.
Para subir interface/runtime, siga a seção específica do `README.md` e confira o
ambiente autorizado. `npm run dev` sozinho não garante banco isolado. Não presumir
que instruções de projetos backend CLI se aplicam sem adaptação a este app do Builder.
No sandbox remoto, a escrita dos arquivos já sincroniza o app; não executar deploy/push.

## 3. Fronteira de código

### Pages

`src/pages/` deve:

- coordenar estado de tela;
- compor componentes;
- chamar services;
- tratar feedback de UI.

Não deve concentrar persistência/regra de negócio.

### Modules

`src/modules/<dominio>/services` é a fronteira padrão para consultas/comandos de domínio no frontend.

`src/modules/<dominio>/config` contém fontes centrais de labels/status/fluxos.

### Backend functions

Use function/gateway quando a operação exigir um ou mais itens:

- autorização de servidor;
- atomicidade/invariante;
- idempotência;
- assinatura/auditoria segura;
- segredo de integração;
- mutação crítica de estoque;
- dado clínico sensível;
- processamento/importação relevante.

## 4. Regra de acesso ao Runtime ETHRA

Não introduza SDK de provider nem acesso direto a entities em novas pages/components. Services usam `ethraRuntime`; SDK Base44 fica apenas nos adapters.

Acessos diretos fora dos services são reservados a infraestrutura explícita:

- auth/session;
- assinatura;
- arquivos privados;
- exclusão administrativa controlada;
- páginas de login/recuperação.

Se uma page precisar de dados, adicione uma função ao service do domínio.

## 5. Onde mexer por demanda

### Etapas/status de processo

`src/modules/processes/config/processConfig.js`

### Abertura/carregamento de processo

`src/modules/processes/services/processService.js`

### Compras/cotações

`src/modules/purchases/services/purchaseService.js`

### Pós-compra

`src/modules/purchases/services/purchasePostAwardService.js`

### Documentos obrigatórios de contrato

`src/modules/contracts/config/contractConfig.js`

### Fluxo/formalização de contrato

`src/modules/contracts/services/contractProcessService.js`

### Financeiro do contrato

`src/modules/contracts/services/contractFinancials.js`
`src/modules/contracts/services/contractFinanceService.js`

### Fornecedores/CNPJ

`src/modules/suppliers/services/supplierService.js`
`base44/functions/cnpjLookup/`

### Estoque

`src/modules/inventory/`
`base44/functions/inventoryGateway/`
`base44/functions/inventoryRequestGateway/`
`base44/functions/inventoryCountGateway/`

### Prontuário

`src/modules/clinical/`
`base44/functions/clinicalGateway/`

### Regulação

`src/modules/regulation/`
`base44/functions/regulationGateway/`

### Faturamento SUS

`src/modules/billing/`
`base44/functions/susBillingGateway/`
`base44/functions/susBillingGateway/modules/`

### LGPD

`src/modules/privacy/`
`base44/functions/privacyGateway/`

### Rotas/menu

`src/config/routes.jsx`
`src/config/navigationConfig.js`

### Permissões

`src/modules/administration/config/permissionCatalog.js`

## 6. Processos auditáveis

Não faça alteração direta de `Process` quando ela representar decisão/andamento relevante sem trilha correspondente.

Padrão de frontend existente:

```js
await signedProcessMovement({
  process,
  user,
  movementType: 'stage_changed',
  actionLabel: '...',
  note: '...',
  patch: { current_stage: '...' },
  snapshot: { ... },
});
```

Operações críticas podem passar pelo gateway seguro correspondente.

## 7. Pessoas, cargos e unidades

Nunca inserir nomes de pessoas em autorização. Use IDs e vínculos de:

- `User`
- `Department`
- `OrganizationalPosition`
- `CurrentRoleHolder`
- `UserUnit`
- `AccessProfile`

Não assumir que somente CEMAB e HMIAB existirão.

## 8. Schemas e RLS

Alteração de schema é mudança de alto risco. Antes de mudar:

- localizar todos os leitores/escritores;
- avaliar migração dos dados existentes;
- revisar RLS;
- revisar integrações/relatórios;
- criar checkpoint.

Não criar schemas placeholder/noop/probe no app persistido.

## 9. Base44 Functions

Ao alterar function:

- validar auth;
- validar permissão;
- validar organization/unit scope;
- retornar erro funcional claro;
- proteger idempotência quando a operação puder repetir;
- não confiar em autorização somente do frontend.

O `susBillingGateway/entry.ts` é dispatcher. Novos comportamentos devem entrar nos handlers/shared modules apropriados, não voltar a transformar o entrypoint em monólito.

## 10. Documentos

Administrativos/contratuais usam armazenamento privado. Não substituir por URL pública para “facilitar”. A publicação externa deve passar pelo fluxo de transparência.

## 11. Homologação assistencial

Prontuário, Regulação e Faturamento SUS ainda estão em homologação. Não remover avisos/gates de homologação sem validação institucional.

## 12. Validação antes de merge/publicação

Executar:

```bash
npm run check
```

O comando inclui arquitetura, Data Port, drift PostgreSQL, portabilidade, bundles de todos os backends, a suíte automatizada atual e o build frontend. No inventário desta revisão há 29 entrypoints e 1.615 testes isolados (1.614 passaram; um teste de demonstração foi ignorado por ausência do pacote oficial SIGTAP local). Ainda é necessário ampliar testes integrados/end-to-end, multiusuário e concorrência, além de validar o runtime Deno hospedado; build não substitui essas verificações. Consulte `docs/VALIDATION_REPORT.md` e `docs/REVIEW_FINDINGS.md`.

Checklist:

- [ ] build concluído;
- [ ] typecheck concluído;
- [ ] lint concluído;
- [ ] login/rotas protegidas preservados;
- [ ] fluxo de Compra preservado;
- [ ] fluxo de Contratação preservado;
- [ ] alterações críticas geram auditoria/assinatura;
- [ ] documentos permanecem privados;
- [ ] nenhuma pessoa foi hardcoded;
- [ ] regra já centralizada não foi duplicada;
- [ ] mudanças de schema/RLS possuem revisão específica;
- [ ] telas alteradas mantêm comportamento responsivo.

## 13. Áreas de maior risco

- `src/lib/AuthContext.jsx`
- `src/lib/signedActions.js`
- `src/lib/processDeletion.js`
- `src/lib/privateFiles.js`
- `base44/functions/secureProcessAction/`
- `base44/functions/inventoryGateway/`
- `base44/functions/clinicalGateway/`
- `base44/functions/susBillingGateway/`
- schemas de `Process`, `ActionSignature`, `ProcessMovement`, `Patient`, `ClinicalRecord`, `Inventory*` e faturamento SUS.
