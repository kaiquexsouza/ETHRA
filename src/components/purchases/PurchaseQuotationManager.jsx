import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import PurchaseRequestItemsPanel from '@/components/purchases/PurchaseRequestItemsPanel';
import {
  approvePurchaseQuotationWinner,
  generatePurchaseQuotationMap,
  loadPurchaseQuotationContext,
  registerPurchaseQuotation,
} from '@/modules/purchases/services/purchaseService';
import useQuotationCnpjAutofill from '@/modules/suppliers/hooks/useQuotationCnpjAutofill';
import { buildPurchaseQuotationPrintHtml } from '@/modules/purchases/print/purchaseQuotationPrint';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDate = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR') : '—');

export default function PurchaseQuotationManager({ process, user, unit, onProcessChanged }) {
  const [items, setItems] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [quoteItems, setQuoteItems] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [maps, setMaps] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quoteForm, setQuoteForm] = useState({
    supplier_id: '',
    supplier_name: '',
    supplier_cnpj: '',
    quote_date: new Date().toISOString().slice(0, 10),
    valid_until: '',
    payment_terms: '',
    delivery_terms: '',
    freight_value: '',
    discount_value: '',
    notes: '',
    prices: {},
  });
  const [winner, setWinner] = useState({ quotation_id: '', justification: '' });
  const cnpjLookup = useQuotationCnpjAutofill({
    cnpj: quoteForm.supplier_cnpj,
    suppliers,
    enabled: !quoteForm.supplier_id,
    onResolved: ({ formattedCnpj, legalName, matchedSupplier }) => {
      setQuoteForm((current) => ({
        ...current,
        supplier_id: matchedSupplier?.id || '',
        supplier_name: legalName || current.supplier_name,
        supplier_cnpj: formattedCnpj,
      }));
    },
  });

  const load = async () => {
    const data = await loadPurchaseQuotationContext(process.id);
    setItems(data.items);
    setQuotes(data.quotes);
    setQuoteItems(data.quoteItems);
    setSuppliers(data.suppliers);
    setMaps(data.maps);
  };
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar as cotações.'));
  }, [process.id]);

  const activeMap =
    maps.find((m) => m.status === 'approved') ||
    maps.find((m) => m.status === 'generated') ||
    maps[0];
  const validQuotes = quotes.filter((q) => !['draft', 'disqualified'].includes(q.status));
  const recommended = useMemo(
    () =>
      validQuotes.length
        ? [...validQuotes].sort(
            (a, b) => Number(a.total_value || 0) - Number(b.total_value || 0),
          )[0]
        : null,
    [validQuotes],
  );

  const chooseSupplier = (id) => {
    const s = suppliers.find((x) => x.id === id);
    setQuoteForm((f) => ({
      ...f,
      supplier_id: id,
      supplier_name: s?.legal_name || s?.trade_name || '',
      supplier_cnpj: s?.cnpj || '',
    }));
  };
  const changePrice = (itemId, value) =>
    setQuoteForm((f) => ({ ...f, prices: { ...f.prices, [itemId]: value } }));
  const quotePreview = useMemo(() => {
    const subtotal = items.reduce(
      (sum, it) => sum + Number(quoteForm.prices[it.id] || 0) * Number(it.quantity || 0),
      0,
    );
    const total = Math.max(
      0,
      subtotal + Number(quoteForm.freight_value || 0) - Number(quoteForm.discount_value || 0),
    );
    return { subtotal, total };
  }, [items, quoteForm.prices, quoteForm.freight_value, quoteForm.discount_value]);

  const saveQuote = async (e) => {
    e.preventDefault();
    if (!quoteForm.supplier_name.trim() || items.length === 0) return;
    setBusy(true);
    setError('');
    try {
      await registerPurchaseQuotation({
        process,
        user,
        items,
        form: quoteForm,
        subtotal: quotePreview.subtotal,
        total: quotePreview.total,
      });
      setQuoteForm({
        supplier_id: '',
        supplier_name: '',
        supplier_cnpj: '',
        quote_date: new Date().toISOString().slice(0, 10),
        valid_until: '',
        payment_terms: '',
        delivery_terms: '',
        freight_value: '',
        discount_value: '',
        notes: '',
        prices: {},
      });
      await load();
    } catch (err) {
      setError(err.message || 'Erro ao registrar cotação.');
    } finally {
      setBusy(false);
    }
  };

  const generateMap = async () => {
    setBusy(true);
    setError('');
    try {
      const created = await generatePurchaseQuotationMap({
        process,
        user,
        unit,
        items,
        quotes,
        quoteItems,
        maps,
        recommended,
      });
      setWinner({ quotation_id: recommended.id, justification: '' });
      await load();
      return created;
    } catch (err) {
      setError(err.message || 'Não foi possível gerar o mapa.');
    } finally {
      setBusy(false);
    }
  };

  const approveWinner = async () => {
    const map = maps.find((m) => m.status === 'generated') || activeMap;
    if (!map) return;
    const selected = quotes.find((q) => q.id === (winner.quotation_id || recommended?.id));
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await approvePurchaseQuotationWinner({
        process,
        user,
        map,
        selected,
        quotes,
        justification: winner.justification,
      });
      await load();
      onProcessChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível aprovar o resultado.');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = (map) => {
    const s = map.snapshot || {};
    const qs = s.quotations || [];
    const rows = [
      ['MAPA DE COTAÇÃO', map.map_number],
      ['Processo', s.protocol_number],
      ['Objeto', s.subject],
      ['Critério', 'Menor valor global'],
      [],
      ['Item', 'Qtd', 'Unidade', ...qs.map((q) => q.supplier_name)],
    ];
    for (const it of s.items || []) {
      rows.push([
        `${it.sequence}. ${it.description}`,
        it.quantity,
        it.unit,
        ...qs.map((q) => {
          const qi = (q.items || []).find((x) => x.purchase_item_id === it.id);
          return qi ? Number(qi.total_price || 0).toFixed(2) : '';
        }),
      ]);
    }
    rows.push(['TOTAL', '', '', ...qs.map((q) => Number(q.total_value || 0).toFixed(2))]);
    const csv = rows
      .map((r) => r.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${map.map_number}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const printMap = (map) => {
    const html = buildPurchaseQuotationPrintHtml(map);
    const popup = window.open('', '_blank');
    if (!popup) {
      setError('O navegador bloqueou a janela de impressão. Libere pop-ups para o ETHRA.');
      return;
    }
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  };

  return (
    <section className="space-y-6">
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <PurchaseRequestItemsPanel
        process={process}
        user={user}
        onChanged={load}
        title="Itens recebidos do setor solicitante"
        description="A solicitação já chega ao Compras com itens, quantidades e unidades definidos. Aqui o Compras confere a lista e registra apenas os valores cotados pelos fornecedores."
      />

      <div className="rounded-lg border bg-card p-6">
        <h2 className="font-heading text-lg font-semibold">Registrar cotação</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O mapa será calculado automaticamente a partir das propostas cadastradas.
        </p>
        {items.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Adicione ao menos um item antes de registrar cotações.
          </p>
        ) : (
          <form onSubmit={saveQuote} className="mt-5 space-y-5">
            <div className="grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0 md:grid-cols-3">
              <select
                value={quoteForm.supplier_id}
                onChange={(e) => chooseSupplier(e.target.value)}
                aria-label="Fornecedor cadastrado (opcional)"
                className="w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="">Fornecedor cadastrado (opcional)</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.legal_name}
                  </option>
                ))}
              </select>
              <input
                required
                value={quoteForm.supplier_name}
                onChange={(e) =>
                  setQuoteForm({ ...quoteForm, supplier_name: e.target.value, supplier_id: '' })
                }
                placeholder="Razão social"
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
              <div>
                <input
                  value={quoteForm.supplier_cnpj}
                  onChange={(e) =>
                    setQuoteForm({
                      ...quoteForm,
                      supplier_cnpj: e.target.value,
                      supplier_id: '',
                    })
                  }
                  placeholder="CNPJ"
                  inputMode="numeric"
                  autoComplete="off"
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
                <p
                  className={
                    'mt-1 min-h-4 text-[11px] ' +
                    (cnpjLookup.status === 'error' || cnpjLookup.status === 'invalid'
                      ? 'text-destructive'
                      : cnpjLookup.status === 'success'
                        ? 'text-[hsl(var(--success))]'
                        : 'text-muted-foreground')
                  }
                  aria-live="polite"
                >
                  {cnpjLookup.message}
                  {cnpjLookup.status === 'success' && cnpjLookup.providerLabel
                    ? ' • ' + cnpjLookup.providerLabel
                    : ''}
                </p>
                {cnpjLookup.status === 'success' && cnpjLookup.registry && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {cnpjLookup.registry.trade_name || 'Sem nome fantasia'}
                    {cnpjLookup.registry.registration_status
                      ? ' • Situação: ' + cnpjLookup.registry.registration_status
                      : ''}
                    {cnpjLookup.registry.city
                      ? ' • ' +
                        cnpjLookup.registry.city +
                        (cnpjLookup.registry.state ? '/' + cnpjLookup.registry.state : '')
                      : ''}
                  </p>
                )}
              </div>
              <input
                type="date"
                required
                value={quoteForm.quote_date}
                onChange={(e) => setQuoteForm({ ...quoteForm, quote_date: e.target.value })}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={quoteForm.valid_until}
                onChange={(e) => setQuoteForm({ ...quoteForm, valid_until: e.target.value })}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
              <input
                value={quoteForm.payment_terms}
                onChange={(e) => setQuoteForm({ ...quoteForm, payment_terms: e.target.value })}
                placeholder="Condição de pagamento"
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Qtd.</th>
                    <th className="px-3 py-2 text-right">Valor unitário</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => {
                    const up = Number(quoteForm.prices[it.id] || 0);
                    return (
                      <tr key={it.id} className="border-t">
                        <td className="px-3 py-2">
                          {it.sequence}. {it.description}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {it.quantity} {it.unit}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            min="0"
                            step="0.01"
                            type="number"
                            required
                            value={quoteForm.prices[it.id] ?? ''}
                            onChange={(e) => changePrice(it.id, e.target.value)}
                            className="ml-auto block w-36 rounded-md border bg-background px-2 py-1.5 text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          {money(up * Number(it.quantity || 0))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-sm">
                Frete
                <input
                  min="0"
                  step="0.01"
                  type="number"
                  value={quoteForm.freight_value}
                  onChange={(e) => setQuoteForm({ ...quoteForm, freight_value: e.target.value })}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                />
              </label>
              <label className="text-sm">
                Desconto
                <input
                  min="0"
                  step="0.01"
                  type="number"
                  value={quoteForm.discount_value}
                  onChange={(e) => setQuoteForm({ ...quoteForm, discount_value: e.target.value })}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                />
              </label>
              <label className="text-sm md:col-span-2">
                Prazo/condição de entrega
                <input
                  value={quoteForm.delivery_terms}
                  onChange={(e) => setQuoteForm({ ...quoteForm, delivery_terms: e.target.value })}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 p-4">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Total da proposta</p>
                <p className="text-2xl font-semibold">{money(quotePreview.total)}</p>
              </div>
              <Button disabled={busy}>Salvar cotação</Button>
            </div>
          </form>
        )}
      </div>

      <div className="rounded-lg border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold">Cotações recebidas</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              São necessárias pelo menos 3 propostas válidas para gerar o Mapa de Cotação.
            </p>
          </div>
          <Button disabled={busy || validQuotes.length < 3} onClick={generateMap}>
            Gerar Mapa de Cotação
          </Button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {quotes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma cotação registrada.</p>
          ) : (
            quotes.map((q) => (
              <div
                key={q.id}
                className={`rounded-md border p-4 ${recommended?.id === q.id ? 'border-primary/50 bg-primary/5' : ''}`}
              >
                <p className="font-medium">{q.supplier_name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {q.supplier_cnpj || 'CNPJ não informado'} • {fmtDate(q.quote_date)}
                </p>
                <p className="mt-4 text-xl font-semibold">{money(q.total_value)}</p>
                {recommended?.id === q.id && (
                  <p className="mt-1 text-xs font-medium text-primary">Menor valor global atual</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {activeMap && (
        <div className="rounded-lg border bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary/70">
                Mapa automático
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">{activeMap.map_number}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Gerado em {new Date(activeMap.generated_at).toLocaleString('pt-BR')} por{' '}
                {activeMap.generated_by_name}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => exportCsv(activeMap)}>
                Exportar CSV
              </Button>
              <Button variant="outline" onClick={() => printMap(activeMap)}>
                Imprimir / Salvar PDF
              </Button>
            </div>
          </div>
          <MapTable map={activeMap} />
          {activeMap.status === 'generated' && (
            <div className="mt-6 border-t pt-5">
              <h3 className="font-medium">Definir fornecedor vencedor</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                O sistema recomenda automaticamente o menor valor global. É possível selecionar
                outra proposta, mas será exigida justificativa.
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-[1fr_2fr_auto]">
                <select
                  value={winner.quotation_id || activeMap.recommended_quotation_id}
                  onChange={(e) => setWinner({ ...winner, quotation_id: e.target.value })}
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {validQuotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.supplier_name} — {money(q.total_value)}
                    </option>
                  ))}
                </select>
                <input
                  value={winner.justification}
                  onChange={(e) => setWinner({ ...winner, justification: e.target.value })}
                  placeholder="Justificativa (obrigatória se não for o menor valor)"
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                />
                <Button disabled={busy} onClick={approveWinner}>
                  Aprovar resultado
                </Button>
              </div>
            </div>
          )}
          {activeMap.status === 'approved' && (
            <div className="mt-5 rounded-md border border-primary/20 bg-primary/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm">
                    <strong>Fornecedor selecionado:</strong> {activeMap.selected_supplier_name}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    O vencedor foi vinculado automaticamente ao cadastro único de fornecedores do
                    ETHRA.
                  </p>
                  {activeMap.selection_justification && (
                    <p className="mt-1 text-sm">
                      <strong>Justificativa:</strong> {activeMap.selection_justification}
                    </p>
                  )}
                </div>
                {activeMap.selected_supplier_id && (
                  <Button size="sm" variant="outline" asChild>
                    <a href={`/fornecedores/${activeMap.selected_supplier_id}`}>Abrir fornecedor</a>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function MapTable({ map }) {
  const s = map.snapshot || {};
  const qs = s.quotations || [];
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="min-w-[760px] w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-3 py-2 text-left">Item</th>
            <th className="px-3 py-2 text-right">Qtd.</th>
            {qs.map((q) => (
              <th key={q.id} className="px-3 py-2 text-right">
                <span className="block text-left">{q.supplier_name}</span>
                <span className="block text-left text-[11px] font-normal text-muted-foreground">
                  {q.supplier_cnpj}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(s.items || []).map((it) => (
            <tr key={it.id} className="border-t">
              <td className="px-3 py-2">
                <strong>{it.sequence}.</strong> {it.description}
              </td>
              <td className="px-3 py-2 text-right">
                {it.quantity} {it.unit}
              </td>
              {qs.map((q) => {
                const qi = (q.items || []).find((x) => x.purchase_item_id === it.id);
                return (
                  <td key={q.id} className="px-3 py-2 text-right">
                    {qi ? money(qi.total_price) : '—'}
                    <span className="block text-[11px] text-muted-foreground">
                      Unit. {qi ? money(qi.unit_price) : '—'}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t bg-muted/30 font-semibold">
            <td className="px-3 py-3" colSpan={2}>
              TOTAL GLOBAL
            </td>
            {qs.map((q) => (
              <td
                key={q.id}
                className={`px-3 py-3 text-right ${q.id === map.recommended_quotation_id ? 'text-primary' : ''}`}
              >
                {money(q.total_value)}
                {q.id === map.recommended_quotation_id && (
                  <span className="block text-[11px] font-medium">MENOR VALOR</span>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
