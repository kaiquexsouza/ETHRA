# ETHRA — inventário e revisão do projeto

**Data:** 26/11/2026  
**Escopo de execução:** primeira etapa de auditoria, preparação para Vercel e refatoração segura.

## Resumo executivo

O ETHRA é uma aplicação React/Vite de gestão hospitalar organizada por domínios. Base44
continua sendo a infraestrutura hospedada de autenticação, dados, arquivos privados e
gateways. O runtime local com SQLite permite desenvolvimento isolado; não substitui
Base44 em produção. O SQL PostgreSQL é um baseline de portabilidade, sem dados e sem
cutover homologado.

A Vercel pode hospedar o frontend estático mantendo o backend atual. Não se deve remover
SDK, schemas, gateways ou adapters Base44 nessa fase. O caminho correto do build externo
é `npm run build:base44`; `npm run build` monta o runtime local em `dist-local`.

## Cobertura e inventário

O checkout contém 939 arquivos rastreados pelo Git. A validação arquitetural percorre
569 arquivos de código e verificou:

| Área                                   |                 Inventário atual |
| -------------------------------------- | -------------------------------: |
| Páginas                                |                               50 |
| Pastas de módulos                      | 15, incluindo Cortex transversal |
| Arquivos de services em `src/modules/` |                               59 |
| Gateways / entrypoints Base44          |                               29 |
| Adapters de runtime local por gateway  |                               29 |
| Schemas ativos                         |                              134 |
| Rotas protegidas                       |                               58 |

A revisão automatizada combinou import/layer/cycle checks, portabilidade, typecheck,
lint, formatter, bundle dos gateways, testes e builds. Isso é um inventário estático:
não equivale a leitura humana linha a linha de cada arquivo, auditoria de segurança,
teste contra Base44 hospedado ou aprovação clínica. Nenhum dado institucional foi lido
ou migrado.

## Mapa das pastas

