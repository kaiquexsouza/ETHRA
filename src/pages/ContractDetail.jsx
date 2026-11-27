import StatusBadge from '@/components/common/StatusBadge';
import WorkspaceTabs, { WorkspaceTab } from '@/components/common/WorkspaceTabs';
import TaskDrawer from '@/components/common/TaskDrawer';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Banknote,
  ExternalLink,
  FilePlus2,
  FileSignature,
  FileX2,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  TrendingUp,
  WalletCards,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import BackButton from '@/components/common/BackButton';
import { Button } from '@/components/ui/button';
import { openPrivateFile, uploadPrivatePdf } from '@/lib/privateFiles';
import { daysUntil, deadlineLabel } from '@/lib/deadlines';
import { useAuth } from '@/lib/AuthContext';
import {
  ADDENDUM_TYPE_LABELS,
  CONTRACT_STATUS_LABELS,
  CONTRACT_FINANCIAL_MODEL_LABELS,
  PAYMENT_FREQUENCY_LABELS,
  PAYMENT_STATUS_LABELS,
  contractActiveInstrumentLabel,
} from '@/modules/contracts/config/contractConfig';
import {
  calculateContractFinancialSummary,
  formatBRL,
} from '@/modules/contracts/services/contractFinancials';
import {
  buildContractFinancialHealth,
  contractHealthLabel,
} from '@/modules/contracts/services/contractHealth';
import {
  registerContractAddendum,
  terminateContract,
  updateContractRecord,
} from '@/modules/contracts/services/contractLifecycleService';
import { uploadSignedContractDocument } from '@/modules/contracts/services/contractDocumentService';
import { loadContractDetail } from '@/modules/contracts/services/contractDetailService';

