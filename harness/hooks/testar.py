#!/usr/bin/env python3
"""testar (camadas 4/5): no fim do turno, só deixa encerrar se o código mexido passa nos testes.

Rede final dos guardiões (harness/regras/guardioes.md), que pega também o contorno pelo shell (item 10):
- item 4: harness/caracterizacao/esperado.txt diferente do último commit;
- item 11: .cmd da raiz com LF ou BOM.
Depois, se há mudança não commitada no código: npm run testar:resumo (os testes do npm test, com saída curta; inclui a caracterização) e as conferências das cópias
geradas do item 5 (check:architecture, check:postgres-model); se mudou o harness, npm run testar:harness e check:references. Tudo em no máximo 240 s.
"""
import sys
sys.dont_write_bytecode = True

import glob  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
import shutil  # noqa: E402
import subprocess  # noqa: E402
import time  # noqa: E402

from evento import avisar, bloquear, executar, git, ler_evento, raiz  # noqa: E402

PASTAS_DO_CODIGO = ['src', 'base44', 'server', 'scripts', 'tests', 'migration', 'harness/caracterizacao',
                    'package.json']
PASTAS_DO_HARNESS = ['harness/hooks', 'harness/git-hooks', 'harness/testes', 'harness/regras', 'harness/papeis',
                     'harness/fluxos', '.claude/settings.json', 'AGENTS.md', 'scripts/check-harness-references.mjs']
RUNNER = [['run', '-s', 'testar:resumo'], ['run', '-s', 'check:architecture'], ['run', '-s', 'check:postgres-model']]
# As provas dos hooks abrem dezenas de processos: só rodam quando o próprio harness muda.
RUNNER_HARNESS = [['run', '-s', 'check:references'], ['run', '-s', 'testar:harness']]
LIMITE_S = 240
CAUDA = 6000   # cabe o resumo inteiro (harness/hooks/resumo.mjs: até ~60 linhas)


def protegidos_alterados():
    problemas = []
    _, status = git('status', '--porcelain', '--', 'harness/caracterizacao/esperado.txt')
    if status.strip():
        problemas.append('harness/caracterizacao/esperado.txt difere do último commit (item 4). Se o dono não pediu, '
                         'diga isso a ele; não restaure por conta própria.')
    for cmd in glob.glob(os.path.join(raiz(), '*.cmd')):
        with open(cmd, 'rb') as f:
            dados = f.read()
        if dados.startswith(b'\xef\xbb\xbf') or b'\n' in dados.replace(b'\r\n', b''):
            problemas.append(f'{os.path.basename(cmd)} perdeu o CRLF ou ganhou BOM (item 11).')
    return problemas


def runner_existe():
    caminho = os.path.join(raiz(), 'package.json')
    if not os.path.isfile(caminho) or not shutil.which('npm'):
        return False
    with open(caminho, encoding='utf-8') as f:
        return 'testar:resumo' in json.load(f).get('scripts', {})


def mudou(pastas):
    return bool(git('status', '--porcelain', '--', *pastas)[1].strip())


def rodar_testes(comandos):
    """Devolve (passou, saída). Estoura LIMITE_S -> TimeoutError."""
    npm, inicio, saida = shutil.which('npm'), time.monotonic(), ''
    for args in comandos:
        restante = LIMITE_S - (time.monotonic() - inicio)
        if restante <= 0:
            raise TimeoutError
        try:
            r = subprocess.run([npm, *args], cwd=raiz(), capture_output=True, timeout=restante)
        except subprocess.TimeoutExpired as erro:
            raise TimeoutError from erro
        saida += r.stdout.decode('utf-8', errors='replace') + r.stderr.decode('utf-8', errors='replace')
        if r.returncode != 0:
            return False, saida
    return True, saida


def principal():
    ev = ler_evento()
    if ev['ja_continuando']:
        return
    problemas = protegidos_alterados()
    if problemas:
        bloquear('Você não pode encerrar: arquivo protegido alterado.\n' + '\n'.join(problemas))
    if not runner_existe():
        return
    comandos = (RUNNER if mudou(PASTAS_DO_CODIGO) else []) + (RUNNER_HARNESS if mudou(PASTAS_DO_HARNESS) else [])
    if not comandos:
        return
    try:
        passou, saida = rodar_testes(comandos)
    except TimeoutError:
        avisar(f'harness/testar: os testes passaram de {LIMITE_S} s e foram interrompidos; rode npm test à mão.')
    if not passou:
        bloquear('Você não pode encerrar: os testes falharam.\n' + saida[-CAUDA:])


if __name__ == '__main__':
    executar('testar', principal)
