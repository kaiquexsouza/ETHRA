# ETHRA — primeiros passos

Este repositório reúne o código do **ETHRA Governança / Hospital OS** e a implementação
local para revisão nos computadores dos desenvolvedores. Neste checkout, o inventário
atual contém 50 telas, o ETHRA Cortex, 29 gateways e 134 schemas ativos, além do servidor
local, testes e documentação. Esse total inclui dois schemas temporários ainda pendentes de
aposentadoria; veja a [auditoria de refatoração e migração](docs/REFACTORING_AND_MIGRATION_AUDIT_2026-11-27.md).
O projeto é compartilhado somente pelo repositório Git.

## Demonstração comercial (atualizado em 12/11/2026)

- **INICIAR-DEMONSTRACAO.cmd** — prepara, recompila e abre a demo com troca de persona `[DEMO]`.
- **REINICIAR-DEMONSTRACAO.cmd** — recria os cenários do zero (pede confirmação e guarda backup).
- Roteiro express (15–20 min) e aprofundado: [docs/DEMO_COMERCIAL_ROTEIRO.md](docs/DEMO_COMERCIAL_ROTEIRO.md).
- Resultado, evidências e limites: [docs/RELATORIO_SPRINT_DEMO_2026-11-12.md](docs/RELATORIO_SPRINT_DEMO_2026-11-12.md).

## Abrir no Windows

**Para apresentar o sistema com funcionários e fluxos fictícios**, clone o repositório e
abra **INICIAR-DEMONSTRACAO.cmd** na pasta do projeto. Entre com o acesso gerado em
`.ethra-local/ACESSO-APRESENTACAO.txt`. O [roteiro de apresentação](docs/DEMONSTRACAO_GUIADA.md)
explica os setores, contas e cenários de cada módulo. O procedimento abaixo prepara
uma instalação inicialmente vazia para desenvolvimento.

1. Instale **Node.js 24.x**, com npm. A primeira instalação das dependências usa internet.
2. Clone o repositório em uma pasta onde você tenha permissão de escrita.
3. Entre na pasta do projeto e abra **`INICIAR-ETHRA.cmd`**.
4. Mantenha a janela aberta e acesse **http://127.0.0.1:4173**.
5. Use o acesso gerado em **`.ethra-local/ACESSO-LOCAL.txt`** após a preparação.

Cada computador gera sua própria senha e seu próprio banco. A conta do Base44 não
é necessária para essa execução local. Se ocorrer erro, leia a mensagem na janela
de inicialização; os detalhes estão em [LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md).

Para preparar pelo terminal, na pasta do projeto:

```bash
npm ci
npm run local:setup
npm run local:start
```

O ambiente validado foi Windows com Node.js 24.21.0. Linux e macOS ainda precisam
de validação própria. O serviço abre somente no próprio computador.

## O que revisar

| Pasta/arquivo          | Conteúdo                                                                         |
| ---------------------- | -------------------------------------------------------------------------------- |
| `src/`                 | Telas, componentes, regras e serviços dos módulos, Cortex e adapters de runtime. |
| `base44/functions/`    | Código original dos gateways, reutilizado pelo servidor local.                   |
| `base44/entities/`     | Schemas das entidades do produto.                                                |
| `server/`              | API local, autenticação, banco SQLite e arquivos privados.                       |
| `tests/`               | Testes do produto e testes da execução local.                                    |
| `migration/`           | Baseline do modelo PostgreSQL e materiais de migração.                           |
| `docs/`                | Arquitetura, regras, configuração e resultados de validação.                     |
| `dist-local/`          | Interface compilada para execução local.                                         |

O nome `base44/functions` preserva a origem dos arquivos. A execução local usa o
servidor local para executar os gateways; o adapter Base44 permanece nas
fontes para comparação e compatibilidade.

Para editar com atualização automática, use `npm run dev` após `npm ci`.
O mapa de módulos está em [MODULAR_DEVELOPMENT.md](docs/MODULAR_DEVELOPMENT.md).

No modo compilado, após alterar a interface, execute `npm run local:build` e reinicie o servidor.
Após alterar o backend, reinicie o servidor. Para revisar os testes:

```bash
npm run local:check
npm run check
```

A revisão de 28/09/2026 em [REVIEW_2026-09-28.md](docs/REVIEW_2026-09-28.md) é um
registro histórico. A auditoria atual está em
[REFACTORING_AND_MIGRATION_AUDIT_2026-11-27.md](docs/REFACTORING_AND_MIGRATION_AUDIT_2026-11-27.md).
O comando completo `npm run check` passou na validação mais recente: **1.615 testes,
1.614 aprovados e um ignorado** pela ausência do pacote oficial SIGTAP local, além das
verificações estáticas e do build. Repita a instalação no computador de cada colega.

## Dados, Cortex e pendências

A instalação começa com organização, unidade e administrador de desenvolvimento
marcados como `[DEMO]`. **O repositório não inclui o banco do hospital, prontuários, PDFs
institucionais, senhas ou chaves de serviços.** Os dados criados localmente persistem
em `.ethra-local/`; essa pasta não deve ser versionada.

O Cortex está incluído e consulta os dados autorizados da instalação. O provider
padrão é determinístico, com interpretação limitada de linguagem natural. O adapter
de IA externa exige chave e modelo configurados no servidor, conforme
[LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md). Convites e recuperação por e-mail
ainda não estão implementados no servidor local; o guia descreve a criação e a
recuperação de contas pelo comando `local:user`.

**Automação pendente:** a regularidade fiscal diária está no código, mas seu
agendamento automático fora do Base44 ainda não foi implementado.

Esta é uma base para desenvolvimento e revisão funcional. A presença de todo
o código exportado não significa que todos os fluxos estejam homologados fora do
Base44. A matriz de pendências para atingir paridade e depois instalar em servidor
hospitalar está em [ETHRA_SELF_HOSTED_ROADMAP.md](docs/ETHRA_SELF_HOSTED_ROADMAP.md).
