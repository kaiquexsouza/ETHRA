# ETHRA no computador dos desenvolvedores

Esta entrega permite preparar uma cópia local do ETHRA para revisar código e exercitar
os fluxos existentes com dados locais. A interface, os services, os gateways e o Cortex
vêm do produto principal. O runtime local substitui a infraestrutura Base44 nessa cópia.
O app institucional e o ETHRA DEMO comercial não são destinos desses comandos.

**Escopo:** desenvolvimento individual em `127.0.0.1`. A existência das telas e o build
não certificam todos os fluxos nem autorizam uso assistencial. A homologação completa
por domínio está organizada em `ETHRA_SELF_HOSTED_ROADMAP.md`. Os resultados observados
nesta entrega e seus limites estão em `LOCAL_VALIDATION.md`.

## Preparar uma cópia privada

Requisitos: Node.js **24.x**, npm correspondente, espaço para dependências e
permissão de escrita na pasta do projeto. Instalar as dependências exige internet.
Windows, Linux e macOS devem usar a mesma versão principal do Node e o lockfile entregue;
a execução em cada sistema ainda precisa de evidência própria. A versão usada nesta
validação foi Node.js 24.19.0 no Windows; a ferramenta local rejeita outras versões principais.

Na raiz do projeto:

```bash
npm ci
npm run local:setup
npm run local:start
```

No Windows, `INICIAR-ETHRA.cmd` reúne a instalação de dependências, preparação e
inicialização. Depois de instalar o Node 24, você também pode abri-lo para iniciar
o ETHRA; mantenha a janela aberta durante o uso. Erros de preparação são mostrados
nessa janela e interrompem a inicialização.

Abra `http://127.0.0.1:4173`. Na primeira preparação, as credenciais locais são geradas
e gravadas em `.ethra-local/ACESSO-LOCAL.txt`. Use o login informado nesse arquivo;
a senha não é a senha do ETHRA institucional. Cada computador cria seu próprio banco,
arquivos e acesso. Não distribua esse arquivo, cookies ou a pasta de dados aos colegas.

`local:setup` prepara a interface com o runtime local e inicializa o banco. `local:start`
serve o build e carrega os gateways existentes por um adapter Node. Depois de alterar
a interface, execute `npm run local:build` para gerar `dist-local` novamente e reinicie
o servidor. Para alterações de backend, reinicie o servidor para recarregar os gateways.
Encerrar o processo não apaga os registros locais. A repetição da preparação deve
preservar uma base já inicializada; o comando não é um mecanismo de restauração.

O serviço escuta somente no próprio computador. Não altere para `0.0.0.0`, não faça
encaminhamento de porta e não trate esse servidor de revisão como publicação na rede
do hospital. A publicação será uma etapa específica, com autenticação, TLS e revisão
da infraestrutura.

## O que está dentro dessa cópia

```text
Telas e componentes existentes
  → services e regras do domínio
  → Runtime ETHRA / Data Port local
  → API local autenticada
  → gateways existentes e armazenamento SQLite/arquivos locais
```

O diretório `base44/functions` conserva seu nome por proveniência e compatibilidade de
empacotamento. Executar suas regras pelo runtime local não exige invocar functions
hospedadas no Base44. O adapter Base44 continua no código para comparação; sua presença
no repositório não comprova dependência operacional no runtime selecionado.

O carregador local usa `registerHooks` e `stripTypeScriptTypes` do Node 24 para executar
os entrypoints TypeScript. Ele substitui o import do SDK pelo bridge local e preserva
o wrapper de sessão dos gateways. Não executa esbuild para servir as funções. O projeto
continua tendo verificações de bundle separadas e Vite para construir a interface.
Reutilizar o mesmo código de Clinical ou Financeiro reduz a duplicação; não comprova
automaticamente equivalência das transações e permissões sobre outro banco.

A base local começa com a estrutura mínima de organização, unidade e administrador
marcados como `[DEMO]`. Não há exportação automática dos registros, usuários,
prontuários ou PDFs institucionais. Cadastre exemplos sintéticos identificados como
`[DEMO]` para a revisão. Não crie PDFs administrativos que pareçam documentos reais.
Resultados do Cortex sobre esses exemplos descrevem a base de desenvolvimento.

Convite por email e recuperação de senha pela interface retornam indisponibilidade
explícita (`501`) nesta primeira implementação local. Não há email de convite ou
recuperação enviado. A administração de credenciais para revisão usa a ferramenta
local de provisionamento, sem expor senhas pelas operações genéricas de entidades.

Para criar uma conta de revisão, execute na mesma pasta do projeto:

```bash
npm run local:user -- --email dev@ethra.local --name "[DEMO] Desenvolvedor" --role user
```

A ferramenta gera a senha e informa o arquivo privado de acesso. Para testar um
perfil restrito, entre como administrador e configure perfil, organização e unidades
da conta. `--role admin` cria um administrador global local: use somente quando essa
for a função pretendida no cenário de teste. Repetir `local:user` com um email já
existente troca a senha e revoga as sessões, preservando o papel da conta.

O armazenamento fica em `.ethra-local/`. Ele e `.env.local-server` devem permanecer
fora do Git e dos pacotes de compartilhamento. O banco SQLite é uma implementação
de desenvolvimento, não a decisão de banco para o hospital. O alvo PostgreSQL existente
continua sendo um baseline a validar; não inclui migração de dados ou RLS pronta.

O arquivo privado `.env.local-server` também aceita `ETHRA_LOCAL_PORT` e
`ETHRA_LOCAL_DATA_DIR`. A porta padrão é `4173` e o diretório padrão é `.ethra-local`.
O endereço permanece em `127.0.0.1`. Se escolher outro diretório de dados, exclua-o
explicitamente do Git e de qualquer pacote; os dados deixam de estar protegidos apenas
pela exclusão do nome padrão. O endereço impresso pelo servidor é a referência quando
a porta for alterada.

