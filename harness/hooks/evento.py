"""evento: o que é comum aos scripts do harness ligados a eventos.

O único trecho que conhece a ferramenta é `_normalizar` (e `VAR_RAIZ`): trocar de ferramenta mexe só ali.
Protocolo de saída: 0 = segue; 2 + motivo no erro padrão = bloqueia (ou impede encerrar);
aviso = {"systemMessage": "..."} na saída padrão e código 0.
"""
import json
import os
import subprocess
import sys

# ======================================================================= ÚNICO trecho dependente da ferramenta
# Claude Code. Campos conferidos em code.claude.com/docs/en/hooks (2026-12-10):
# comuns: session_id, hook_event_name; SessionStart: source (startup, resume, clear, compact); UserPromptSubmit: prompt; Pre/PostToolUse: tool_name, tool_input;
# PostToolUseFailure: error; Stop/SubagentStop: stop_hook_active. Edit/Write: file_path; NotebookEdit: notebook_path;
# Bash/PowerShell: command.
VAR_RAIZ = 'CLAUDE_PROJECT_DIR'


def _normalizar(bruto):
    entrada = bruto.get('tool_input')
    if not isinstance(entrada, dict):
        entrada = {}
    return {
        'evento': str(bruto.get('hook_event_name') or ''),
        'prompt': str(bruto.get('prompt') or ''),
        'ferramenta': str(bruto.get('tool_name') or ''),
        'entrada': {
            'command': str(entrada.get('command') or ''),
            'file_path': str(entrada.get('file_path') or entrada.get('notebook_path') or ''),
        },
        'origem': str(bruto.get('source') or ''),
        'erro': str(bruto.get('error') or ''),
        'sessao': str(bruto.get('session_id') or ''),
        'ja_continuando': bool(bruto.get('stop_hook_active')),
    }
# ======================================================================= fim do trecho dependente da ferramenta


for _fluxo in (sys.stdout, sys.stderr):
    try:
        _fluxo.reconfigure(encoding='utf-8')
    except (AttributeError, ValueError):
        pass


def barra(caminho):
    return (caminho or '').replace('\\', '/')


def raiz():
    valor = os.environ.get(VAR_RAIZ)
    if valor and os.path.isdir(valor):
        return barra(os.path.abspath(valor))
    # harness/hooks/<este arquivo> -> pasta pai de harness/
    return barra(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


def ler_evento():
    """Lê o JSON da entrada padrão e devolve o evento normalizado. Entrada vazia vira evento vazio."""
    texto = sys.stdin.buffer.read().decode('utf-8', errors='replace').strip()
    bruto = json.loads(texto) if texto else {}
    if not isinstance(bruto, dict):
        raise ValueError('evento não é um objeto JSON')
    return _normalizar(bruto)


def relativo(caminho, base=None):
    """Caminho relativo à raiz, com '/', se estiver dentro dela; senão o absoluto normalizado."""
    base = (base or raiz()).rstrip('/')
    caminho = barra(caminho)
    if len(caminho) > 2 and caminho[0] == '/' and caminho[2] == '/' and caminho[1].isalpha():
        caminho = caminho[1] + ':' + caminho[2:]          # /c/Users -> c:/Users (Git Bash)
    if not os.path.isabs(caminho):
        return caminho[2:] if caminho.startswith('./') else caminho
    caminho = barra(os.path.normpath(caminho))
    comparar = (lambda s: s.lower()) if os.name == 'nt' else (lambda s: s)
    if comparar(caminho).startswith(comparar(base) + '/'):
        return caminho[len(base) + 1:]
    return caminho


def ler_texto(caminho):
    """Lê texto em UTF-8; tolera outras codificações (cp1252/latin-1) em código legado."""
    with open(caminho, 'rb') as f:
        dados = f.read()
    for codificacao in ('utf-8', 'cp1252', 'latin-1'):
        try:
            return dados.decode(codificacao)
        except UnicodeDecodeError:
            continue
    return dados.decode('utf-8', errors='replace')


def git(*args, timeout=30):
    """Roda git na raiz sem prompts. Devolve (código, saída em texto)."""
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0')
    r = subprocess.run(['git', '-C', raiz(), *args], capture_output=True, timeout=timeout, env=env)
    return r.returncode, r.stdout.decode('utf-8', errors='replace')


def seguir():
    sys.exit(0)


def bloquear(motivo):
    sys.stderr.write(motivo.rstrip() + '\n')
    sys.exit(2)


def avisar(mensagem):
    sys.stdout.write(json.dumps({'systemMessage': mensagem}, ensure_ascii=False) + '\n')
    sys.exit(0)


def executar(nome, principal):
    """Roda `principal`; erro interno vira aviso e código 0 (nunca derruba a sessão)."""
    try:
        principal()
    except SystemExit:
        raise
    except Exception as erro:  # noqa: BLE001 - qualquer falha do script não pode travar a sessão
        avisar(f'harness/{nome}: erro interno ignorado ({type(erro).__name__}: {erro})')
    seguir()