| Pasta                                    | Conteúdo e decisão                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/pages/`                             | Composição das telas; permanece como camada de interface.                                         |
| `src/modules/`                           | Services, configurações e componentes de domínio. É a fronteira padrão para regras de negócio.    |
| `src/components/`, `src/hooks/`          | Shell, biblioteca visual, componentes reutilizados e hooks compartilhados.                        |
| `src/platform/`, `src/core/`, `src/lib/` | Runtime/Data Port, contratos neutros, kernel e infraestrutura transversal.                        |
| `base44/entities/`                       | 134 schemas ativos usados pelo provider hospedado.                                                |
| `base44/functions/`                      | 29 gateways. Cada gateway mantém seu runtime local devido às regras de empacotamento Base44.      |
| `server/local/`                          | Backend local Node/SQLite e armazenamento privado em disco, destinado a desenvolvimento.          |
| `migration/postgres/`                    | DDL/manifests gerados; sem exportação de registros, RLS PostgreSQL pronta ou migração executável. |
| `scripts/`, `tests/`                     | Gates, geradores, empacotadores, testes de domínio/runtime/gateway e validações locais.           |
| `docs/`                                  | Arquitetura, modelo de dados, operação, homologação e evidências históricas.                      |
| `public/`                                | Arquivos estáticos do frontend.                                                                   |
| Raiz                                     | Configuração do build, manifests de proveniência, lockfile e comandos Windows.                    |

### Arquivos/artefatos que não devem ser removidos nesta etapa

- `base44/functions/*/runtime.ts`: adapters exigidos pelo empacotamento dos 29 gateways.
- `scripts/retired-artifacts.json`: inventário explícito de artefatos aposentados que a
  plataforma pode rematerializar; é proteção operacional, não lixo descartável.
- `migration/postgres/`: baseline de saída do provider, embora ainda não seja produção.
- `server/local/`: necessário para o ambiente local já documentado e testado.
- `EXPORT-MANIFEST.json` e `ORIGIN-MANIFEST.json`: evidências de proveniência/empacotamento.
- `src/api/base44Client.js`: shim legado com zero imports de negócio; só deve sair após
  confirmar compatibilidade com ferramentas e integrações externas ao código.

Não foi encontrado fundamento suficiente para excluir arquivos-fonte de forma segura.
ESLint detecta imports não utilizados, mas isso não prova que um arquivo inteiro não
seja carregado por rota, ferramenta ou empacotamento do provider.

## Base44, Vercel e banco

| Componente                                      | Situação atual                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `@base44/sdk` e `src/platform/adapters/base44/` | Necessários para sessão e runtime Base44 no frontend hospedado.                                        |
| `base44/entities/`                              | Schemas/RLS de origem da persistência atual; não remover.                                              |
| `base44/functions/`                             | Backend atual para validações, autorização e mutações sensíveis; continua necessário.                  |
| `@base44/vite-plugin`                           | Usado no ambiente Builder; desativado no build Vercel, onde não se deve injetar ferramentas de edição. |
| `server/local/` + SQLite                        | Apenas desenvolvimento/revisão individual; não é API serverless de produção.                           |
| `migration/postgres/`                           | Modelo-alvo gerado, não conectado à aplicação nem preenchido com dados.                                |
| Vercel                                          | Alvo da interface estática; exige rewrite SPA, build Base44 e variáveis públicas de configuração.      |

Para a etapa atual, manter Base44 como backend é a opção de menor risco. Para uma saída
futura, recomenda-se PostgreSQL gerenciado como banco relacional principal, mas será
necessário implementar e homologar RLS/constraints, autenticação, storage privado,
exportação/importação, reconciliação, dual-run e rollback antes de qualquer cutover.

## Refatorações aplicadas nesta etapa

- Adicionado `vercel.json` para que deep links do React Router retornem `index.html`.
- O build Vercel omite o plugin de edição/preview Base44, sem trocar o runtime Base44.
- Rotas/páginas agora usam importação sob demanda e um fallback `Suspense` compartilhado.
- O chunk principal medido caiu de aproximadamente 1,99 MB para 145 KB; `CortexBrain`
  permanece como chunk isolado de aproximadamente 530 KB e ainda gera aviso de tamanho.
- README e documentação central atualizados com o mapa do projeto, build Vercel e métricas
  atuais.
- Lockfile corrigido: faltavam entradas opcionais `@emnapi/core` e `@emnapi/runtime`, o que
  fazia `npm ci` falhar antes dos testes.

## Pontos prioritários para próximas refatorações

1. Dividir telas muito extensas, começando por `src/pages/Clinical.jsx` (~118 KB),
   `src/pages/Warehouse.jsx` (~83 KB) e `src/pages/ContractDetail.jsx` (~82 KB).
2. Decompor gateways monolíticos com testes de caracterização, começando por
   `base44/functions/financialCoreGateway/entry.ts` (~76 KB) e
   `base44/functions/clinicalGateway/entry.ts` (~67 KB). Preservar autorização, assinaturas,
   idempotência e respostas externas durante a extração.
3. Rever o chunk `CortexBrain` (~530 KB), mantendo-o fora do carregamento inicial.
4. Acrescentar testes integrados autenticados, concorrência/falha parcial e operação no
   backend hospedado. A suíte local não substitui validação real multiusuário.
5. Só então decidir se shims, dependências ou arquivos compatíveis com o Builder podem
   ser aposentados; confirmar usos fora do repositório antes de deletar.

## Validação executada

- `npm ci`: concluído após sincronizar o lockfile.
- `npm run check`: formatação, arquitetura, portabilidade, modelo PostgreSQL, typecheck,
  lint, bundles, testes e build local.
- `npm run build:base44` com `VERCEL=1` e `VITE_ETHRA_RUNTIME=base44`: concluído.
- `npm run local:check`: 52 testes, 51 aprovados e um ignorado por ausência do pacote
  oficial SIGTAP local.
- `npm test`: 1.615 testes no total, 1.614 aprovados e um ignorado pelo mesmo asset ausente.

Os builds e testes não validam credenciais, configuração de domínio Base44, CORS,
persistência institucional ou autorização em produção. Prontuário, Regulação e
Faturamento SUS continuam sujeitos à homologação clínica/institucional documentada.
