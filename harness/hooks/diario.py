#!/usr/bin/env python3
"""diario (camada 3): captura bruta em harness/aprendizado/diario/AAAA-MM-DD.md.

Eventos: mensagem do usuário (UserPromptSubmit) e falha de ferramenta (PostToolUseFailure).
Formato da linha: o de harness/papeis/aprendiz.md (fonte da verdade): `- [ ] HH:MM correção: ...` ou `- [ ] HH:MM falha: ...`.
Nunca bloqueia: sai sempre com 0 (UserPromptSubmit com código 2 apagaria a mensagem).
"""
import sys
sys.dont_write_bytecode = True

import datetime  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import unicodedata  # noqa: E402

from evento import executar, ler_evento, raiz  # noqa: E402

LIMITE_MENSAGEM = 600
# Comparado sem acento e em minúsculas ("não faça" -> "nao faca").
CORRECAO = re.compile(
    r'\b(errad[oa]s?|errou|errei|erraste|nao era|nao e isso|nao foi isso|de novo|nunca'
    r'|nao (faca|faz|fazer|fique)|corrij[ae] isso|corrige isso|corrigir isso)\b')
# Comandos de busca/leitura: "não achou nada" não ensina. Inclui os equivalentes do PowerShell.
LEITURA = {'ls', 'dir', 'grep', 'rg', 'which', 'where', 'where.exe', 'cat', 'type', 'find', 'head', 'tail',
           'test', '[', 'file', 'get-childitem', 'gci', 'select-string', 'sls', 'get-content', 'gc',
           'test-path', 'get-command', 'gcm'}
NEUTROS = {'cd', 'pushd', 'set-location', 'sl'}
ERRO_QUE_NAO_ENSINA = re.compile(
    r'file does not exist|no such file or directory|has not been read yet|cannot find path'
    r'|arquivo n[aã]o existe|interrupted by user', re.I)


def uma_linha(texto):
    return ' '.join((texto or '').split())


def sem_acento(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', texto) if not unicodedata.combining(c)).lower()


def so_leitura(comando):
    """True se todo trecho do comando (separado por &&, ||, ;, |) é busca/leitura ou troca de pasta."""
    trechos = [t.strip() for t in re.split(r'&&|\|\||;|\||\n', comando) if t.strip()]
    if not trechos:
        return False
    for trecho in trechos:
        palavras = trecho.split()
        primeira = palavras[0].lower()
        if primeira == 'command' and len(palavras) > 1 and palavras[1] == '-v':
            continue
        if primeira not in LEITURA and primeira not in NEUTROS:
            return False
    return True


def registrar(texto):
    pasta = os.path.join(raiz(), 'harness', 'aprendizado', 'diario')
    os.makedirs(pasta, exist_ok=True)
    agora = datetime.datetime.now()
    caminho = os.path.join(pasta, agora.strftime('%Y-%m-%d') + '.md')
    with open(caminho, 'a', encoding='utf-8', newline='\n') as f:
        f.write(f'- [ ] {agora:%H:%M} {uma_linha(texto)}\n')


def principal():
    ev = ler_evento()
    if ev['erro']:
        alvo = ev['entrada']['command'] or ev['entrada']['file_path']
        if ev['entrada']['command'] and so_leitura(ev['entrada']['command']):
            return
        if ERRO_QUE_NAO_ENSINA.search(ev['erro']):
            return
        registrar(f"falha: {ev['ferramenta']}: {uma_linha(alvo)[:160]} -> {uma_linha(ev['erro'])[:240]}")
        return
    mensagem = ev['prompt'].strip()
    if not mensagem or len(mensagem) >= LIMITE_MENSAGEM or mensagem.startswith('<'):
        return
    if CORRECAO.search(sem_acento(mensagem)):
        registrar('correção: ' + uma_linha(mensagem)[:300])


if __name__ == '__main__':
    executar('diario', principal)
