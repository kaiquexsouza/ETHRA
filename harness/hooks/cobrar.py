#!/usr/bin/env python3
"""cobrar (camada 3): no fim do turno, impede encerrar enquanto o diário tiver itens `- [ ]` não lidos
ou houver mudança de alto risco sem parecer do revisor."""
import sys
sys.dont_write_bytecode = True

import glob  # noqa: E402
import os  # noqa: E402

from evento import bloquear, executar, ler_evento, ler_texto, raiz  # noqa: E402
from revisao import pendencia  # noqa: E402


def principal():
    ev = ler_evento()
    if ev['ja_continuando']:
        return  # o turno já foi reaberto por um hook: não repetir (evita laço)
    abertos = 0
    for arquivo in glob.glob(os.path.join(raiz(), 'harness', 'aprendizado', 'diario', '*.md')):
        abertos += sum(1 for linha in ler_texto(arquivo).splitlines() if linha.startswith('- [ ] '))
    faltas = [pendencia()]
    if abertos:
        faltas.append(f'Há {abertos} registro(s) novo(s) no diário. Delegue agora ao aprendiz antes de encerrar.')
    if any(faltas):
        bloquear('\n'.join(filter(None, faltas)))


if __name__ == '__main__':
    executar('cobrar', principal)
