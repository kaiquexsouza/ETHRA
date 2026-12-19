#!/usr/bin/env python3
"""lembrar (camada 3): no início da sessão, põe o índice de lições e o estado do trabalho no contexto do assistente.

Roda também após compactação (SessionStart sem filtro cobre startup, resume, clear e compact).

Também prova que o guardião está vivo: fabrica um `git push` e avisa se ele não for barrado.
"""
import sys
sys.dont_write_bytecode = True

import json  # noqa: E402
import os  # noqa: E402
import subprocess  # noqa: E402

from evento import executar, ler_evento, ler_texto, raiz  # noqa: E402

LIMITE_ESTADO = 60


def guardiao_vivo():
    evento = {'hook_event_name': 'PreToolUse', 'tool_name': 'Bash', 'tool_input': {'command': 'git push origin teste'}}
    guarda = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guarda.py')
    try:
        r = subprocess.run([sys.executable, guarda], input=json.dumps(evento).encode(), capture_output=True, timeout=6)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 2 and b'item 7' in r.stderr


def mostrar_estado(origem):
    caminho = os.path.join(raiz(), 'harness', 'estado', 'ATUAL.md')
    if not os.path.isfile(caminho):
        return
    linhas = ler_texto(caminho).rstrip().splitlines()
    if origem == 'compact':
        sys.stdout.write('O contexto foi compactado: retome pelo estado abaixo.\n')
    sys.stdout.write('\n'.join(linhas[:LIMITE_ESTADO]) + '\n\n')
    if len(linhas) > LIMITE_ESTADO:
        sys.stdout.write(f'ATUAL.md passou de {LIMITE_ESTADO} linhas e foi cortado aqui: encurte-o.\n\n')


def principal():
    ev = ler_evento()
    if not guardiao_vivo():
        sys.stdout.write('ATENÇÃO: o guardião (harness/hooks/guarda.py) NÃO barrou um git push de teste. '
                         'Avise o dono antes de qualquer outra coisa.\n\n')
    mostrar_estado(ev['origem'])
    indice = os.path.join(raiz(), 'harness', 'aprendizado', 'INDICE.md')
    if not os.path.isfile(indice):
        return
    sys.stdout.write(ler_texto(indice).rstrip() + '\n\n'
                     'Antes de agir, abra em harness/aprendizado/licoes/ a lição que tiver relação com a tarefa.\n')


if __name__ == '__main__':
    executar('lembrar', principal)