export default function ContractDetail() {
  const { id } = useParams();
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const [contract, setContract] = useState(null),
    [documents, setDocuments] = useState([]),
    [addenda, setAddenda] = useState([]),
    [payments, setPayments] = useState([]),
    [reconciliations, setReconciliations] = useState([]),
    [monthlyLimits, setMonthlyLimits] = useState([]),
    [serviceRates, setServiceRates] = useState([]),
    [fundingAllocations, setFundingAllocations] = useState([]),
    [originProcess, setOriginProcess] = useState(null),
    [user, setUser] = useState(null),
    [unit, setUnit] = useState(null),
    [loading, setLoading] = useState(true),
    [warnings, setWarnings] = useState([]);
  const [uploading, setUploading] = useState(false),
    [showAddendum, setShowAddendum] = useState(false),
    [showEdit, setShowEdit] = useState(false),
    [showTermination, setShowTermination] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [signedFile, setSignedFile] = useState(null);
  const [editForm, setEditForm] = useState({
    contract_number: '',
    subject: '',
    category: '',
    contract_type: '',
    signature_date: '',
    start_date: '',
    end_date: '',
    original_value: '',
    current_value: '',
    monthly_value: '',
    payment_frequency: 'monthly',
    financial_model: 'production_no_ceiling',
    monthly_ceiling: '',
    source_last_instrument: '',
    notes: '',
  });
  const [terminationForm, setTerminationForm] = useState({
    termination_date: '',
    reason: '',
    file: null,
  });
  const [form, setForm] = useState({
    addendum_number: '',
    addendum_type: 'term',
    signature_date: '',
    effective_from: '',
    new_end_date: '',
    value_change: '',
    new_contract_value: '',
    subject_change: '',
    justification: '',
    notes: '',
    file: null,
  });
  const paymentsPage = usePagination(payments, id, 10);
  const addendaPage = usePagination(addenda, id, 10);
  const documentsPage = usePagination(documents, id, 12);
  const load = async () => {
    setLoading(true);
    try {
      const result = await loadContractDetail(id);
      setContract(result.contract);
      setDocuments(result.documents || []);
      setAddenda(result.addenda || []);
      setPayments(result.payments || []);
      setReconciliations(result.reconciliations || []);
      setMonthlyLimits(result.monthlyLimits || []);
      setServiceRates(result.serviceRates || []);
      setFundingAllocations(result.fundingAllocations || []);
      setOriginProcess(result.process || null);
      setUser(result.user || null);
      setUnit(result.unit || null);
      setWarnings(result.warnings || []);
      if (result.contract) {
        const c = result.contract;
        setEditForm({
          contract_number: c.contract_number || '',
          subject: c.subject || '',
          category: c.category || '',
          contract_type: c.contract_type || '',
          signature_date: c.signature_date || '',
          start_date: c.start_date || '',
          end_date: c.end_date || '',
          original_value: c.original_value ?? '',
          current_value: c.current_value ?? '',
          monthly_value: c.monthly_value ?? '',
          payment_frequency: c.payment_frequency || 'monthly',
          financial_model: c.financial_model || 'production_no_ceiling',
          monthly_ceiling: c.monthly_ceiling ?? '',
          source_last_instrument: c.source_last_instrument || '',
          notes: c.notes || '',
        });
      } else setError('Contrato não localizado ou sem permissão de leitura.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    setError('');
    load().catch((err) => {
      setError(err?.message || 'Não foi possível carregar o contrato.');
      setLoading(false);
    });
  }, [id]);

  const signedContract = useMemo(
    () =>
      documents.find((d) => d.document_type === 'signed_contract' && d.status === 'active') ||
      documents.find((d) => d.document_type === 'signed_contract'),
    [documents],
  );
  const canManageContract = Boolean(effectiveIsAdmin || hasPermission('contract.manage'));
  const canEditContract = effectiveIsAdmin;
  const days = contract?.end_date ? daysUntil(contract.end_date) : null;
  const endDateLabel = contract?.end_date
    ? new Date(`${contract.end_date}T00:00:00`).toLocaleDateString('pt-BR')
    : 'Prazo indeterminado / condicionado a marco contratual';
  const sourceAddendaCount = Number(contract?.source_addenda_count || 0);
  const activeAddendum = useMemo(() => {
    const ordered = [...addenda].sort((a, b) => {
      const bd = Date.parse(b.effective_from || b.signature_date || b.uploaded_at || 0) || 0;
      const ad = Date.parse(a.effective_from || a.signature_date || a.uploaded_at || 0) || 0;
      return bd - ad;
    });
    const sourceOrdinal = String(contract?.source_last_instrument || '').match(/(\d+)\s*[º°]/)?.[1];
    return (
      (sourceOrdinal
        ? ordered.find(
            (row) => String(row.addendum_number || '').match(/(\d+)\s*[º°]/)?.[1] === sourceOrdinal,
          )
        : null) ||
      ordered[0] ||
      null
    );
  }, [addenda, contract?.source_last_instrument]);
  const activeInstrumentLabel = contractActiveInstrumentLabel(contract, addenda);
  const currentFundingAllocation = fundingAllocations.find((row) => row.is_current) || null;
  const isCemab = unit?.code === 'CEMAB';
  const financial = useMemo(
    () => calculateContractFinancialSummary(contract, payments),
    [contract, payments],
  );
  const currentCompetence = new Date().toISOString().slice(0, 7);
  const currentLimit = monthlyLimits.find((row) => row.competence === currentCompetence);
  const displayedCeiling = Number(currentLimit?.ceiling_amount ?? contract?.monthly_ceiling ?? 0);
  const { totalPaid, totalInvoiced, pendingValue, hasCeiling } = financial;
  const hmiabHealth = useMemo(
    () => buildContractFinancialHealth(contract, reconciliations, monthlyLimits, currentCompetence),
    [contract, reconciliations, monthlyLimits, currentCompetence],
  );
  const hmiabOverages = useMemo(
    () =>
      reconciliations
        .filter((row) => Number(row.overage_value || 0) > 0)
        .sort((a, b) => (b.competence || '').localeCompare(a.competence || '')),
    [reconciliations],
  );
  const cemabMonthlyRows = useMemo(() => {
    const rows = new Map();
    payments
      .filter((p) => p.status !== 'cancelled' && p.competence)
      .forEach((p) =>
        rows.set(p.competence, {
          competence: p.competence,
          production_value: Number(p.production_value || p.invoice_value || 0),
          procedure_count: Number(p.production_quantity || 0),
          invoice_value: Number(p.invoice_value || 0),
          paid_value: Number(p.paid_value || 0),
          payment_status: p.status,
          source:
            p.source_type === 'billing_reconciliation' ? 'Faturamento + Financeiro' : 'Financeiro',
        }),
      );
    reconciliations
      .filter((r) => r.status !== 'cancelled' && r.competence)
      .forEach((r) => {
        const previous = rows.get(r.competence) || {};
        rows.set(r.competence, {
          ...previous,
          competence: r.competence,
          production_value: Number(r.production_value || 0),
          procedure_count: Number(r.procedure_count || 0),
          source: 'Faturamento',
          summary: r.summary || '',
        });
      });
    return [...rows.values()].sort((a, b) => b.competence.localeCompare(a.competence));
  }, [payments, reconciliations]);
  const currentCemabSpend =
    cemabMonthlyRows.find((row) => row.competence === currentCompetence)?.production_value || 0;
  const recentCemabValues = cemabMonthlyRows
    .slice(0, 6)
    .map((row) => Number(row.production_value || 0));
  const recentCemabAverage = recentCemabValues.length
    ? recentCemabValues.reduce((sum, value) => sum + value, 0) / recentCemabValues.length
    : 0;

  const uploadSignedContract = async () => {
    if (!canManageContract) {
      setError('Seu perfil não possui permissão para alterar documentos do contrato.');
      return;
    }
    if (!contract || !user || !signedFile) return;
    setUploading(true);
    setError('');
    try {
      const file = await uploadPrivatePdf(signedFile);
      await uploadSignedContractDocument({
        contractId: contract.id,
        fileUri: file.file_uri,
        fileName: file.file_name,
      });
      setSignedFile(null);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível anexar o contrato assinado.');
    } finally {
      setUploading(false);
    }
  };

  const saveAddendum = async (e) => {
    e.preventDefault();
    if (!canManageContract) {
      setError('Seu perfil não possui permissão para cadastrar termos aditivos.');
      return;
    }
    if (!contract || !user || !form.file) return;
    setBusy(true);
    setError('');
    try {
      const file = await uploadPrivatePdf(form.file),
        valueChange = Number(String(form.value_change || 0).replace(',', '.')) || 0;
      await registerContractAddendum({
        contractId: contract.id,
        addendumNumber: form.addendum_number.trim(),
        addendumType: form.addendum_type,
        signatureDate: form.signature_date,
        effectiveFrom: form.effective_from || '',
        newEndDate: form.new_end_date || '',
        valueChange,
        newContractValue: form.new_contract_value,
        subjectChange: form.subject_change.trim(),
        justification: form.justification.trim(),
        fileUri: file.file_uri,
        fileName: file.file_name,
        notes: form.notes.trim(),
      });
      setForm({
        addendum_number: '',
        addendum_type: 'term',
        signature_date: '',
        effective_from: '',
        new_end_date: '',
        value_change: '',
        new_contract_value: '',
        subject_change: '',
        justification: '',
        notes: '',
        file: null,
      });
      setShowAddendum(false);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar o termo aditivo.');
    } finally {
      setBusy(false);
    }
  };

  const saveContractEdit = async (e) => {
    e.preventDefault();
    if (!canEditContract || !contract) {
      setError('Somente o Super Admin pode alterar o cadastro-base do contrato.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const number = (value) => Number(String(value ?? '').replace(',', '.')) || 0;
      await updateContractRecord({
        contractId: contract.id,
        patch: {
          contract_number: editForm.contract_number,
          subject: editForm.subject,
          category: editForm.category,
          contract_type: editForm.contract_type,
          signature_date: editForm.signature_date,
          start_date: editForm.start_date,
          end_date: editForm.end_date,
          original_value: number(editForm.original_value),
          current_value: number(editForm.current_value),
          monthly_value: number(editForm.monthly_value),
          payment_frequency: editForm.payment_frequency,
          financial_model: editForm.financial_model,
          monthly_ceiling:
            editForm.financial_model === 'monthly_ceiling' ? number(editForm.monthly_ceiling) : 0,
          source_last_instrument: editForm.source_last_instrument,
          notes: editForm.notes,
        },
      });
      setShowEdit(false);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível alterar o cadastro do contrato.');
    } finally {
      setBusy(false);
    }
  };

  const saveTermination = async (e) => {
    e.preventDefault();
    if (!canEditContract || !contract) {
      setError('Somente o Super Admin pode formalizar o distrato.');
      return;
    }
    if (!terminationForm.file) {
      setError('Anexe o PDF formal do distrato.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const file = await uploadPrivatePdf(terminationForm.file);
      await terminateContract({
        contractId: contract.id,
        terminationDate: terminationForm.termination_date,
        reason: terminationForm.reason.trim(),
        fileUri: file.file_uri,
        fileName: file.file_name,
      });
      setTerminationForm({ termination_date: '', reason: '', file: null });
      setShowTermination(false);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível formalizar o distrato.');
    } finally {
      setBusy(false);
    }
  };

  const view = async (uri) => {
    try {
      setError('');
      await openPrivateFile(uri);
    } catch (err) {
      setError(err.message || 'Não foi possível abrir o arquivo.');
    }
  };
  if (loading)
    return <div className="p-8 text-sm text-muted-foreground">Carregando contrato...</div>;
  if (!contract)
    return (
      <div className="mx-auto max-w-4xl p-8">
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-5">
          <p className="font-semibold text-destructive">Não foi possível abrir este contrato.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {error || 'O registro não foi localizado ou seu perfil não possui acesso.'}
          </p>
          <BackButton
            className="mt-4"
            fallback="/contratos/vigentes"
            label="Voltar para contratos"
          />
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow={`${unit?.code || ''} • Gestão contratual`}
        title={`Contrato ${contract.contract_number}`}
        description={contract.subject}
        action={
          <div className="flex flex-wrap gap-2">
            <BackButton fallback="/contratos/vigentes" />
            {canEditContract && (
              <Button variant="outline" onClick={() => setShowEdit(true)}>
                <Pencil className="mr-2 h-4 w-4" />
                Editar cadastro
              </Button>
            )}
            {canEditContract && contract.status !== 'terminated' && (
              <Button
                variant="outline"
                className="border-destructive/30 text-destructive hover:bg-destructive/5"
                onClick={() => setShowTermination(true)}
              >
                <FileX2 className="mr-2 h-4 w-4" />
                Distrato
              </Button>
            )}
          </div>
        }
      />
      {canEditContract && (
        <TaskDrawer
          open={showEdit}
          onOpenChange={setShowEdit}
          title="Editar cadastro do contrato"
          busy={busy}
        >
          <form onSubmit={saveContractEdit} className="space-y-5">
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs leading-5 text-amber-950">
              Edição restrita ao Super Admin. As alterações do cadastro-base ficam registradas na
              trilha de auditoria; termos aditivos continuam sendo cadastrados na área própria.
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-medium">
                Número do contrato
                <input
                  required
                  value={editForm.contract_number}
                  onChange={(e) => setEditForm({ ...editForm, contract_number: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Último instrumento / aditivo vigente
                <input
                  value={editForm.source_last_instrument}
                  onChange={(e) =>
                    setEditForm({ ...editForm, source_last_instrument: e.target.value })
                  }
                  placeholder="Ex.: 3º TA — 2026"
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium md:col-span-2">
                Objeto
                <input
                  required
                  value={editForm.subject}
                  onChange={(e) => setEditForm({ ...editForm, subject: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Categoria
                <input
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Tipo
                <input
                  value={editForm.contract_type}
                  onChange={(e) => setEditForm({ ...editForm, contract_type: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Data de assinatura
                <input
                  type="date"
                  value={editForm.signature_date}
                  onChange={(e) => setEditForm({ ...editForm, signature_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Início da vigência
                <input
                  required
                  type="date"
                  value={editForm.start_date}
                  onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Fim da vigência
                <input
                  type="date"
                  value={editForm.end_date}
                  onChange={(e) => setEditForm({ ...editForm, end_date: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  Deixe em branco para prazo indeterminado.
                </span>
              </label>
              <label className="text-sm font-medium">
                Valor original (R$)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.original_value}
                  onChange={(e) => setEditForm({ ...editForm, original_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Valor atual (R$)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.current_value}
                  onChange={(e) => setEditForm({ ...editForm, current_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Valor mensal de referência (R$)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.monthly_value}
                  onChange={(e) => setEditForm({ ...editForm, monthly_value: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
              <label className="text-sm font-medium">
                Pagamento
                <select
                  value={editForm.payment_frequency}
                  onChange={(e) => setEditForm({ ...editForm, payment_frequency: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                >
                  {Object.entries(PAYMENT_FREQUENCY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Modelo financeiro
                <select
                  value={editForm.financial_model}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      financial_model: e.target.value,
                      monthly_ceiling:
                        e.target.value === 'monthly_ceiling' ? editForm.monthly_ceiling : '',
                    })
                  }
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                >
                  {Object.entries(CONTRACT_FINANCIAL_MODEL_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {editForm.financial_model === 'monthly_ceiling' && (
                <label className="text-sm font-medium">
                  Teto mensal (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editForm.monthly_ceiling}
                    onChange={(e) => setEditForm({ ...editForm, monthly_ceiling: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
              )}
              <label className="text-sm font-medium md:col-span-2">
                Observações
                <textarea
                  rows={4}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                />
              </label>
            </div>
            <div className="flex justify-end border-t pt-4">
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Salvar alterações'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      {canEditContract && (
        <TaskDrawer
          open={showTermination}
          onOpenChange={setShowTermination}
          title="Formalizar distrato"
          busy={busy}
        >
          <form onSubmit={saveTermination} className="space-y-5">
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm">
              <p className="font-semibold text-destructive">Encerramento contratual</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                O distrato encerra a vigência na data informada, preserva todo o histórico
                financeiro, aditivos e auditoria e mantém o PDF formal disponível no cadastro.
              </p>
            </div>
            <label className="block text-sm font-medium">
              Data de encerramento
              <input
                required
                type="date"
                value={terminationForm.termination_date}
                onChange={(e) =>
                  setTerminationForm({ ...terminationForm, termination_date: e.target.value })
                }
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="block text-sm font-medium">
              Motivo / observação
              <textarea
                required
                rows={4}
                value={terminationForm.reason}
                onChange={(e) => setTerminationForm({ ...terminationForm, reason: e.target.value })}
                placeholder="Ex.: distrato por solicitação da contratada, com encerramento em..."
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              />
            </label>
            <label className="block text-sm font-medium">
              PDF do distrato formal
              <input
                required
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) =>
                  setTerminationForm({
                    ...terminationForm,
                    file: e.target.files?.[0] || null,
                  })
                }
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end border-t pt-4">
              <Button
                disabled={
                  busy ||
                  !terminationForm.termination_date ||
                  !terminationForm.reason.trim() ||
                  !terminationForm.file
                }
              >
                {busy ? 'Formalizando...' : 'Finalizar contrato e anexar distrato'}
              </Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {contract.status === 'terminated' && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-destructive">Contrato encerrado por distrato</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {contract.termination_date
                  ? `Data: ${new Date(`${contract.termination_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                  : 'Data não informada'}
                {contract.termination_reason ? ` • ${contract.termination_reason}` : ''}
              </p>
            </div>
            {contract.termination_document_uri && (
              <Button variant="outline" onClick={() => view(contract.termination_document_uri)}>
                <ExternalLink className="mr-2 h-4 w-4" />
                Abrir distrato
              </Button>
            )}
          </div>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-sm text-amber-950">
          {warnings.join(' ')}
        </div>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        <Metric
          icon={FileSignature}
          label="Valor original"
          value={formatBRL(contract.original_value)}
        />
        <Metric
          icon={WalletCards}
          label="Valor atual"
          value={formatBRL(contract.current_value)}
          detail={
            sourceAddendaCount
              ? `${sourceAddendaCount} aditivo(s) informado(s) na fonte`
              : addenda.length
                ? `${addenda.length} aditivo(s) individualizado(s)`
                : ''
          }
        />
        <Metric
          icon={Banknote}
          label="Total pago"
          value={formatBRL(totalPaid)}
          detail="Pagamento acumulado registrado"
        />
        <Metric
          icon={ReceiptText}
          label={isCemab ? 'Faturado' : 'Liquidado'}
          value={formatBRL(totalInvoiced)}
          detail={
            isCemab
              ? `${formatBRL(pendingValue)} ainda pendente`
              : `${formatBRL(pendingValue)} ainda sem quitação registrada`
          }
        />
        {isCemab ? (
          <Metric
            icon={TrendingUp}
            label={`Gasto ${currentCompetence.split('-').reverse().join('/')}`}
            value={formatBRL(currentCemabSpend)}
            detail={
              recentCemabValues.length
                ? `Média recente: ${formatBRL(recentCemabAverage)} • sem teto`
                : 'Aguardando produção/faturamento da competência'
            }
            emphasis
          />
        ) : (
          <Metric
            icon={WalletCards}
            label={hasCeiling ? 'Teto mensal' : 'Regra financeira'}
            value={hasCeiling ? formatBRL(displayedCeiling) : 'Sem teto'}
            detail={
              hasCeiling && currentLimit
                ? `Competência ${currentCompetence.split('-').reverse().join('/')} • ${CONTRACT_FINANCIAL_MODEL_LABELS[contract.financial_model || 'production_no_ceiling']}`
                : CONTRACT_FINANCIAL_MODEL_LABELS[
                    contract.financial_model || 'production_no_ceiling'
                  ]
            }
            emphasis
          />
        )}
        <Metric
          icon={FilePlus2}
          label="Instrumento vigente"
          value={activeInstrumentLabel}
          detail={
            activeAddendum ? 'Termo mais recente registrado' : 'Instrumento contratual em vigor'
          }
        />
      </div>

      <p className="mb-4 text-sm font-medium">
        {contract.supplier_name} · {CONTRACT_STATUS_LABELS[contract.status] || contract.status} ·
        Vigência: {endDateLabel} {contract.end_date ? `· ${deadlineLabel(days)}` : ''}
      </p>
      <WorkspaceTabs key={id} defaultValue="overview" label="Áreas do contrato">
        <WorkspaceTab value="overview" label="Resumo">
          {' '}
          <div className="rounded-xl border bg-card p-6">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <Info label="Contratada" value={contract.supplier_name} />
              <Info
                label="Status"
                value={CONTRACT_STATUS_LABELS[contract.status] || contract.status}
              />
              <Info
                label="Vencimento"
                value={
                  contract.end_date ? `${endDateLabel} • ${deadlineLabel(days)}` : endDateLabel
                }
              />
              <Info
                label="Início"
                value={new Date(`${contract.start_date}T00:00:00`).toLocaleDateString('pt-BR')}
              />
              <Info
                label="Modelo financeiro"
                value={
                  CONTRACT_FINANCIAL_MODEL_LABELS[
                    contract.financial_model || 'production_no_ceiling'
                  ]
                }
              />
              <Info
                label={isCemab ? 'Gasto da competência atual' : 'Teto da competência atual'}
                value={
                  isCemab
                    ? formatBRL(currentCemabSpend)
                    : hasCeiling
                      ? formatBRL(displayedCeiling)
                      : 'Não se aplica'
                }
              />
              <Info label="Instrumento vigente" value={activeInstrumentLabel} />
              <Info
                label="Fonte vigente"
                value={
                  currentFundingAllocation?.amendment?.code ||
                  currentFundingAllocation?.funding_source?.name ||
                  (contract.funding_source_id
                    ? 'Fonte legada do contrato'
                    : 'Não vinculada temporalmente')
                }
              />
              <Info
                label="Pagamento"
                value={
                  PAYMENT_FREQUENCY_LABELS[contract.payment_frequency] ||
                  contract.payment_frequency ||
                  '—'
                }
              />
            </div>
            {contract.notes && (
              <div className="mt-5 border-t pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Observações
                </p>
                <p className="mt-2 text-sm">{contract.notes}</p>
              </div>
            )}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-xl border bg-card p-5">
              <h3 className="font-heading font-semibold">Resumo contratual</h3>
              <div className="mt-4 space-y-4">
                <Info label="Número" value={contract.contract_number} />
                <Info label="Categoria" value={contract.category} />
                <Info label="Tipo" value={contract.contract_type} />
                <Info label="CNPJ / CPF" value={contract.supplier_cnpj} />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Cadastro do fornecedor
                  </p>
                  <Link
                    className="mt-1 inline-flex text-sm font-semibold text-primary hover:underline"
                    to={`/fornecedores/${contract.supplier_id}`}
                  >
                    Abrir fornecedor vinculado <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Protocolo de origem
                  </p>
                  {originProcess ? (
                    <Link
                      className="mt-1 inline-flex text-sm font-semibold text-primary hover:underline"
                      to={`/protocolos/${originProcess.id}`}
                    >
                      {originProcess.protocol_number}{' '}
                      <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <p className="mt-1 text-sm">
                      {contract.origin_protocol_number || 'Contrato legado / não vinculado'}
                    </p>
                  )}
                </div>
                <Info
                  label="Aditivos informados na fonte"
                  value={sourceAddendaCount ? String(sourceAddendaCount) : 'Nenhum informado'}
                />
                <Info label="Instrumento vigente" value={activeInstrumentLabel} />
                <Info label="Competências" value={String(payments.length)} />
              </div>
            </div>
            <div className="rounded-xl border bg-card p-5">
              <h3 className="font-heading font-semibold">Fonte de pagamento</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                A alteração da fonte é feita pelo Financeiro. O contrato exibe a vigência atual e
                preserva as anteriores.
              </p>
              <div className="mt-4 space-y-2">
                {fundingAllocations.length ? (
                  fundingAllocations.map((allocation) => (
                    <div
                      key={allocation.id}
                      className={
                        'rounded-lg border p-3 ' +
                        (allocation.is_current ? 'border-primary/30 bg-primary/5' : 'bg-muted/10')
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold">
                            {allocation.amendment?.code ||
                              allocation.funding_source?.name ||
                              'Fonte de recurso'}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {new Date(allocation.effective_from + 'T00:00:00').toLocaleDateString(
                              'pt-BR',
                            )}
                            {' → '}
                            {allocation.effective_to
                              ? new Date(allocation.effective_to + 'T00:00:00').toLocaleDateString(
                                  'pt-BR',
                                )
                              : 'em aberto'}
                          </p>
                        </div>
                        {allocation.is_current && (
                          <StatusBadge className="status-info">Vigente</StatusBadge>
                        )}
                      </div>
                      {allocation.financial_account && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Conta {allocation.financial_account.code} —{' '}
                          {allocation.financial_account.name}
                        </p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    Ainda sem histórico temporal. O vínculo legado do contrato continua preservado.
                  </p>
                )}
              </div>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[#318763]" />
                Contrato, aditivos, fontes e competências/pagamentos permanecem auditáveis sem
                reescrever o histórico.
              </p>
            </div>
          </div>
        </WorkspaceTab>
        <WorkspaceTab
          value="rates"
          label={isCemab ? 'Gastos & produção' : 'Tabela & tetos'}
          count={
            isCemab
              ? cemabMonthlyRows.length || serviceRates.length
                ? cemabMonthlyRows.length + serviceRates.length
                : undefined
              : monthlyLimits.length || serviceRates.length
                ? monthlyLimits.length + serviceRates.length
                : undefined
          }
        >
          <div className="space-y-5">
            {!isCemab && (
              <section
                className={`rounded-xl border p-5 ${
                  hmiabHealth.status === 'insufficient'
                    ? 'border-red-200 bg-red-50/40'
                    : hmiabHealth.status === 'trend_risk'
                      ? 'border-amber-200 bg-amber-50/40'
                      : 'bg-card'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Saúde financeira do contrato
                    </p>
                    <h2 className="mt-1 font-heading text-lg font-semibold">
                      Saldo, extrapolações e projeção até o fim da vigência
                    </h2>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                      O ETHRA compara o liquidado por competência com o teto mensal, recalcula o
                      saldo remanescente e verifica se a programação futura cabe no valor
                      contratual. Extrapolações são alertas de controle e não bloqueiam a produção.
                    </p>
                  </div>
                  <StatusBadge
                    className={
                      hmiabHealth.status === 'insufficient'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : hmiabHealth.status === 'trend_risk'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }
                  >
                    {contractHealthLabel(hmiabHealth.status)}
                  </StatusBadge>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border bg-background/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Executado / liquidado
                    </p>
                    <p className="mt-1 text-xl font-semibold">{formatBRL(hmiabHealth.executed)}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Até{' '}
                      {hmiabHealth.lastCompetence
                        ? formatCompetence(hmiabHealth.lastCompetence)
                        : 'a última competência'}
                    </p>
                  </div>
                  <div className="rounded-xl border bg-background/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Saldo remanescente
                    </p>
                    <p className="mt-1 text-xl font-semibold">
                      {formatBRL(hmiabHealth.remainingBalance)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Valor contratual menos execução já registrada
                    </p>
                  </div>
                  <div className="rounded-xl border bg-background/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Excedentes acumulados
                    </p>
                    <p className="mt-1 text-xl font-semibold">
                      {formatBRL(hmiabHealth.totalOverage)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {hmiabHealth.overageMonths} competência(s) acima do previsto/teto
                    </p>
                  </div>
                  <div className="rounded-xl border bg-background/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Saldo projetado no término
                    </p>
                    <p
                      className={`mt-1 text-xl font-semibold ${
                        hmiabHealth.projectedBalance < 0 ? 'text-red-700' : ''
                      }`}
                    >
                      {formatBRL(hmiabHealth.projectedBalance)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Considerando os tetos/programação das competências restantes
                    </p>
                  </div>
                </div>
                <div
                  className={`mt-4 rounded-xl border p-4 text-sm leading-6 ${
                    hmiabHealth.status === 'insufficient'
                      ? 'border-red-200 bg-red-50 text-red-950'
                      : hmiabHealth.status === 'trend_risk'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : 'bg-muted/20'
                  }`}
                >
                  {hmiabHealth.status === 'insufficient' ? (
                    <p>
                      <strong>Insuficiência de saldo projetada.</strong> Mantida a programação
                      contratual das competências restantes, o contrato termina com déficit de{' '}
                      <strong>{formatBRL(Math.abs(hmiabHealth.projectedBalance))}</strong>
                      {hmiabHealth.exhaustionCompetence
                        ? ` e o saldo tende a se esgotar em ${formatCompetence(
                            hmiabHealth.exhaustionCompetence,
                          )}`
                        : ''}
                      .
                    </p>
                  ) : hmiabHealth.status === 'trend_risk' ? (
                    <p>
                      <strong>Atenção à tendência recente.</strong> Pela média das três últimas
                      competências, a projeção indica insuficiência de{' '}
                      <strong>{formatBRL(Math.abs(hmiabHealth.trendProjectedBalance))}</strong>
                      {hmiabHealth.exhaustionCompetence
                        ? ` por volta de ${formatCompetence(hmiabHealth.exhaustionCompetence)}`
                        : ''}
                      . Pela programação contratual atual, ainda há cobertura.
                    </p>
                  ) : (
                    <p>
                      <strong>Saldo com cobertura projetada.</strong> Após considerar a execução já
                      registrada e a programação das competências restantes, o contrato tende a
                      encerrar com saldo de{' '}
                      <strong>{formatBRL(hmiabHealth.projectedBalance)}</strong>.
                    </p>
                  )}
                  {hmiabHealth.estimatedOnly && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Este contrato ainda não possui relatório de saldo carregado; a execução
                      exibida foi estimada pela vigência e pelo valor mensal do instrumento.
                    </p>
                  )}
                </div>
                {hmiabOverages.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Competências com extrapolação
                    </p>
                    <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                      {hmiabOverages.map((row) => (
                        <div
                          key={row.id}
                          className="rounded-lg border border-amber-200 bg-amber-50/60 p-3"
                        >
                          <p className="text-sm font-semibold">
                            {formatCompetence(row.competence)} • +{formatBRL(row.overage_value)}
                          </p>
                          <p className="mt-1 text-xs text-amber-900">
                            {Number(
                              row.overage_percent ||
                                (Number(row.monthly_ceiling || 0) > 0
                                  ? (Number(row.overage_value || 0) /
                                      Number(row.monthly_ceiling || 1)) *
                                    100
                                  : 0),
                            ).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                            % acima do previsto/teto.
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
            {isCemab ? (
              <section className="rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-lg font-semibold">Gasto mensal realizado</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      CEMAB não usa teto contratual. O ETHRA acompanha o valor apurado por
                      competência no Faturamento e o que foi encaminhado ao Financeiro.
                    </p>
                  </div>
                  <StatusBadge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                    Sem teto
                  </StatusBadge>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border bg-muted/10 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Competência atual
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{formatBRL(currentCemabSpend)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {currentCemabSpend > 0
                        ? 'Valor de produção/faturamento apurado'
                        : 'Ainda sem produção carregada nesta competência'}
                    </p>
                  </div>
                  <div className="rounded-xl border bg-muted/10 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Média das competências recentes
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{formatBRL(recentCemabAverage)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Média informativa de até 6 competências; não representa limite contratual.
                    </p>
                  </div>
                </div>
                {cemabMonthlyRows.length ? (
                  <div className="mt-4 overflow-x-auto rounded-xl border">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead className="bg-muted/40 text-left">
                        <tr>
                          <th className="px-4 py-3">Competência</th>
                          <th className="px-4 py-3">Produção / faturamento</th>
                          <th className="px-4 py-3">Procedimentos</th>
                          <th className="px-4 py-3">NF / Financeiro</th>
                          <th className="px-4 py-3">Pago</th>
                          <th className="px-4 py-3">Origem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cemabMonthlyRows.map((row) => (
                          <tr key={row.competence} className="border-t">
                            <td className="px-4 py-3 font-semibold">
                              {row.competence.split('-').reverse().join('/')}
                            </td>
                            <td className="px-4 py-3 font-semibold">
                              {formatBRL(row.production_value)}
                            </td>
                            <td className="px-4 py-3">
                              {Number(row.procedure_count || 0).toLocaleString('pt-BR')}
                            </td>
                            <td className="px-4 py-3">
                              {row.invoice_value ? formatBRL(row.invoice_value) : '—'}
                            </td>
                            <td className="px-4 py-3">
                              {row.paid_value ? formatBRL(row.paid_value) : '—'}
                            </td>
                            <td className="px-4 py-3 text-xs text-muted-foreground">
                              {row.source}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="mt-4 rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                    As competências aparecerão aqui conforme o Faturamento for sendo conciliado.
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-lg font-semibold">Tetos por competência</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      No HMIAB o limite pode variar mês a mês conforme a tabela contratual.
                      Excedentes são sinalizados para conferência e não são apagados
                      automaticamente.
                    </p>
                  </div>
                  {monthlyLimits.length > 0 && (
                    <StatusBadge>{monthlyLimits.length} competência(s)</StatusBadge>
                  )}
                </div>
                {monthlyLimits.length ? (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                    {monthlyLimits.map((limit) => (
                      <div
                        key={limit.id}
                        className={`rounded-lg border p-3 ${limit.competence === currentCompetence ? 'border-primary/40 bg-primary/5' : 'bg-muted/10'}`}
                      >
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {String(limit.competence || '')
                            .split('-')
                            .reverse()
                            .join('/')}
                        </p>
                        <p className="mt-1 text-lg font-semibold">
                          {formatBRL(limit.ceiling_amount)}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {limit.allow_overage === false
                            ? 'Valor contratual fixo'
                            : 'Excedente permitido com alerta'}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                    Este contrato não possui teto por competência individualizado.
                  </div>
                )}
              </section>
            )}

            <section className="overflow-hidden rounded-xl border bg-card">
              <div className="border-b p-5">
                <h2 className="font-heading text-lg font-semibold">
                  Tabela contratual de serviços
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Valores de referência do instrumento vigente para conferência com a
                  produção/faturamento.
                </p>
              </div>
              {serviceRates.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-muted/40 text-left">
                      <tr>
                        <th className="px-4 py-3">Serviço</th>
                        <th className="px-4 py-3">Especialidade</th>
                        <th className="px-4 py-3">Unidade de cobrança</th>
                        <th className="px-4 py-3">Valor unitário</th>
                        <th className="px-4 py-3">Referência</th>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceRates.map((rate) => (
                        <tr key={rate.id} className="border-t align-top">
                          <td className="px-4 py-3">
                            <p className="font-medium">{rate.service_name}</p>
                            {rate.service_code && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {rate.service_code}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">{rate.specialty || '—'}</td>
                          <td className="px-4 py-3">{rate.billing_unit || '—'}</td>
                          <td className="px-4 py-3 font-semibold">{formatBRL(rate.unit_price)}</td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {Number(rate.reference_monthly_value || 0) > 0
                              ? `${formatBRL(rate.reference_monthly_value)}/mês`
                              : Number(rate.reference_quantity || 0) > 0
                                ? `${Number(rate.reference_quantity).toLocaleString('pt-BR')} ${rate.billing_unit || 'un.'}`
                                : rate.notes || 'Conforme produção'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  Nenhuma tabela de serviços individualizada para este contrato.
                </div>
              )}
            </section>
          </div>
        </WorkspaceTab>
        <WorkspaceTab value="payments" label="Pagamentos" count={payments.length}>
          {' '}
          <div className="rounded-xl border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Execução financeira
                </p>
                <h2 className="mt-1 font-heading text-lg font-semibold">
                  Competências e pagamentos
                </h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                  Esta tela é o histórico financeiro do contrato. Novas obrigações não são digitadas
                  manualmente aqui: produção contratual nasce no Faturamento e valores fixos nascem
                  da vigência do próprio contrato; o pagamento acontece no módulo Financeiro.
                </p>
              </div>
              <Button asChild>
                <Link to="/financeiro/contratos">
                  <Banknote className="mr-2 h-4 w-4" />
                  Abrir Financeiro
                </Link>
              </Button>
            </div>
            <div className="mt-5 space-y-3">
              {payments.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Nenhuma competência registrada.
                </div>
              ) : (
                paymentsPage.rows.map((p) => (
                  <div key={p.id} className="rounded-xl border p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">
                            Competência {formatCompetence(p.competence)}
                          </p>
                          <StatusBadge className="rounded-full border bg-muted/30 px-2 py-0.5 text-[10px] font-semibold">
                            {PAYMENT_STATUS_LABELS[p.status] || p.status}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 text-sm">
                          {p.source_process_number ? `Processo ${p.source_process_number} • ` : ''}
                          NF {p.invoice_number || '—'} •{' '}
                          {p.status === 'liquidated' ? 'Liquidado' : 'Faturado'}{' '}
                          {formatBRL(p.invoice_value)} • Pago{' '}
                          <strong>{formatBRL(p.paid_value)}</strong>
                        </p>
                        {p.source_type === 'billing_reconciliation' && (
                          <p className="mt-1 text-xs font-medium text-primary">
                            Origem: conciliação com Faturamento •{' '}
                            {Number(p.production_quantity || 0).toLocaleString('pt-BR')}{' '}
                            procedimento(s)
                            {Number(p.overage_value || 0) > 0
                              ? ` • excedente de teto ${formatBRL(p.overage_value)}`
                              : ''}
                          </p>
                        )}
                        {p.source_type === 'balance_report' && (
                          <p className="mt-1 text-xs font-medium text-primary">
                            Origem: relatório de saldo contratual • posição de{' '}
                            {p.source_as_of_date
                              ? new Date(`${p.source_as_of_date}T00:00:00`).toLocaleDateString(
                                  'pt-BR',
                                )
                              : '15/09/2026'}
                            {p.status === 'paid'
                              ? ' • pagamento e liquidação confirmados na carga institucional.'
                              : ' • aguardando confirmação financeira.'}
                          </p>
                        )}
                        {p.source_type === 'contract_schedule' && (
                          <p className="mt-1 text-xs font-medium text-sky-700">
                            Origem: obrigação mensal gerada automaticamente pela vigência e pelo
                            valor do contrato.
                          </p>
                        )}
                        {p.source_type === 'contract_projection' && (
                          <p className="mt-1 text-xs font-medium text-amber-700">
                            Estimativa ETHRA por vigência e valor mensal; não representa liquidação
                            ou pagamento comprovado.
                          </p>
                        )}
                        <p className="mt-1 text-xs text-muted-foreground">
                          Registrado por {p.created_by_name} em{' '}
                          {new Date(p.created_at).toLocaleString('pt-BR')}
                          {p.payment_date
                            ? ` • pagamento em ${new Date(`${p.payment_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {p.worksheet_file_uri && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => view(p.worksheet_file_uri)}
                          >
                            Planilha
                          </Button>
                        )}
                        {p.invoice_file_uri && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => view(p.invoice_file_uri)}
                          >
                            NF
                          </Button>
                        )}
                        {p.proof_file_uri && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => view(p.proof_file_uri)}
                          >
                            Comprovante
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <PageNavigation {...paymentsPage} label="competências carregadas" />
          </div>
        </WorkspaceTab>
        <WorkspaceTab value="documents" label="Contrato e documentos">
          {' '}
          <div className="rounded-xl border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Instrumento principal
                </p>
                <h2 className="mt-1 font-heading text-lg font-semibold">Contrato assinado</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Mantenha o PDF final assinado dentro do cadastro do contrato vigente.
                </p>
              </div>
              {signedContract && (
                <Button variant="outline" onClick={() => view(signedContract.file_uri)}>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Visualizar PDF
                </Button>
              )}
            </div>
            {canManageContract && (
              <div className="mt-5 flex flex-col gap-3 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-end">
                <label className="min-w-0 flex-1 text-sm font-medium">
                  {signedContract ? 'Substituir por nova versão' : 'Anexar contrato assinado'}
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setSignedFile(e.target.files?.[0] || null)}
                    className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <Button disabled={!signedFile || uploading} onClick={uploadSignedContract}>
                  {uploading ? 'Enviando...' : 'Salvar PDF'}
                </Button>
              </div>
            )}
            {signedContract && (
              <p className="mt-3 text-xs text-muted-foreground">
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
                Versão atual: {signedContract.file_name} • enviada por{' '}
                {signedContract.uploaded_by_name} em{' '}
                {new Date(signedContract.uploaded_at).toLocaleString('pt-BR')}.
              </p>
            )}

            <div className="mt-6 border-t pt-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-heading font-semibold">Arquivos vinculados</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Contrato, termos, certidões, documentos profissionais e demais PDFs importados
                    para este instrumento.
                  </p>
                </div>
                <span className="rounded-full border px-2.5 py-1 text-xs font-semibold">
                  {documents.length} arquivo(s)
                </span>
              </div>
              <div className="mt-4 space-y-2">
                {documents.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                    Nenhum PDF vinculado ainda.
                  </div>
                ) : (
                  documentsPage.rows.map((document) => (
                    <div
                      key={document.id}
                      className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {document.document_name || document.file_name}
                        </p>
                        <p className="mt-0.5 break-all text-xs text-muted-foreground">
                          {document.file_name}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {document.document_type === 'signed_contract'
                            ? 'Instrumento principal'
                            : document.document_type === 'termination'
                              ? 'Distrato contratual'
                              : 'Documento de apoio'}
                          {document.uploaded_at
                            ? ` • ${new Date(document.uploaded_at).toLocaleString('pt-BR')}`
                            : ''}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => view(document.file_uri)}>
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                        Abrir PDF
                      </Button>
                    </div>
                  ))
                )}
              </div>
              <PageNavigation {...documentsPage} label="arquivos vinculados" />
            </div>
          </div>
        </WorkspaceTab>
        <WorkspaceTab
          value="addenda"
          label="Aditivos"
          count={Math.max(addenda.length, sourceAddendaCount)}
        >
          {' '}
          <div className="rounded-xl border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Histórico do instrumento
                </p>
                <h2 className="mt-1 font-heading text-lg font-semibold">Termos aditivos</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Prazo, valor, objeto ou outras alterações permanecem vinculadas ao contrato
                  original e recalculam o saldo sobre o valor atual.
                </p>
              </div>
              {canManageContract && (
                <Button onClick={() => setShowAddendum((v) => !v)}>
                  <Plus className="mr-2 h-4 w-4" />
                  {showAddendum ? 'Fechar' : 'Novo termo aditivo'}
                </Button>
              )}
            </div>
            <TaskDrawer
              open={showAddendum}
              onOpenChange={setShowAddendum}
              title="Cadastrar termo aditivo"
              busy={busy}
            >
              <p className="mb-3 text-sm text-destructive" role="alert">
                {error}
              </p>
              <form onSubmit={saveAddendum} className="mt-5 rounded-xl border bg-muted/15 p-5">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  <label className="text-sm font-medium">
                    Número / identificação
                    <input
                      required
                      value={form.addendum_number}
                      onChange={(e) => setForm({ ...form, addendum_number: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Tipo
                    <select
                      value={form.addendum_type}
                      onChange={(e) => setForm({ ...form, addendum_type: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    >
                      {Object.entries(ADDENDUM_TYPE_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium">
                    Data de assinatura
                    <input
                      required
                      type="date"
                      value={form.signature_date}
                      onChange={(e) => setForm({ ...form, signature_date: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Vigência do aditivo
                    <input
                      type="date"
                      value={form.effective_from}
                      onChange={(e) => setForm({ ...form, effective_from: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Novo fim de vigência
                    <input
                      type="date"
                      value={form.new_end_date}
                      onChange={(e) => setForm({ ...form, new_end_date: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Acréscimo / supressão (R$)
                    <input
                      type="number"
                      step="0.01"
                      value={form.value_change}
                      onChange={(e) => setForm({ ...form, value_change: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                      placeholder="Use valor negativo para supressão"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Novo valor contratual (R$)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.new_contract_value}
                      onChange={(e) => setForm({ ...form, new_contract_value: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium lg:col-span-2">
                    Alteração de objeto
                    <input
                      value={form.subject_change}
                      onChange={(e) => setForm({ ...form, subject_change: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium lg:col-span-3">
                    Justificativa
                    <textarea
                      rows={3}
                      value={form.justification}
                      onChange={(e) => setForm({ ...form, justification: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium lg:col-span-2">
                    PDF do termo aditivo
                    <input
                      required
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
                      className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Observações
                    <input
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                </div>
                <div className="mt-4 flex justify-end">
                  <Button disabled={busy || !form.file}>
                    {busy ? 'Salvando...' : 'Cadastrar termo aditivo'}
                  </Button>
                </div>
              </form>
            </TaskDrawer>
            {sourceAddendaCount > addenda.length && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-950">
                <strong>Fonte institucional:</strong> a planilha informa {sourceAddendaCount}{' '}
                aditivo(s) para este contrato
                {contract.source_last_instrument
                  ? `; último instrumento: ${contract.source_last_instrument}.`
                  : '.'}{' '}
                Os termos não foram inventados individualmente: entram abaixo quando houver dados e
                documentos suficientes para registrar número, data, efeito e arquivo de cada
                aditivo.
              </div>
            )}
            <div className="mt-5 space-y-3">
              {addenda.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Nenhum termo individualizado no ETHRA ainda.
                </div>
              ) : (
                addendaPage.rows.map((a) => (
                  <div key={a.id} className="rounded-xl border p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                      <div className="rounded-lg brand-gradient-soft p-2">
                        <FilePlus2 className="h-4 w-4 text-[#1689b9]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{a.addendum_number}</p>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">
                            {ADDENDUM_TYPE_LABELS[a.addendum_type] || a.addendum_type}
                          </span>
                          {activeAddendum?.id === a.id && contract.status !== 'terminated' && (
                            <StatusBadge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                              Vigente
                            </StatusBadge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Assinado em{' '}
                          {new Date(`${a.signature_date}T00:00:00`).toLocaleDateString('pt-BR')}
                          {a.new_end_date
                            ? ` • nova vigência até ${new Date(`${a.new_end_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                            : ''}
                          {a.value_change ? ` • alteração ${formatBRL(a.value_change)}` : ''}
                        </p>
                        {a.justification && <p className="mt-2 text-sm">{a.justification}</p>}
                      </div>
                      {a.file_uri && (
                        <Button size="sm" variant="outline" onClick={() => view(a.file_uri)}>
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                          Abrir PDF
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            <PageNavigation {...addendaPage} label="aditivos carregados" />
          </div>
        </WorkspaceTab>
      </WorkspaceTabs>
    </div>
  );
}
function Info({ label, value }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium">{value || '—'}</p>
    </div>
  );
}
function Metric({ icon: Icon, label, value, detail = '', emphasis = false }) {
  return (
    <div
      className={`rounded-xl border p-4 ${emphasis ? 'border-emerald-200 bg-emerald-50/40' : 'bg-card'}`}
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <p className="mt-2 text-xl font-semibold">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}
function formatCompetence(v = '') {
  if (!v) return '—';
  const [y, m] = v.split('-');
  return `${m}/${y}`;
}
