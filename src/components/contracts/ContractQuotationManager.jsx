import { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  approveContractQuotation,
  generateContractQuotationMap,
  loadContractQuotationContext,
  registerContractQuotation,
} from '@/modules/contracts/services/contractProcessService';
import useQuotationCnpjAutofill from '@/modules/suppliers/hooks/useQuotationCnpjAutofill';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ContractQuotationManager({ process, user, onChanged }) {
  const [quotes, setQuotes] = useState([]),
    [maps, setMaps] = useState([]),
    [suppliers, setSuppliers] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [form, setForm] = useState({
    supplier_id: '',
    supplier_name: '',
    supplier_cnpj: '',
    quote_date: new Date().toISOString().slice(0, 10),
    valid_until: '',
    term_months: '12',
    monthly_value: '',
    total_value: '',
    payment_terms: '',
    service_start_terms: '',
    notes: '',
    file: null,
  });
  const [winner, setWinner] = useState({ quotation_id: '', justification: '' });
  const cnpjLookup = useQuotationCnpjAutofill({
    cnpj: form.supplier_cnpj,
    suppliers,
    enabled: !form.supplier_id,
    onResolved: ({ formattedCnpj, legalName, matchedSupplier }) => {
      setForm((current) => ({
        ...current,
        supplier_id: matchedSupplier?.id || '',
        supplier_name: legalName || current.supplier_name,
        supplier_cnpj: formattedCnpj,
      }));
    },
  });

  const load = () =>
    loadContractQuotationContext(process.id).then(({ quotes, maps, suppliers }) => {
      setQuotes(quotes);
      setMaps(maps);
      setSuppliers(suppliers);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar a pesquisa de mercado.'));
  }, [process.id]);

  const valid = quotes.filter((q) => q.status !== 'disqualified');
  const recommended = useMemo(
    () =>
      valid.length
        ? [...valid].sort((a, b) => Number(a.total_value) - Number(b.total_value))[0]
        : null,
    [valid],
  );
  const activeMap =
    maps.find((m) => m.status === 'approved') || maps.find((m) => m.status === 'generated');
  const computedTotal =
    Number(form.total_value || 0) ||
    Number(form.monthly_value || 0) * Number(form.term_months || 0);

  const chooseSupplier = (id) => {
    const s = suppliers.find((x) => x.id === id);
    setForm((f) => ({
      ...f,
      supplier_id: id,
      supplier_name: s?.legal_name || '',
      supplier_cnpj: s?.cnpj || '',
    }));
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await registerContractQuotation({ process, user, form, total: computedTotal });
      setForm({
        supplier_id: '',
        supplier_name: '',
        supplier_cnpj: '',
        quote_date: new Date().toISOString().slice(0, 10),
        valid_until: '',
        term_months: '12',
        monthly_value: '',
        total_value: '',
        payment_terms: '',
        service_start_terms: '',
        notes: '',
        file: null,
      });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar a proposta.');
    } finally {
      setBusy(false);
    }
  };

  const generateMap = async () => {
    setBusy(true);
    setError('');
    try {
      await generateContractQuotationMap({ process, user, quotes, maps, recommended });
      setWinner({ quotation_id: recommended.id, justification: '' });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível gerar o mapa.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    const map = maps.find((m) => m.status === 'generated') || activeMap;
    const selected = quotes.find((q) => q.id === (winner.quotation_id || recommended?.id));
    if (!map || !selected) return;
    setBusy(true);
    setError('');
    try {
      await approveContractQuotation({
        process,
        user,
        map,
        selected,
        quotes,
        justification: winner.justification,
      });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível aprovar a pesquisa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-lg brand-gradient-soft p-2">
            <Scale className="h-5 w-5 text-[#1689b9]" />
          </div>
          <div>
            <h2 className="font-heading text-lg font-semibold">Pesquisa de mercado</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Registre ao menos três propostas. O sistema calcula e recomenda automaticamente o
              menor valor global.
            </p>
          </div>
        </div>
        <form
          onSubmit={save}
          className="mt-5 grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0 md:grid-cols-3"
        >
          <select
            value={form.supplier_id}
            onChange={(e) => chooseSupplier(e.target.value)}
            aria-label="Fornecedor cadastrado (opcional)"
            className="w-full min-w-0 rounded-lg border bg-background px-3 py-2.5 text-sm"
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
            value={form.supplier_name}
            onChange={(e) => setForm({ ...form, supplier_name: e.target.value, supplier_id: '' })}
            placeholder="Razão social"
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
          />
          <div>
            <input
              required
              value={form.supplier_cnpj}
              onChange={(e) =>
                setForm({
                  ...form,
                  supplier_cnpj: e.target.value,
                  supplier_id: '',
                })
              }
              placeholder="CNPJ"
              inputMode="numeric"
              autoComplete="off"
              className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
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
          <label className="text-xs font-medium">
            Data da proposta
            <input
              required
              type="date"
              value={form.quote_date}
              onChange={(e) => setForm({ ...form, quote_date: e.target.value })}
              className="mt-1 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-medium">
            Prazo contratual (meses)
            <input
              min="1"
              type="number"
              value={form.term_months}
              onChange={(e) => setForm({ ...form, term_months: e.target.value })}
              className="mt-1 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-medium">
            Valor mensal
            <input
              min="0"
              step="0.01"
              type="number"
              value={form.monthly_value}
              onChange={(e) => setForm({ ...form, monthly_value: e.target.value })}
              className="mt-1 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-medium">
            Valor global
            <input
              min="0"
              step="0.01"
              type="number"
              value={form.total_value}
              onChange={(e) => setForm({ ...form, total_value: e.target.value })}
              placeholder={computedTotal ? money(computedTotal) : ''}
              className="mt-1 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
            />
          </label>
          <input
            value={form.payment_terms}
            onChange={(e) => setForm({ ...form, payment_terms: e.target.value })}
            placeholder="Condição de pagamento"
            className="self-end rounded-lg border bg-background px-3 py-2.5 text-sm"
          />
          <input
            value={form.service_start_terms}
            onChange={(e) => setForm({ ...form, service_start_terms: e.target.value })}
            placeholder="Prazo para início do serviço"
            className="self-end rounded-lg border bg-background px-3 py-2.5 text-sm"
          />
          <label className="text-xs font-medium md:col-span-2">
            Proposta em PDF (opcional)
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
              className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </label>
          <div className="flex items-end justify-end">
            <Button disabled={busy}>
              <Plus className="mr-1.5 h-4 w-4" />
              Registrar proposta
            </Button>
          </div>
        </form>
      </div>
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading font-semibold">Propostas recebidas</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {valid.length}/3 mínimas para gerar o mapa.
            </p>
          </div>
          <Button disabled={busy || valid.length < 3} onClick={generateMap}>
            Gerar mapa de cotação
          </Button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {valid.map((q) => (
            <div
              key={q.id}
              className={`rounded-xl border p-4 ${recommended?.id === q.id ? 'border-emerald-300 bg-emerald-50/40' : ''}`}
            >
              <p className="font-semibold">{q.supplier_name}</p>
              <p className="mt-2 text-xl font-semibold">{money(q.total_value)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Mensal {money(q.monthly_value)} • {q.term_months || '—'} meses
              </p>
              {q.proposal_file_uri && (
                <button
                  className="mt-3 text-xs font-medium text-primary hover:underline"
                  onClick={() => openPrivateFile(q.proposal_file_uri)}
                >
                  <FileText className="mr-1 inline h-3.5 w-3.5" />
                  Abrir proposta
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      {activeMap && (
        <div className="rounded-xl border bg-card p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            Mapa automático
          </p>
          <h3 className="mt-1 font-heading text-lg font-semibold">{activeMap.map_number}</h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-muted/45">
                <tr>
                  <th className="px-3 py-2 text-left">Fornecedor</th>
                  <th className="px-3 py-2 text-right">Mensal</th>
                  <th className="px-3 py-2 text-right">Global</th>
                </tr>
              </thead>
              <tbody>
                {valid.map((q) => (
                  <tr key={q.id} className="border-t">
                    <td className="px-3 py-2">
                      {q.supplier_name}
                      {q.id === activeMap.recommended_quotation_id && (
                        <span className="ml-2 text-[10px] font-semibold text-emerald-700">
                          MENOR VALOR
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{money(q.monthly_value)}</td>
                    <td className="px-3 py-2 text-right font-medium">{money(q.total_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {activeMap.status === 'generated' && (
            <div className="mt-5 grid gap-3 md:grid-cols-[1fr_2fr_auto]">
              <select
                value={winner.quotation_id || activeMap.recommended_quotation_id}
                onChange={(e) => setWinner({ ...winner, quotation_id: e.target.value })}
                className="rounded-lg border bg-background px-3 py-2.5 text-sm"
              >
                {valid.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.supplier_name} — {money(q.total_value)}
                  </option>
                ))}
              </select>
              <input
                value={winner.justification}
                onChange={(e) => setWinner({ ...winner, justification: e.target.value })}
                placeholder="Justificativa se não escolher o menor valor"
                className="rounded-lg border bg-background px-3 py-2.5 text-sm"
              />
              <Button disabled={busy} onClick={approve}>
                Aprovar resultado
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
