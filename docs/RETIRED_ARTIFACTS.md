# Artefatos aposentados e metadados da plataforma

## O que não pertence ao runtime atual

O ETHRA LAB não possui página, rota, service ou function executável nesta entrega.
As páginas antigas de cadastro público/OAuth que não eram montadas em `App.jsx`,
probes e arquivos de teste de escrita também não fazem parte do produto revisado.

A lista explícita de arquivos aposentados está em `scripts/retired-artifacts.json`.
A verificação de arquitetura impede referências ao runner e às quatro entidades do
LAB no código executável de `src/` e `base44/functions/`.

## Limitação observada da limpeza de schemas

Durante esta revisão, a exclusão dos arquivos de 44 schemas antigos no sandbox não
removeu seus metadados no serviço Base44. Os arquivos foram rematerializados pela
plataforma em chamadas posteriores, inclusive os quatro schemas do LAB.

Portanto, **não se afirma que as tabelas ou seus registros foram excluídos fisicamente
na nuvem**. Apagar `.jsonc` no repositório e apagar uma entidade persistida são operações
diferentes. Esta entrega não realizou uma nova exclusão de dados institucionais,
demonstrativos ou relatórios históricos.

Para manter o código enviado ao reviewer previsível:

- `check:architecture` relata esses arquivos legados como avisos explícitos, sem
  contá-los entre os 91 schemas do produto.
- `review:package` exclui os arquivos listados, sem apagar o banco remoto.
- `MANIFEST.json` informa exatamente os arquivos incluídos e os hashes.

Não reutilizar essas tabelas nem reativar o LAB. A limpeza física de metadados/dados
na plataforma precisa de uma migração administrativa específica, com inventário,
retenção, cópia de segurança e autorização; não deve ser confundida com formatação
ou code review. Os avisos permanecem visíveis para não esconder essa diferença.
