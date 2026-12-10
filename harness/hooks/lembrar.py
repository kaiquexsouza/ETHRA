#!/usr/bin/env python3
"""lembrar (camada 3): no início da sessão, põe o índice de lições no contexto do assistente."""
import sys
sys.dont_write_bytecode = True

import os  # noqa: E402

from evento import executar, ler_texto, raiz  # noqa: E402


def principal():
    indice = os.path.join(raiz(), 'harness', 'aprendizado', 'INDICE.md')
    if not os.path.isfile(indice):
        return
    sys.stdout.write(ler_texto(indice).rstrip() + '\n\n'
                     'Antes de agir, abra em harness/aprendizado/licoes/ a lição que tiver relação com a tarefa.\n')


if __name__ == '__main__':
    executar('lembrar', principal)
