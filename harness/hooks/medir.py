#!/usr/bin/env python3
"""medir: nota de qualidade por arquivo do ETHRA, para acompanhar entre ciclos.

Uso (da raiz do projeto ou de qualquer lugar):
  node harness/hooks/rodar.mjs medir.py [RAIZ]            grava harness/mapa/dados.js e imprime o resumo
  node harness/hooks/rodar.mjs medir.py [RAIZ] --pastas   lista as pastas que o fluxo mapa entrega aos avaliadores
  node harness/hooks/rodar.mjs medir.py [RAIZ] --itens    também lista cada item medido (tipo, arquivo:linha)
  node harness/hooks/rodar.mjs medir.py [RAIZ] --area src/pages   mede só um prefixo (mapa por área)

Sem dependências. Determinístico: mesma entrada, mesma saída (nada de data, hora ou ordem do disco).
Mede só o que é contável; a opinião dos agentes entra por harness/mapa/opinioes/*.json.
Regras e calibração: harness/fluxos/mapa.md.
"""
import hashlib
import json
import os
import posixpath
import re
import sys

# ---------------------------------------------------------------- configuração deste projeto
# Pastas de código percorridas (relativas à raiz). tests/ fica fora: é a rede de proteção, não o produto.
PASTAS_CODIGO = ['src', 'base44/functions', 'server', 'scripts']
# Raízes das unidades de avaliação: cada pasta de primeiro nível abaixo delas é entregue a UM avaliador.
RAIZES_UNIDADE = ['src/modules', 'base44/functions', 'src', 'server', 'scripts']
EXTENSOES = ('.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs')
IGNORAR_DIRS = {'node_modules', 'dist', 'dist-local', '.git', 'coverage'}
# Terceiros e cópias geradas/espelhadas (editar a fonte e rodar o sync; ver harness/regras/base44-functions.md).
IGNORAR = re.compile(
    r'^src/components/ui/'                       # shadcn (components.json)
    r'|\.d\.ts$'
    r'|\.generated\.ts$'                          # sync-audit-ledger, sync-care-presence
    r'|^base44/functions/cortexGateway/generatedKnowledge\.ts$'   # sync-cortex-knowledge
    r'|^base44/functions/[^/]+/runtime\.ts$'      # adaptador idêntico nos 29 gateways (check:portability)
    r'|^base44/functions/(?!processInboxGateway/)[^/]+/unitAccess\.ts$'   # sync-unit-access
    r'|^base44/functions/careOperationsGateway/(readPolicy|clinicalGrantPolicy|patientSearchPattern)\.ts$'
    r'|^base44/functions/secureProcessAction/processRouting\.ts$')        # sync-process-routing
# Para `usa`: import de uma cópia aponta para a fonte.
FONTE_DA_COPIA = [
    (re.compile(r'^base44/functions/[^/]+/unitAccess\.ts$'), 'base44/functions/processInboxGateway/unitAccess.ts'),
    (re.compile(r'^base44/functions/[^/]+/auditLedger\.generated\.ts$'), 'base44/functions/secureAudit/auditLedger.ts'),
    (re.compile(r'^base44/functions/careOperationsGateway/(\w+)\.ts$'), r'base44/functions/clinicalGateway/\1.ts'),
    (re.compile(r'^base44/functions/secureProcessAction/processRouting\.ts$'), 'src/modules/processes/config/processRouting.js'),
]

# Limites (calibrados para este projeto: React + Deno, arquivos grandes; ver "Calibração" em harness/fluxos/mapa.md).
# Prompt original: rotina 28, passo 2, arquivo 220. Aqui o componente React carrega a marcação JSX inteira
# (maior rotina: mediana 106 linhas em .jsx, 74 em .ts) e com 28 linhas 309 de 479 arquivos eram penalizados só por convenção.
ROTINA_LIMITE = {'.jsx': 80, '.tsx': 80}   # linhas próprias da maior rotina sem penalidade, por extensão
ROTINA_LIMITE_PADRAO = 50                  # lógica (.js, .ts, .mjs)
ROTINA_PASSO = 4            # (linhas - limite) // passo + 14
ROTINA_TETO = 35
ARQUIVO_LIMITE = 300        # linhas do arquivo (p75 do projeto: 281)
JANELA = 8                  # linhas por janela de cópia
COPIA_MIN = 0.20            # fração de janelas copiadas a partir da qual penaliza
PONTOS = {'erro': 28, 'erro_teto': 56, 'consulta': 12, 'consulta_teto': 48, 'global': 20,
          'copia_teto': 32, 'segredo': 30, 'tamanho': 10, 'opiniao': 8}
