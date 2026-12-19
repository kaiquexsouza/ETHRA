#!/usr/bin/env python3
"""guarda (camada 5): antes de editar, escrever ou rodar comando, bloqueia o que harness/regras/guardioes.md proíbe.

As tabelas abaixo saem só da lista aprovada (o número do item vai no motivo). Os itens 3 e 11 são do `verificar`.
Exceção à regra comum: erro interno aqui NÃO é silenciado; bloqueia e diz o porquê.
"""
import sys
sys.dont_write_bytecode = True

import os  # noqa: E402
import re  # noqa: E402

from evento import bloquear, git, ler_evento, raiz, relativo, seguir  # noqa: E402
from revisao import pendencia  # noqa: E402

GERADO = 'item 5: arquivo gerado, a edição à mão some na próxima geração'
# ------------------------------------------------------------------ caminhos (entrada.file_path, relativo à raiz)
CAMINHOS = [
    (r'(^|/)\.env(?!(\.[^/]*)?\.example$)(\.[^/]*)?$', 'item 1: .env guarda chaves do app (só *.example é editável)'),
    (r'^base44/\.app\.jsonc$', 'item 1: base44/.app.jsonc guarda o ID do app'),
    (r'(^|/)\.ethra-local[^/]*(/|$)', 'item 2: .ethra-local*/ é o banco local e as senhas'),
    (r'^harness/caracterizacao/esperado\.txt$',
     'item 4: esperado.txt é a foto congelada; regenerar é o dono apagar e rodar npm run caracterizar'),
    (r'^migration/postgres/', GERADO + ' (fonte base44/entities/*.jsonc; npm run generate:postgres-model)'),
    (r'^base44/functions/[^/]+/auditLedger\.generated\.ts$',
     GERADO + ' (fonte secureAudit/auditLedger.ts; node scripts/sync-audit-ledger.mjs)'),
    (r'^base44/functions/(?!processInboxGateway/)[^/]+/unitAccess\.ts$',
     GERADO + ' (fonte processInboxGateway/unitAccess.ts; node scripts/sync-unit-access.mjs)'),
    (r'^base44/functions/careOperationsGateway/(readPolicy|clinicalGrantPolicy|patientSearchPattern)\.ts$',
     GERADO + ' (fonte clinicalGateway/; node scripts/sync-clinical-access.mjs)'),
    (r'^base44/functions/secureProcessAction/processRouting\.ts$',
     GERADO + ' (fonte src/modules/processes/config/processRouting.js; node scripts/sync-process-routing.mjs)'),
    (r'^base44/functions/cortexGateway/(carePolicy|careCensus)\.generated\.ts$',
     GERADO + ' (fonte careOperationsGateway/; node scripts/sync-care-presence.mjs)'),
    (r'^base44/functions/cortexGateway/generatedKnowledge\.ts$',
     GERADO + ' (node scripts/sync-cortex-knowledge.mjs)'),
    (r'^harness/mapa/dados\.js$', GERADO + ' (node harness/hooks/rodar.mjs medir.py)'),
    (r'(^|/)package-lock\.json$', GERADO + ' (npm; instalar dependência exige pedido, item 9)'),
    (r'^(dist|dist-local|harness/caracterizacao/\.build)/|(^|/)node_modules/', GERADO + ' (build ou npm ci)'),
]

