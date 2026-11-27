import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  findSupplierByCnpj,
  formatCnpj,
  getOfficialCnpjStatus,
  isValidCnpj,
  loadSupplierWorkspace,
  lookupOfficialCnpj,
  normalizeCnpj,
  saveSupplierRecord,
  supplierPayloadFromRegistry,
} from '@/modules/suppliers/services/supplierService';
import {
  SUPPLIER_REGISTRY_STATUS_LABELS,
  SUPPLIER_SCOPE_LABELS,
} from '@/modules/suppliers/config/supplierConfig';

const SUPPLIER_LIST_STATE_KEY = 'ethra:suppliers:list-state';
const readSupplierListState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SUPPLIER_LIST_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

const emptyForm = {
  cnpj: '',
  legal_name: '',
  trade_name: '',
  representative_name: '',
  email: '',
  phone: '',
  address: '',
  category: '',
  service_type: '',
  professional_council: '',
  business_scopes: [],
  registration_status: '',
  registration_status_code: '',
  registration_status_date: '',
  opening_date: '',
  legal_nature_code: '',
  legal_nature_description: '',
  main_cnae_code: '',
  main_cnae_description: '',
  registry_source: 'manual',
  registry_lookup_status: 'pending',
};

export default function Suppliers() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const { unitId: selectedUnitId } = useActiveUnit();
  const canManage = Boolean(effectiveIsAdmin || hasPermission('supplier.manage'));
  const [initialListState] = useState(() => readSupplierListState());
  const [suppliers, setSuppliers] = useState([]),
    [links, setLinks] = useState([]),
    [units, setUnits] = useState([]),
    [q, setQ] = useState(initialListState.q || ''),
    [scope, setScope] = useState(initialListState.scope || ''),
    [status, setStatus] = useState(initialListState.status ?? 'active');
  const [showForm, setShowForm] = useState(false),
    [form, setForm] = useState(emptyForm),
    [lookupBusy, setLookupBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [registryIntegration, setRegistryIntegration] = useState({
    checked: false,
    configured: false,
    provider: 'cnpj_ws',
    provider_label: 'Consulta pública de CNPJ',
    official_configured: false,
    environment: 'public',
  });
  const [lastLookupCnpj, setLastLookupCnpj] = useState('');

  const load = () =>
    loadSupplierWorkspace().then(({ suppliers, links, units }) => {
      setSuppliers(suppliers);
      setLinks(links);
      setUnits(units);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar o cadastro de fornecedores.'));
    getOfficialCnpjStatus().then((s) =>
      setRegistryIntegration({
        checked: true,
        configured: Boolean(s?.configured),
        provider: s?.provider || 'cnpj_ws',
        provider_label: s?.provider_label || 'Consulta pública de CNPJ',
        official_configured: Boolean(s?.official_configured),
        environment: s?.environment || 'public',
      }),
    );
  }, []);
  const selectedUnit = units.find((u) => u.id === selectedUnitId);
  const organizationId = selectedUnit?.organization_id || user?.organization_id || '';
  const scopedSuppliers = useMemo(
    () => suppliers.filter((s) => !organizationId || s.organization_id === organizationId),
    [suppliers, organizationId],
  );
  const scopedLinks = useMemo(
    () => links.filter((l) => !organizationId || l.organization_id === organizationId),
    [links, organizationId],
  );

  const filtered = useMemo(
    () =>
      scopedSuppliers
        .filter((s) => {
          const text =
            `${s.legal_name || ''} ${s.trade_name || ''} ${s.cnpj || ''} ${s.city || ''} ${s.main_cnae_description || ''}`.toLowerCase();
          return (
            (!q || text.includes(q.toLowerCase())) &&
            (!status || s.status === status) &&
            (!scope || (s.business_scopes || []).includes(scope))
          );
        })
        .sort((a, b) => (a.legal_name || '').localeCompare(b.legal_name || '')),
    [scopedSuppliers, q, status, scope],
  );

  const supplierLinks = (id) =>
    scopedLinks.filter((l) => l.supplier_id === id && l.status !== 'inactive');
  const orphanSuppliers = scopedSuppliers.filter(
    (supplier) => supplierLinks(supplier.id).length === 0,
  );
  const legacyOrphanCount = orphanSuppliers.filter(
    (supplier) => supplier.created_from_module === 'legacy',
  ).length;
  const unexpectedOrphanCount = orphanSuppliers.length - legacyOrphanCount;
  const toggleScope = (value) =>
    setForm((f) => ({
      ...f,
      business_scopes: f.business_scopes.includes(value)
        ? f.business_scopes.filter((x) => x !== value)
        : [...f.business_scopes, value],
    }));

  const lookup = async (cnpjValue = form.cnpj, { force = false, silent = false } = {}) => {
    const normalized = normalizeCnpj(cnpjValue);
    if (!isValidCnpj(normalized)) {
      if (!silent) setError('Informe um CNPJ válido para consultar a Receita Federal.');
      return;
    }
    if (!force && normalized === lastLookupCnpj) return;
    setLastLookupCnpj(normalized);
    setError('');
    if (!silent) setNotice('');
    setLookupBusy(true);
    try {
      if (!organizationId)
        throw new Error(
          'Selecione uma unidade vinculada a uma organização antes de consultar o CNPJ.',
        );
      const existing = await findSupplierByCnpj({ organizationId, cnpj: normalized });
      if (existing) {
        setForm((f) => ({
          ...f,
          cnpj: existing.cnpj || normalized,
          legal_name: existing.legal_name || '',
          trade_name: existing.trade_name || '',
          representative_name: existing.representative_name || '',
          email: existing.email || '',
          phone: existing.phone || '',
          address: existing.address || '',
          category: existing.category || '',
          service_type: existing.service_type || '',
          professional_council: existing.professional_council || '',
          business_scopes: existing.business_scopes || f.business_scopes || [],
          registration_status: existing.registration_status || '',
          registration_status_code: existing.registration_status_code || '',
          registration_status_date: existing.registration_status_date || '',
          opening_date: existing.opening_date || '',
          legal_nature_code: existing.legal_nature_code || '',
          legal_nature_description: existing.legal_nature_description || '',
          main_cnae_code: existing.main_cnae_code || '',
          main_cnae_description: existing.main_cnae_description || '',
          registry_source: existing.registry_source || 'manual',
          registry_lookup_status: existing.registry_lookup_status || 'pending',
        }));
        setNotice(
          'CNPJ já localizado na base ETHRA. Os dados existentes foram carregados para evitar cadastro duplicado.',
        );
        if (existing.registry_lookup_status === 'verified') return;
      }
      const data = await lookupOfficialCnpj(normalized);
      setRegistryIntegration((s) => ({
        ...s,
        checked: true,
        configured: true,
        provider: data?.provider || s.provider,
        provider_label: data?.provider_label || s.provider_label,
        official_configured: data?.provider === 'receita_serpro' || s.official_configured,
        environment: data?.environment || s.environment,
      }));
      setForm((f) => ({
        ...f,
        ...supplierPayloadFromRegistry(data, user, organizationId, f),
        business_scopes: f.business_scopes || [],
      }));
      setNotice(
        data?.provider === 'receita_serpro'
          ? 'Dados preenchidos automaticamente pela consulta oficial Receita Federal/SERPRO.'
          : `Dados preenchidos automaticamente por ${data?.provider_label || 'fonte pública de CNPJ'}.`,
      );
    } catch (err) {
      if (err.code === 'CNPJ_LOOKUP_NOT_CONFIGURED') {
        setRegistryIntegration((s) => ({ ...s, checked: true, configured: false }));
        setForm((f) => ({ ...f, registry_lookup_status: 'not_configured' }));
        setNotice(
          'A consulta automática está temporariamente indisponível. O cadastro manual continua disponível.',
        );
      } else setError(err.message || 'Não foi possível consultar o CNPJ.');
    } finally {
      setLookupBusy(false);
    }
  };

  useEffect(() => {
    if (!showForm || !organizationId || lookupBusy) return;
    const normalized = normalizeCnpj(form.cnpj);
    if (!isValidCnpj(normalized) || normalized === lastLookupCnpj) return;
    const timer = window.setTimeout(() => lookup(normalized, { silent: true }), 650);
    return () => window.clearTimeout(timer);
  }, [form.cnpj, showForm, organizationId, lastLookupCnpj]);

  const save = async (e) => {
    e.preventDefault();
    if (!canManage || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await saveSupplierRecord({ organizationId, form, user });
      setForm(emptyForm);
      setShowForm(false);
      setNotice(
        result.updated
          ? 'Fornecedor atualizado sem criar duplicidade de CNPJ.'
          : 'Fornecedor cadastrado.',
      );
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o fornecedor.');
    } finally {
      setBusy(false);
    }
  };

  const listPage = usePagination(
    filtered,
    `${q}:${scope}:${status}`,
    15,
    initialListState.page || 1,
  );
  const persistListState = (page = listPage.page) => {
    try {
      sessionStorage.setItem(SUPPLIER_LIST_STATE_KEY, JSON.stringify({ q, scope, status, page }));
    } catch {
      /* A lista continua funcional mesmo sem sessionStorage. */
    }
  };
  useEffect(() => {
    persistListState(listPage.page);
  }, [q, scope, status, listPage.page]);
  const changeListPage = (page) => {
    persistListState(page);
    listPage.onPageChange(page);
  };
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Base institucional"
        title="Fornecedores"
        description="Cadastro único de empresas utilizadas em Compras e Contratos, com histórico de vínculos e dados cadastrais do CNPJ."
        action={
          canManage ? (
            <Button onClick={() => setShowForm((v) => !v)}>
              {showForm ? (
                <>
                  <X className="mr-2 h-4 w-4" />
                  Fechar
                </>
              ) : (
                <>
                  <Plus className="mr-2 h-4 w-4" />
                  Consultar / atualizar
                </>
              )}
            </Button>
          ) : null
        }
      />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm text-foreground">
          {notice}
        </div>
      )}
      {legacyOrphanCount > 0 && (
        <div className="status-warning mb-4 rounded-xl border p-3 text-sm leading-6">
          <strong>{legacyOrphanCount} fornecedor(es) legado(s) sem vínculo rastreável.</strong> Eles
          permanecem disponíveis apenas para revisão histórica; o ETHRA não inventa Compra,
          Contratação ou Contrato retroativo para corrigir a base.
        </div>
      )}
      {unexpectedOrphanCount > 0 && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          <strong>{unexpectedOrphanCount} inconsistência(s) de vínculo detectada(s).</strong> Novos
          fornecedores devem possuir origem processual.
        </div>
      )}

      {canManage && (
        <TaskDrawer
          open={showForm}
          onOpenChange={setShowForm}
          title="Consultar / atualizar fornecedor"
          busy={busy}
        >
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <form onSubmit={save} className="mb-6 rounded-xl border bg-card p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-lg brand-gradient-soft p-2">
                <Building2 className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading text-lg font-semibold">Manutenção do fornecedor</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Esta tela mantém fornecedores já existentes.{' '}
                  <strong>Novos fornecedores não nascem avulsos:</strong> eles são
                  criados/vinculados a partir de uma Compra ou Contratação. Informe o CNPJ para
                  localizar e atualizar o cadastro. Quando ele estiver válido, o ETHRA consulta
                  automaticamente uma fonte cadastral pública. A integração oficial SERPRO continua
                  suportada como opção futura.
                </p>
              </div>
            </div>
            <div
              className={`mt-5 flex items-start gap-3 rounded-xl border p-3.5 text-sm ${registryIntegration.configured ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/55'}`}
            >
              <ShieldCheck
                className={`mt-0.5 h-4 w-4 shrink-0 ${registryIntegration.configured ? 'text-emerald-700' : 'text-amber-700'}`}
              />
              <div className="min-w-0">
                <p className="font-semibold">{registryIntegration.provider_label}</p>
                <p className="mt-0.5 break-words text-xs leading-5 text-muted-foreground">
                  {registryIntegration.configured
                    ? `${registryIntegration.official_configured ? 'Fonte oficial SERPRO ativa.' : 'Consulta pública gratuita ativa.'} O preenchimento do CNPJ dispara a busca automática${registryIntegration.official_configured ? '' : '; em indisponibilidade do CNPJ.ws, o backend tenta a BrasilAPI como contingência'}.`
                    : 'Consulta automática temporariamente indisponível. O cadastro manual permanece liberado.'}
                </p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-medium lg:col-span-2">
                CNPJ
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    required
                    value={form.cnpj}
                    onChange={(e) => {
                      setForm({ ...form, cnpj: e.target.value });
                      if (normalizeCnpj(e.target.value) !== lastLookupCnpj) setNotice('');
                    }}
                    onBlur={() => lookup(form.cnpj, { silent: true })}
                    placeholder="CNPJ numérico ou alfanumérico"
                    className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2.5 font-normal"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={lookupBusy || !isValidCnpj(form.cnpj)}
                    onClick={() => lookup(form.cnpj, { force: true })}
                  >
                    <Database className="mr-1.5 h-4 w-4" />
                    {lookupBusy ? 'Consultando CNPJ...' : 'Reconsultar CNPJ'}
                  </Button>
                </div>
                <p className="mt-1.5 text-[11px] font-normal leading-4 text-muted-foreground">
                  Consulta automática após o CNPJ válido. Se o fornecedor já existir no ETHRA, os
                  dados cadastrados são reaproveitados e a duplicidade é evitada.
                </p>
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                Razão social
                <input
                  required
                  value={form.legal_name}
                  onChange={(e) => setForm({ ...form, legal_name: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Nome fantasia
                <input
                  value={form.trade_name}
                  onChange={(e) => setForm({ ...form, trade_name: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Situação cadastral
                <input
                  value={form.registration_status}
                  onChange={(e) => setForm({ ...form, registration_status: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Abertura
                <input
                  type="date"
                  value={form.opening_date || ''}
                  onChange={(e) => setForm({ ...form, opening_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                CNAE principal
                <input
                  value={form.main_cnae_description}
                  onChange={(e) => setForm({ ...form, main_cnae_description: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Código CNAE
                <input
                  value={form.main_cnae_code}
                  onChange={(e) => setForm({ ...form, main_cnae_code: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                Endereço
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Telefone
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                E-mail
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Representante / contato
                <input
                  value={form.representative_name}
                  onChange={(e) => setForm({ ...form, representative_name: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Categoria interna
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Ex.: medicamentos, manutenção"
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                Serviço / fornecimento
                <input
                  value={form.service_type}
                  onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <div className="lg:col-span-3">
                <p className="text-sm font-medium">Vinculação operacional</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {Object.entries(SUPPLIER_SCOPE_LABELS).map(([value, label]) => (
                    <label
                      key={value}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${form.business_scopes.includes(value) ? 'border-primary/30 bg-primary/5' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={form.business_scopes.includes(value)}
                        onChange={() => toggleScope(value)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Um mesmo fornecedor pode atuar em Compras, Contratos ou nos dois módulos.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between border-t pt-4">
              <div className="text-xs text-muted-foreground">
                {form.registry_lookup_status === 'verified' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {form.registry_source === 'receita_serpro'
                      ? 'Consulta oficial realizada'
                      : 'Consulta cadastral realizada'}
                  </span>
                ) : (
                  SUPPLIER_REGISTRY_STATUS_LABELS[form.registry_lookup_status]
                )}
              </div>
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Salvar fornecedor'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}

      <div className="mb-5 grid gap-3 md:grid-cols-4">
        <label className="relative md:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar razão social, fantasia, CNPJ ou CNAE"
            className="w-full rounded-lg border bg-background py-2.5 pl-9 pr-3 text-sm"
          />
        </label>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="rounded-lg border bg-background px-3 py-2.5 text-sm"
        >
          <option value="">Compras e Contratos</option>
          <option value="purchase">Compras</option>
          <option value="contracting">Contratos</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border bg-background px-3 py-2.5 text-sm"
        >
          <option value="active">Ativos</option>
          <option value="inactive">Inativos</option>
          <option value="">Todos</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3">Fornecedor</th>
                <th className="px-4 py-3">CNPJ</th>
                <th className="px-4 py-3">Vínculo</th>
                <th className="px-4 py-3">Fonte cadastral</th>
                <th className="px-4 py-3">Histórico</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum fornecedor encontrado.
                  </td>
                </tr>
              ) : (
                listPage.rows.map((s) => {
                  const sl = supplierLinks(s.id);
                  const purchaseCount = sl.filter((l) => l.process_type === 'purchase').length;
                  const contractCount = sl.filter((l) => l.process_type === 'contracting').length;
                  return (
                    <tr key={s.id} className="border-t hover:bg-muted/20">
                      <td className="max-w-sm px-4 py-3">
                        <p className="break-words font-semibold leading-5">{s.legal_name}</p>
                        {s.trade_name && (
                          <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                            {s.trade_name}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">{formatCnpj(s.cnpj)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {sl.length ? (
                            <>
                              {purchaseCount > 0 && (
                                <span className="rounded-full border bg-background px-2 py-0.5 text-[10px] font-semibold">
                                  Compras
                                </span>
                              )}
                              {contractCount > 0 && (
                                <span className="rounded-full border bg-background px-2 py-0.5 text-[10px] font-semibold">
                                  Contratos
                                </span>
                              )}
                            </>
                          ) : s.created_from_module === 'legacy' ? (
                            <span className="status-warning rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                              Legado sem vínculo — revisar
                            </span>
                          ) : (
                            <span className="rounded-full border border-destructive/30 bg-destructive/5 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                              Inconsistência — sem vínculo
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <RegistryBadge supplier={s} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs text-muted-foreground">
                          {purchaseCount} compra(s) • {contractCount} contrato(s)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="ghost" asChild>
                          <Link
                            to={`/fornecedores/${s.id}`}
                            onClick={() => persistListState(listPage.page)}
                          >
                            Abrir <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-3">
          <PageNavigation {...listPage} onPageChange={changeListPage} />
        </div>
      </div>
    </div>
  );
}

function RegistryBadge({ supplier }) {
  const verified = supplier.registry_lookup_status === 'verified';
  const source =
    {
      receita_serpro: 'SERPRO oficial',
      cnpj_ws: 'CNPJ.ws',
      brasilapi: 'BrasilAPI',
      manual: 'Manual',
      legacy: 'Legado',
    }[supplier.registry_source] || 'Cadastro';
  return (
    <div>
      <StatusBadge
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${verified ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'bg-muted/30 text-muted-foreground'}`}
      >
        {verified ? <ShieldCheck className="h-3 w-3" /> : null}
        {verified
          ? source
          : SUPPLIER_REGISTRY_STATUS_LABELS[supplier.registry_lookup_status] || 'Pendente'}
      </StatusBadge>
      {supplier.registration_status && (
        <p className="mt-1 text-[11px] text-muted-foreground">{supplier.registration_status}</p>
      )}
    </div>
  );
}
