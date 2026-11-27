import { answer, addSources, datasetEvidence, fact, table, routeAction } from './answer.ts';
import { calculateContractFinancialSummary } from './generatedKnowledge.ts';
export function lowContractBalance(adapter, args = {}) {
  const month = args.month || adapter.context.asOf.slice(0, 7);
  const result = answer('Contratos com cobertura financeira baixa', 'contracts');
  const scope = datasetEvidence(result, adapter);
  const payments = adapter
    .read('ContractPayment')
    .filter((row) => row.competence === month && row.status !== 'cancelled');
  const contracts = adapter
    .read('Contract')
    .filter(
      (row) =>
        row.status === 'active' &&
        row.financial_model === 'monthly_ceiling' &&
        Number(row.monthly_ceiling) > 0,
    );
  const rows = [];
  for (const contract of contracts) {
    const linked = payments.filter((row) => row.contract_id === contract.id);
    const summary = calculateContractFinancialSummary(contract, linked);
    if (summary.usedPct < 80) continue;
    const refs = [
      ...addSources(
        result,
        adapter,
        'Contract',
        [contract],
        ['financial_model', 'monthly_ceiling'],
      ),
      ...addSources(result, adapter, 'ContractPayment', linked, [
        'competence',
        'invoice_value',
        'status',
      ]),
    ];
    rows.push({
      contract: contract.contract_number,
      balance: summary.balance,
      invoiced: summary.totalInvoiced,
      evidenceKeys: refs,
    });
    result.actions.push(routeAction('Abrir ' + contract.contract_number, 'Contract', contract.id));
  }
  fact(
    result,
    rows.length +
      ' contrato(s) com teto mensal e consumo faturado de pelo menos 80% em ' +
      month +
      '. Unidade ' +
      adapter.context.unitCode +
      '.',
    [...scope, ...result.sources.map((row) => row.key)],
    'calculation',
  );
  table(
    result,
    'Saldo do teto por competência',
    [
      { key: 'contract', label: 'Contrato' },
      { key: 'balance', label: 'Saldo do teto (R$)' },
      { key: 'invoiced', label: 'Faturado (R$)' },
    ],
    rows,
  );
  result.limitations.push(
    'Critério administrativo: saldo do teto mensal nominal de até 20%, conforme cálculo do módulo de Contratos. Limites históricos por competência e produção sem faturamento não entram neste recorte; confira o detalhe contratual antes de decidir. Não representa saldo global disponível nem compromissos futuros. Contratos sem teto explícito não têm saldo inferido.',
  );
  return result;
}
