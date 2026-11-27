# Módulos de negócio do ETHRA

`src/modules` é a camada onde ficam regras, services, configs e componentes específicos dos domínios. Pages devem chamar essa camada; módulos acessam infraestrutura somente através do `ethraRuntime`.

## Padrão de pasta

Nem todo módulo precisa possuir todas as pastas, mas a convenção é:

```text
src/modules/<dominio>/
├── config/       status, labels, fluxos e constantes do negócio
├── services/     consultas e comandos via Runtime ETHRA
└── components/   UI específica do domínio quando útil
```

## Módulos

### `administration/`

Usuários, perfis, unidades autorizadas, estrutura/cargos e serviços administrativos.

### `processes/`

Núcleo compartilhado dos processos de Compras e Contratações: status, etapas, acesso, carregamento de contexto e abertura de solicitações.

### `purchases/`

Itens de compra, cotações, mapa de cotação, vencedor e fluxo pós-compra.

### `suppliers/`

Cadastro corporativo único, CNPJ, consulta cadastral e vínculos do fornecedor.

### `contracts/`

Pesquisa de mercado, documentos, formalização, contrato vigente, financeiro, aditivos e lifecycle.

### `inventory/`

Catálogo, Grupo/Subgrupo, estoques, saldos, movimentações, requisições, recebimentos e inventário físico.

### `governance/`

Parcerias, planos, metas, recursos, prestação de contas, obrigações, conformidade, transparência e relatórios institucionais.

### `privacy/`

ROPA, retenção, casos de proteção de dados e incidentes.

### `integrations/`

Fila e serviços compartilhados para conectores externos. Integrações específicas devem nascer aqui ou em backend próprio, nunca diretamente em páginas.

### `clinical/`

Prontuário/MPI, atendimentos, registros clínicos e concessões de acesso. **Homologação controlada.**

### `regulation/`

Fila e estados da Regulação Assistencial. **Homologação.**

### `billing/`

Produção, catálogo, pré-auditoria, competência, importação e cockpit do Faturamento SUS. **Homologação.**

## Regra de acesso aos dados

Nova regra para manutenção:

- `src/pages/*` não deve acessar entities/runtime diretamente;
- componentes de negócio também devem preferir services;
- services de módulos podem consultar entities para operações simples;
- mutações críticas devem delegar para functions/gateways através do Runtime ETHRA;
- SDK de provider não entra em `src/lib` nem nos módulos; fica confinado em `src/platform/adapters/<provider>/`.

## Onde estão rotas e menu

- rotas: `src/config/routes.jsx`
- navegação/menu: `src/config/navigationConfig.js`
- códigos de permissão: `src/modules/administration/config/permissionCatalog.js`

## Backend SUS

A API de frontend continua chamando `susBillingGateway`, porém a implementação backend está em `base44/functions/susBillingGateway/modules/`, dividida por responsabilidade. Não voltar a concentrar novos fluxos em `entry.ts`.

## Validação mínima ao alterar um módulo

```bash
npm run check
```

Não mover arquivo apenas por estética. Uma reorganização deve reduzir acoplamento, duplicidade ou responsabilidade misturada e precisa preservar o comportamento funcional.
