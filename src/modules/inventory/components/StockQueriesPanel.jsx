import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { inventoryDaysUntil } from '@/modules/inventory/config/inventoryConfig';

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
const qty = (value) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

export default function StockQueriesPanel({
  products = [],
  locations = [],
  balances = [],
  batches = [],
  movements = [],
  requests = [],
  departments = [],
}) {
  const [productId, setProductId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [mode, setMode] = useState('quantity');
  const [query, setQuery] = useState('');

  const productById = (id) => products.find((row) => row.id === id);
  const locationById = (id) => locations.find((row) => row.id === id);
  const departmentById = (id) => departments.find((row) => row.id === id);
  const requestById = (id) => requests.find((row) => row.id === id);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    if (!q) return products;
    return products.filter((product) =>
      `${product.code || ''} ${product.description || ''} ${product.barcode || ''}`
        .toLocaleLowerCase('pt-BR')
        .includes(q),
    );
  }, [products, query]);

  const balanceRows = useMemo(() => {
    const rows = locations
      .filter((location) => !locationId || location.id === locationId)
      .map((location) => {
        const scoped = balances.filter(
          (balance) =>
            balance.location_id === location.id && (!productId || balance.product_id === productId),
        );
        return {
          location,
          sku_count: scoped.filter((row) => Number(row.quantity || 0) !== 0).length,
          quantity:
            productId && scoped.length
              ? scoped.reduce((sum, row) => sum + Number(row.quantity || 0), 0)
              : null,
          value: scoped.reduce(
            (sum, row) => sum + Number(row.quantity || 0) * Number(row.average_cost || 0),
            0,
          ),
        };
      })
      .filter(
        (row) =>
          row.sku_count > 0 || Number(row.quantity || 0) !== 0 || Number(row.value || 0) !== 0,
      );
    return rows;
  }, [locations, balances, productId, locationId]);

  const expiryBands = useMemo(() => {
    const active = batches.filter(
      (batch) =>
        Number(batch.quantity || 0) > 0 &&
        batch.expiration_date &&
        (!productId || batch.product_id === productId) &&
        (!locationId || batch.location_id === locationId),
    );
    const bands = [
      { key: 'expired', label: 'Vencidos', min: -Infinity, max: -1 },
      { key: '30', label: 'Até 30 dias', min: 0, max: 30 },
      { key: '60', label: '31–60 dias', min: 31, max: 60 },
      { key: '90', label: '61–90 dias', min: 61, max: 90 },
      { key: '120', label: '91–120 dias', min: 91, max: 120 },
    ];
    return bands.map((band) => {
      const rows = active.filter((batch) => {
        const days = inventoryDaysUntil(batch.expiration_date);
        return days >= band.min && days <= band.max;
      });
      return {
        ...band,
        count: rows.length,
        value: rows.reduce(
          (sum, row) => sum + Number(row.quantity || 0) * Number(row.unit_cost || 0),
          0,
        ),
      };
    });
  }, [batches, productId, locationId]);

  const lotRows = useMemo(
    () =>
      batches
        .filter(
          (batch) =>
            Number(batch.quantity || 0) > 0 &&
            (!productId || batch.product_id === productId) &&
            (!locationId || batch.location_id === locationId),
        )
        .sort((a, b) =>
          String(a.expiration_date || '9999-12-31').localeCompare(
            String(b.expiration_date || '9999-12-31'),
          ),
        )
        .slice(0, 100),
    [batches, productId, locationId],
  );

  const consumptionRows = useMemo(() => {
    const grouped = new Map();
    for (const movement of movements) {
      if (movement.movement_type !== 'issue' || movement.status === 'reversed') continue;
      if (productId && movement.product_id !== productId) continue;
      const request = requestById(movement.request_id);
      const departmentId = request?.requester_department_id || '';
      const key = departmentId || 'unassigned';
      const current = grouped.get(key) || {
        department_id: departmentId,
        quantity: 0,
        value: 0,
        movements: 0,
      };
      current.quantity += Number(movement.quantity || 0);
      current.value += Number(movement.total_value || 0);
      current.movements += 1;
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.value - a.value);
  }, [movements, requests, productId]);

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end">
          <label className="min-w-0 flex-1 text-sm font-medium">
            Produto
            <div className="relative mt-2">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por código, descrição ou código de barras"
                className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              className="mt-2 h-10 w-full rounded-lg border bg-background px-3 text-sm"
            >
              <option value="">Todos os produtos</option>
              {filteredProducts.slice(0, 200).map((product) => (
                <option key={product.id} value={product.id}>
                  {product.code} — {product.description}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Estoque / subestoque
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              className="mt-2 h-10 min-w-64 rounded-lg border bg-background px-3 text-sm"
            >
              <option value="">Todos os locais</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code} — {location.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Visualizar
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value)}
              className="mt-2 h-10 min-w-40 rounded-lg border bg-background px-3 text-sm"
            >
              <option value="quantity">Quantidade</option>
              <option value="value">Valor</option>
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-heading text-lg font-semibold">Quantidade / valor por estoque</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Consulta única sobre estoques e subestoques. Quando nenhum produto é selecionado,
            quantidade é apresentada como número de SKUs com saldo para evitar somar unidades
            incompatíveis.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead className="bg-muted/45 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Estoque / subestoque</th>
                <th className="px-5 py-3">Tipo</th>
                <th className="px-5 py-3">SKUs com saldo</th>
                <th className="px-5 py-3">
                  {mode === 'quantity' ? 'Quantidade' : 'Valor estimado'}
                </th>
              </tr>
            </thead>
            <tbody>
              {balanceRows.length ? (
                balanceRows.map((row) => (
                  <tr key={row.location.id} className="border-t">
                    <td className="px-5 py-3">
                      <p className="font-semibold">{row.location.name}</p>
                      <p className="text-[11px] text-muted-foreground">{row.location.code}</p>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {row.location.location_type === 'central'
                        ? 'Estoque central'
                        : row.location.location_type === 'substock'
                          ? 'Subestoque'
                          : 'Estoque setorial'}
                    </td>
                    <td className="px-5 py-3 tabular-nums">{row.sku_count}</td>
                    <td className="px-5 py-3 font-semibold tabular-nums">
                      {mode === 'value'
                        ? money(row.value)
                        : productId
                          ? `${qty(row.quantity)} ${productById(productId)?.unit || ''}`
                          : `${row.sku_count} SKU(s)`}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                    Nenhum saldo encontrado neste recorte.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {expiryBands.map((band) => (
          <div key={band.key} className="rounded-xl border bg-card p-4">
            <p className="text-xs font-semibold text-muted-foreground">{band.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{band.count}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{money(band.value)}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_.7fr]">
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b px-5 py-4">
            <h2 className="font-heading text-lg font-semibold">Lotes e validades</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Ordenado pela validade mais próxima. As faixas acima são não sobrepostas.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/45 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Produto</th>
                  <th className="px-5 py-3">Lote</th>
                  <th className="px-5 py-3">Local</th>
                  <th className="px-5 py-3">Validade</th>
                  <th className="px-5 py-3">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {lotRows.length ? (
                  lotRows.map((batch) => {
                    const product = productById(batch.product_id);
                    const days = batch.expiration_date
                      ? inventoryDaysUntil(batch.expiration_date)
                      : null;
                    return (
                      <tr key={batch.id} className="border-t">
                        <td className="px-5 py-3">
                          <p className="font-medium">{product?.description || 'Produto'}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {product?.code || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3">{batch.lot_number || '—'}</td>
                        <td className="px-5 py-3">
                          {locationById(batch.location_id)?.name || '—'}
                        </td>
                        <td className="px-5 py-3">
                          {batch.expiration_date
                            ? new Date(`${batch.expiration_date}T00:00:00`).toLocaleDateString(
                                'pt-BR',
                              )
                            : 'Sem controle'}
                          {days !== null && (
                            <p
                              className={
                                'mt-0.5 text-[11px] ' +
                                (days < 0
                                  ? 'text-destructive'
                                  : days <= 30
                                    ? 'text-amber-700'
                                    : 'text-muted-foreground')
                              }
                            >
                              {days < 0 ? `${Math.abs(days)} dia(s) vencido` : `${days} dia(s)`}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3 font-semibold tabular-nums">
                          {qty(batch.quantity)} {product?.unit || ''}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                      Nenhum lote encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-heading text-lg font-semibold">
            Consumo por centro de custo / setor
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Derivado das baixas ligadas a requisições internas. Movimentos sem requisição permanecem
            como “não identificado” em vez de receber centro de custo artificial.
          </p>
          <div className="mt-4 space-y-2">
            {consumptionRows.length ? (
              consumptionRows.slice(0, 12).map((row) => (
                <div key={row.department_id || 'unassigned'} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {row.department_id
                          ? departmentById(row.department_id)?.name || 'Centro de custo / setor'
                          : 'Não identificado'}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {row.movements} movimentação(ões)
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">
                        {productId ? qty(row.quantity) : `${row.movements} mov.`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {productId
                          ? `${productById(productId)?.unit || ''} • ${money(row.value)}`
                          : money(row.value)}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
                Ainda não há consumo interno rastreável neste recorte.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
