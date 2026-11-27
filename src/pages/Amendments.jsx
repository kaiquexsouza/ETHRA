import { useEffect, useMemo, useState } from 'react';
import { FileText, Landmark, Plus, WalletCards } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import BackButton from '@/components/common/BackButton';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  createParliamentaryAmendment,
  loadAmendmentWorkspace,
} from '@/modules/governance/services/amendmentService';

// ParliamentaryAmendment.status enum → label.
const STATUS_LABELS = {
  planning: 'Em planejamento',
  approved: 'Aprovada',
  available: 'Recurso disponível',
  executing: 'Em execução',
  suspended: 'Suspensa',
  closed: 'Encerrada',
  cancelled: 'Cancelada',
};
const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const blank = () => ({
  unit_id: '',
  partnership_id: '',
  work_plan_id: '',
  code: '',
  year: new Date().getFullYear(),
  government_level: 'federal',
  amendment_type: 'individual',
  transfer_modality: 'defined_purpose',
  author_name: '',
  author_reference: '',
  granting_body: '',
  program: '',
  budget_action: '',
  transferegov_reference: '',
  proposal_reference: '',
  beneficiary_name: '',
  beneficiary_cnpj: '',
  purpose: '',
  purpose_details: '',
  allowed_expense_categories: '',
  prohibited_expense_notes: '',
  capital_min_percent: '',
  approved_value: '',
  transferred_value: '',
  counterpart_value: '',
  received_date: '',
  start_date: '',
  end_date: '',
  bank_name: '',
  bank_agency: '',
  bank_account: '',
  specific_bank_account: true,
  legal_basis: '',
  notes: '',
  status: 'approved',
  document: null,
});

