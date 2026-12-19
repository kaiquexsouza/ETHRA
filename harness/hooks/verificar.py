#!/usr/bin/env python3
"""verificar (camada 5): depois de editar ou criar arquivo, confere o resultado (itens V de harness/regras/guardioes.md).

O original vigiava código Latin-1 regravado em UTF-8. Aqui tudo é UTF-8 sem BOM (AGENTS.md, Mapa), então o risco é o
inverso, e a lista aprovada pede:
- item 11: BOM ou codificação não UTF-8 em arquivo de texto; LF nos .cmd da raiz (o cmd.exe quebra);
- item 3: chave, token ou CPF válido nas linhas acrescentadas.

Com `--staged` (hook pre-commit do git) confere tudo o que entra no commit, inclusive o que veio pelo shell.
"""
import sys
sys.dont_write_bytecode = True

import os  # noqa: E402
import re  # noqa: E402

from evento import bloquear, executar, git, ler_evento, raiz, relativo  # noqa: E402

TEXTO = {'.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.jsonc', '.md', '.css', '.html', '.sql',
         '.cmd', '.txt', '.py', '.yml', '.yaml', '.toml', '.example'}
CMD_DA_RAIZ = re.compile(r'^[^/]+\.cmd$', re.I)
# item 3: padrões do guardião (sk-, AKIA, ghp_, PRIVATE KEY, CPF 000.000.000-00), com tamanho real para não casar prosa.
SEGREDOS = [
    (re.compile(r'\bsk-[A-Za-z0-9_-]{20,}'), 'chave de API (sk-...)'),
    (re.compile(r'\bAKIA[0-9A-Z]{16}\b'), 'chave AWS (AKIA...)'),
    (re.compile(r'\bghp_[A-Za-z0-9]{36}\b'), 'token do GitHub (ghp_...)'),
    (re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'), 'chave privada'),
]
CPF = re.compile(r'(?<![\d.])(\d{3})\.(\d{3})\.(\d{3})-(\d{2})(?![\d.])')


def cpf_valido(digitos):
    """CPF com dígitos verificadores certos e não repetido (000.000.000-00 é fixture, não CPF real)."""
    if len(set(digitos)) == 1:
        return False
    for tamanho in (9, 10):
        soma = sum(int(d) * (tamanho + 1 - i) for i, d in enumerate(digitos[:tamanho]))
        if (soma * 10 % 11) % 10 != int(digitos[tamanho]):
            return False
    return True


def linhas_acrescentadas(rel, texto):
    """Linhas novas: diff contra o último commit, ou o arquivo inteiro se não é versionado."""
    codigo, _ = git('ls-files', '--error-unmatch', '--', rel, timeout=15)
    if codigo != 0:
        return list(enumerate(texto.splitlines(), 1))
    _, diff = git('diff', '--no-color', '--no-ext-diff', '-U0', 'HEAD', '--', rel, timeout=15)
    return linhas_novas(diff)


def linhas_novas(diff):
    novas, numero = [], 0
    for linha in diff.splitlines():
        m = re.match(r'@@ -\S+ \+(\d+)', linha)
        if m:
            numero = int(m.group(1))
        elif linha.startswith('+') and not linha.startswith('+++'):
            novas.append((numero, linha[1:]))
            numero += 1
    return novas


def problema(caminho):
    rel = relativo(caminho)
    nome = os.path.basename(rel)
    extensao = os.path.splitext(nome)[1].lower()
    if extensao not in TEXTO and not nome.lower().startswith('.env'):
        return None
    with open(caminho, 'rb') as f:
        dados = f.read()
    if dados.startswith(b'\xef\xbb\xbf'):
        return (f'BLOQUEADO: {rel} foi gravado com BOM (item 11). O projeto é UTF-8 sem BOM: '
                'regrave sem os 3 bytes iniciais.')
    try:
        texto = dados.decode('utf-8')
    except UnicodeDecodeError:
        return (f'BLOQUEADO: {rel} não é UTF-8 válido (provavelmente Latin-1/cp1252; item 11). '
                'Restaure com git e edite preservando UTF-8.')
    if CMD_DA_RAIZ.match(rel) and re.search(rb'(?<!\r)\n', dados):
        return (f'BLOQUEADO: {rel} tem linha terminada só em LF (item 11). Os .cmd da raiz são CRLF e o cmd.exe '
                'quebra com LF: regrave com CRLF em todas as linhas.')
    return segredo(rel, linhas_acrescentadas(rel, texto))


def segredo(rel, linhas):
    for numero, linha in linhas:
        for rx, tipo in SEGREDOS:
            if rx.search(linha):
                return (f'BLOQUEADO: {rel}:{numero} recebeu {tipo} (item 3). Remova o valor; '
                        'segredo fica fora do código e do git.')
        for m in CPF.finditer(linha):
            if cpf_valido(''.join(m.groups())):
                return (f'BLOQUEADO: {rel}:{numero} recebeu um CPF válido (item 3, LGPD). '
                        'Use fixture fictícia (ex.: 000.000.000-00).')
    return None


def conferir_commit():
    # itens 1, 2 e 12: caminhos que nunca entram num commit, mesmo forçados (padrões do guarda).
    from guarda import CAMINHOS
    proibidos = [(rx, m) for rx, m in CAMINHOS if m.startswith(('item 1:', 'item 2:'))]
    proibidos.append((re.compile(r'^harness/aprendizado/diario/'), 'item 12: o diário não vai para o git'))
    codigo, nomes = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
    if codigo != 0:
        raise RuntimeError('git diff --cached falhou')
    for rel in filter(None, nomes.split('\0')):
        for rx, motivo in proibidos:
            if rx.search(rel):
                bloquear(f'BLOQUEADO pelo pre-commit: {rel} ({motivo}).')
    codigo, diff = git('diff', '--cached', '--no-color', '--no-ext-diff', '-U0')
    if codigo != 0:
        raise RuntimeError('git diff --cached falhou')
    for parte in re.split(r'^diff --git ', diff, flags=re.M)[1:]:
        alvo = re.search(r'^\+\+\+ "?b/(.+?)"?$', parte, re.M)
        motivo = segredo(alvo.group(1), linhas_novas(parte)) if alvo else None
        if motivo:
            bloquear(motivo)


def principal():
    ev = ler_evento()
    caminho = ev['entrada']['file_path']
    if not caminho or not os.path.isfile(caminho):
        return
    motivo = problema(caminho)
    if motivo:
        bloquear(motivo)


if __name__ == '__main__':
    if '--staged' in sys.argv[1:]:
        try:
            conferir_commit()
        except Exception as erro:  # noqa: BLE001 - sem conferir, não commita
            bloquear(f'BLOQUEADO: o pre-commit não conseguiu conferir segredos ({type(erro).__name__}: {erro}).')
        sys.exit(0)
    executar('verificar', principal)