MAX_BLOCOS = 2500           # o visualizador desenha até 3000
# Bairros do mapa (campo `pasta`): o visualizador desenha um botão e um rótulo por pasta e foi feito para ~10;
# com as 108 pastas reais a tela fica coberta. O primeiro prefixo que casar vale; o resto de src/ cai em `src`.
BAIRROS = ['base44/functions', 'src/modules', 'src/pages', 'src/components', 'src/cortex', 'src/lib',
           'src/platform', 'src/config', 'server/local', 'server', 'scripts', 'src']
PASTA_MIN_LINHAS = 150      # --pastas omite pastas menores: pouco a julgar além do que o script mede

# Estado/dados globais: só services de módulo e a própria plataforma acessam (scripts/check-architecture.mjs:89-114).
DADOS_PERMITIDO = re.compile(r'^src/modules/[^/]+/services/|^src/platform/')
ENTIDADES_PERMITIDO = re.compile(r'^src/modules/[^/]+/services/|^src/platform/|^src/lib/AuthContext\.jsx$|processDeletion\.js$')
SDK_PERMITIDO = re.compile(r'^src/platform/adapters/|^base44/functions/[^/]+/runtime\.ts$|^server/local/')   # server/local: provider local (ponte do SDK)
# Consulta montada: SQL só existe em server/local (node:sqlite). Composição segura do próprio projeto:
# fieldExpression/valueForSql/IDENTIFIER (server/local/data/query.mjs, constants.mjs), quote() (scripts/lib/postgres-schema.mjs), placeholders '?' e
# fragmentos `.sql` produzidos por esses construtores; encodeURIComponent para URL.
CONSULTA_SEGURA = re.compile(
    r'^\s*(fieldExpression\(|valueForSql\(|quote\(|quoteIdent\(|encodeURIComponent\(|placeholders?\b|expression\b|[\w.]*\.sql\b|'
    r'[\w.]*(Sql|Placeholders|Clause|Expression|Direction)\b|\w+\.map\(\(\)\s*=>\s*["\']\?["\']\)|'
    r'["\']\?["\']|\d+\b)')
SQL = re.compile(r'\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|WHERE|ORDER\s+BY|GROUP\s+BY|JOIN|VALUES|CREATE\s+TABLE|PRAGMA)\b')
SEGREDO = re.compile(
    r'\b(?:const|let|var|static|readonly)\s+(\w*(?:PASSWORD|PASSWD|SENHA|SECRET|SEGREDO|API_?KEY|PRIVATE_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|CREDENTIAL)\w*)'
    r'\s*(?::\s*\w+\s*)?=\s*([\'"`])([^\'"`\s]{6,})\2', re.I)
SEGREDO_NAO = re.compile(r'(STORAGE|HEADER|PARAM|FIELD|NAME|PREFIX|URL|PATH|EVENT|TYPE|LABEL|ROUTE|POLICY|MIN|MAX|LENGTH|RULE|ENV)', re.I)

# ---------------------------------------------------------------- leitura e máscara


def ler(caminho):
    dados = open(caminho, 'rb').read()
    for cod in ('utf-8-sig', 'cp1252', 'latin-1'):
        try:
            return dados.decode(cod).replace('\r\n', '\n').replace('\r', '\n')
        except UnicodeDecodeError:
            pass


