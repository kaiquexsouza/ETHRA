import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '@/components/common/PageHeader';
import BackButton from '@/components/common/BackButton';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { openPrivateFile } from '@/lib/privateFiles';
import { useAuth } from '@/lib/AuthContext';
import { formatCnpj } from '@/modules/suppliers/services/supplierService';
import {
  SUPPLIER_CERTIFICATE_TYPES,
  certificateOperationalStatus,
  getSupplierComplianceIntegrationStatus,
  loadSupplierRegularityWorkspace,
  refreshSupplierCertificate,
  registerSupplierCertificate,
  summarizeSupplierRegularity,
} from '@/modules/suppliers/services/supplierComplianceService';

const STATUS_LABELS = {
  regular: 'Regular',
  expiring: 'A vencer',
  pending: 'Pendente',
  irregular: 'Irregular',
  expired: 'Vencida',
  missing: 'Não cadastrada',
};
const tone = {
  regular: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  expiring: 'border-amber-200 bg-amber-50 text-amber-900',
  pending: 'border-slate-200 bg-slate-50 text-slate-700',
  missing: 'border-slate-200 bg-slate-50 text-slate-600',
  expired: 'border-red-200 bg-red-50 text-red-800',
  irregular: 'border-red-200 bg-red-50 text-red-800',
};
const REGULARITY_STATE_KEY = 'ethra:supplier-regularity:state';
const readRegularityState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(REGULARITY_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};
const emptyForm = {
  issue_date: '',
  expiry_date: '',
  certificate_result: 'negative',
  certificate_number: '',
  control_code: '',
  notes: '',
  file: null,
};

