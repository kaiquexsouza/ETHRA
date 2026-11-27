# ETHRA — Roadmap Hospitalar, OSC/OSS e Privacidade

> Documento técnico de direção arquitetural. Não substitui parecer jurídico, avaliação do encarregado/DPO, requisitos contratuais da unidade supervisora nem certificação independente.

## 1. Posicionamento do produto

O ETHRA deve evoluir como **plataforma de governança e operação hospitalar orientada a entidades privadas sem fins lucrativos (OSC/OSS)**, conectando obrigação pública, operação administrativa e, em fases posteriores, assistência clínica.

O diferencial central não deve ser apenas reproduzir um HIS/PEP tradicional. O produto deve ligar cada fato operacional — compra, contrato, pagamento, estoque, produção assistencial, faturamento e indicador — ao instrumento da parceria, plano de trabalho, meta, fonte de recurso, centro de custo, evidência e obrigação de transparência/prestação de contas.

## 2. Princípio de arquitetura

Novos domínios devem permanecer isolados:

```text
src/modules/
├── administration/
├── processes/
├── purchases/
├── contracts/
├── suppliers/
├── inventory/
├── accountability/       # parceria, plano, metas, prestação de contas
├── finance/              # orçamento, contas, conciliação, fontes/custos
├── privacy/              # LGPD, incidentes, titulares, RIPD, encarregado
├── clinical/             # PEP e assistência
├── regulation/           # filas, solicitações, autorizações, MIRA/RIRA
├── billing/              # SUS e saúde suplementar
├── interoperability/     # FHIR/RNDS, TISS, SGH, TCEHub, Bionexo etc.
└── analytics/            # indicadores e BI
```

Regras clínicas, financeiras e de privacidade não devem ser implementadas diretamente em `pages/`.

## 3. Gate obrigatório antes de dados clínicos

O PEP não deve ser habilitado em produção enquanto os seguintes itens não estiverem concluídos:

1. autorização efetiva no backend e RLS de menor privilégio;
2. operações críticas movidas para funções backend transacionais/idempotentes;
3. trilha de auditoria imutável e gerada no servidor;
4. segregação por organização, unidade, função, contexto assistencial e finalidade;
5. autenticação forte/MFA para perfis críticos;
6. ambientes separados de desenvolvimento, homologação e produção;
7. testes unitários, integração, E2E e segurança automatizados;
8. política de backup, restauração, RPO/RTO e teste periódico de desastre;
9. monitoramento, alertas, trilha de acesso e gestão de incidentes;
10. mapa de subprocessadores, residência de dados e transferências internacionais;
11. gestão de retenção e legal hold;
12. política de correção/versionamento de registro clínico sem sobrescrita destrutiva.

## 4. Achados técnicos da auditoria de 14/09/2026

### Críticos

- A autorização visual por `AccessProfile` é mais restrita que várias regras RLS. Em diversas entidades, pertencer à mesma organização é suficiente para leitura/criação/alteração. Permissão de UI não é controle de segurança suficiente.
- Grande parte das mutações de negócio ocorre no navegador e chama entidades diretamente. Regras importantes precisam ser revalidadas no servidor.
- `signedProcessMovement` altera o processo antes de gravar movimento e assinatura. Falha intermediária pode deixar estado sem trilha correspondente.
- `ActionSignature` e `ProcessMovement` ainda permitem alteração/exclusão por administrador. Auditoria regulatória/PEP deve ser append-only e resistente a adulteração.
- Hash de assinatura é calculado no navegador. Para valor probatório/auditoria forte, timestamp e hash devem ser produzidos/selados pelo backend, idealmente em cadeia de eventos.
- Estoque usa leitura → cálculo → atualização em chamadas separadas. Concorrência pode gerar perda de atualização ou saldo incorreto.
- Não existe suíte de testes automatizados no `package.json`.

### Importantes

- Build e lint passam, porém o `typecheck` não é um quality gate verde atualmente.
- Há schemas de desenvolvimento/no-op na pasta de entidades, vários sem RLS, que devem ser eliminados da versão comercial.
- `ActionSignature.entity_type` precisa ser alinhado aos tipos realmente usados pelo Almoxarifado (`inventory_movement`, `inventory_transfer`, `inventory_request`, `inventory_count`, `inventory_purchase_receipt`).
- `allow_negative` de estoque conflita com a validação central que sempre impede saldo negativo.
- Upload privado e URL assinada são bons fundamentos, mas faltam validação server-side de conteúdo, antivírus/malware, classificação documental e política de retenção.
- Consulta CNPJ exige autenticação, mas deve também verificar autorização de módulo no backend e armazenar somente os campos necessários da resposta oficial.

## 5. Roadmap de produto

### Fase A — Hardening da plataforma

- Backend authorization service.
- RLS por escopo real, não apenas organização.
- Mutations server-side e idempotency keys.
- Ledger de auditoria append-only com cadeia de hashes.
- MFA, política de sessão e inventário de sessões/dispositivos.
- Testes + CI/CD + migrations.
- Observabilidade, backup/restore e DR.
- Segurança de arquivos.

