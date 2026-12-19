"""revisao: mudança de alto risco sem parecer do revisor. Usado por `cobrar` (fim do turno) e `guarda` (git commit)."""
import glob
import os
import re

from evento import git, ler_texto, raiz

ALTO_RISCO = re.compile(
    r'^(base44/(entities|auth)/|migration/postgres/|server/local/(data|auth|policy)|src/platform/session/'
    r'|base44/functions/(sessionGateway|secureProcessAction|secureAudit)/'
    r'|src/lib/(signedActions|processDeletion|AuthContext|authReturnTo)\.'
    r'|src/components/PermissionRoute\.|src/modules/administration/config/permissionCatalog\.)'
    r'|^(src|base44/functions|server)/.*(signature|attestation|unitAccess|delet)[^/]*$', re.I)


def alterados():
    _, rastreados = git('diff', '--name-only', '-z', 'HEAD')
    _, novos = git('ls-files', '-o', '--exclude-standard', '-z')
    return [p for p in (rastreados + novos).split('\0') if p and ALTO_RISCO.search(p)]


def quando(rel):
    caminho = os.path.join(raiz(), rel)
    while not os.path.exists(caminho):      # apagado: vale a hora da pasta que o continha
        caminho = os.path.dirname(caminho)
    return os.path.getmtime(caminho)


def pendencia():
    """Texto do que falta, ou None. O último parecer tem de ser mais novo que a mudança e não ter BLOQUEIA."""
    arquivos = alterados()
    if not arquivos:
        return None
    lista = ', '.join(arquivos[:4]) + (f' e mais {len(arquivos) - 4}' if len(arquivos) > 4 else '')
    pareceres = [p for p in glob.glob(os.path.join(raiz(), 'harness', 'revisoes', '*.md'))
                 if os.path.basename(p).lower() != 'readme.md']
    ultimo = max(pareceres, key=os.path.getmtime, default=None)
    if not ultimo or os.path.getmtime(ultimo) < max(map(quando, arquivos)):
        return (f'Mudança de alto risco sem revisão: {lista}. Acione o `revisor` sobre o trabalho não commitado, '
                'com relatório em harness/revisoes/AAAA-MM-DD-<assunto>.md.')
    if re.search(r'^BLOQUEIA\b', ler_texto(ultimo), re.M):
        return (f'O último parecer ({os.path.basename(ultimo)}) tem BLOQUEIA: {lista}. Corrija e peça nova revisão '
                '(até 2); depois disso quem decide é o dono.')
    return None
