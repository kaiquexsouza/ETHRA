import test from 'node:test';
import assert from 'node:assert/strict';
import {
  billingEventMatchesFilter,
  buildBillingWorklistSummary,
} from '../src/modules/billing/config/billingWorklist.js';

const base = {
  status: 'validation',
  validation_errors: [],
  professional_engagement_id: 'eng-1',
  professional_cns: '123456789012345',
  cbo: '225125',
  provider_contract_id: 'contract-1',
  contract_pricing_status: 'resolved',
  authorization_number: 'AUTH',
  batch_id: '',
};

test('billing worklist groups identity and linkage problems from existing validation state', () => {
  const event = {
    ...base,
    professional_engagement_id: '',
    validation_errors: ['Profissional ausente'],
  };
  assert.equal(billingEventMatchesFilter(event, 'identity'), true);
  assert.equal(billingEventMatchesFilter(event, 'contract'), false);
});

test('contract worklist catches missing contract or rate without changing billing rule', () => {
  assert.equal(
    billingEventMatchesFilter(
      { ...base, provider_contract_id: '', contract_pricing_status: 'missing_contract' },
      'contract',
    ),
    true,
  );
});

test('authorization and SUS reference filters are driven by validation evidence', () => {
  assert.equal(
    billingEventMatchesFilter(
      { ...base, authorization_number: '', validation_errors: ['Autorização obrigatória'] },
      'authorization',
    ),
    true,
  );
  assert.equal(
    billingEventMatchesFilter(
      { ...base, validation_errors: ['Procedimento não localizado no SIGTAP da competência'] },
      'reference',
    ),
    true,
  );
});

test('ready worklist requires no validation errors and a ready-compatible status', () => {
  assert.equal(billingEventMatchesFilter({ ...base, status: 'ready' }, 'ready'), true);
  assert.equal(
    billingEventMatchesFilter({ ...base, status: 'ready', validation_errors: ['Erro'] }, 'ready'),
    false,
  );
});

test('worklist summary keeps clinical candidates separate from production events', () => {
  const events = [
    { ...base, status: 'ready' },
    {
      ...base,
      status: 'validation',
      professional_engagement_id: '',
      validation_errors: ['CBO ausente'],
    },
    { ...base, status: 'glosa' },
  ];
  const summary = buildBillingWorklistSummary(events, [
    { id: 'candidate-1' },
    { id: 'candidate-2' },
  ]);
  assert.equal(summary.all, 3);
  assert.equal(summary.clinical, 2);
  assert.equal(summary.identity, 1);
  assert.equal(summary.ready, 1);
  assert.equal(summary.rejected, 1);
});
