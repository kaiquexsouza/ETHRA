# ETHRA — Migração dos dados do Base44 para o PostgreSQL

**Data:** 18/12/2026 · **Etapas:** 12 e 13 de `docs/PLANO_SAIDA_BASE44.md` (fases 5 e 6 de `docs/PORTABILITY_ARCHITECTURE.md`).
**Regra:** nada roda contra dado real sem autorização do dono, passo a passo. Cada passo abaixo diz quem autoriza.

## 1. Situação

- **D0 em conferência.** O plano registrava "não há nada a preservar", mas o painel do Base44 nunca foi consultado. O passo 1 (contagem) responde isso sem trazer nenhum registro para fora do Base44.
- **Pronto e testado com dados sintéticos e no PostgreSQL de teste:** exportação, verificação, relatório de restrições, importação, reconciliação e ensaio.
- **Ainda não existe:** homologação (etapa 10), esquema de produção com chaves e unicidade (etapa 6) e armazenamento em PostgreSQL (etapa 7). Por isso o ensaio roda no `ethra_test`, e o relatório antecipa o que as restrições novas vão recusar.

## 2. Peças

| Peça                  | Onde                                                           | Faz                                                                                                                                                                   |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gateway de exportação | `base44/functions/exportGateway/`                              | Roda dentro do Base44. Só administrador, só POST, desligado sem `ETHRA_EXPORT_ENABLED=true`. Devolve páginas de até 500 registros ordenados por id, ou só a contagem. |
| Linha de comando      | `npm run migracao -- <comando>` (`scripts/data-migration.mjs`) | `contar`, `exportar`, `verificar`, `relatorio`, `ensaiar`.                                                                                                            |
| Exportação            | `.ethra-local-migracao/<data>-exportacao/`                     | `manifest.json` (formato `ethra-export-v1`, contagem e dois sha256 por entidade) e um `entities/<Entidade>.ndjson` por entidade. Fora do git.                         |
| Relações              | `server/schemas/relations.jsonc`                               | Alvo das 696 colunas `*_id`: 646 com chave, 50 exceções com motivo.                                                                                                   |
| Restrições            | `server/schemas/constraints.jsonc`                             | Unicidade por escopo e regra de obrigatórios. O gerador da etapa 6 vai ler o mesmo arquivo.                                                                           |
| Biblioteca            | `scripts/lib/data-migration/`                                  | Normalização única, usada no checksum, no relatório, na importação e na reconciliação.                                                                                |

**Checksums:** `sha256` é do arquivo exportado e prova que ele não mudou. `normalized_sha256` é da projeção nas colunas do PostgreSQL e é o que a reconciliação compara com o banco.

## 3. Passo a passo

0. **Publicar o gateway (dono).** Publicar `exportGateway` no Base44 e definir `ETHRA_EXPORT_ENABLED=true` só durante a janela de exportação. No terminal do dono: `ETHRA_EXPORT_GATEWAY_URL` (endereço da função) e `ETHRA_EXPORT_TOKEN` (token de um administrador). Nada disso vai para o repositório.
1. **Contar (autorização 1).** `npm run migracao -- contar --origem gateway --dados-reais`. Grava só contagens. Se der zero ou só dado de demonstração, D0 vale e a migração termina aqui.
2. **Exportar (autorização 2).** `npm run migracao -- exportar --origem gateway --dados-reais`. A exportação falha inteira se uma página vier fora de ordem ou se a contagem final não bater com a da origem. A paginação é por posição: com escrita no Base44 durante a exportação, um registro apagado e outro criado mantêm a contagem e fazem a página pular um registro sem erro. Para ensaio isso é aceitável; a exportação do corte só vale com a escrita congelada. A pasta tem dado pessoal: não copiar, não anexar, apagar depois do corte.
3. **Verificar.** `npm run migracao -- verificar <pasta>`. Recalcula contagem e hashes.
4. **Relatório.** `npm run migracao -- relatorio <pasta>`. Mostra só ids e nomes de coluna, nunca valores.
   - `importacao` (valor inválido, obrigatório ausente): impede importar. Corrigir na origem e exportar de novo.
   - `restricao` (órfão, duplicado, nulo onde haverá NOT NULL, texto obrigatório vazio): o SQL de hoje aceita, o da etapa 6 recusa. Para cada um, o dono decide: corrigir o dado ou registrar exceção com motivo no catálogo.
   - `aviso` (campo fora do schema, vazio que vira nulo, padrão aplicado, valor cortado): campo fora do schema **se perde** na importação, e valor cortado perde a hora de uma coluna de data ou a fração abaixo do milissegundo. Decidir antes do corte.
