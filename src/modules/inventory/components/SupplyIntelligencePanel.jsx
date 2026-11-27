import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  CircleHelp,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import StatusBadge from '@/components/common/StatusBadge';
import { loadSupplyPlanning } from '@/modules/inventory/services/supplyPlanningService';

const qty = (value) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const days = (value) => (value == null ? '—' : `${Number(value).toLocaleString('pt-BR')} d`);
const number = (value) =>
  value == null ? '—' : Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const riskLabel = (row) => {
  if (row.rupture) return 'Ruptura';
  if (row.coverage_risk) return 'Cobertura crítica';
  if (row.reorder_risk) return 'Ponto de reposição';
  if (row.excess) return 'Excesso';
  if (row.idle) return 'Sem consumo recente';
  return 'Monitorar';
};

const riskClass = (row) => {
  if (row.rupture) return 'status-danger';
  if (row.risk) return 'status-warning';
  if (row.excess || row.idle) return 'status-info';
  return '';
};

const actionIcon = {
  transfer_same_unit: ArrowRightLeft,
  transfer_other_unit: ArrowRightLeft,
  wait_open_purchase: Boxes,
  new_purchase: ShoppingCart,
  monitor: CircleHelp,
};

export default function SupplyIntelligencePanel({ unit }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('exceptions');

  const load = async () => {
    if (!unit?.id) return;
    setLoading(true);
    setError('');
    try {
      setData(await loadSupplyPlanning(unit.id));
    } catch (err) {
      setError(err.message || 'Não foi possível calcular o planejamento de suprimentos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [unit?.id]);

  const rows = useMemo(() => {
    if (!data) return [];
    if (filter === 'all') return data.rows || [];
    if (filter === 'insufficient')
      return (data.rows || []).filter((row) => row.confidence === 'insufficient');
    if (filter === 'transfer')
      return (data.rows || []).filter((row) =>
        ['transfer_same_unit', 'transfer_other_unit'].includes(row.recommendation?.action),
      );
    return data.worklist || [];
  }, [data, filter]);

  if (!unit)
    return (
      <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        Selecione uma unidade para analisar planejamento e reposição.
      </div>
    );

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
              Supply Intelligence • fundação analítica
            </p>
            <h2 className="mt-1 font-heading text-xl font-semibold">
              Central de reposição e risco
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Usa o livro real de movimentações, saldo, requisições e Compras abertas para explicar
              risco de ruptura e alternativas de cobertura. Nenhuma recomendação executa
              transferência, compra ou contrato automaticamente.
            </p>
          </div>
          <Button variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Recalcular
          </Button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {data && (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <Metric label="Rupturas" value={data.summary?.rupture || 0} attention />
              <Metric label="Risco de reposição" value={data.summary?.replenishment_risk || 0} />
              <Metric
                label="Transferências possíveis"
                value={data.summary?.transfer_opportunities || 0}
              />
              <Metric
                label="Cobertas por compra aberta"
                value={data.summary?.open_purchase_coverage || 0}
              />
              <Metric label="Excesso" value={data.summary?.excess || 0} />
              <Metric label="Dados insuficientes" value={data.summary?.insufficient_data || 0} />
            </div>

            <div className="mt-4 rounded-lg border bg-muted/15 p-3 text-xs leading-5 text-muted-foreground">
              <strong className="text-foreground">Método atual:</strong> consumo observado em até{' '}
              {data.methodology?.consumption_window_days || 180} dias; mínimo de{' '}
              {data.methodology?.minimum_history_days || 30} dias para média de consumo e{' '}
              {data.methodology?.xyz_minimum_history_days || 90} dias para XYZ. ABC usa valor de
              consumo observado. Produto × contrato ainda não possui vínculo estruturado suficiente,
              então o ETHRA não afirma cobertura contratual automaticamente.
            </div>
          </>
        )}
      </section>

      {data && (
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-col gap-3 border-b px-5 py-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h3 className="font-heading text-lg font-semibold">Worklist de exceções</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Prioriza ruptura, cobertura insuficiente, ponto de reposição, excesso e itens sem
                consumo recente.
              </p>
            </div>
            <label className="text-xs font-semibold text-muted-foreground">
              Visualização
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="mt-1 block h-9 min-w-52 rounded-lg border bg-background px-3 text-sm font-normal text-foreground"
              >
                <option value="exceptions">Somente exceções</option>
                <option value="transfer">Oportunidades de transferência</option>
                <option value="insufficient">Dados insuficientes</option>
                <option value="all">Todos os itens/localizações</option>
              </select>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1280px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="px-4 py-3">Item / estoque</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3">ABC/XYZ</th>
                  <th className="px-4 py-3">Saldo</th>
                  <th className="px-4 py-3">Consumo médio</th>
                  <th className="px-4 py-3">Cobertura</th>
                  <th className="px-4 py-3">Lead time</th>
                  <th className="px-4 py-3">Em compra</th>
                  <th className="px-4 py-3">Recomendação</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? (
                  rows.map((row) => {
                    const Icon = actionIcon[row.recommendation?.action] || CircleHelp;
                    return (
                      <tr
                        key={`${row.location_id}:${row.product_id}`}
                        className="border-t align-top"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold">{row.product_name}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {row.product_code} • {row.location_name}
                          </p>
                          {!row.data_sufficient && (
                            <p className="status-warning mt-1 rounded-md border px-2 py-1 text-xs font-medium">
                              {row.data_note || 'Dados insuficientes para previsão confiável.'}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge className={riskClass(row)}>{riskLabel(row)}</StatusBadge>
                          {row.trend === 'up' && (
                            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                              <TrendingUp className="h-3.5 w-3.5" /> Consumo +
                              {number(row.trend_percent)}%
                            </p>
                          )}
                          {row.trend === 'down' && (
                            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                              <TrendingDown className="h-3.5 w-3.5" /> Consumo{' '}
                              {number(row.trend_percent)}%
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{row.abc_xyz || '—'}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {row.abc ? `ABC ${row.abc}` : 'ABC sem base'} •{' '}
                            {row.xyz ? `XYZ ${row.xyz}` : 'XYZ insuficiente'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">
                            {qty(row.available)} {row.unit}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Reposição {qty(row.reorder_point || row.minimum_stock)} • comprometido{' '}
                            {qty(row.committed)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">
                            {row.monthly_average == null
                              ? '—'
                              : `${qty(row.monthly_average)} ${row.unit}/mês`}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {row.daily_average == null
                              ? 'Sem base confiável'
                              : `${qty(row.daily_average)} por dia`}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-semibold">{days(row.coverage_days)}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{days(row.lead_time_days)}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {row.lead_time_samples
                              ? `${row.lead_time_samples} recebimento(s)`
                              : 'Sem histórico suficiente'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{qty(row.in_purchase)}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Em trânsito: {qty(row.in_transit)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                            <div>
                              <p className="font-semibold">{row.recommendation?.label}</p>
                              <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                                {row.recommendation?.explanation}
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                      <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
                      Nenhum item neste recorte.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Metric({ label, value, attention = false }) {
  return (
    <div
      className={`rounded-xl border p-4 ${attention && Number(value) > 0 ? 'status-danger' : 'bg-background'}`}
    >
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}
