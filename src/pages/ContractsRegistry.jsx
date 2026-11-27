import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import SectorInboxPanel from '@/modules/processes/components/SectorInboxPanel';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileSignature, Search, RotateCcw, Workflow, UploadCloud } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  CONTRACT_FINANCIAL_MODEL_LABELS,
  CONTRACT_STATUS_LABELS,
  contractActiveInstrumentLabel,
  suggestedFinancialModel,
} from '@/modules/contracts/config/contractConfig';
import {
  calculateContractFinancialSummary,
  formatBRL,
} from '@/modules/contracts/services/contractFinancials';
import {
  createContractRegistryRecord,
  loadContractRegistryWorkspace,
} from '@/modules/contracts/services/contractRegistryService';
import {
  analyzeContractZip,
  importContractZip,
} from '@/modules/contracts/services/contractZipImportService';

const CONTRACT_LIST_STATE_KEY = 'ethra:contracts:list-state';
const readContractListState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(CONTRACT_LIST_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export default function ContractsRegistry() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const { unitId: activeUnitId } = useActiveUnit();
  const [initialListState] = useState(() => readContractListState());
  const canManage = Boolean(effectiveIsAdmin || hasPermission('contract.manage'));
  const canFinance = Boolean(effectiveIsAdmin || hasPermission('finance.manage'));
  const [contracts, setContracts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [reconciliations, setReconciliations] = useState([]);
  const [addenda, setAddenda] = useState([]);
  const [units, setUnits] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [user, setUser] = useState(null);
  const unit = activeUnitId || '';
  const [status, setStatus] = useState(initialListState.status || '');
  const [year, setYear] = useState(initialListState.year ?? String(new Date().getFullYear()));
  const [search, setSearch] = useState(initialListState.search || '');
  const [category, setCategory] = useState(initialListState.category || '');
  const [financialModel, setFinancialModel] = useState(initialListState.financialModel || '');
  const [expiry, setExpiry] = useState(initialListState.expiry || '');
  const [addendaFilter, setAddendaFilter] = useState(initialListState.addendaFilter || '');
  const [competence, setCompetence] = useState(
    initialListState.competence || new Date().toISOString().slice(0, 7),
  );
  const [showForm, setShowForm] = useState(false);
  const [showZipImport, setShowZipImport] = useState(false);
  const [zipFile, setZipFile] = useState(null);
  const [zipAnalysis, setZipAnalysis] = useState([]);
  const [zipReport, setZipReport] = useState(null);
  const [zipProgress, setZipProgress] = useState(null);
  const [analyzingZip, setAnalyzingZip] = useState(false);
  const [importingZip, setImportingZip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    unit_id: activeUnitId || '',
    process_id: '',
    supplier_id: '',
    supplier_name: '',
    supplier_cnpj: '',
    contract_number: '',
    subject: '',
    category: '',
    contract_type: '',
    signature_date: '',
    start_date: '',
    end_date: '',
    original_value: '',
    monthly_value: '',
    payment_frequency: 'monthly',
    financial_model: 'production_no_ceiling',
    monthly_ceiling: '',
    ceiling_source: '',
    ceiling_notes: '',
    notes: '',
  });

  const load = () =>
    loadContractRegistryWorkspace().then(
      ({ contracts, payments, reconciliations, addenda, units, suppliers, processes, user }) => {
        setContracts(contracts);
        setPayments(payments);
        setReconciliations(reconciliations || []);
        setAddenda(addenda || []);
        setUnits(units);
        setSuppliers(suppliers);
        setProcesses(processes);
        setUser(user);
        setForm((f) => ({
          ...f,
          unit_id: f.unit_id || activeUnitId || '',
        }));
      },
    );
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar os contratos vigentes.'));
  }, []);
  useEffect(() => {
    if (!activeUnitId) return;
    setForm((current) => ({ ...current, unit_id: activeUnitId }));
  }, [activeUnitId]);

  const legacyUnlinkedCount = useMemo(
    () =>
      contracts.filter(
        (contract) =>
          contract.origin_mode === 'legacy' && !String(contract.process_id || '').trim(),
      ).length,
    [contracts],
  );

  const categories = useMemo(
    () =>
      [...new Set(contracts.map((c) => String(c.category || '').trim()).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b, 'pt-BR'),
      ),
    [contracts],
  );
  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR');
  const filtered = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const selectedYear = Number(year || 0);
    return contracts
      .filter((c) => {
        const start = c.start_date ? new Date(`${c.start_date}T00:00:00`).getTime() : null;
        const end = c.end_date ? new Date(`${c.end_date}T00:00:00`).getTime() : null;
        const yearStart = selectedYear ? new Date(selectedYear, 0, 1).getTime() : null;
        const yearEnd = selectedYear ? new Date(selectedYear, 11, 31, 23, 59, 59).getTime() : null;
        const matchesYear =
          !selectedYear ||
          ((start === null || start <= yearEnd) && (end === null || end >= yearStart));
        const haystack = [
          c.contract_number,
          c.supplier_name,
          c.supplier_cnpj,
          c.subject,
          c.category,
          c.contract_type,
          c.source_last_instrument,
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('pt-BR');
        let matchesExpiry = true;
        if (expiry === '30')
          matchesExpiry = end !== null && end >= today && end <= today + 30 * 86400000;
        if (expiry === '60')
          matchesExpiry = end !== null && end >= today && end <= today + 60 * 86400000;
        if (expiry === '90')
          matchesExpiry = end !== null && end >= today && end <= today + 90 * 86400000;
        if (expiry === 'expired') matchesExpiry = end !== null && end < today;
        if (expiry === 'open') matchesExpiry = end === null;
        return (
          (!unit || c.unit_id === unit) &&
          (!status || c.status === status) &&
          matchesYear &&
          (!normalizedSearch || haystack.includes(normalizedSearch)) &&
          (!category || c.category === category) &&
          (!financialModel || c.financial_model === financialModel) &&
          matchesExpiry &&
          (!addendaFilter ||
            (addendaFilter === 'with'
              ? Number(c.source_addenda_count || 0) > 0
              : Number(c.source_addenda_count || 0) === 0))
        );
      })
      .sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
  }, [
    contracts,
    unit,
    status,
    year,
    normalizedSearch,
    category,
    financialModel,
    expiry,
    addendaFilter,
  ]);
  const unitCode = (id) => units.find((u) => u.id === id)?.code || '—';
  const selectedUnitCode = units.find((u) => u.id === unit)?.code || '';
  const isCemabView = selectedUnitCode === 'CEMAB';
  const activeInstrumentFor = (contract) =>
    contractActiveInstrumentLabel(
      contract,
      addenda.filter((row) => row.contract_id === contract.id),
    );
  const monthlySpendFor = (contractId, targetCompetence) => {
    const reconciliation = reconciliations.find(
      (row) => row.contract_id === contractId && row.competence === targetCompetence,
    );
    if (reconciliation) return Number(reconciliation.production_value || 0);
    const payment = payments.find(
      (row) =>
        row.contract_id === contractId &&
        row.competence === targetCompetence &&
        row.status !== 'cancelled',
    );
    return Number(payment?.production_value || payment?.invoice_value || payment?.paid_value || 0);
  };
  const averageRecentSpendFor = (contractId) => {
    const byCompetence = new Map();
    reconciliations
      .filter(
        (row) => row.contract_id === contractId && row.competence && row.competence <= competence,
      )
      .forEach((row) => byCompetence.set(row.competence, Number(row.production_value || 0)));
    payments
      .filter(
        (row) =>
          row.contract_id === contractId &&
          row.competence &&
          row.competence <= competence &&
          row.status !== 'cancelled',
      )
      .forEach((row) => {
        if (!byCompetence.has(row.competence))
          byCompetence.set(
            row.competence,
            Number(row.production_value || row.invoice_value || row.paid_value || 0),
          );
      });
    const values = [...byCompetence.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 6)
      .map(([, value]) => value);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  };

  const chooseSupplier = (id) => {
    const s = suppliers.find((x) => x.id === id);
    setForm((f) => ({
      ...f,
      supplier_id: id,
      supplier_name: s?.legal_name || '',
      supplier_cnpj: s?.cnpj || '',
    }));
  };
  const chooseUnit = (id) => {
    const selected = units.find((u) => u.id === id);
    setForm((f) => ({
      ...f,
      unit_id: id,
      financial_model: suggestedFinancialModel(selected?.code),
      monthly_ceiling:
        suggestedFinancialModel(selected?.code) === 'monthly_ceiling' ? f.monthly_ceiling : '',
    }));
  };
  const chooseProcess = (id) => {
    const p = processes.find((x) => x.id === id);
    setForm((f) => ({
      ...f,
      process_id: id,
      unit_id: p?.unit_id || f.unit_id,
      subject: p?.subject || f.subject,
    }));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!canManage) {
      setError('Seu perfil não possui permissão para cadastrar contratos.');
      return;
    }
    if (!user) return;
    setBusy(true);
    setError('');
    try {
      await createContractRegistryRecord({ form, units, suppliers, processes, user });
      setShowForm(false);
      setForm({
        unit_id: unit || form.unit_id,
        process_id: '',
        supplier_id: '',
        supplier_name: '',
        supplier_cnpj: '',
        contract_number: '',
        subject: '',
        category: '',
        contract_type: '',
        signature_date: '',
        start_date: '',
        end_date: '',
        original_value: '',
        monthly_value: '',
        payment_frequency: 'monthly',
        financial_model: suggestedFinancialModel(
          units.find((u) => u.id === (unit || form.unit_id))?.code,
        ),
        monthly_ceiling: '',
        ceiling_source: '',
        ceiling_notes: '',
        notes: '',
      });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar o contrato.');
    } finally {
      setBusy(false);
    }
  };

  const inspectZip = async (file) => {
    setZipFile(file || null);
    setZipReport(null);
    setZipAnalysis([]);
    setZipProgress(null);
    if (!file) return;
    setAnalyzingZip(true);
    setError('');
    try {
      const analysis = await analyzeContractZip(file, contracts);
      setZipAnalysis(analysis);
    } catch (err) {
      setError(err?.message || 'Não foi possível analisar o ZIP.');
    } finally {
      setAnalyzingZip(false);
    }
  };

  const runZipImport = async () => {
    if (!canManage || !zipFile || !user) return;
    setImportingZip(true);
    setZipReport(null);
    setError('');
    try {
      const report = await importContractZip({
        file: zipFile,
        contracts,
        user,
        onProgress: setZipProgress,
      });
      setZipReport(report);
      await load();
    } catch (err) {
      setError(err?.message || 'Não foi possível importar os PDFs.');
    } finally {
      setImportingZip(false);
      setZipProgress(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('');
    setYear(String(new Date().getFullYear()));
    setCategory('');
    setFinancialModel('');
    setExpiry('');
    setAddendaFilter('');
  };
  const activeFilterCount =
    [search, status, category, financialModel, expiry, addendaFilter].filter(Boolean).length +
    (year !== String(new Date().getFullYear()) ? 1 : 0);
  const zipMatched = zipAnalysis.filter((row) => row.contract).length;
  const zipAmbiguous = zipAnalysis.filter((row) => !row.contract && row.ambiguous?.length).length;
  const zipUnmatched = zipAnalysis.filter((row) => !row.contract && !row.ambiguous?.length).length;
  const zipContracts = new Set(
    zipAnalysis.filter((row) => row.contract).map((row) => row.contract.id),
  ).size;
  const listPage = usePagination(
    filtered,
    `${unit}:${status}:${year}:${search}:${category}:${financialModel}:${expiry}:${addendaFilter}`,
    15,
    initialListState.page || 1,
  );
  useEffect(() => {
    try {
      sessionStorage.setItem(
        CONTRACT_LIST_STATE_KEY,
        JSON.stringify({
          unit,
          status,
          year,
          search,
          category,
          financialModel,
          expiry,
          addendaFilter,
          competence,
          page: listPage.page,
        }),
      );
    } catch {
      // A tela continua funcional sem sessionStorage.
    }
  }, [
    unit,
    status,
    year,
    search,
    category,
    financialModel,
    expiry,
    addendaFilter,
    competence,
    listPage.page,
  ]);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Gestão contratual"
        title="Contratos vigentes"
        description={
          isCemabView
            ? 'Controle contratual do CEMAB com foco em gasto mensal realizado, faturamento por competência e instrumento vigente.'
            : 'Instrumentos formalizados, vigência, documentos, termos aditivos e regras financeiras por unidade.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/contratos/processos">
                <Workflow className="mr-2 h-4 w-4" />
                Processos de contratação
              </Link>
            </Button>
            {canFinance && (
              <Button variant="outline" asChild>
                <Link to="/financeiro">Painel financeiro</Link>
              </Button>
            )}
            {canManage && (
              <Button variant="outline" onClick={() => setShowZipImport(true)}>
                <UploadCloud className="mr-2 h-4 w-4" />
                Importar PDFs do ZIP
              </Button>
            )}
            {canManage ? (
              <Button asChild>
                <Link to="/protocolos/novo?type=contracting">
                  <Workflow className="mr-2 h-4 w-4" />
                  Nova contratação
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <SectorInboxPanel
        sectorKeys={['contracts']}
        title="Caixa de entrada — Contratos"
        followType="contracting"
      />
      {legacyUnlinkedCount > 0 && (
        <div className="status-warning mb-5 rounded-xl border p-4 text-sm leading-6">
          <strong>
            {legacyUnlinkedCount} contrato(s) histórico(s) importado(s) sem Protocolo de origem.
          </strong>{' '}
          Eles foram marcados como <strong>legado</strong> e continuam operáveis, mas não são
          tratados como fluxo regular do ETHRA. Novos contratos só podem nascer de Protocolo de
          Contratação; não será criado protocolo retroativo fictício para esses registros.
        </div>
      )}
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {canManage && (
        <TaskDrawer
          open={showZipImport}
          onOpenChange={(next) => {
            setShowZipImport(next);
            if (!next && !importingZip) {
              setZipFile(null);
              setZipAnalysis([]);
              setZipReport(null);
              setZipProgress(null);
            }
          }}
          title="Importar PDFs dos contratos pelo ZIP"
          busy={importingZip}
        >
          <div className="space-y-4">
            <div className="rounded-xl border bg-muted/20 p-4 text-sm leading-6 text-muted-foreground">
              Selecione a pasta compactada do CEMAB. O ETHRA lê o ZIP localmente, identifica o
              número do contrato e a contratada, envia cada PDF para o armazenamento privado e
              vincula o arquivo ao contrato correspondente. Arquivos sem correspondência inequívoca
              não são anexados automaticamente.
            </div>
            <label className="block text-sm font-medium">
              ZIP dos contratos
              <input
                type="file"
                accept="application/zip,.zip"
                disabled={importingZip}
                onChange={(event) => inspectZip(event.target.files?.[0] || null)}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            {analyzingZip && (
              <p className="text-sm text-muted-foreground">Analisando estrutura do ZIP...</p>
            )}
            {zipFile && !analyzingZip && (
              <div className="grid gap-3 sm:grid-cols-4">
                <ZipMetric label="PDFs reconhecidos" value={zipMatched} />
                <ZipMetric label="Contratos alcançados" value={zipContracts} />
                <ZipMetric label="Ambíguos" value={zipAmbiguous} />
                <ZipMetric label="Sem correspondência" value={zipUnmatched} />
              </div>
            )}
            {zipAnalysis.length > 0 && (
              <div className="max-h-72 overflow-auto rounded-xl border">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="sticky top-0 bg-muted/80">
                    <tr>
                      <th className="px-3 py-2">Arquivo</th>
                      <th className="px-3 py-2">Contrato</th>
                      <th className="px-3 py-2">Correspondência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {zipAnalysis.slice(0, 150).map((row) => (
                      <tr key={row.path} className="border-t align-top">
                        <td className="max-w-md break-words px-3 py-2">{row.fileName}</td>
                        <td className="px-3 py-2 font-medium">
                          {row.contract
                            ? `${row.contract.contract_number} · ${row.contract.supplier_name}`
                            : '—'}
                        </td>
                        <td
                          className={`px-3 py-2 ${row.contract ? 'text-emerald-700' : row.ambiguous?.length ? 'text-amber-700' : 'text-muted-foreground'}`}
                        >
                          {row.contract ? row.reason : row.reason || 'Ignorado'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {zipAnalysis.length > 150 && (
                  <p className="border-t p-3 text-xs text-muted-foreground">
                    Exibindo 150 de {zipAnalysis.length} PDFs analisados. Todos serão considerados
                    na importação.
                  </p>
                )}
              </div>
            )}
            {zipProgress && importingZip && (
              <div className="rounded-xl border bg-primary/5 p-4 text-sm">
                <p className="font-semibold">
                  Enviando {zipProgress.current} de {zipProgress.total}
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {zipProgress.contract?.contract_number} · {zipProgress.fileName}
                </p>
              </div>
            )}
            {zipReport && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm text-emerald-950">
                <p className="font-semibold">Importação concluída</p>
                <p className="mt-1">
                  {zipReport.imported.length} PDF(s) anexado(s) · {zipReport.skipped.length}{' '}
                  ignorado(s) · {zipReport.ambiguous.length} ambíguo(s) · {zipReport.errors.length}{' '}
                  erro(s).
                </p>
                {zipReport.errors.length > 0 && (
                  <p className="mt-2 text-xs">
                    Os arquivos com erro não foram vinculados; você pode executar novamente sem
                    duplicar os que já foram enviados.
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button
                variant="outline"
                type="button"
                disabled={importingZip}
                onClick={() => setShowZipImport(false)}
              >
                Fechar
              </Button>
              <Button
                type="button"
                disabled={!zipFile || analyzingZip || importingZip || zipMatched === 0}
                onClick={runZipImport}
              >
                <UploadCloud className="mr-2 h-4 w-4" />
                {importingZip ? 'Enviando PDFs...' : `Importar ${zipMatched || ''} PDF(s)`}
              </Button>
            </div>
          </div>
        </TaskDrawer>
      )}
      {canManage && (
        <TaskDrawer
          open={showForm}
          onOpenChange={setShowForm}
          title="Cadastrar contrato"
          busy={busy}
        >
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <form onSubmit={save} className="mb-6 rounded-xl border bg-card p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-lg brand-gradient-soft p-2">
                <FileSignature className="h-5 w-5 text-[#1689b9]" />
              </div>
              <div>
                <h2 className="font-heading text-lg font-semibold">
                  Cadastrar instrumento formalizado
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Pode ser vinculado a um processo da plataforma ou utilizado para incorporar
                  contratos já existentes.
                </p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-medium">
                Unidade
                <select
                  required
                  value={form.unit_id}
                  onChange={(e) => chooseUnit(e.target.value)}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                >
                  <option value="">Selecione</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                Processo de origem (opcional)
                <select
                  value={form.process_id}
                  onChange={(e) => chooseProcess(e.target.value)}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                >
                  <option value="">Contrato legado / sem processo vinculado</option>
                  {processes
                    .filter((p) => !form.unit_id || p.unit_id === form.unit_id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.protocol_number} — {p.subject}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Fornecedor cadastrado
                <select
                  value={form.supplier_id}
                  onChange={(e) => chooseSupplier(e.target.value)}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                >
                  <option value="">Informar manualmente</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.legal_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Razão social
                <input
                  required
                  value={form.supplier_name}
                  onChange={(e) =>
                    setForm({ ...form, supplier_name: e.target.value, supplier_id: '' })
                  }
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                CNPJ
                <input
                  required
                  value={form.supplier_cnpj}
                  onChange={(e) => setForm({ ...form, supplier_cnpj: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Número do contrato
                <input
                  required
                  value={form.contract_number}
                  onChange={(e) => setForm({ ...form, contract_number: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                  placeholder="Ex.: 032-2026"
                />
              </label>
              <label className="text-sm font-medium lg:col-span-2">
                Objeto
                <input
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Categoria
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Tipo
                <input
                  value={form.contract_type}
                  onChange={(e) => setForm({ ...form, contract_type: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                  placeholder="Ex.: prestação de serviços"
                />
              </label>
              <label className="text-sm font-medium">
                Data de assinatura
                <input
                  type="date"
                  value={form.signature_date}
                  onChange={(e) => setForm({ ...form, signature_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Início da vigência
                <input
                  required
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Fim da vigência
                <input
                  required
                  type="date"
                  value={form.end_date}
                  onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Valor global (R$)
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.original_value}
                  onChange={(e) => setForm({ ...form, original_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Valor mensal (R$)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.monthly_value}
                  onChange={(e) => setForm({ ...form, monthly_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
              <label className="text-sm font-medium">
                Pagamento
                <select
                  value={form.payment_frequency}
                  onChange={(e) => setForm({ ...form, payment_frequency: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                >
                  <option value="monthly">Mensal</option>
                  <option value="bimonthly">Bimestral</option>
                  <option value="quarterly">Trimestral</option>
                  <option value="annual">Anual</option>
                  <option value="on_demand">Sob demanda</option>
                  <option value="other">Outro</option>
                </select>
              </label>
              <div className="lg:col-span-3 rounded-xl border bg-muted/20 p-4">
                <p className="text-sm font-semibold">Regra financeira do contrato</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  O ETHRA sugere CEMAB como produção sem teto e HMIAB como produção com teto mensal.
                  A regra fica salva no contrato e pode ser conferida antes do cadastro.
                </p>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  <label className="text-sm font-medium">
                    Modelo
                    <select
                      value={form.financial_model}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          financial_model: e.target.value,
                          monthly_ceiling:
                            e.target.value === 'monthly_ceiling' ? form.monthly_ceiling : '',
                        })
                      }
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                    >
                      {Object.entries(CONTRACT_FINANCIAL_MODEL_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {form.financial_model === 'monthly_ceiling' && (
                    <label className="text-sm font-medium">
                      Teto mensal (R$)
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.monthly_ceiling}
                        onChange={(e) => setForm({ ...form, monthly_ceiling: e.target.value })}
                        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                      />
                    </label>
                  )}
                  {form.financial_model === 'monthly_ceiling' && (
                    <label className="text-sm font-medium">
                      Origem do teto
                      <input
                        value={form.ceiling_source}
                        onChange={(e) => setForm({ ...form, ceiling_source: e.target.value })}
                        placeholder="Ex.: Termo de Colaboração / SMS Rio Verde"
                        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                      />
                    </label>
                  )}
                </div>
                {form.financial_model === 'monthly_ceiling' && (
                  <label className="mt-3 block text-sm font-medium">
                    Observação sobre o teto / extrapolação
                    <input
                      value={form.ceiling_notes}
                      onChange={(e) => setForm({ ...form, ceiling_notes: e.target.value })}
                      placeholder="O excedente é sinalizado para conferência e não bloqueia a produção."
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                    />
                  </label>
                )}
              </div>
              <label className="text-sm font-medium lg:col-span-3">
                Observações
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end border-t pt-4">
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Cadastrar contrato'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}

      <section className="mb-5 rounded-xl border bg-card p-4" aria-label="Filtros de contratos">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-lg border bg-background pl-10 pr-3 text-sm"
              placeholder="Buscar contrato, empresa, CNPJ, objeto ou categoria..."
              aria-label="Buscar contratos"
            />
          </div>
          <div className="flex items-center justify-between gap-3 lg:justify-end">
            <span className="text-sm font-medium text-muted-foreground">
              {filtered.length} de {contracts.length} contrato(s)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              disabled={!activeFilterCount}
            >
              <RotateCcw className="mr-2 h-3.5 w-3.5" />
              Limpar filtros{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </Button>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <ActiveUnitSummary />
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por ano de vigência"
          >
            <option value="">Qualquer ano</option>
            {[2025, 2026, 2027, 2028, 2029, 2030, 2031].map((y) => (
              <option key={y} value={y}>
                Vigente em {y}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por status"
          >
            <option value="">Todos os status</option>
            {Object.entries(CONTRACT_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por categoria"
          >
            <option value="">Todas as categorias</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <select
            value={financialModel}
            onChange={(e) => setFinancialModel(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por regra financeira"
          >
            <option value="">Todas as regras financeiras</option>
            {Object.entries(CONTRACT_FINANCIAL_MODEL_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por vencimento"
          >
            <option value="">Qualquer vencimento</option>
            <option value="30">Vence em até 30 dias</option>
            <option value="60">Vence em até 60 dias</option>
            <option value="90">Vence em até 90 dias</option>
            <option value="expired">Prazo já vencido</option>
            <option value="open">Prazo indeterminado / por marco</option>
          </select>
          <select
            value={addendaFilter}
            onChange={(e) => setAddendaFilter(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2.5 text-sm"
            aria-label="Filtrar por aditivos"
          >
            <option value="">Com ou sem aditivo</option>
            <option value="with">Possui aditivo</option>
            <option value="without">Sem aditivo informado</option>
          </select>
        </div>
      </section>
      {isCemabView && (
        <section className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold">CEMAB • acompanhamento sem teto contratual</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                A leitura principal é o gasto efetivamente apurado no Faturamento em cada
                competência. A média usa até as 6 competências mais recentes já carregadas e não
                funciona como limite.
              </p>
            </div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Competência de análise
              <input
                type="month"
                value={competence}
                onChange={(e) => setCompetence(e.target.value)}
                className="mt-1 block h-10 rounded-lg border bg-background px-3 text-sm font-normal normal-case"
              />
            </label>
          </div>
        </section>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1260px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3">Contrato</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Contratada</th>
                <th className="px-4 py-3">Vigência</th>
                <th className="px-4 py-3">Instrumento vigente</th>
                {isCemabView ? (
                  <>
                    <th className="px-4 py-3">Gasto {competence.split('-').reverse().join('/')}</th>
                    <th className="px-4 py-3">Média recente</th>
                    <th className="px-4 py-3">Pago acumulado</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3">Valor atual</th>
                    <th className="px-4 py-3">
                      {selectedUnitCode === 'HMIAB' ? 'Liquidado' : 'Pago'}
                    </th>
                    <th className="px-4 py-3">Regra financeira</th>
                  </>
                )}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum contrato cadastrado neste filtro.
                  </td>
                </tr>
              ) : (
                listPage.rows.map((c) => {
                  const financial = calculateContractFinancialSummary(
                    c,
                    payments.filter((p) => p.contract_id === c.id),
                  );
                  const monthlySpend = monthlySpendFor(c.id, competence);
                  const averageSpend = averageRecentSpendFor(c.id);
                  return (
                    <tr key={c.id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{c.contract_number}</p>
                        <p className="mt-0.5 max-w-sm break-words text-xs leading-4 text-muted-foreground">
                          {c.subject}
                        </p>
                      </td>
                      <td className="px-4 py-3">{unitCode(c.unit_id)}</td>
                      <td className="px-4 py-3">{c.supplier_name}</td>
                      <td className="px-4 py-3">
                        {c.start_date
                          ? new Date(`${c.start_date}T00:00:00`).toLocaleDateString('pt-BR')
                          : '—'}{' '}
                        →{' '}
                        {c.end_date
                          ? new Date(`${c.end_date}T00:00:00`).toLocaleDateString('pt-BR')
                          : 'indeterminado / por marco'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge className="border-sky-200 bg-sky-50 text-sky-800">
                          {activeInstrumentFor(c)}
                        </StatusBadge>
                      </td>
                      {isCemabView ? (
                        <>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{formatBRL(monthlySpend)}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {monthlySpend > 0
                                ? 'Apurado na competência'
                                : 'Sem produção carregada'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium">{formatBRL(averageSpend)}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Até 6 competências • referência, não teto
                            </p>
                          </td>
                          <td className="px-4 py-3">{formatBRL(financial.totalPaid)}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3 font-medium">{formatBRL(c.current_value)}</td>
                          <td className="px-4 py-3">
                            {formatBRL(
                              selectedUnitCode === 'HMIAB'
                                ? financial.totalInvoiced
                                : financial.totalPaid,
                            )}
                          </td>
                          <td className="px-4 py-3 font-semibold text-emerald-700">
                            {financial.hasCeiling
                              ? `Teto ${formatBRL(c.monthly_ceiling)}/mês`
                              : 'Produção sem teto'}
                          </td>
                        </>
                      )}
                      <td className="px-4 py-3">
                        <StatusBadge>{CONTRACT_STATUS_LABELS[c.status] || c.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="ghost" asChild>
                          <Link to={`/contratos/vigentes/${c.id}`}>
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
          <PageNavigation {...listPage} />
        </div>
      </div>
    </div>
  );
}

function ZipMetric({ label, value }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <p className="text-lg font-semibold">{Number(value || 0).toLocaleString('pt-BR')}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