def classificar(t):
    """Tipo de cada caractere: c código, s texto (string, template, regex), m comentário."""
    n, k, i, prev, templates = len(t), bytearray(b'c' * len(t)), 0, '', []
    while i < n:
        ch = t[i]
        if ch == '/' and t.startswith('//', i):
            j = t.find('\n', i)
            j = n if j < 0 else j
            k[i:j] = b'm' * (j - i)
            i = j
            continue
        if ch == '/' and t.startswith('/*', i):
            j = t.find('*/', i + 2)
            j = n if j < 0 else j + 2
            k[i:j] = b'm' * (j - i)
            i = j
            continue
        if ch in '\'"':
            j = i + 1
            while j < n and t[j] != ch and t[j] != '\n':
                j += 2 if t[j] == '\\' else 1
            if j < n and t[j] == ch:
                k[i:j + 1] = b's' * (j + 1 - i)
                i, prev = j + 1, 'a'
                continue
            i += 1                      # aspa solta (texto JSX): não é string
            continue
        if ch == '`':
            j = i + 1
            while j < n and t[j] != '`':
                if t[j] == '\\':
                    j += 2
                    continue
                if t.startswith('${', j):
                    d, j = 1, j + 2
                    while j < n and d:
                        if t[j] == '{':
                            d += 1
                        elif t[j] == '}':
                            d -= 1
                        elif t[j] == '`':
                            f = t.find('`', j + 1)
                            j = n if f < 0 else f
                        j += 1
                    continue
                j += 1
            j = min(j, n - 1)
            k[i:j + 1] = b's' * (j + 1 - i)
            templates.append((i, j))
            i, prev = j + 1, 'a'
            continue
        if ch == '/' and (prev == '' or prev in '(,=:[!&|?{};+-*%~^' or re.search(r'\b(return|typeof|case)\s*$', t[max(0, i - 8):i])):
            j, classe = i + 1, False
            while j < n and t[j] != '\n':
                c = t[j]
                if c == '\\':
                    j += 2
                    continue
                if c == '[':
                    classe = True
                elif c == ']':
                    classe = False
                elif c == '/' and not classe:
                    break
                j += 1
            if j < n and t[j] == '/':
                k[i:j + 1] = b's' * (j + 1 - i)
                i, prev = j + 1, 'a'
                continue
        if not ch.isspace():
            prev = ch
        i += 1
    return k.decode('ascii'), templates


def mascarar(t, k):
    return ''.join(c if (tp == 'c' or c == '\n') else ' ' for c, tp in zip(t, k))


def fechar(m, i, a, b):
    d = 0
    for j in range(i, len(m)):
        if m[j] == a:
            d += 1
        elif m[j] == b:
            d -= 1
            if d == 0:
                return j
    return len(m) - 1


# ---------------------------------------------------------------- rotinas