export default function Amendments() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const canManage = effectiveIsAdmin || hasPermission('accountability.manage');
  const [data, setData] = useState({
    amendments: [],
    funding: [],
    titles: [],
    units: [],
    partnerships: [],
    plans: [],
  });
  const [show, setShow] = useState(false);
  const [form, setForm] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = async () => {
    setError('');
    try {
      setData(await loadAmendmentWorkspace());
    } catch (err) {
      setError(err.message || 'Não foi possível carregar as emendas.');
    }
  };
  useEffect(() => {
    load();
  }, []);

  const rows = useMemo(() => {
    const needle = query.toLowerCase().trim();
    return data.amendments.filter((row) =>
      !needle
        ? true
        : [row.code, row.author_name, row.purpose, row.granting_body, row.transferegov_reference]
            .join(' ')
            .toLowerCase()
            .includes(needle),
    );
  }, [data.amendments, query]);

  const totals = useMemo(
    () => ({
      approved: data.amendments.reduce((sum, row) => sum + Number(row.approved_value || 0), 0),
      committed: data.amendments.reduce((sum, row) => sum + Number(row.committed_value || 0), 0),
      paid: data.amendments.reduce((sum, row) => sum + Number(row.settled_value || 0), 0),
      available: data.amendments.reduce((sum, row) => sum + Number(row.available_value || 0), 0),
    }),
    [data.amendments],
  );

  const save = async (event) => {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    setError('');
    try {
      const selectedUnit = data.units.find((row) => row.id === form.unit_id);
      const organizationId =
        selectedUnit?.organization_id ||
        data.partnerships[0]?.organization_id ||
        user?.organization_id;
      if (!organizationId) throw new Error('Organização não identificada.');
      await createParliamentaryAmendment({
        organizationId,
        payload: {
          ...form,
          year: Number(form.year),
          allowed_expense_categories: String(form.allowed_expense_categories || '')
            .split(/[,;\n]+/)
            .map((value) => value.trim())
            .filter(Boolean),
          document: undefined,
        },
        user,
        document: form.document,
      });
      setForm(blank());
      setShow(false);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar a emenda.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow="Governança • Recursos vinculados"
        title="Emendas parlamentares"
        description="Cadastro, destinação específica, saldo comprometido, pagamentos e rastreabilidade da emenda até cada compra ou contrato."
        action={
          <div className="flex gap-2">
            <BackButton fallback="/governanca" />
            {canManage && (
              <Button onClick={() => setShow(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Nova emenda
              </Button>
            )}
          </div>
        }
      />
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={Landmark} label="Valor aprovado" value={money(totals.approved)} />
        <Metric icon={FileText} label="Comprometido" value={money(totals.committed)} />
        <Metric icon={WalletCards} label="Pago" value={money(totals.paid)} />
        <Metric icon={WalletCards} label="Disponível" value={money(totals.available)} />
      </section>

      <section className="mb-5 rounded-xl border bg-card p-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por número, autor, finalidade, órgão ou Transferegov"
          className="h-10 w-full rounded-lg border bg-background px-3 text-sm"
        />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1280px] text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-4 py-3">Emenda</th>
                <th className="px-4 py-3">Autor / origem</th>
                <th className="px-4 py-3">Destinação</th>
                <th className="px-4 py-3">Aprovado</th>
                <th className="px-4 py-3">Comprometido</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3">Disponível</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((row) => (
                  <tr key={row.id} className="border-t align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{row.code}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.year} • {row.government_level}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{row.author_name || '—'}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.granting_body || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-sm font-medium">{row.purpose}</p>
                      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                        {row.purpose_details || row.transferegov_reference || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">{money(row.approved_value)}</td>
                    <td className="px-4 py-3">{money(row.committed_value)}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-700">
                      {money(row.settled_value)}
                    </td>
                    <td className="px-4 py-3 font-semibold">{money(row.available_value)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge>{STATUS_LABELS[row.status] || row.status}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.document_file_uri && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openPrivateFile(row.document_file_uri)}
                        >
                          Abrir documento
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhuma emenda cadastrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TaskDrawer
        open={show}
        onOpenChange={setShow}
        title="Cadastrar emenda parlamentar"
        description="O ETHRA cria automaticamente uma fonte de recurso vinculada à emenda."
        busy={busy}
      >
        <form onSubmit={save} className="space-y-5">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
            A finalidade cadastrada acompanha o processo e o título financeiro. Quando a emenda for
            usada como origem de pagamento, o Financeiro exigirá confirmação explícita da
            compatibilidade da despesa com a destinação.
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Unidade beneficiária
              <select
                value={form.unit_id}
                onChange={(e) => setForm({ ...form, unit_id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="">Institucional / mais de uma unidade</option>
                {data.units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.code} — {unit.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Parceria / instrumento relacionado
              <select
                value={form.partnership_id}
                onChange={(e) =>
                  setForm({ ...form, partnership_id: e.target.value, work_plan_id: '' })
                }
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="">Não vinculado</option>
                {data.partnerships.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.instrument_number} — {row.subject}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Plano de trabalho
              <select
                value={form.work_plan_id}
                onChange={(e) => setForm({ ...form, work_plan_id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="">Não vinculado</option>
                {data.plans
                  .filter(
                    (row) => !form.partnership_id || row.partnership_id === form.partnership_id,
                  )
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.code} — {row.title}
                    </option>
                  ))}
              </select>
            </label>
            <Field
              label="Código / nº da emenda"
              required
              value={form.code}
              onChange={(value) => setForm({ ...form, code: value })}
            />
            <Field
              label="Ano"
              type="number"
              required
              value={form.year}
              onChange={(value) => setForm({ ...form, year: value })}
            />
            <SelectField
              label="Esfera"
              value={form.government_level}
              onChange={(value) => setForm({ ...form, government_level: value })}
              options={[
                ['federal', 'Federal'],
                ['state', 'Estadual'],
                ['municipal', 'Municipal'],
              ]}
            />
            <SelectField
              label="Tipo"
              value={form.amendment_type}
              onChange={(value) => setForm({ ...form, amendment_type: value })}
              options={[
                ['individual', 'Individual'],
                ['bench', 'Bancada'],
                ['committee', 'Comissão'],
                ['other', 'Outra'],
              ]}
            />
            <SelectField
              label="Modalidade"
              value={form.transfer_modality}
              onChange={(value) => setForm({ ...form, transfer_modality: value })}
              options={[
                ['defined_purpose', 'Finalidade definida'],
                ['special_transfer', 'Transferência especial'],
                ['agreement', 'Convênio / instrumento'],
                ['other', 'Outra'],
              ]}
            />
            <Field
              label="Autor"
              value={form.author_name}
              onChange={(value) => setForm({ ...form, author_name: value })}
            />
            <Field
              label="Órgão concedente"
              value={form.granting_body}
              onChange={(value) => setForm({ ...form, granting_body: value })}
            />
            <Field
              label="Programa / ação"
              value={form.program}
              onChange={(value) => setForm({ ...form, program: value })}
            />
            <Field
              label="Transferegov / proposta"
              value={form.transferegov_reference}
              onChange={(value) => setForm({ ...form, transferegov_reference: value })}
            />
            <Field
              label="Valor aprovado"
              type="number"
              required
              value={form.approved_value}
              onChange={(value) => setForm({ ...form, approved_value: value })}
            />
            <Field
              label="Valor já transferido"
              type="number"
              value={form.transferred_value}
              onChange={(value) => setForm({ ...form, transferred_value: value })}
            />
            <label className="text-sm font-medium sm:col-span-2">
              Finalidade específica
              <textarea
                required
                rows={3}
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              Detalhamento da destinação
              <textarea
                rows={4}
                value={form.purpose_details}
                onChange={(e) => setForm({ ...form, purpose_details: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              Categorias de despesa permitidas
              <textarea
                rows={2}
                placeholder="Ex.: equipamentos; material permanente; serviços médicos"
                value={form.allowed_expense_categories}
                onChange={(e) => setForm({ ...form, allowed_expense_categories: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <Field
              label="Início da execução"
              type="date"
              value={form.start_date}
              onChange={(value) => setForm({ ...form, start_date: value })}
            />
            <Field
              label="Fim da execução"
              type="date"
              value={form.end_date}
              onChange={(value) => setForm({ ...form, end_date: value })}
            />
            <label className="text-sm font-medium sm:col-span-2">
              Documento da emenda / plano (PDF)
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setForm({ ...form, document: e.target.files?.[0] || null })}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div className="flex justify-end border-t pt-4">
            <Button disabled={busy}>
              {busy ? 'Salvando...' : 'Cadastrar emenda e criar fonte'}
            </Button>
          </div>
        </form>
      </TaskDrawer>
    </div>
  );
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <Icon className="h-5 w-5 text-primary" />
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text', required = false }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
      />
    </label>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
