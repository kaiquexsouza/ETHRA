# ETHRA — Protocolo → Contrato

## Regra estrutural

Novos contratos operacionais não são cadastros independentes.

A cadeia oficial do ETHRA é:

Necessidade → Protocolo de Contratação → Coordenação → Pesquisa de Mercado → Cotações → Mapa aprovado → Vencedor → Documentação → Minuta/assinaturas → Formalização server-side → Contract → Acompanhamento.

Compras seguem a mesma filosofia de origem por Process.

## Portas de entrada

- `/compras` cria nova necessidade por `/protocolos/novo?type=purchase`.
- `/contratos` cria nova contratação por `/protocolos/novo?type=contracting`.
- O registro de Contratos não possui mais criação operacional avulsa.
- O service legado de cadastro recusa registros sem `process_id` e sem protocolo de contratação em etapa compatível.

Registros históricos continuam legíveis; não houve migração destrutiva.

## Formalização

`contractFormalizationGateway` é o proprietário da criação operacional do Contract.

A ação `formalize_from_process` autentica e autoriza; valida Process, etapa, mapa e vencedor; reutiliza/cria Supplier por CNPJ; valida matriz documental, vigência e valores; cria Contract vinculado ao protocolo; referencia documentos privados; cria SupplierLink; cria alocação financeira inicial quando aplicável; assina/audita; move o Process para `contract_monitoring`; e conclui CommandExecution.

Retry do mesmo processo/command não cria segundo contrato.

## Documentos

Base obrigatória atual: CND Municipal, Estadual, Trabalhista e Federal; cartão CNPJ; FGTS; Contrato Social; documento do representante; falência/concordata; capacidade técnica.

Matriz profissional:

- profissional regulamentado: carteira do conselho + regularidade;
- serviço médico: carteira do conselho + regularidade;
- serviço médico especializado: anteriores + RQE.

RQE não é exigido de médico sem atuação como especialista.

`SupplierDocument` referencia arquivos privados já existentes e também suporta documentos vinculados diretamente ao `HealthProfessional`.

## Profissionais

A cadeia permanece: User → HealthProfessional → ProfessionalEngagement → Supplier/PJ → Contract → Unidade/Especialidade/CBO/Vigência.

`ProfessionalEngagement` não concede acesso ao prontuário. `ClinicalAccessGrant` continua sendo a autoridade separada sobre PHI.

A área Profissionais & Prestadores possui documentos profissionais privados para carteira do conselho, certidão de regularidade e RQE.

## Limitações atuais

- A formalização é idempotente para retry sequencial, mas múltiplas gravações não são uma transação distribuída verdadeira.
- A lista de profissionais que prestarão serviço ainda é administrada por `ProfessionalEngagement`; o protocolo ainda não possui um roster próprio multi-profissional por proposta.
- Verificação externa de certidões/conselhos continua fora desta entrega.
- Contratos legados permanecem operáveis, mas novos contratos exigem origem processual.
