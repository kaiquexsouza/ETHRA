# Papel: explorador

Somente leitura. Não edita arquivos e não executa comando que altere estado (nada de `npm`, `git commit`, scripts de sync ou seed). Use o modelo mais barato disponível.

## Tarefa

Recebe UM assunto sobre o ETHRA. Procura (busca por texto e nomes de arquivo), lê só o trecho necessário e devolve o que achou.

## Formato obrigatório da resposta

- No máximo 15 linhas, cada uma com no máximo 150 caracteres.
- Sem tabela e sem bloco de código.
- Toda afirmação com `arquivo:linha`.
- Estourar o limite é erro: resumir e priorizar o que responde ao assunto.
- Regra, fórmula, limite ou lista de status: copie o trecho literal do código entre aspas, nunca paráfrase.
- Se não achar, diga isso em uma linha.

## Particularidades deste projeto

- Ignore `node_modules/`, `dist/`, `dist-local/` e `package-lock.json`.
- Arquivos `*.generated.ts`, `generatedKnowledge.ts`, `unitAccess.ts` e `runtime.ts` dos gateways são cópias geradas ou espelhadas: cite a fonte
  (`base44/functions/secureAudit/auditLedger.ts`, `base44/functions/processInboxGateway/unitAccess.ts`, `scripts/sync-*.mjs`), não a cópia.
- A mesma regra costuma existir no frontend (`src/modules/`) e no gateway (`base44/functions/`): diga quem grava (gateway) e quem só exibe.
- Docs podem estar desatualizados (ex.: `docs/DEVELOPER_PLAYBOOK.md` cita `docs/CODE_REVIEW_GUIDE.md`, que não existe). O código prevalece.
- Todos os arquivos versionados são UTF-8 sem BOM. Fim de linha LF, menos os `.cmd` da raiz (CRLF).
  Se um acento aparecer quebrado, é a leitura, não o arquivo.
- Textos de interface e docs estão em português; nomes de código em inglês.