5. **Ensaiar.** `npm run migracao -- ensaiar <pasta>`. Duas rodadas, cada uma num schema novo do `ethra_test`: importa numa transação só, reconcilia por id e apaga o schema. Pronto quando as duas dão diferença zero.
6. **Ensaio geral.** Repetir os passos 2 a 5 com exportação nova perto do corte, cronometrando, e ensaiar também o retorno (seção 5).

## 4. Corte

1. Avisar os usuários e congelar a escrita no Base44. O ETHRA não tem modo somente leitura; opções: tirar a escrita dos perfis ou tirar o app do ar durante a janela (decisão do dono).
2. Exportação final, verificação e relatório sem nenhum item `importacao`.
3. Importar no banco de produção (autorização do dono; o esquema de produção sai da etapa 6) e reconciliar com diferença zero.
4. Aceite por área sobre os dados migrados (matriz de paridade, `ETHRA_SELF_HOSTED_ROADMAP.md:47-71`).
5. **Ponto de decisão:** só então liberar escrita no ambiente novo e apontar o domínio.
6. Base44 fica congelado, sem dado apagado, pelo prazo combinado. A conta só é cancelada depois de backup verificado da exportação final.

## 5. Plano de retorno

**Gatilhos:** reconciliação diferente de zero, falha de login, fluxo crítico bloqueado no aceite, perda de arquivo.

- **Antes de liberar escrita no PostgreSQL (passo 5 do corte):** voltar é barato. Descongelar o Base44, manter o domínio nele e descartar o banco novo. Nada se perde, porque o Base44 não recebeu escrita nem perdeu dado.
- **Depois de liberar escrita:** o que for gravado no PostgreSQL não existe no Base44. Não há exportação de volta: os registros novos teriam de ser refeitos à mão ou por um exportador reverso, que não existe. Por isso a decisão de seguir é tomada antes da escrita, e o prazo de retorno precisa ser curto e combinado.
- **Base44 intacto até o fim do prazo:** sem apagar dado e sem cancelar a conta.
- **Ensaio do retorno:** no ensaio geral, descartar o banco novo e confirmar que o Base44 reaberto funciona como antes.

## 6. O que ainda bloqueia uma migração real

| Item                | Por quê                                                                                                                                                                                                                                                  | Decisão ou etapa                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Usuários            | A tabela `user` não tem e-mail, nome nem papel; no Base44 eles vêm da plataforma. Na importação viram "campo fora do schema" e se perdem. Se o hash da senha não for exportável (não verificado), todos redefinem no corte (`PLANO_SAIDA_BASE44.md:57`). | Item 0 do desenho (`DESENHO_MODELO_POSTGRES.md`) e D2        |
| Arquivos privados   | `file_uri` em 18 tabelas aponta para o Base44. Esta exportação leva o endereço, não o arquivo.                                                                                                                                                           | D3 e etapa 9                                                 |
| Esquema de produção | Chaves, unicidade e precisão ainda não estão no SQL.                                                                                                                                                                                                     | Etapa 6, a partir de `relations.jsonc` e `constraints.jsonc` |
| Limites do Base44   | Não se sabe se ele ordena por id em toda entidade nem até onde vai o `skip`. Se falhar, a exportação para com erro, não grava pela metade.                                                                                                               | Medir no passo 1                                             |
| Homologação         | Não existe ambiente.                                                                                                                                                                                                                                     | Etapa 10                                                     |

## 7. Remoção do Base44

Só depois de o dono confirmar a virada (etapas 2 a 4 do plano de saída). Antes de remover, criar uma branch que guarde o SDK e o `exportGateway`, caso seja preciso exportar de novo. Na remoção saem o gateway de exportação e a origem `gateway` da linha de comando; exportação, relatório, importação e reconciliação ficam.