NOME = r'([A-Za-z_$][\w$]*)'
CABECALHOS = [
    re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*' + NOME + r'?\s*(?:<[^>]*>)?\s*\('),
    re.compile(r'^\s*(?:export\s+)?(?:const|let|var)\s+' + NOME + r'\s*(?::[^=]+)?=\s*(?:async\s+)?'
               r'(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>|(?:React\.)?(?:memo|forwardRef|useCallback|useMemo)\s*\()'),
    re.compile(r'^\s*((?:[A-Za-z_$][\w$]*|\s*[\'"][^\'"]*[\'"]))\s*:\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)'),
    re.compile(r'^\s*(?:(?:public|private|protected|static|async|get|set|override)\s+)*\*?\s*' + NOME +
               r'\s*(?:<[^>]*>)?\s*\([^;]*\)\s*(?::\s*[^={;]+)?\{\s*$'),
]
NAO_ROTINA = {'if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'with', 'else', 'do', 'try', 'await', 'new', 'typeof'}


def fim_da_rotina(m, pos):
    """Posição do último caractere da rotina cujo cabeçalho começa em pos, ou None se não for rotina."""
    n, j, d = len(m), pos, 0
    limite = min(n, pos + 1500)
    while j < limite:
        c = m[j]
        if m.startswith('=>', j) and d <= 1:
            j += 2
            while j < n and m[j] in ' \t\n':
                j += 1
            if j < n and m[j] == '{':
                return fechar(m, j, '{', '}')
            if j < n and m[j] == '(':
                return fechar(m, j, '(', ')')
            e = 0
            while j < n:
                c = m[j]
                if c in '([{':
                    e += 1
                elif c in ')]}':
                    e -= 1
                    if e < 0:
                        return j - 1
                elif e == 0 and (c in ';,' or c == '\n'):
                    return j
                j += 1
            return n - 1
        if c in '([':
            d += 1
        elif c in ')]':
            d -= 1
        elif c == '{' and (d == 0 or re.search(r'\)\s*$', m[max(pos, j - 40):j])):
            if d == 0:
                return fechar(m, j, '{', '}')
        elif c == ';' and d == 0:
            return None
        j += 1
    return None


def rotinas_do(texto, mascara):
    linhas = mascara.split('\n')
    inicio, p = [], 0
    for ln in linhas:
        inicio.append(p)
        p += len(ln) + 1
    brutas = texto.split('\n')

    def linha_de(pos):
        lo, hi = 0, len(inicio) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if inicio[mid] <= pos:
                lo = mid
            else:
                hi = mid - 1
        return lo

    achadas = []
    for i, ln in enumerate(linhas):
        for n_cab, rx in enumerate(CABECALHOS):
            mt = rx.match(ln)
            if not mt:
                continue
            nome = (brutas[i][mt.start(1):mt.end(1)] if mt.lastindex and mt.group(1) is not None else '') or 'default'
            nome = re.sub(r'[\s\'"<>&`]', '', nome) or 'anonima'
            if nome in NAO_ROTINA:
                continue
            if n_cab == 1 and '=>' not in mascara[inicio[i]:inicio[i] + 600].split(';')[0] and 'function' not in ln:
                continue
            if n_cab == 3 and '=>' in ln:
                continue
            fim = fim_da_rotina(mascara, inicio[i] + mt.start())
            if fim is None:
                continue
            achadas.append([nome, i + 1, linha_de(fim) + 1])
            break
    # linhas próprias = vão da rotina menos as rotinas filhas diretas
    achadas.sort(key=lambda r: (r[1], -r[2]))
    for r in achadas:
        r.append(r[2] - r[1] + 1)
    for idx, r in enumerate(achadas):
        filhos_fim = 0
        for s in achadas[idx + 1:]:
            if s[1] > r[2]:
                break
            if s[1] >= r[1] and s[2] <= r[2] and s[1] > filhos_fim:
                if not (s[1] == r[1] and s[2] == r[2]):
                    r[3] -= s[2] - s[1] + 1
                    filhos_fim = s[2]
    return [{'nome': r[0], 'ini': r[1], 'fim': r[2], 'proprias': max(1, r[3])} for r in achadas]


def rotina_da_linha(rotinas, linha):
    dentro = [r for r in rotinas if r['ini'] <= linha <= r['fim']]
    return min(dentro, key=lambda r: (r['fim'] - r['ini'], r['ini'])) if dentro else None


# ---------------------------------------------------------------- achados por arquivo


def erros_engolidos(mascara):
    achados = []
    for mt in re.finditer(r'\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}', mascara):
        achados.append(mt.start())
    for mt in re.finditer(r'\.catch\(\s*(?:async\s*)?(?:\(\s*[\w$]*\s*\)|[\w$]+)\s*=>\s*\{\s*\}\s*\)', mascara):
        achados.append(mt.start())
    for mt in re.finditer(r'\.catch\(\s*(?:\(\s*\)\s*=>\s*(?:undefined|void 0)|noop)\s*\)', mascara):
        achados.append(mt.start())
    return sorted(achados)


def consultas_montadas(texto, tipos, templates, linha_de):
    achados = []
    for a, b in templates:                         # template com SQL e ${...} não seguro
        corpo = texto[a:b + 1]
        if not SQL.search(re.sub(r'\$\{[^}]*\}', ' ', corpo)):
            continue
        if any(not CONSULTA_SEGURA.match(e) for e in re.findall(r'\$\{([^}]*)\}', corpo)):
            achados.append(linha_de(a))
    for num, ln in enumerate(texto.split('\n'), 1):    # 'SELECT ... ' + variavel
        if not SQL.search(ln) or '+' not in ln:
            continue
        for mt in re.finditer(r'([\'"])(?:\\.|(?!\1).)*\1\s*\+\s*([^\'"`\s+][^+;]*)|([\w$.()\[\]]+)\s*\+\s*[\'"]', ln):
            operando = mt.group(2) if mt.group(2) is not None else mt.group(3)
            if operando and not CONSULTA_SEGURA.match(operando) and SQL.search(ln):
                achados.append(num)
                break
    for mt in re.finditer(r'\b(?:exec|execSync|spawnSync|spawn)\s*\(\s*`[^`]*\$\{', texto):
        achados.append(linha_de(mt.start()))
    return sorted(set(achados))


def resolver(rel, espec, existentes):
    if espec.startswith('@/'):
        base = 'src/' + espec[2:]
    elif espec.startswith('.'):
        base = posixpath.normpath(posixpath.join(posixpath.dirname(rel), espec))
    else:
        return None
    for c in [base] + [base + e for e in EXTENSOES] + [base + '/index' + e for e in EXTENSOES]:
        if c in existentes:
            for rx, fonte in FONTE_DA_COPIA:
                if rx.match(c) and IGNORAR.search(c):
                    return rx.sub(fonte, c)
            return c
    return None


IMPORTS = re.compile(r'(?:\bimport|\bexport)\s[^\'"`;]*?\bfrom\s*[\'"]([^\'"]+)[\'"]|\bimport\s*[\'"]([^\'"]+)[\'"]'
                     r'|\bimport\(\s*[\'"]([^\'"]+)[\'"]\s*\)|\brequire\(\s*[\'"]([^\'"]+)[\'"]\s*\)')


def acesso_global(rel, texto, mascara, imports_resolvidos):
    if rel.startswith('src/'):
        if not DADOS_PERMITIDO.match(rel) and ('src/platform/data/index.js' in imports_resolvidos):
            return 'acessa dados direto (ethraData) fora de services'
        if not ENTIDADES_PERMITIDO.search(rel) and re.search(r'\b(ethraRuntime|base44)\.entities\b', mascara):
            return 'acessa entidades direto (ethraRuntime.entities) fora de services'
        if re.search(r'[\'"]@/api/base44Client[\'"]', texto) and not rel.startswith('src/api/'):
            return 'importa o shim legado @/api/base44Client'
    if re.search(r'[\'"](npm:)?@base44/sdk[^\'"]*[\'"]', texto) and not SDK_PERMITIDO.match(rel):
        return 'importa o SDK do provider fora do adaptador'
    return None


def linha_de_copia(ln):
    s = ln.strip()
    return s if len(s) > 3 and not s.startswith(('//', '/*', '*', '{/*')) else None


# ---------------------------------------------------------------- principal


def listar(raiz, area):
    arquivos = []
    for pasta in PASTAS_CODIGO:
        base = os.path.join(raiz, pasta)
        for d, subdirs, nomes in os.walk(base):
            subdirs[:] = sorted(s for s in subdirs if s not in IGNORAR_DIRS)
            for nome in nomes:
                rel = posixpath.relpath(os.path.join(d, nome).replace(os.sep, '/'), raiz.replace(os.sep, '/'))
                if rel.endswith(EXTENSOES) and not IGNORAR.search(rel) and (not area or rel.startswith(area)):
                    arquivos.append(rel)
    return sorted(set(arquivos))


def unidade(rel):
    for r in sorted(RAIZES_UNIDADE, key=len, reverse=True):
        if rel.startswith(r + '/'):
            resto = rel[len(r) + 1:]
            return r if '/' not in resto else r + '/' + resto.split('/')[0]
    return posixpath.dirname(rel)


def bairro(rel):
    return next((b for b in BAIRROS if rel.startswith(b + '/')), posixpath.dirname(rel))


def slug(pasta):
    return pasta.replace('/', '-')


def limpo(s):
    return re.sub(r'[<&"\'`]', '', s)


def ler_opinioes(dir_opinioes, arquivos, avisos):
    por_arquivo = {}
    if not os.path.isdir(dir_opinioes):
        return por_arquivo
    unidades = {slug(unidade(a)): unidade(a) for a in arquivos}
    sem_ext = {a: a.rsplit('.', 1)[0] for a in arquivos}
    for nome in sorted(os.listdir(dir_opinioes)):
        if not nome.endswith('.json'):
            continue
        try:
            itens = json.loads(ler(os.path.join(dir_opinioes, nome)))
            if not isinstance(itens, list):
                raise ValueError('não é lista')
        except (ValueError, TypeError) as e:
            avisos.append(f'opinioes/{nome}: JSON inválido, ignorado ({e})')
            continue
        pasta = unidades.get(nome[:-5])
        candidatos = [a for a in arquivos if pasta and (a.startswith(pasta + '/') or unidade(a) == pasta)] or arquivos
        for it in itens:
            if not isinstance(it, dict) or not it.get('arquivo') or not it.get('problema'):
                avisos.append(f'opinioes/{nome}: item sem arquivo/problema, ignorado')
                continue
            alvo = str(it['arquivo']).replace('\\', '/').strip('/')
            alvo = alvo.rsplit('.', 1)[0] if alvo.endswith(EXTENSOES) else alvo
            achou = [a for a in candidatos if posixpath.basename(sem_ext[a]) == alvo]
            if len(achou) != 1:      # homônimo: o avaliador usa o caminho relativo à pasta (ex.: modules/handlers/imports)
                achou = [a for a in candidatos if sem_ext[a] == alvo or sem_ext[a].endswith('/' + alvo)]
            if len(achou) != 1:
                avisos.append(f'opinioes/{nome}: "{alvo}" {"ambíguo" if achou else "não encontrado"}, ignorado')
                continue
            try:
                g = min(3, max(1, int(it.get('gravidade', 1))))
            except (TypeError, ValueError):
                g = 1
            por_arquivo.setdefault(achou[0], []).append((g, str(it['problema']).strip()))
    return por_arquivo


def medir(raiz, area='', itens=False):
    raiz = os.path.abspath(raiz)
    arquivos = listar(raiz, area)
    existentes = set()
    for pasta in PASTAS_CODIGO:
        for d, subdirs, nomes in os.walk(os.path.join(raiz, pasta)):
            subdirs[:] = [s for s in subdirs if s not in IGNORAR_DIRS]
            existentes.update(posixpath.relpath(os.path.join(d, n).replace(os.sep, '/'), raiz.replace(os.sep, '/')) for n in nomes)
    avisos = []
    opinioes = ler_opinioes(os.path.join(raiz, 'harness', 'mapa', 'opinioes'), arquivos, avisos)

    # nomes únicos e curtos: o nome sem extensão, com só as pastas necessárias para desempatar (ex.: billingGateway/entry)
    partes = {a: a.rsplit('.', 1)[0].split('/') for a in arquivos}
    nivel = {a: 1 for a in arquivos}
    while True:
        nomes = {a: '/'.join(partes[a][-nivel[a]:]) for a in arquivos}
        contagem = {}
        for n in nomes.values():
            contagem[n] = contagem.get(n, 0) + 1
        repetidos = [a for a in arquivos if contagem[nomes[a]] > 1 and nivel[a] < len(partes[a])]
        if not repetidos:
            break
        for a in repetidos:
            nivel[a] += 1
    nomes = {a: limpo(n) for a, n in nomes.items()}
    if len(set(nomes.values())) != len(nomes):
        nomes = {a: limpo(a) for a in arquivos}

    # primeira passada: texto, máscara, janelas
    info, janelas_de, donos = {}, {}, {}
    for a in arquivos:
        texto = ler(os.path.join(raiz, a))
        tipos, templates = classificar(texto)
        mascara = mascarar(texto, tipos)
        uteis = [s for s in (linha_de_copia(ln) for ln in texto.split('\n')) if s]
        hs = [hashlib.sha1('\n'.join(uteis[i:i + JANELA]).encode('utf-8')).hexdigest() for i in range(len(uteis) - JANELA + 1)]
        janelas_de[a] = hs
        for h in set(hs):
            donos.setdefault(h, set()).add(a)
        info[a] = (texto, tipos, templates, mascara)

    units, lista_itens = [], []
    for a in arquivos:
        texto, tipos, templates, mascara = info[a]
        n_linhas = texto.count('\n') + (1 if texto and not texto.endswith('\n') else 0)
        inicio = [0] + [i + 1 for i, c in enumerate(texto) if c == '\n']

        def linha_de(pos):
            lo, hi = 0, len(inicio) - 1
            while lo < hi:
                mid = (lo + hi + 1) // 2
                if inicio[mid] <= pos:
                    lo = mid
                else:
                    hi = mid - 1
            return lo + 1

        rotinas = rotinas_do(texto, mascara)
        ruim = {id(r): 0 for r in rotinas}
        pontos, problemas, arquivo_todo = 0, [], 0

        def de_rotina(linha, valor):
            r = rotina_da_linha(rotinas, linha)
            if r:
                ruim[id(r)] += valor
                return 0
            return valor

        erros = [linha_de(p) for p in erros_engolidos(mascara)]
        if erros:
            pontos += min(PONTOS['erro_teto'], PONTOS['erro'] * len(erros))
            problemas.append(f'{len(erros)} erro(s) engolido(s) por catch vazio (linha {", ".join(map(str, erros))})')
            for ln in erros:
                arquivo_todo += de_rotina(ln, PONTOS['erro'])
                lista_itens.append(('erro engolido', a, ln))
        consultas = consultas_montadas(texto, tipos, templates, linha_de)
        if consultas:
            pontos += min(PONTOS['consulta_teto'], PONTOS['consulta'] * len(consultas))
            problemas.append(f'{len(consultas)} consulta(s) SQL montada(s) por concatenação (linha {", ".join(map(str, consultas))})')
            for ln in consultas:
                arquivo_todo += de_rotina(ln, PONTOS['consulta'])
                lista_itens.append(('consulta montada', a, ln))
        imports = set()
        for mt in IMPORTS.finditer(mascara_imports(texto, tipos)):
            espec = next(g for g in mt.groups() if g)
            alvo = resolver(a, espec, existentes)
            if alvo:
                imports.add(alvo)
        glob = acesso_global(a, texto, mascara, imports)
        if glob:
            pontos += PONTOS['global']
            arquivo_todo += PONTOS['global']
            problemas.append(glob)
            lista_itens.append(('acesso global', a, glob))
        maior = max(rotinas, key=lambda r: (r['proprias'], -r['ini'])) if rotinas else None
        limite = ROTINA_LIMITE.get(posixpath.splitext(a)[1], ROTINA_LIMITE_PADRAO)
        for r in rotinas:
            if r['proprias'] > limite:
                ruim[id(r)] += min(ROTINA_TETO, (r['proprias'] - limite) // ROTINA_PASSO + 14)
        if maior and maior['proprias'] > limite:
            pontos += min(ROTINA_TETO, (maior['proprias'] - limite) // ROTINA_PASSO + 14)
            problemas.append(f'maior rotina {limpo(maior["nome"])} tem {maior["proprias"]} linhas próprias (linha {maior["ini"]})')
            lista_itens.append(('rotina longa', a, f'{maior["nome"]} {maior["proprias"]} linhas'))
        hs = janelas_de[a]
        if hs:
            copias = sum(1 for h in hs if len(donos[h]) > 1)
            if copias / len(hs) > COPIA_MIN:
                p = min(PONTOS['copia_teto'], copias * 45 // len(hs))
                pontos += p
                arquivo_todo += p
                outros = sorted({nomes.get(o, o) for h in hs if len(donos[h]) > 1 for o in donos[h] if o != a})
                problemas.append(f'{copias * 100 // len(hs)}% do código repete outro arquivo ({", ".join(outros[:3])})')
                lista_itens.append(('cópia', a, f'{copias}/{len(hs)} janelas; {", ".join(outros[:3])}'))
        for mt in SEGREDO.finditer(texto):
            if tipos[mt.start()] == 'c' and not SEGREDO_NAO.search(mt.group(1)):
                pontos += PONTOS['segredo']
                arquivo_todo += PONTOS['segredo']
                problemas.append(f'segredo fixo em {mt.group(1)} (linha {linha_de(mt.start())})')
                lista_itens.append(('segredo', a, linha_de(mt.start())))
        if n_linhas > ARQUIVO_LIMITE:
            pontos += PONTOS['tamanho']
            arquivo_todo += PONTOS['tamanho']
            problemas.append(f'arquivo com {n_linhas} linhas')
        ops = opinioes.get(a, [])
        for g, _ in ops:
            pontos += g * PONTOS['opiniao']
            arquivo_todo += g * PONTOS['opiniao']
        nota = max(0, 100 - pontos)

        blocos = [{'nome': limpo(r['nome']), 'linhas': r['proprias'], 'ruim': ruim[id(r)]} for r in rotinas]
        topo = n_linhas - sum(r['fim'] - r['ini'] + 1 for r in rotinas
                              if not any(o is not r and o['ini'] <= r['ini'] and r['fim'] <= o['fim'] for o in rotinas))
        if topo >= 11 or not blocos:
            blocos.append({'nome': '(nivel do arquivo)', 'linhas': max(1, topo), 'ruim': 0})
        alvo = max(blocos, key=lambda b: b['linhas'])
        alvo['ruim'] += arquivo_todo
        for b in blocos:
            b['ruim'] = min(100, b['ruim'])
        units.append({'nome': nomes[a], 'pasta': limpo(bairro(a)), 'linhas': n_linhas, 'nota': nota,
                      'problemas': problemas, 'rotinas': blocos,
                      'opinioes': [f'[{g}] {t}' for g, t in ops],
                      'usa': sorted({nomes[i] for i in imports if i in nomes and i != a}),
                      '_pontos': pontos})

    # limite de blocos do visualizador: a mesma conta de montarCidade (visualizador.html): chão, um lote por arquivo,
    # uma torre a cada ~11 linhas de rotina e, sobre cada torre, uma faísca a cada 34 pontos de `ruim`.
    def blocos_total():
        total = 1 + len(units)
        for u in units:
            for r in u['rotinas']:
                torres = max(1, int(r['linhas'] / 11 + 0.5))
                total += torres * (1 + int(r['ruim'] // 34))
        return total
    fator = 1.0
    if blocos_total() >= MAX_BLOCOS:
        for u in units:
            pior = max(u['rotinas'], key=lambda r: (r['ruim'], r['linhas']))
            u['rotinas'] = [{'nome': f'arquivo inteiro, pior: {pior["nome"]}' if len(u['rotinas']) > 1 else pior['nome'],
                             'linhas': u['linhas'], 'ruim': min(100, u['_pontos'])}]
        reais = {u['nome']: u['linhas'] for u in units}
        while True:
            for u in units:
                u['rotinas'][0]['linhas'] = max(1, int(reais[u['nome']] / fator + 0.5))
            if blocos_total() < MAX_BLOCOS or fator > 1000:
                break
            fator = round(fator + 0.1, 1)
        if blocos_total() >= MAX_BLOCOS:
            print(f'ERRO: {len(units)} arquivos não cabem num mapa; gere um por área com --area <prefixo>.', file=sys.stderr)
            sys.exit(1)
    for u in units:
        del u['_pontos']

    total = sum(u['linhas'] for u in units) or 1
    resumo = {'units': len(units), 'linhas': sum(u['linhas'] for u in units),
              'nota': int(sum(u['nota'] * u['linhas'] for u in units) / total + 0.5) if units else 0,
              'vermelhas': sum(u['nota'] < 50 for u in units), 'amarelas': sum(50 <= u['nota'] < 80 for u in units),
              'verdes': sum(u['nota'] >= 80 for u in units)}
    destino = os.path.join(raiz, 'harness', 'mapa', 'dados.js')
    with open(destino, 'w', encoding='utf-8', newline='\n') as f:
        f.write('window.MAPA = ' + json.dumps({'resumo': resumo, 'units': units}, ensure_ascii=True, separators=(',', ':')) + ';\n')

    for av in avisos:
        print('aviso:', av)
    if itens:
        for tipo in sorted({t for t, _, _ in lista_itens}):
            print(f'[{tipo}]')
            for t, a, det in lista_itens:
                if t == tipo:
                    print(f'  {a}: {det}')
    print(f'arquivos: {resumo["units"]}  linhas: {resumo["linhas"]}  nota geral: {resumo["nota"]}  '
          f'vermelhos: {resumo["vermelhas"]}  amarelos: {resumo["amarelas"]}  verdes: {resumo["verdes"]}'
          + (f'  (rotinas juntadas por arquivo, linhas / {fator})' if fator > 1 or len(units[0]['rotinas']) == 1 and units else ''))
    piores = sorted(units, key=lambda u: (u['nota'], u['nome']))[:6]
    print('piores: ' + ', '.join(f'{u["nome"]} {u["nota"]}' for u in piores))
    print(f'gravado: {posixpath.relpath(destino.replace(os.sep, "/"), raiz.replace(os.sep, "/"))}')


def mascara_imports(texto, tipos):
    """Texto com comentários apagados (strings mantidas), para achar imports reais."""
    return ''.join(c if (tp != 'm' or c == '\n') else ' ' for c, tp in zip(texto, tipos))


def pastas(raiz):
    raiz = os.path.abspath(raiz)
    resumo = {}
    for a in listar(raiz, ''):
        u = unidade(a)
        texto = ler(os.path.join(raiz, a))
        n, l = resumo.get(u, (0, 0))
        resumo[u] = (n + 1, l + texto.count('\n'))
    pequenas = []
    for u in sorted(resumo):
        if resumo[u][1] < PASTA_MIN_LINHAS:
            pequenas.append(u)
            continue
        print(f'{u}\tharness/mapa/opinioes/{slug(u)}.json\t{resumo[u][0]} arquivos\t{resumo[u][1]} linhas')
    if pequenas:
        print(f'# sem avaliador (< {PASTA_MIN_LINHAS} linhas): {", ".join(pequenas)}')


if __name__ == '__main__':
    args = sys.argv[1:]
    area = ''
    if '--area' in args:
        i = args.index('--area')
        area = args[i + 1].rstrip('/') + '/'
        del args[i:i + 2]
    flags = {a for a in args if a.startswith('--')}
    posicionais = [a for a in args if not a.startswith('--')]
    raiz = posicionais[0] if posicionais else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    if '--pastas' in flags:
        pastas(raiz)
    else:
        medir(raiz, area, '--itens' in flags)
