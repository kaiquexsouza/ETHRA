# Hotfix — seletor de unidades e ação não reconhecida

## Sintoma e evidência

O usuário apresentou o seletor com o erro “Ação da caixa de entrada não reconhecida.”, impedindo a consulta das unidades. O frontend atual chama `processInboxGateway` com `action: list_units`. O código revisado do gateway já aceita essa ação; o texto relatado é o retorno de rejeição da ação. Isso evidencia incompatibilidade no contrato frontend/backend observado na sessão. Não houve leitura dos logs autenticados da implantação hospedada nem confirmação do motivo de ela responder com contrato anterior.

## Correção

`unitContextService` continua usando o endpoint autorizado atual quando ele responde corretamente. Somente para a rejeição exata da ação, com HTTP 400 ou envelope de erro equivalente, usa `unitDirectoryCompatibility` para enumerar o diretório com as APIs de entidades já existentes.

A compatibilidade usa `ethraRuntime.auth.me()` e o `ethraData` normal da sessão, sujeito ao RLS. Não usa service role, não altera privilégios e não chama operações de processos ou estoque. Confere usuário ativo, perfil e organização compatíveis, organizações/unidades ativas e UserUnit ativo do próprio usuário. O administrador global existente não confunde o texto de seu organization_id com um ID institucional. A consulta é paginada e retorna apenas identificação mínima de unidade, não registros administrativos ou clínicos.

A mesma sessão é conferida antes e depois da enumeração, com verificação do usuário esperado pelo provider. Chamadas negadas com 401/403, limite 429, falhas 5xx e outros erros não passam por essa alternativa. Resposta incompleta e erro de leitura permanecem erros; não viram lista vazia. Não há repetição automática de gravações nem tentativa em ciclo.

O topo não apresenta “Todas as unidades autorizadas” como se houvesse carregado um diretório válido durante erro/carregamento. Em falha de revalidação, a lista anterior é descartada. A escolha salva permanece uma preferência, sem fallback silencioso para outra unidade.

## Validação

- 21 testes novos: backend atual, rejeição antiga, envelopes, limites de autorização, mudança de sessão, perfil inválido, dados inconsistentes, falha do diretório e paginação.
- `npm run check`: aprovado; 464/464 testes, 25/25 bundles, tipos, lint, arquitetura, portabilidade, alvo PostgreSQL e build. Inventário da rodada: 382 fontes, 50 services, 129 schemas e 55 rotas protegidas.
- Suíte de navegador existente executada duas vezes: backend atual e rejeição artificial de todas as chamadas `list_units`. A segunda reproduziu e recuperou 17 rejeições do texto exato informado pelo usuário.
- Em cada execução: dez verificações funcionais e oito configurações responsivas, incluindo HMIAB/CEMAB, troca de unidade, perfil restrito, simulação, navegação de abas, home médica, erro/recuperação e logout. Total de 16 configurações responsivas nas duas execuções.
- Nenhuma gravação operacional no teste. Identidade, registros e transporte de teste são isolados; o teste de API de entidades utiliza armazenamento em memória, não comprova o RLS real do provedor.

Reprodução:

```bash
npm run check
ETHRA_PLAYWRIGHT_MODULE=/caminho/para/playwright node scripts/check-three-corrections-ui.mjs
ETHRA_PLAYWRIGHT_MODULE=/caminho/para/playwright ETHRA_LEGACY_UNIT_ACTION=1 node scripts/check-three-corrections-ui.mjs
```

O hotfix não altera schemas, permissões, pacientes, unidades ou processos institucionais. Os controles server-side das operações continuam necessários e inalterados. A prévia autenticada hospedada e a versão pública não foram verificadas por esta execução; a correção foi aplicada ao código do projeto e validada em ambiente isolado.
