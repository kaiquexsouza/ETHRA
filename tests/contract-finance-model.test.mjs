import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contractActiveInstrumentLabel,
  suggestedFinancialModel,
} from '../src/modules/contracts/config/contractConfig.js';
import { calculateContractFinancialSummary } from '../src/modules/contracts/services/contractFinancials.js';
import { buildContractFinancialHealth } from '../src/modules/contracts/services/contractHealth.js';

test('CEMAB sugere produção sem teto mensal', () =>
  assert.equal(suggestedFinancialModel('CEMAB'), 'production_no_ceiling'));
test('HMIAB sugere teto mensal', () =>
  assert.equal(suggestedFinancialModel('HMIAB'), 'monthly_ceiling'));
test('contrato sem teto não inventa saldo nem percentual', () => {
  const result = calculateContractFinancialSummary(
    { financial_model: 'production_no_ceiling', current_value: 1000 },
    [{ status: 'paid', invoice_value: 700, paid_value: 700 }],
  );
  assert.equal(result.balance, null);
  assert.equal(result.usedPct, null);
  assert.equal(result.totalPaid, 700);
});
test('contrato com teto usa teto mensal para leitura financeira', () => {
  const result = calculateContractFinancialSummary(
    { financial_model: 'monthly_ceiling', monthly_ceiling: 1000 },
    [{ status: 'pending', invoice_value: 850, paid_value: 0 }],
  );
  assert.equal(result.balance, 150);
  assert.equal(result.usedPct, 85);
});

test('instrumento vigente reduz descrições longas para contrato-base ou número do aditivo', () => {
  assert.equal(
    contractActiveInstrumentLabel({
      source_last_instrument: '2º aditivo — jul/dez 2026',
      source_addenda_count: 2,
    }),
    '2º aditivo',
  );
  assert.equal(
    contractActiveInstrumentLabel({
      source_last_instrument: 'Acordo de cooperação assinado',
      source_addenda_count: 0,
    }),
    'Contrato-base',
  );
});

test('HMIAB projeta insuficiência de saldo usando execução e tetos restantes', () => {
  const health = buildContractFinancialHealth(
    {
      id: 'contract-010',
      current_value: 976000,
      end_date: '2026-12-31',
      financial_model: 'monthly_ceiling',
    },
    [
      {
        contract_id: 'contract-010',
        competence: '2026-08',
        production_value: 654570,
        overage_value: 3195,
        overage_percent: 3.86,
        status: 'reconciled',
      },
    ],
    [
      {
        contract_id: 'contract-010',
        competence: '2026-09',
        ceiling_amount: 80250,
        status: 'active',
      },
      {
        contract_id: 'contract-010',
        competence: '2026-10',
        ceiling_amount: 82850,
        status: 'active',
      },
      {
        contract_id: 'contract-010',
        competence: '2026-11',
        ceiling_amount: 80250,
        status: 'active',
      },
      {
        contract_id: 'contract-010',
        competence: '2026-12',
        ceiling_amount: 82850,
        status: 'active',
      },
    ],
    '2026-09',
  );
  assert.equal(health.remainingBalance, 321430);
  assert.equal(health.projectedBalance, -4770);
  assert.equal(health.status, 'insufficient');
  assert.equal(health.exhaustionCompetence, '2026-12');
});
