# ETHRA — Integrações de CND de fornecedores

## Política de fonte

1. Federal: priorizar API oficial RFB/PGFN via Conecta/SERPRO.
2. Municipal Rio Verde, Estadual Goiás e Trabalhista CNDT: usar adaptador Infosimples quando configurado, mantendo o portal oficial como fallback.
3. Nunca marcar ausência de resposta da API como irregularidade. Falha/indisponibilidade fica `pending`.
4. O ETHRA mantém `raw_snapshot`, data de consulta, validade, código de controle e PDF quando o provedor devolver um documento utilizável.

## Segredos

### Federal oficial

- `SERPRO_CND_CONSUMER_KEY`
- `SERPRO_CND_CONSUMER_SECRET`
- opcional `SERPRO_CND_BASIC_AUTH`
- opcional `SERPRO_CND_AUTO_REFRESH=true`
- endpoints oficiais de produção já possuem defaults; `SERPRO_CND_API_URL` e `SERPRO_CND_TOKEN_URL` são overrides opcionais.

### Infosimples

- `INFOSIMPLES_TOKEN`
- opcional `INFOSIMPLES_CND_AUTO_REFRESH=true`
- opcional `INFOSIMPLES_API_BASE_URL`
- overrides opcionais de rota:
  - `INFOSIMPLES_RIO_VERDE_CND_PATH`
  - `INFOSIMPLES_GOIAS_CND_PATH`
  - `INFOSIMPLES_FEDERAL_CND_PATH`
  - `INFOSIMPLES_CNDT_PATH`

## Tipos ETHRA

- `municipal_rio_verde`
- `state_goias`
- `federal`
- `labor`

## Gateway

`supplierComplianceGateway` expõe:

- `status`: situação das integrações;
- `refresh_certificate`: atualiza qualquer tipo;
- `refresh_federal`: alias compatível com o fluxo anterior;
- `daily_status`: recalcula regularidade e, quando habilitado, renova certidões ausentes ou a vencer em até 30 dias.

## Segurança

`refresh_certificate` e `refresh_federal` exigem `supplier.manage` ou Superadmin. As APIs externas são chamadas apenas no backend; tokens nunca são enviados ao navegador.
