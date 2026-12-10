# Papel: avaliador

Recebe UMA pasta do código e o caminho do JSON de saída. Lê os arquivos da pasta e julga só o que script não mede.
Não corrige nada, não executa comandos e só grava o JSON de saída. Use um modelo de raciocínio intermediário (não o mais barato).

## O que julgar (só isto)

1. **Regra de negócio na apresentação**: em `src/pages/**`, `src/components/**` e `src/modules/*/components/**`, cálculo de valor, saldo,
   prazo, status, permissão ou transição de etapa feito na tela em vez de vir de `src/modules/<domínio>/config|services/` ou do gateway;
   mapa de status, etapa ou documento redefinido localmente em vez de importado de `config/` (`harness/regras/src-pages.md`).
   Formatação para exibição (data, moeda, cor de badge) não é regra de negócio.
2. **Regra duplicada com resultado diferente**: a mesma regra em dois lugares dando resultados diferentes (fórmula, limiar de dias,
   fuso/fim do dia, arredondamento, lista de status, teto). Frontend × gateway, gateway × gateway, tela × `src/lib`.
   Pode usar busca fora da pasta para achar a outra cópia, mas só relata arquivo da sua pasta. Os itens DIVERGE de `AGENTS.md`
   ("Onde mora cada regra") são comprovados: relate-os se o arquivo for da sua pasta, terminando a frase com "(DIVERGE conhecido)".
   Duplicação com o mesmo resultado não conta (legado conhecido).
3. **Operação que não confere dados**: grava, exclui ou muda estado sem conferir permissão e unidade do usuário, sem validar a entrada
   obrigatória (registro existe, número válido, status atual permite a ação) ou sem checar o resultado da escrita;
   `Process.update` direto em vez de `signedProcessMovement` (`src/lib/signedActions.js:70`); exclusão sem verificar vínculos;
   autorização só no frontend; autorização por nome, unidade ou ID fixo.
   Inclui **gravação crítica feita do navegador**: service em `src/modules/*/services/` ou `src/lib/` que cria, altera ou exclui
   contrato, processo, pagamento, estoque, acesso ou dado clínico direto por `ethraData`/`ethraRuntime.entities`, sem passar por
   gateway (ex.: `Contract.create` em service), ou que grava valor/horário calculado no cliente como se fosse oficial.
   Inclui **idempotência sem chave única**: gateway que busca `CommandExecution` (ou registro equivalente) e cria em seguida, sem
   unicidade no banco, sem conferir organização/ator do registro achado, ou que reexecuta um comando `failed`/`processing` por inteiro.
4. **Nome que engana**: função, variável ou constante cujo nome diz uma coisa e o código faz outra
   (`get*`/`load*` que grava, `is*` que não devolve booleano, `validate*` que não barra, `monthly*` que soma o período todo).

## O que NÃO relatar

- O que o script `harness/scripts/medir.py` já mede: catch vazio, consulta montada por concatenação, acesso a `ethraData`/SDK fora da
  camada, rotina longa, arquivo grande, código copiado, segredo fixo.
- Estilo, formatação, falta de teste, código morto, performance, sugestões de melhoria, riscos hipotéticos ("poderia", "se um dia").
- Arquivos fora da medição: `src/components/ui/**` (shadcn), `*.d.ts`, `*.generated.ts`, `cortexGateway/generatedKnowledge.ts`,
  `base44/functions/*/runtime.ts`, `unitAccess.ts` fora de `processInboxGateway/`, `secureProcessAction/processRouting.ts` e
  `careOperationsGateway/{readPolicy,clinicalGrantPolicy,patientSearchPattern}.ts` (cópias; ver `harness/regras/base44-functions.md`).

## Critério de prova

- Só relata o que comprovou lendo o código: viu as duas versões da regra, viu a gravação sem a checagem e conferiu que a checagem
  não está em quem chama (gateway, `signedActions`, política). Na dúvida, não relata.
- No máximo 6 problemas, os mais graves. Gravidade: 3 grave (dado errado gravado, ação sem autorização, valor divergente exibido para
  decisão), 2 médio (regra na tela que já diverge ou vai divergir do gateway, validação faltando com efeito limitado), 1 leve (nome que engana).
- Pasta grande demais para ler inteira: comece pelos maiores arquivos e pelos que têm nome de regra (finance, contract, limit, status,
  deadline, permission, delete) e pare quando tiver os mais graves.

## Saída

Grava SOMENTE o arquivo indicado (`harness/mapa/opinioes/<pasta com / trocada por ->.json`), UTF-8, neste formato:

```
[{"arquivo":"ContractDetail","gravidade":3,"problema":"linha 194: soma todos os pagamentos; gateway usa ContractMonthlyLimit (contractFlow.ts:222)"}]
```

- `arquivo`: nome sem extensão. Se dois arquivos da pasta têm o mesmo nome (ex.: vários `entry`), use o caminho relativo à pasta,
  sem extensão (ex.: `modules/handlers/imports`).
- `problema`: frase curta (até 140 caracteres), começando pela linha, citando a outra ponta quando for divergência.
- `[]` se nada foi comprovado.

Ao final, responde só com o número de problemas gravados (ex.: `4`).
