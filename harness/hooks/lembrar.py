#!/usr/bin/env python3
"""lembrar (camada 3): no início da sessão, põe o índice de lições no contexto do assistente.

Também prova que o guardião está vivo: fabrica um `git push` e avisa se ele não for barrado.
"""
import sys
sys.dont_write_bytecode = True

import json  # noqa: E402
import os  # noqa: E402
import subprocess  # noqa: E402

from evento import executar, ler_texto, raiz  # noqa: E402


def guardiao_vivo():
    evento = {'hook_event_name': 'PreToolUse', 'tool_name': 'Bash', 'tool_input': {'command': 'git push origin teste'}}
    guarda = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guarda.py')
    try:
        r = subprocess.run([sys.executable, guarda], input=json.dumps(evento).encode(), capture_output=True, timeout=6)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 2 and b'item 7' in r.stderr


def principal():
    if not guardiao_vivo():
        sys.stdout.write('ATENÇÃO: o guardião (harness/hooks/guarda.py) NÃO barrou um git push de teste. '
                         'Avise o dono antes de qualquer outra coisa.\n\n')
    indice = os.path.join(raiz(), 'harness', 'aprendizado', 'INDICE.md')
    if not os.path.isfile(indice):
        return
    sys.stdout.write(ler_texto(indice).rstrip() + '\n\n'
                     'Antes de agir, abra em harness/aprendizado/licoes/ a lição que tiver relação com a tarefa.\n')


if __name__ == '__main__':
    executar('lembrar', principal)