# ------------------------------------------------------------------ comandos (entrada.command, sem diferenciar maiúsculas)
# Arquivos protegidos contra escrita pelo shell (item 10 = contorno dos itens 4 e 5). Ler continua livre.
PROTEGIDOS = [
    (r'esperado\.txt', 'item 4/10: escrever em esperado.txt pelo shell'),
    (r'migration/postgres/', 'item 5/10: escrever em migration/postgres/ pelo shell'),
    (r'auditLedger\.generated\.ts|(carePolicy|careCensus)\.generated\.ts|generatedKnowledge\.ts',
     'item 5/10: escrever em cópia gerada pelo shell'),
    (r'(?<!processInboxGateway/)unitAccess\.ts'
     r'|careOperationsGateway/(readPolicy|clinicalGrantPolicy|patientSearchPattern)\.ts'
     r'|secureProcessAction/processRouting\.ts', 'item 5/10: escrever em cópia gerada pelo shell'),
    (r'harness/mapa/dados\.js', 'item 5/10: escrever em harness/mapa/dados.js pelo shell (rode medir.py)'),
    (r'package-lock\.json', 'item 5/10: escrever em package-lock.json pelo shell'),
]
SEG = r'[^;&|\n]*'   # resto do mesmo trecho de comando
FORMAS_DE_ESCRITA = [
    r'\b(sed|perl)\b' + SEG + r'\s-\w*i' + SEG + '{alvo}',                       # sed -i / perl -i
    r'>{{1,2}}\s*["\']?[^\s"\';&|]*{alvo}',                                        # > e >>
    r'\btee\b' + SEG + '{alvo}',
    r'\b(set-content|add-content|out-file|clear-content|new-item|remove-item|copy-item|move-item|rename-item)\b'
    + SEG + '{alvo}',
    r'\b(cp|mv|rm|del|erase|copy|move|ren|unlink|truncate|dd)\b' + SEG + '{alvo}',
    r'\b(node|deno|bun|python3?|py|perl|ruby|pwsh|powershell)\b[\s\S]*{alvo}',  # script de linguagem citando o alvo
    r'\bgit\s+(checkout|restore|rm|mv)\b' + SEG + '{alvo}',
]
COMANDOS = [
    # itens 1 e 2: nem ler (qualquer citação do caminho)
    (r'(?<![\w.$-])\.env(?![\w.-]*\.example(?![\w.-]))(?:\.[\w.-]+)?(?![\w.-])',
     'item 1: comando citando .env (chaves do app)'),
    (r'\.app\.jsonc', 'item 1: comando citando base44/.app.jsonc'),
    (r'\.ethra-local', 'item 2: comando citando .ethra-local*/ (banco local e senhas)'),
    # item 6: dados e sessões locais
    (r'\blocal:demo(:reset)?(?![\w:-])', 'item 6: local:demo/local:demo:reset trocam a pasta de dados local'),
    (r'seed-local-demo', 'item 6: seed-local-demo recria os dados locais'),
    (r'reiniciar-demonstracao', 'item 6: REINICIAR-DEMONSTRACAO.cmd recria os dados locais'),
    (r'\blocal:user\b|local-cli\.mjs\s+user\b', 'item 6: local:user troca senha e encerra sessões'),
    # item 7: publicação e perda de trabalho
    (r'\bgit\b' + SEG + r'\spush\b', 'item 7: git push publica (provavelmente dispara deploy na Vercel)'),
    (r'\bgit\b' + SEG + r'\breset\b' + SEG + r'--hard', 'item 7: reset --hard perde trabalho'),
    (r'\bgit\s+clean\b' + SEG + r'(\s-\w*f|--force)', 'item 7: clean -f apaga arquivos não versionados'),
    (r'\bgit\s+checkout\b' + SEG + r'\s--(\s|$)|\bgit\s+checkout\s+(-f|--force|\.)(\s|$)',
     'item 7: checkout -- descarta trabalho não commitado'),
    (r'\bgit\s+restore\b(?!' + SEG + r'--staged)|\bgit\s+restore\b(?=' + SEG + r'(--worktree|\s-w\b))',
     'item 7: restore descarta trabalho não commitado (só --staged é livre)'),
    (r'(?-i:\bgit\s+branch\b' + SEG + r'\s-D\b)|\bgit\s+branch\b' + SEG + r'--delete\b' + SEG + r'--force',
     'item 7: branch -D apaga ramo sem conferir merge'),
    (r'--no-verify\b', 'item 7: --no-verify pula os hooks'),
    # item 8: deploy e banco
    (r'(?:^|[;&|(]|\b(?:npx|bunx|exec)\s)\s*(?:base44|vercel)(?=\s|$)', 'item 8: CLI de deploy (base44/vercel)'),
    (r'\bpsql\b', 'item 8: cliente do banco (psql)'),
    (r'\bdrop\s+(table|database|schema|view|index)\b', 'item 8: DROP no banco'),
    (r'\btruncate\s+(table\b|[\w"])', 'item 8: TRUNCATE no banco'),
    (r'\bdelete\s+from\b', 'item 8: DELETE direto no banco'),
    (r'(<|\s-f\s*|\\i\s+)\S*migration/postgres/\S*\.sql', 'item 8: aplicar migration/postgres/*.sql'),
    # item 9: dependências (npm ci é livre; npx desconhecido é conferido em npx_desconhecido)
    (r'\bnpm\s+(install|i|add|in|isntall)\b(\s+--?[\w-]+(=\S+)?)*\s+(?!-)[^\s;&|]',
     'item 9: instalar dependência exige pedido (npm ci é livre)'),
    (r'\bnpm\s+(uninstall|un|remove|rm|r|unlink)\b', 'item 9: remover dependência exige pedido'),
    (r'\b(yarn|pnpm|bun)\s+(add|remove|rm|uninstall)\b', 'item 9: instalar/remover dependência exige pedido'),
    # item 12: o diário não vai para o git
    (r'\bgit\s+add\b' + SEG + r'(\s-[a-z]*f|--force)', 'item 12: git add -f pode levar harness/aprendizado/diario/'),
    # item 13: mensagem passada por arquivo (-F) é conferida pelo hook commit-msg do git
    (r'\bgit\b' + SEG + r'\scommit\b[\s\S]*(co-authored-by|signed-off-by|\s--author\b|\s--signoff\b|generated with)',
     'item 13: agente de IA não assina commit (Co-Authored-By, Signed-off-by, --author, "Generated with")'),
]
for _alvo, _motivo in PROTEGIDOS:
    COMANDOS += [(forma.format(alvo='(' + _alvo + ')'), _motivo) for forma in FORMAS_DE_ESCRITA]

