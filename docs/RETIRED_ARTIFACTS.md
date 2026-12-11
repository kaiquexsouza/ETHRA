# Artefatos aposentados e metadados da plataforma

## O que não pertence ao runtime atual

O ETHRA LAB não possui página, rota, service ou function executável nesta entrega.
As páginas antigas de cadastro público/OAuth que não eram montadas em `App.jsx`,
probes e arquivos de teste de escrita também não fazem parte do produto revisado.

A lista explícita de arquivos aposentados está em `scripts/retired-artifacts.json`.
A verificação de arquitetura impede referências ao runner e às quatro entidades do
LAB no código executável de `src/` e `base44/functions/`.

## Inventário atual e limite da aposentadoria

`scripts/retired-artifacts.json` contém 61 caminhos: 57 schemas JSONC e quatro outros
artefatos. O inventário atual registra 121 schemas ativos. A limpeza do modelo
(`docs/LIMPEZA_MODELO.md`) aposentou onze schemas sem uso, entre eles
`_NoopTempForTest.jsonc` e `_NoopTempForTest2.jsonc`, o `ContractQuotationMap`, unido ao
`QuotationMap`, e o `AuditLog`, unido ao `AuditLedgerEvent`.

### Limitação observada da limpeza remota de schemas

Em uma revisão anterior, a exclusão dos arquivos de 44 schemas antigos no sandbox não
removeu seus metadados no serviço Base44. Os arquivos foram rematerializados pela
plataforma em chamadas posteriores, inclusive os quatro schemas do LAB. Esse registro é
histórico e não afirma o estado atual do serviço remoto.

Portanto, **não se afirma que as tabelas ou seus registros foram excluídos fisicamente
na nuvem**. Apagar `.jsonc` no repositório e apagar uma entidade persistida são operações
diferentes. Esta entrega não realizou uma nova exclusão de dados institucionais,
demonstrativos ou relatórios históricos.

Para manter o inventário de schemas previsível:

- `check:architecture` relata esses arquivos legados como avisos explícitos, sem
  tratar arquivos listados como schemas ativos do runtime local.

Não reutilizar essas tabelas nem reativar o LAB. A limpeza física de metadados/dados
na plataforma precisa de uma migração administrativa específica, com inventário,
retenção, cópia de segurança e autorização; não deve ser confundida com formatação
ou code review. Os avisos permanecem visíveis para não esconder essa diferença.
