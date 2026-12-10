// Casos da caracterização: só dados, uma linha por caso. Caso novo só entra AO FINAL (ver README.md).
// Caso('nome com o motivo', 'alvo de alvos.mjs', ...entradas). Relógio fixo: 2026-12-10 12:00 (America/Sao_Paulo).
const Caso = (nome, alvo, ...entradas) => ({ nome, alvo, entradas });

const teto = { financial_model: 'monthly_ceiling', monthly_ceiling: 1000, current_value: 12000 };

export default [
  // Vencimentos (src/lib/deadlines.js): faixas 30/60/90 inclusivas
  Caso('nivel-sem-data-unknown', 'deadlineLevel', null),
  Caso('nivel-ontem-expired', 'deadlineLevel', -1),
  Caso('nivel-hoje-critical', 'deadlineLevel', 0),
  Caso('nivel-30-exato-critical', 'deadlineLevel', 30),
  Caso('nivel-31-attention', 'deadlineLevel', 31),
  Caso('nivel-60-exato-attention', 'deadlineLevel', 60),
  Caso('nivel-61-preventive', 'deadlineLevel', 61),
  Caso('nivel-90-exato-preventive', 'deadlineLevel', 90),
  Caso('nivel-91-regular', 'deadlineLevel', 91),
  Caso('rotulo-hoje', 'deadlineLabel', 0),
  Caso('rotulo-1-dia-singular', 'deadlineLabel', 1),
  Caso('rotulo-vencido-2-dias', 'deadlineLabel', -2),
  // daysUntil lê o relógio (fixo no motor) e zera a hora local antes de contar os dias
  Caso('dias-ate-hoje', 'daysUntil', '2026-12-10'),
  Caso('dias-ate-amanha', 'daysUntil', '2026-12-11'),
  Caso('dias-ate-ontem', 'daysUntil', '2026-12-09'),
  Caso('dias-ate-30-dias', 'daysUntil', '2027-01-09'),
  Caso('dias-sem-data', 'daysUntil', ''),
  // Resumo financeiro de contrato (contractFinancials.js): só exibe; DIVERGE do gateway (AGENTS.md)
  Caso('contrato-sem-teto-saldo-nulo', 'resumoContrato', { current_value: 5000 }, [{ status: 'paid', paid_value: 100, invoice_value: 100 }]),
  Caso('contrato-teto-abaixo', 'resumoContrato', teto, [{ status: 'paid', paid_value: 999.99, invoice_value: 999.99 }]),
  Caso('contrato-teto-exato-100pct', 'resumoContrato', teto, [{ status: 'paid', paid_value: 1000, invoice_value: 1000 }]),
  Caso('contrato-teto-estourado-limita-100pct', 'resumoContrato', teto, [{ status: 'paid', paid_value: 1300, invoice_value: 1300 }]),
  Caso('contrato-cancelado-nao-conta', 'resumoContrato', teto, [{ status: 'cancelled', paid_value: 500, invoice_value: 500 }]),
  Caso('contrato-pendente-parcial', 'resumoContrato', teto, [{ status: 'pending', paid_value: 200, invoice_value: 500 }]),
  Caso('contrato-soma-todos-os-meses', 'resumoContrato', teto, [
    { status: 'paid', paid_value: 600, invoice_value: 600 },
    { status: 'paid', paid_value: 600, invoice_value: 600 },
  ]),
  Caso('contrato-teto-zero', 'resumoContrato', { financial_model: 'monthly_ceiling', monthly_ceiling: 0 }, []),
];