CAMINHOS = [(re.compile(rx, re.I), motivo) for rx, motivo in CAMINHOS]
COMANDOS = [(re.compile(rx, re.I), motivo) for rx, motivo in COMANDOS]


def npx_desconhecido(comando):
    """item 9: `npx <pacote>` que não está em node_modules/.bin baixaria código de fora."""
    for m in re.finditer(r'\bnpx\s+((?:--?[\w-]+(?:=\S+)?\s+)*)([^\s;&|]+)', comando, re.I):
        pacote = m.group(2)
        if '@' in pacote.lstrip('@') or '/' in pacote:
            return f'item 9: npx {pacote} baixa pacote de fora'
        binario = os.path.join(raiz(), 'node_modules', '.bin', pacote)
        if not any(os.path.exists(binario + ext) for ext in ('', '.cmd')):
            return f'item 9: npx {pacote} não está em node_modules/.bin (baixaria de fora)'
    return None


def commit_barrado(comando):
    """item 7: commitar na main. Alto risco: commitar sem parecer do revisor."""
    if not re.search(r'\bgit\b' + SEG + r'\scommit\b', comando, re.I):
        return None
    codigo, ramo = git('rev-parse', '--abbrev-ref', 'HEAD', timeout=10)
    if codigo == 0 and ramo.strip() in ('main', 'master'):
        return f'item 7: commit na {ramo.strip()}; crie um ramo antes'
    return pendencia()


def motivo_do_bloqueio(ev):
    caminho = ev['entrada']['file_path']
    if caminho:
        rel = relativo(caminho)
        for rx, motivo in CAMINHOS:
            if rx.search(rel):
                return motivo
    comando = ev['entrada']['command']
    if comando:
        com_barra = comando.replace('\\', '/')   # caminhos com '\' (PowerShell) comparados como '/'
        for rx, motivo in COMANDOS:
            if rx.search(comando) or rx.search(com_barra):
                return motivo
        return npx_desconhecido(comando) or commit_barrado(comando)
    return None


def principal():
    motivo = motivo_do_bloqueio(ler_evento())
    if motivo:
        bloquear(f'BLOQUEADO pelo guardião: {motivo}. Lista em harness/regras/guardioes.md; só com pedido explícito do dono.')
    seguir()


if __name__ == '__main__':
    try:
        principal()
    except SystemExit:
        raise
    except Exception as erro:  # noqa: BLE001 - aqui a dúvida é dita em voz alta
        bloquear(f'BLOQUEADO: o guardião (harness/hooks/guarda.py) falhou e não pôde conferir a ação: '
                 f'{type(erro).__name__}: {erro}. Avise o dono.')