### Fase B — Governança OSC/OSS e prestação de contas

- Cadastro do regime jurídico e instrumento da parceria.
- Plano de trabalho, metas, indicadores, vigências, aditivos e fontes de recurso.
- Centro de custo/projeto/fonte em compras, contratos, pagamentos e patrimônio.
- Prestação de contas mensal/anual com checklist legal e evidências.
- Portal de Transparência com SLA e fila de publicação.
- Pacote de exportação TCEHub e trilha de envio.
- Integração/coexistência com SGH da SES-GO.
- Patrimônio, pessoal/folha em nível de controle e evidência, conselhos/atas e auditorias.

### Fase C — Financeiro e suprimentos hospitalares avançados

- Orçamento, contas a pagar/receber, caixa/bancos, conciliação, aplicações e centros de custo.
- Vínculo de cada despesa/receita à parceria/fonte.
- Curva ABC/XYZ, FEFO, código de barras, recall, inventário cíclico, farmácia e rastreabilidade.
- Integração automática Estoque → Compras por mínimo/ponto de reposição.

### Fase D — Fundação clínica / PEP

Entidades mínimas: Patient/MPI, responsável, profissional, estabelecimento/CNES, atendimento/Encounter, agenda, fila, leito, alergia, problema, diagnóstico, sinais vitais, evolução, prescrição, administração de medicamento, solicitação, resultado, procedimento, documento clínico e alta.

Regras estruturais:

- registro clínico versionado e append-only após assinatura;
- correção por adendo, nunca edição silenciosa;
- coassinatura quando aplicável;
- acesso contextual pela relação assistencial;
- `break-glass` para emergência com justificativa e revisão posterior;
- log de **leitura** de prontuário, além de gravação;
- interoperabilidade FHIR R4 desde o modelo inicial;
- terminologias versionadas (CID, SIGTAP, LOINC e demais catálogos aplicáveis);
- arquitetura preparada para requisitos S-RES/SBIS.

**Estado da homologação clínica:** o PEP já possui MPI com prevenção de duplicidade por CPF/CNS, atendimento/Encounter, registro clínico assinado com hash e `signature_id`, sinais vitais estruturados, diagnóstico/CID informado pelo profissional, alergias, prescrição documental, evoluções, adendos, trilha de leitura, `break-glass` e encerramento do atendimento com resumo assinado. Permanecem como gates antes de uso assistencial oficial: validação clínica e jurídica institucional, perfis profissionais/coassinatura, catálogo terminológico completo, plano de backup/continuidade, testes de segurança/LGPD e homologação operacional com as equipes assistenciais.

### Fase E — Regulação

- solicitação/referenciamento;
- prioridade clínica e fila;
- autorização, agendamento e oferta de vaga;
- tempo de espera, devolução, cancelamento e absenteísmo;
- integração MIRA/RIRA e RNDS;
- conectores para SISREG/e-SUS Regulação quando tecnicamente disponíveis;
- envio periódico conforme normativos vigentes.

### Fase F — Faturamento

#### SUS

- CNES;
- SIGTAP e regras de compatibilidade;
- BPA-C/BPA-I;
- APAC;
- AIH/SIH quando aplicável;
- crítica pré-faturamento, fechamento por competência, glosa/reprocessamento e produção.

#### Saúde suplementar

- TISS/TUSS versionados;
- guias/autorização;
- XML e comunicação;
- faturamento, recurso de glosa e conciliação.

### Fase G — Ecossistema e integrações

- RNDS/FHIR;
- SES-GO/SGH;
- TCEHub;
- portal institucional/transparência;
- Bionexo;
- LIS/RIS/PACS (HL7/FHIR/DICOM quando cabível);
- bancos/contabilidade;
- assinatura qualificada quando o caso exigir.

## 6. Privacidade by design

O módulo de privacidade deve incluir:

- inventário/registro de operações de tratamento (ROPA);
- classificação do dado e finalidade;
- hipótese legal e agentes envolvidos;
- registro de compartilhamentos e subprocessadores;
- canal e workflow de direitos dos titulares;
- RIPD/DPIA e avaliações de risco;
- encarregado/DPO e evidências de orientação;
- incidentes com relógio regulatório e evidências;
- transferências internacionais;
- política de retenção e descarte;
- anonimização/pseudonimização para analytics;
- gestão de consentimento somente onde consentimento for a hipótese adequada;
- privacy notice e transparência;
- logs de acesso a dados sensíveis.

Compliance não deve ser representado como um botão “100% LGPD”. A plataforma pode oferecer controles e evidências de conformidade, mas conformidade depende também de governança, contratos, treinamento, bases legais, operação real e avaliação jurídica.

## 7. Meta comercial

O produto deve vender uma promessa verificável:

> **Do recurso público ao cuidado prestado: cada real, contrato, item, procedimento, meta e evidência rastreável em uma única plataforma.**

A vantagem contra HIS tradicionais deve ser a camada nativa de governança OSC/OSS, transparência, prestação de contas e vínculo entre obrigação pública e operação hospitalar — sem abrir mão de evoluir para PEP, faturamento e interoperabilidade clínica em padrão de mercado.
