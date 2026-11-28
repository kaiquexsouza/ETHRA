# Artefatos aposentados e metadados da plataforma

## O que não pertence ao runtime atual

O ETHRA LAB não possui página, rota, service ou function executável nesta entrega.
As páginas antigas de cadastro público/OAuth que não eram montadas em `App.jsx`,
probes e arquivos de teste de escrita também não fazem parte do produto revisado.

A lista explícita de arquivos aposentados está em `scripts/retired-artifacts.json`.
A verificação de arquitetura impede referências ao runner e às quatro entidades do
LAB no código executável de `src/` e `base44/functions/`.

## Inventário atual e limite da aposentadoria

`scripts/retired-artifacts.json` contém 48 caminhos: 44 schemas JSONC e quatro outros
artefatos. O inventário atual registra 134 schemas ativos. Esse total ainda inclui
`_NoopTempForTest.jsonc` e `_NoopTempForTest2.jsonc`, schemas temporários sem referências
de código encontradas nesta auditoria; eles não estão na lista de aposentadoria e também
entram no baseline PostgreSQL. Confirmar o uso antes de adicioná-los à lista e regenerar
o modelo.

### Limitação observada da limpeza remota de schemas

Em uma revisão anterior, a exclusão dos arquivos de 44 schemas antigos no sandbox não
removeu seus metadados no serviço Base44. Os arquivos foram rematerializados pela
plataforma em chamadas posteriores, inclusive os quatro schemas do LAB. Esse registro é
histórico e não afirma o estado atual do serviço remoto.

Portanto, **não se afirma que as tabelas ou seus registros foram excluídos fisicamente
na nuvem**. Apagar `.jsonc` no repositório e apagar uma entidade persistida são operações
diferentes. Esta entrega não realizou uma nova exclusão de dados institucionais,
demonstrativos ou relatórios históricos.

Para manter os pacotes de revisão/portabilidade previsíveis:

- `check:architecture` relata esses arquivos legados como avisos explícitos, sem
  tratar arquivos listados como schemas ativos do runtime local.
- `review:package` e `export:portable` excluem os caminhos listados, sem apagar o banco remoto.
- `MANIFEST.json` informa exatamente os arquivos incluídos e os hashes.

`local:package` inclui os arquivos encontrados nas pastas de origem; não é um pacote
filtrado pelo inventário de aposentadoria. Revise seu conteúdo antes de compartilhar.

Não reutilizar essas tabelas nem reativar o LAB. A limpeza física de metadados/dados
na plataforma precisa de uma migração administrativa específica, com inventário,
retenção, cópia de segurança e autorização; não deve ser confundida com formatação
ou code review. Os avisos permanecem visíveis para não esconder essa diferença.
