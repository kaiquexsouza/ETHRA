# Validação da demonstração local — 28/09/2026

Foi adicionada uma carga opcional e modular para apresentação, mantendo a instalação vazia como opção de desenvolvimento. A carga copia os dados locais para uma área de preparação, exige organização marcada `[DEMO]`, preserva a instalação anterior e recusa execução enquanto a porta do servidor está em uso.

## Referência e dados

O cadastro Department do aplicativo Base44 principal foi consultado e exportado em modo de leitura: 37 setores, 33 marcados no organograma. O arquivo incorporado à carga guarda somente nomes de setores, códigos, nomes dos pais e configuração de aprovação; não guarda IDs da nuvem nem nomes de ocupantes. A exportação remota de OrganizationalPosition falhou. Os 50 cargos e seus ocupantes são uma composição fictícia para demonstração, e não uma cópia comprovada desse cadastro.

Foram criadas 51 contas fictícias adicionais: 50 funcionários e um apresentador. O administrador inicial foi preservado. As contas possuem senhas aleatórias individuais, armazenadas somente na pasta privada da instalação. Não há senha universal no código.

Os cenários abrangem os módulos do produto e seus principais percursos locais. A apresentação dos fluxos externos limita-se à preparação e às pendências. Não houve envio de dados, publicação, consulta de CNPJ, mensagem, transmissão ao SUS ou integração bancária durante a carga. Nenhuma validação de produção ou equivalência completa com as automações remotas é alegada.

## Evidências

- `npm run check`: **1.517 testes aprovados, zero falhas**, incluindo arquitetura, sincronizações, portabilidade, modelo PostgreSQL, TypeScript, lint, compilação dos gateways e build local.
- Sete testes da demonstração exercitam criação offline, hierarquia sem ciclos, ocupantes e chefias vinculados, assinaturas dos processos e do registro clínico, conciliação dos movimentos de estoque, baixa financeira parcial, restrição de perfis, reaplicação sem duplicar nem apagar alterações e recusa de organização não marcada como demonstração.
- O teste bloqueia chamadas de rede durante a carga e registra zero tentativas externas.
- A carga foi aplicada à instalação local somente após passar nesses testes. A pasta anterior foi preservada separadamente.
- Conferência no navegador: organograma com cargos/ocupantes/equipes, 37 setores e filtro para os 33 do organograma de origem; financeiro com duas obrigações e baixa parcial; busca do paciente fictício e episódio com avaliação inicial; leito ocupado ligado ao paciente e leitos disponíveis.
- Os cenários avançados de processos são identificados como preparação didática na linha do tempo. Não equivalem a teste manual de todas as transições possíveis do ERP.

## Organização do código

`server/local/demo/context.mjs` mantém identidade estável, credenciais, sessões dos atores, documentos privados e reaplicação. `organization.mjs`, `governance.mjs`, `supply.mjs` e `care.mjs` agrupam dados por domínio. `seed.mjs` orquestra e gera o inventário local. `scripts/seed-local-demo.mjs` cuida da preparação e da troca com cópia de segurança.

A estrutura organizacional consulta os ocupantes atuais para exibir os nomes, preserva a árvore de setores e permite incluir os setores de apoio. A autorização continua nas mesmas camadas do produto. O código não adiciona exceção de permissão pelo nome de uma pessoa ou setor.

O pacote redistribuível inclui o gerador e `INICIAR-DEMONSTRACAO.cmd`. Bancos, arquivos privados, sessões, cópias de segurança e acessos gerados ficam fora do ZIP.