## Cortex e acesso controlado à internet

O padrão local é `CORTEX_AI_PROVIDER=deterministic`. O Cortex mantém consultas às
ferramentas e aos dados autorizados dos gateways, com evidências. O interpretador
determinístico tem cobertura limitada de linguagem natural; não equivale a um LLM.
Uma resposta de indisponibilidade ou esclarecimento não deve ser substituída por
números inventados.

Para revisar o adapter de IA externo existente, configure somente no backend:

```dotenv
# .env.local-server — arquivo privado, nunca incluído no pacote
CORTEX_AI_PROVIDER=openai
OPENAI_API_KEY=preencher_localmente
CORTEX_AI_MODEL=preencher_com_modelo_disponivel_na_conta
```

O nome do modelo é configuração do ambiente. Não use prefixo `VITE_` em segredo e
não coloque a chave no navegador. Credenciais, custo, disponibilidade e autorização
do provedor precisam ser verificados pelo responsável pela instalação. Use somente
perguntas e exemplos sintéticos durante a revisão; a interpretação semântica envia
o contexto previsto pelo adapter ao provedor configurado.

As flags de segurança existentes continuam no servidor: `CORTEX_ENABLED`,
`CORTEX_SEMANTIC_PLANNER`, `CORTEX_IMMERSIVE3D` e `CORTEX_SAFE_REMEDIATION`.
Mantenha `CORTEX_SAFE_REMEDIATION=false`. Ações de negócio, ações clínicas,
mutações e exposição de narrativa clínica permanecem desativadas no Cortex.
O contexto de unidade/persona e os gateways de domínio continuam obrigatórios.

| Superfície externa     | Situação que deve ser verificada                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base44                 | A execução local deve funcionar sem sessão, banco ou API Base44; confirmar no tráfego do navegador e servidor.                                                                  |
| IA                     | Determinística por padrão; chamada externa somente com configuração do backend.                                                                                                 |
| CNPJ                   | Código consulta SERPRO, CNPJ.ws ou BrasilAPI; inclui fallback HTTP no service frontend. Exige saída autorizada e disponibilidade da fonte.                                      |
| Certidões              | SERPRO/InfoSimples exigem configuração e autorização; downloads de PDFs externos também precisam de revisão.                                                                    |
| Referências SUS        | O código possui importadores e downloads CNES/SIGTAP; origem, competência, integridade e homologação continuam explícitas.                                                      |
| Assets visuais         | Favicon ETHRA local em `public/ethra.png`; Google Fonts permanece externo, com fallback de fontes do sistema. Empacotar as fontes para fidelidade visual sem rede.              |
| Convites e recuperação | Endpoints locais retornam `501`; ferramenta local de provisionamento substitui o procedimento durante a revisão. Email e recuperação pela interface ainda exigem implementação. |
| Transmissões oficiais  | Código e cadastro de integração não comprovam envio homologado a SUS/RNDS ou outro destino.                                                                                     |

Esse quadro é um inventário de dependências, não uma lista automática de liberação
de firewall. Downloads e providers opcionais não devem ganhar credenciais institucionais
na cópia destinada aos amigos desenvolvedores.

## Revisar e registrar evidências

```bash
npm run local:check
npm run local:inventory
npm run check
```

`local:check` verifica o conjunto de testes locais incluído na entrega. `check` executa
os gates gerais de formatação, arquitetura, portabilidade, modelo PostgreSQL, tipos,
lint, bundles, testes e build. Nenhum desses comandos, sozinho, comprova paridade de
todos os fluxos ou validação multiusuário em produção.

`local:inventory` emite JSON determinístico em stdout: telas, gateways, schemas,
referências de dependências e checklist de aceite. Seu status começa sempre em
`not_verified`. O script não executa integrações, não lê `.env` nem inclui valores
de segredos. Registre resultados de homologação em relatório separado, associados
ao fingerprint do código e à versão do ambiente.

Priorize estas verificações manuais em cada computador:

1. Entrar, sair e reiniciar o servidor; confirmar persistência e isolamento do banco.
2. Criar perfis/unidades de teste e provar negativas de acesso, inclusive no backend.
3. Percorrer Compra → recebimento/NF → estoque → financeiro, com auditoria e retry.
4. Percorrer Processo → contrato → competência → financeiro → prestação de contas.
5. Consultar o Cortex, trocar unidade/persona, conferir origem e links da resposta.
6. Abrir arquivos privados com usuário autorizado e rejeitar acesso não autorizado.
7. Revisar os fluxos assistenciais com exemplos sintéticos e gates de homologação.

Use `ETHRA_SELF_HOSTED_ROADMAP.md` para as condições completas de aceite. Preserve
falhas e mensagens encontradas no relatório; não marque um módulo como aprovado
apenas porque sua página abriu.

## Proveniência e compartilhamento

A base da entrega é o snapshot privado de 28/09/2026 do ETHRA Governança principal.
`MANIFEST.json` conserva a proveniência do export original; ele não certifica alterações
feitas depois. O inventário local produz outro fingerprint para as fontes atuais.
O pacote para os desenvolvedores deve gerar seu próprio manifesto e excluir
`.ethra-local`, `.env` reais, credenciais, logs com dados e documentos privados.

Compartilhe somente o pacote de fontes e instruções por um canal privado. Cada
desenvolvedor executa a preparação em sua máquina. Atualizações futuras no Base44
não aparecem automaticamente nessa cópia: precisam ser comparadas e incorporadas
por revisão versionada.