export default function SupplierRegularity() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const canManage = effectiveIsAdmin || hasPermission('supplier.manage');
  const [searchParams] = useSearchParams();
  const [initialState] = useState(() => readRegularityState());
  const [suppliers, setSuppliers] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [query, setQuery] = useState(initialState.query || '');
  const [statusFilter, setStatusFilter] = useState(initialState.statusFilter || '');
  const [selected, setSelected] = useState(null);
  const [selectedType, setSelectedType] = useState('municipal_rio_verde');
  const [form, setForm] = useState(emptyForm);
  const [integrationStatus, setIntegrationStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setError('');
    const [workspace, integration] = await Promise.all([
      loadSupplierRegularityWorkspace(),
      getSupplierComplianceIntegrationStatus().catch(() => null),
    ]);
    setSuppliers(workspace.suppliers);
    setCertificates(workspace.certificates);
    setIntegrationStatus(integration);
  };
  useEffect(() => {
    load().catch(() =>
      setError('Não foi possível carregar a regularidade fiscal dos fornecedores.'),
    );
  }, []);
  useEffect(() => {
    const supplierId = searchParams.get('fornecedor');
    if (!supplierId || !suppliers.length) return;
    const supplier = suppliers.find((row) => row.id === supplierId);
    if (supplier) setQuery(supplier.legal_name || supplier.cnpj || '');
  }, [searchParams, suppliers]);
  useEffect(() => {
    try {
      sessionStorage.setItem(REGULARITY_STATE_KEY, JSON.stringify({ query, statusFilter }));
    } catch {
      // A tela continua funcional sem sessionStorage.
    }
  }, [query, statusFilter]);

  const summaryFor = (supplierId) =>
    summarizeSupplierRegularity(certificates.filter((row) => row.supplier_id === supplierId));
  const rows = useMemo(
    () =>
      suppliers
        .map((supplier) => ({ supplier, summary: summaryFor(supplier.id) }))
        .filter(({ supplier, summary }) => {
          const text =
            `${supplier.legal_name || ''} ${supplier.trade_name || ''} ${supplier.cnpj || ''}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
          const needle = query
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
          return (
            (!needle || text.includes(needle)) &&
            (!statusFilter || summary.overall === statusFilter)
          );
        })
        .sort((a, b) => {
          const order = { irregular: 0, pending: 1, expiring: 2, regular: 3 };
          return (
            (order[a.summary.overall] ?? 9) - (order[b.summary.overall] ?? 9) ||
            String(a.supplier.legal_name).localeCompare(String(b.supplier.legal_name), 'pt-BR')
          );
        }),
    [suppliers, certificates, query, statusFilter],
  );

  const overallCounts = useMemo(() => {
    const summaries = suppliers.map((supplier) => summaryFor(supplier.id).overall);
    return {
      regular: summaries.filter((value) => value === 'regular').length,
      expiring: summaries.filter((value) => value === 'expiring').length,
      pending: summaries.filter((value) => value === 'pending').length,
      irregular: summaries.filter((value) => value === 'irregular').length,
    };
  }, [suppliers, certificates]);

  const openRegistration = (supplier, type) => {
    setSelected(supplier);
    setSelectedType(type);
    setForm(emptyForm);
    setError('');
    setNotice('');
  };

  const save = async (event) => {
    event.preventDefault();
    if (!selected || !canManage) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await registerSupplierCertificate({
        supplier: selected,
        type: selectedType,
        form,
        user,
      });
      setNotice('Certidão vinculada e vencimento atualizado.');
      setSelected(null);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar a certidão.');
    } finally {
      setBusy(false);
    }
  };

  const automaticCertificate = async (supplier, type) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await refreshSupplierCertificate(supplier.id, type);
      const label = SUPPLIER_CERTIFICATE_TYPES[type]?.label || 'Certidão';
      if (result.pending)
        setNotice(
          `${label}: consulta ainda está em processamento. O ETHRA tentará novamente pela rotina.`,
        );
      else
        setNotice(
          `${label} consultada e vinculada ao fornecedor${
            result.pdf_stored === false
              ? '; a fonte não retornou PDF utilizável nesta consulta'
              : ''
          }.`,
        );
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível atualizar a certidão automaticamente.');
    } finally {
      setBusy(false);
    }
  };

  const providerFor = (type) => integrationStatus?.providers?.[type] || {};
  const automaticSupplier = async (supplier) => {
    const types = Object.keys(SUPPLIER_CERTIFICATE_TYPES).filter(
      (type) => providerFor(type).automatic,
    );
    if (!types.length) {
      setError('Nenhuma integração automática de certidões está configurada.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const results = await Promise.allSettled(
        types.map((type) => refreshSupplierCertificate(supplier.id, type)),
      );
      const success = results.filter((result) => result.status === 'fulfilled').length;
      const failures = results.length - success;
      setNotice(
        `${supplier.legal_name}: ${success} certidão(ões) atualizada(s) via API${
          failures ? `; ${failures} consulta(s) precisam de revisão` : ''
        }.`,
      );
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a atualização das certidões.');
    } finally {
      setBusy(false);
    }
  };
  const officialFederalConfigured = Boolean(integrationStatus?.federal?.configured);
  const infoSimplesConfigured = Boolean(integrationStatus?.infosimples?.configured);
  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow="Fornecedores • Regularidade fiscal"
        title="Certidões e regularidade pecuniária"
        description="Controle Municipal (Rio Verde), Estadual (GO), Federal (RFB/PGFN) e Trabalhista, com validade, alertas e histórico por fornecedor."
        action={
          <div className="flex flex-wrap gap-2">
            <BackButton fallback="/fornecedores" />
            <Button variant="outline" onClick={() => load()} disabled={busy}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Atualizar
            </Button>
          </div>
        }
      />
      <div className="mb-5 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-sm leading-6 text-sky-950">
          <strong>Federal — integração oficial.</strong> O ETHRA prioriza a API RFB/PGFN via
          SERPRO/Conecta quando as credenciais estão configuradas. Situação atual:{' '}
          <strong>
            {officialFederalConfigured ? 'API oficial configurada' : 'aguardando credenciais'}
          </strong>
          .
        </div>
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 text-sm leading-6 text-violet-950">
          <strong>Municipal, Estadual e CNDT — automação multi-fonte.</strong> Como esses órgãos não
          publicam uma API aberta documentada no mesmo padrão da Federal, o ETHRA possui adaptador
          para Infosimples e mantém o portal oficial como contingência. Situação atual:{' '}
          <strong>{infoSimplesConfigured ? 'integração configurada' : 'aguardando token'}</strong>.
        </div>
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Regulares" value={overallCounts.regular} status="regular" />
        <Stat label="A vencer" value={overallCounts.expiring} status="expiring" />
        <Stat label="Pendentes / vencidas" value={overallCounts.pending} status="pending" />
        <Stat label="Irregulares" value={overallCounts.irregular} status="irregular" />
      </section>

      <section className="mb-5 flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row">
        <label className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar fornecedor ou CNPJ"
            className="h-10 w-full rounded-lg border bg-background pl-10 pr-3 text-sm"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-lg border bg-background px-3 text-sm md:min-w-56"
        >
          <option value="">Todas as situações</option>
          <option value="regular">Regular</option>
          <option value="expiring">A vencer</option>
          <option value="pending">Pendente</option>
          <option value="irregular">Irregular</option>
        </select>
        <div className="flex h-10 items-center rounded-lg border bg-muted/20 px-3 text-sm text-muted-foreground">
          {rows.length} fornecedor(es)
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1320px] text-sm">
            <thead className="bg-muted/45 text-left">
              <tr>
                <th className="px-4 py-3">Fornecedor</th>
                {Object.values(SUPPLIER_CERTIFICATE_TYPES).map((meta) => (
                  <th key={meta.label} className="px-4 py-3">
                    {meta.label}
                  </th>
                ))}
                <th className="px-4 py-3">Situação geral</th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map(({ supplier, summary }) => (
                  <tr key={supplier.id} className="border-t align-top">
                    <td className="px-4 py-4">
                      <p className="font-semibold">{supplier.legal_name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatCnpj(supplier.cnpj)}
                      </p>
                      {canManage &&
                        Object.keys(SUPPLIER_CERTIFICATE_TYPES).some(
                          (type) => providerFor(type).automatic,
                        ) && (
                          <button
                            type="button"
                            disabled={busy}
                            className="mt-2 text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                            onClick={() => automaticSupplier(supplier)}
                          >
                            Atualizar certidões via API
                          </button>
                        )}
                    </td>
                    {Object.entries(SUPPLIER_CERTIFICATE_TYPES).map(([type, meta]) => {
                      const certificate = summary.latest[type];
                      const status = certificateOperationalStatus(certificate);
                      const provider = providerFor(type);
                      return (
                        <td key={type} className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge className={tone[status] || tone.pending}>
                              {STATUS_LABELS[status] || status}
                            </StatusBadge>
                            {certificate?.file_uri && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openPrivateFile(certificate.file_uri)}
                              >
                                PDF
                              </Button>
                            )}
                          </div>
                          <p className="mt-2 text-xs text-muted-foreground">
                            {certificate?.expiry_date
                              ? `Validade ${new Date(`${certificate.expiry_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                              : 'Sem certidão válida cadastrada'}
                          </p>
                          {certificate?.verification_method && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              Origem:{' '}
                              {{
                                official_api: 'API oficial',
                                third_party_api: 'API integrada',
                                official_portal: 'portal oficial',
                                manual_upload: 'cadastro manual',
                              }[certificate.verification_method] || certificate.verification_method}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap gap-2">
                            <a
                              href={meta.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                            >
                              Portal oficial <ExternalLink className="h-3 w-3" />
                            </a>
                            {canManage && (
                              <button
                                type="button"
                                className="text-xs font-semibold text-primary hover:underline"
                                onClick={() => openRegistration(supplier, type)}
                              >
                                {certificate ? 'Nova versão' : 'Cadastrar'}
                              </button>
                            )}
                            {canManage && provider.automatic && (
                              <button
                                type="button"
                                disabled={busy}
                                className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                                onClick={() => automaticCertificate(supplier, type)}
                              >
                                {provider.official_api ? 'Consultar API oficial' : 'Consultar API'}
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-4 py-4">
                      <StatusBadge className={tone[summary.overall] || tone.pending}>
                        {STATUS_LABELS[summary.overall] || summary.overall}
                      </StatusBadge>
                      {summary.missing.length > 0 && (
                        <p className="mt-2 max-w-44 text-xs leading-5 text-muted-foreground">
                          Faltam {summary.missing.length} certidão(ões).
                        </p>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum fornecedor neste filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TaskDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        title={
          selected
            ? `${SUPPLIER_CERTIFICATE_TYPES[selectedType]?.label} — ${selected.legal_name}`
            : 'Certidão'
        }
        description="Emita no portal oficial, confira o resultado e vincule o PDF. O ETHRA passa a controlar a validade automaticamente."
        busy={busy}
      >
        {selected && (
          <form onSubmit={save} className="space-y-5">
            <div className="rounded-xl border bg-muted/20 p-4">
              <p className="font-semibold">{selected.legal_name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{formatCnpj(selected.cnpj)}</p>
              <a
                href={SUPPLIER_CERTIFICATE_TYPES[selectedType].source_url}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
              >
                Abrir portal oficial <ExternalLink className="h-4 w-4" />
              </a>
            </div>
            <label className="block text-sm font-medium">
              Resultado da certidão
              <select
                value={form.certificate_result}
                onChange={(e) => setForm({ ...form, certificate_result: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="negative">Negativa</option>
                <option value="positive_with_negative_effect">
                  Positiva com efeitos de negativa
                </option>
                <option value="positive">Positiva — possui pendência</option>
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Emissão
                <input
                  required
                  type="date"
                  value={form.issue_date}
                  onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Validade
                <input
                  required
                  type="date"
                  value={form.expiry_date}
                  onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Número
                <input
                  value={form.certificate_number}
                  onChange={(e) => setForm({ ...form, certificate_number: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Código de controle
                <input
                  value={form.control_code}
                  onChange={(e) => setForm({ ...form, control_code: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
            </div>
            <label className="block text-sm font-medium">
              PDF da certidão
              <input
                required
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Observações
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <div className="flex justify-end border-t pt-4">
              <Button disabled={busy || !form.file}>
                {busy ? 'Salvando...' : 'Salvar certidão'}
              </Button>
            </div>
          </form>
        )}
      </TaskDrawer>
    </div>
  );
}

function Stat({ label, value, status }) {
  const Icon =
    status === 'irregular' ? ShieldAlert : status === 'regular' ? ShieldCheck : FileCheck2;
  return (
    <div className="rounded-xl border bg-card p-4">
      <Icon className="h-5 w-5 text-primary" />
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
