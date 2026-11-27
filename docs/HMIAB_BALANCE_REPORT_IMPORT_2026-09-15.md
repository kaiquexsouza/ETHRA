# HMIAB — carga dos relatórios de saldo contratual

**Posição documental:** 15/09/2026  
**Competências com execução carregada:** janeiro a agosto de 2026

## Regra de importação

- Os relatórios de saldo foram convertidos em uma conciliação mensal por contrato.
- O valor executado/liquidado do relatório foi preservado como execução contratual.
- Foi criado um lançamento financeiro por competência e, após confirmação institucional em 18/09/2026 de que todos os valores dos relatórios já estavam pagos e liquidados, os 104 lançamentos reais passaram para status **Pago** com `paid_value = invoice_value`.
- Os relatórios não informam a data bancária exata da quitação. O ETHRA não preencheu `payment_date` por inferência; a confirmação de pagamento ficou registrada nas observações da carga.
- Processo e Nota Fiscal do relatório foram preservados nos lançamentos.
- O teto mensal vem de `ContractMonthlyLimit`; excedentes não bloqueiam produção.
- O saldo projetado compara a execução acumulada com a programação/tetos das competências futuras.

## Dados carregados

- 13 contratos com relatório de saldo: 104 competências reais.
- 104 lançamentos financeiros originados dos relatórios, todos cruzados como pagos e liquidados.
- 2 contratos HMIAB sem relatório (028/2025 e 035/2025): 16 competências estimadas por vigência e valor mensal.
- As estimativas dos contratos sem relatório não geram pagamento/liquidação e ficam identificadas como projeção.

## Extrapolações identificadas até agosto/2026

| Contrato                                 | Competências acima | Excedente acumulado |
| ---------------------------------------- | -----------------: | ------------------: |
| 038/2025 — Brito e Barbosa               |                  3 |           R$ 135,00 |
| 023/2025 — Cardio-Intensiva              |                  2 |         R$ 1.275,00 |
| 010/2024 — Cirurgia Pediátrica           |                  4 |         R$ 5.490,00 |
| 003/2024 — Grupo Ginecologia/Obstetrícia |                  2 |        R$ 26.720,00 |
| 005/2024 — Hemorim                       |                  1 |        R$ 42.000,00 |
| 037/2025 — Maia Med                      |                  8 |        R$ 76.650,00 |
| 002/2024 — Nathalia Martins Telles       |                  4 |        R$ 49.490,00 |

Os demais contratos carregados não ultrapassaram o teto total da competência.

## Projeção de cobertura até o término

Considerando a execução real janeiro-agosto e os tetos/programação setembro-dezembro:

| Contrato                           | Saldo após agosto | Programação restante | Saldo projetado em 31/12 |
| ---------------------------------- | ----------------: | -------------------: | -----------------------: |
| 023/2025 — Cardio-Intensiva        |   R$ 1.857.325,00 |      R$ 1.858.600,00 |        **- R$ 1.275,00** |
| 010/2024 — Cirurgia Pediátrica     |     R$ 321.430,00 |        R$ 326.200,00 |        **- R$ 4.770,00** |
| 037/2025 — Maia Med                |     R$ 472.750,00 |        R$ 549.400,00 |       **- R$ 76.650,00** |
| 002/2024 — Nathalia Martins Telles |     R$ 633.870,00 |        R$ 665.280,00 |       **- R$ 31.410,00** |

Nos quatro casos a programação contratual aponta insuficiência no mês de dezembro de 2026 se não houver ajuste de saldo, redução de execução ou instrumento contratual posterior.

Os demais contratos têm cobertura suficiente pela programação atualmente registrada.

## Divergência documental

O relatório de saldo do contrato 023/2025 informa CNPJ **20.405.964/0001-27**, enquanto o cadastro contratual/fornecedor existente no ETHRA está vinculado a **60.400.995/0001-00**. A carga foi associada pelo número do contrato e razão social, sem substituir automaticamente o CNPJ. A divergência permanece sinalizada para conferência documental.

## Interface

O HMIAB exibe:

- execução/liquidação por competência;
- teto da competência;
- valor e percentual de extrapolação;
- saldo remanescente;
- excedentes acumulados;
- projeção de saldo no término;
- mês estimado de esgotamento quando houver insuficiência;
- aviso quando o valor é apenas estimado por vigência/valor mensal.
