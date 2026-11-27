import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import SectorInboxPanel from '@/modules/processes/components/SectorInboxPanel';
import { useEffect, useRef, useState } from 'react';
import { CortexContextBridge } from '@/cortex/assistant';
import {
  Banknote,
  Building2,
  FileSignature,
  Landmark,
  ReceiptText,
  RefreshCw,
  Search,
  ShoppingCart,
  WalletCards,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import PageHeader from '@/components/common/PageHeader';
import EthraEmptyState from '@/components/ethra/EthraEmptyState';
import StatusBadge from '@/components/common/StatusBadge';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { uploadPrivatePdf } from '@/lib/privateFiles';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  createFinancialAccount,
  loadContractFundingHistory,
  loadFinancialCore,
  loadFinancialReferenceData,
  setContractFundingAllocation,
  settleFinancialTitle,
  syncFinancialTitles,
  updateFinancialTitleFunding,
} from '@/modules/finance/services/financialCoreService';

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const newCommandId = () =>
  globalThis.crypto?.randomUUID?.() || `fin-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const statusLabel = {
  provisioned: 'Provisionado',
  pending_documents: 'Docs pendentes',
  ready: 'Pronto',
  approved: 'Aprovado',
  partial: 'Parcial',
  paid: 'Pago',
  received: 'Recebido',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
};
const originLabel = {
  purchase: 'Compra',
  contract: 'Contrato',
  billing: 'Faturamento',
  other: 'Outro',
};
const regularityLabel = (status) => {
  const normalized = String(status || '')
    .trim()
    .toLowerCase();
  if (!normalized || normalized === 'pending') return 'Não registrada';
  if (['regular', 'valid', 'approved'].includes(normalized)) return 'Regular';
  if (['expired', 'irregular', 'rejected'].includes(normalized)) return 'Irregular / vencida';
  return normalized.replaceAll('_', ' ');
};

export default function FinanceHub() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const readRevision = useRef(0);
  const scopeRef = useRef(activeUnit?.scopeKey || unitId);
  scopeRef.current = activeUnit?.scopeKey || unitId;
  const canFinance = effectiveIsAdmin || hasPermission('finance.manage');
  const [data, setData] = useState({
    titles: [],
    summary: {
      open_payable: 0,
      open_receivable: 0,
      overdue_payable: 0,
      amendment_open: 0,
      open_count: 0,
    },
    pagination: { page: 1, page_size: 50, has_more: false, matched_count: 0 },
    accounts: [],
    units: [],
    amendments: [],
    funding: [],
    contracts: [],
    references_loaded: false,
  });
  const [titleType, setTitleType] = useState('payable');
  const [status, setStatus] = useState('');
  const [origin, setOrigin] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [showAccount, setShowAccount] = useState(false);
  const [showContractFunding, setShowContractFunding] = useState(false);
  const [contractFundingHistory, setContractFundingHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [payForm, setPayForm] = useState({
    command_id: '',
    amount: '',
    settlement_date: new Date().toISOString().slice(0, 10),
    financial_account_id: '',
    payment_method: 'bank_transfer',
    bank_reference: '',
    document_number: '',
    funding_source_id: '',
    amendment_id: '',
    funding_destination_confirmed: false,
    funding_destination_note: '',
    invoice: null,
    proof: null,
    notes: '',
  });
  const [contractFundingForm, setContractFundingForm] = useState({
    command_id: newCommandId(),
    contract_id: '',
    funding_source_id: '',
    amendment_id: '',
    financial_account_id: '',
    effective_from: new Date().toISOString().slice(0, 10),
    reason: '',
    confirmed: false,
    note: '',
  });
  const [accountForm, setAccountForm] = useState({
    unit_id: '',
    code: '',
    name: '',
    account_type: 'checking',
    bank_code: '',
    bank_name: '',
    agency: '',
    account_number: '',
    funding_source_id: '',
    amendment_id: '',
    opening_balance: '',
    notes: '',
  });

  const load = async (targetPage = page) => {
    if (!canFinance) return;
    setError('');
    const revision = ++readRevision.current;
    const scope = scopeRef.current;
    try {
      const result = await loadFinancialCore({
        unitId,
        titleType,
        status,
        origin,
        query,
        page: targetPage,
        pageSize: 50,
      });
      if (scope !== scopeRef.current || revision !== readRevision.current) return;
      setData((current) => ({
        ...current,
        ...result,
        accounts: current.accounts,
        amendments: current.amendments,
        funding: current.funding,
        contracts: current.contracts,
        references_loaded: current.references_loaded,
      }));
    } catch (err) {
      if (scope === scopeRef.current && revision === readRevision.current)
        setError(err.message || 'Não foi possível carregar o núcleo financeiro.');
    }
  };

  const ensureReferences = async () => {
    if (data.references_loaded) return data;
    const scope = scopeRef.current;
    const refs = await loadFinancialReferenceData(unitId);
    if (scope !== scopeRef.current) throw new Error('Unidade alterada. Abra o título novamente.');
    const merged = { ...data, ...refs, references_loaded: true };
    setData(merged);
    return merged;
  };

  const refresh = async () => {
    if (!canFinance || refreshing) return;
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const result = await syncFinancialTitles(unitId);
      setPage(1);
      await load(1);
      setNotice(
        result?.synced
          ? `${result.synced} título(s) financeiro(s) reconciliado(s).`
          : 'Financeiro reconciliado. O fluxo normal continua recebendo títulos automaticamente.',
      );
    } catch (err) {
      setError(err.message || 'Não foi possível atualizar o Financeiro.');
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    if (!canFinance) return undefined;
    const timer = window.setTimeout(() => load(page), query ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [unitId, canFinance, titleType, status, origin, query, page]);
  useEffect(() => {
    readRevision.current += 1;
    setPage(1);
    setSelected(null);
    setError('');
    setNotice('');
    setData((current) => ({
      ...current,
      titles: [],
      summary: {
        open_payable: 0,
        open_receivable: 0,
        overdue_payable: 0,
        amendment_open: 0,
        open_count: 0,
      },
      accounts: [],
      amendments: [],
      funding: [],
      contracts: [],
      references_loaded: false,
    }));
  }, [unitId]);

  const openPayable = Number(data.summary?.open_payable || 0);
  const openReceivable = Number(data.summary?.open_receivable || 0);
  const overduePayable = Number(data.summary?.overdue_payable || 0);
  const amendmentOpen = Number(data.summary?.amendment_open || 0);
  const rows = data.titles;

  const settlementAmendment = payForm.amendment_id
    ? data.amendments.find((item) => item.id === payForm.amendment_id)
    : null;
  const compatibleAccounts = data.accounts.filter((account) => {
    if (selected?.unit_id && account.unit_id && account.unit_id !== selected.unit_id) return false;
    if (account.amendment_id && account.amendment_id !== payForm.amendment_id) return false;
    if (settlementAmendment?.specific_bank_account && account.amendment_id !== payForm.amendment_id)
      return false;
    if (account.funding_source_id && account.funding_source_id !== payForm.funding_source_id)
      return false;
    return true;
  });

  const selectedFundingContract = data.contracts.find(
    (contract) => contract.id === contractFundingForm.contract_id,
  );
  const contractFundingSources = data.funding.filter(
    (source) =>
      !selectedFundingContract?.unit_id ||
      !source.unit_id ||
      source.unit_id === selectedFundingContract.unit_id,
  );
  const contractAmendments = data.amendments.filter(
    (amendment) =>
      !selectedFundingContract?.unit_id ||
      !amendment.unit_id ||
      amendment.unit_id === selectedFundingContract.unit_id,
  );
  const selectedContractAmendment = contractFundingForm.amendment_id
    ? contractAmendments.find((item) => item.id === contractFundingForm.amendment_id)
    : null;
  const contractFundingAccounts = data.accounts.filter((account) => {
    if (
      selectedFundingContract?.unit_id &&
      account.unit_id &&
      account.unit_id !== selectedFundingContract.unit_id
    )
      return false;
    if (
      contractFundingForm.funding_source_id &&
      account.funding_source_id &&
      account.funding_source_id !== contractFundingForm.funding_source_id
    )
      return false;
    if (
      contractFundingForm.amendment_id &&
      account.amendment_id &&
      account.amendment_id !== contractFundingForm.amendment_id
    )
      return false;
    if (
      selectedContractAmendment?.specific_bank_account &&
      account.amendment_id !== contractFundingForm.amendment_id
    )
      return false;
    return true;
  });

  const selectFundingContract = async (contractId, contracts = data.contracts) => {
    setContractFundingForm((current) => ({
      ...current,
      command_id: newCommandId(),
      contract_id: contractId,
      funding_source_id: '',
      amendment_id: '',
      financial_account_id: '',
      effective_from: new Date().toISOString().slice(0, 10),
      reason: '',
      confirmed: false,
      note: '',
    }));
    setContractFundingHistory(null);
    if (!contractId) return;
    const contract = contracts.find((item) => item.id === contractId);
    try {
      setContractFundingHistory(
        await loadContractFundingHistory({
          contractId,
          unitId: contract?.unit_id || unitId,
        }),
      );
    } catch (err) {
      setError(err.message || 'Não foi possível carregar o histórico de fontes do contrato.');
    }
  };

  const saveContractFunding = async (event) => {
    event.preventDefault();
    if (!selectedFundingContract) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await setContractFundingAllocation({
        contractId: selectedFundingContract.id,
        unitId: selectedFundingContract.unit_id,
        commandId: contractFundingForm.command_id,
        fundingSourceId: contractFundingForm.funding_source_id,
        amendmentId: contractFundingForm.amendment_id,
        financialAccountId: contractFundingForm.financial_account_id,
        effectiveFrom: contractFundingForm.effective_from,
        reason: contractFundingForm.reason,
        confirmed: contractFundingForm.confirmed,
        note: contractFundingForm.note,
      });
      setContractFundingHistory(result.history || null);
      setContractFundingForm((current) => ({
        ...current,
        command_id: newCommandId(),
        reason: '',
        note: '',
      }));
      setNotice(
        'Fonte do contrato registrada por vigência. Pagamentos históricos foram preservados.',
      );
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível alterar a fonte do contrato.');
    } finally {
      setBusy(false);
    }
  };

  const openSettlement = async (title) => {
    try {
      await ensureReferences();
    } catch (err) {
      setError(err.message || 'Não foi possível carregar as referências financeiras.');
      return;
    }
    setSelected(title);
    setPayForm({
      command_id: newCommandId(),
      amount: String(title.open_value || ''),
      settlement_date: new Date().toISOString().slice(0, 10),
      financial_account_id: '',
      payment_method: 'bank_transfer',
      bank_reference: '',
      document_number: title.document_number || '',
      funding_source_id: title.funding_source_id || '',
      amendment_id: title.amendment_id || '',
      funding_destination_confirmed: Boolean(title.funding_destination_confirmed),
      funding_destination_note: title.funding_destination_note || '',
      invoice: null,
      proof: null,
      notes: '',
    });
  };

  const settle = async (event) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let title = selected;
      if (
        payForm.funding_source_id !== (title.funding_source_id || '') ||
        payForm.amendment_id !== (title.amendment_id || '') ||
        Boolean(payForm.funding_destination_confirmed) !==
          Boolean(title.funding_destination_confirmed)
      ) {
        const updated = await updateFinancialTitleFunding({
          titleId: title.id,
          fundingSourceId: payForm.funding_source_id,
          amendmentId: payForm.amendment_id,
          confirmed: payForm.funding_destination_confirmed,
          note: payForm.funding_destination_note,
        });
        title = updated.title;
      }
      const [invoice, proof] = await Promise.all([
        payForm.invoice
          ? uploadPrivatePdf(payForm.invoice)
          : Promise.resolve({ file_uri: '', file_name: '' }),
        payForm.proof
          ? uploadPrivatePdf(payForm.proof)
          : Promise.resolve({ file_uri: '', file_name: '' }),
      ]);
      await settleFinancialTitle({
        commandId: payForm.command_id,
        titleId: title.id,
        amount: Number(String(payForm.amount || 0).replace(',', '.')),
        settlementDate: payForm.settlement_date,
        financialAccountId: payForm.financial_account_id,
        paymentMethod: payForm.payment_method,
        bankReference: payForm.bank_reference,
        documentNumber: payForm.document_number,
        invoiceFileUri: invoice.file_uri || '',
        invoiceFileName: invoice.file_name || '',
        proofFileUri: proof.file_uri || '',
        proofFileName: proof.file_name || '',
        notes: payForm.notes,
      });
      setSelected(null);
      setNotice(
        title.title_type === 'payable'
          ? 'Pagamento registrado e baixa refletida no processo de origem.'
          : 'Recebimento registrado e título baixado.',
      );
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar a baixa financeira.');
    } finally {
      setBusy(false);
    }
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createFinancialAccount({
        ...accountForm,
        opening_balance: Number(accountForm.opening_balance || 0),
      });
      setShowAccount(false);
      setAccountForm({
        unit_id: '',
        code: '',
        name: '',
        account_type: 'checking',
        bank_code: '',
        bank_name: '',
        agency: '',
        account_number: '',
        funding_source_id: '',
        amendment_id: '',
        opening_balance: '',
        notes: '',
      });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar a conta financeira.');
    } finally {
      setBusy(false);
    }
  };

  if (!canFinance)
    return (
      <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
        Seu perfil não possui permissão para operar o Financeiro.
      </div>
    );

  return (
    <div className="mx-auto max-w-[1600px]">
      {activeUnit.hasScope && (
        <CortexContextBridge
          module="finance"
          route="/financeiro"
          record={
            selected?.unit_id === unitId ? { entity: 'FinancialTitle', id: selected.id } : null
          }
          filters={{ status, origin, titleType, page: String(page) }}
        />
      )}
      <PageHeader
        eyebrow="ERP financeiro • ETHRA"
        title="Financeiro"
        description="Contas a pagar e receber alimentadas pelos fluxos de Compras, Contratos e Faturamento, com origem do recurso, Emenda, baixas parciais, comprovantes e rastreabilidade."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={refresh} disabled={refreshing}>
              <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Sincronizando...' : 'Atualizar'}
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const refs = await ensureReferences();
                  setAccountForm((current) => ({
                    ...current,
                    unit_id:
                      current.unit_id ||
                      unitId ||
                      (data.units.length === 1 ? data.units[0].id : ''),
                  }));
                  setShowAccount(true);
                  return refs;
                } catch (err) {
                  setError(err.message || 'Não foi possível carregar as contas financeiras.');
                }
              }}
            >
              <Building2 className="mr-2 h-4 w-4" />
              Contas bancárias
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const refs = await ensureReferences();
                  setShowContractFunding(true);
                  if (!contractFundingForm.contract_id && refs.contracts?.length === 1)
                    selectFundingContract(refs.contracts[0].id, refs.contracts);
                } catch (err) {
                  setError(err.message || 'Não foi possível carregar fontes e contratos.');
                }
              }}
            >
              <Landmark className="mr-2 h-4 w-4" />
              Fontes dos contratos
            </Button>
          </div>
        }
      />
      <SectorInboxPanel sectorKeys={['finance']} title="Caixa de entrada — Financeiro" />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && <div className="status-success mb-4 rounded-xl border p-3 text-sm">{notice}</div>}

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={WalletCards} label="Contas a pagar em aberto" value={money(openPayable)} />
        <Metric icon={ReceiptText} label="Contas a receber" value={money(openReceivable)} />
        <Metric
          icon={Banknote}
          label="Vencido a pagar"
          value={money(overduePayable)}
          attention={overduePayable > 0}
        />
        <Metric icon={Landmark} label="Emendas • aberto" value={money(amendmentOpen)} />
      </section>

      <section className="mb-5 grid gap-3 md:grid-cols-3">
        <ModuleCard
          icon={FileSignature}
          title="Contratos"
          text="Produção, competências, tetos, saldo e obrigações contratuais."
          to="/financeiro/contratos"
        />
        <ModuleCard
          icon={ShoppingCart}
          title="Compras"
          text="Fila originada dos protocolos, cotação vencedora, recebimento e ateste."
          to="/financeiro/compras"
        />
        <ModuleCard
          icon={Landmark}
          title="Emendas"
          text="Destinação, saldo comprometido, pagamentos e recurso vinculado."
          to="/emendas"
        />
      </section>

      <section className="mb-5 rounded-xl border bg-card p-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_180px_190px_190px_260px]">
          <label className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => {
                setPage(1);
                setQuery(e.target.value);
              }}
              placeholder="Título, fornecedor, CNPJ, protocolo, NF, emenda..."
              className="h-10 w-full rounded-lg border bg-background pl-10 pr-3 text-sm"
            />
          </label>
          <select
            value={titleType}
            onChange={(e) => {
              setPage(1);
              setTitleType(e.target.value);
            }}
            className="h-10 rounded-lg border bg-background px-3 text-sm"
          >
            <option value="">Pagar + receber</option>
            <option value="payable">Contas a pagar</option>
            <option value="receivable">Contas a receber</option>
          </select>
          <select
            value={origin}
            onChange={(e) => {
              setPage(1);
              setOrigin(e.target.value);
            }}
            className="h-10 rounded-lg border bg-background px-3 text-sm"
          >
            <option value="">Todas as origens</option>
            <option value="purchase">Compras</option>
            <option value="contract">Contratos</option>
            <option value="billing">Faturamento</option>
          </select>
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="h-10 rounded-lg border bg-background px-3 text-sm"
          >
            <option value="">Em aberto / ação necessária</option>
            <option value="provisioned">Provisionado</option>
            <option value="pending_documents">Aguardando documento</option>
            <option value="ready">Pronto</option>
            <option value="approved">Aprovado</option>
            <option value="partial">Parcial</option>
            <option value="overdue">Vencido</option>
            <option value="paid">Histórico • Pago</option>
            <option value="received">Histórico • Recebido</option>
            <option value="cancelled">Histórico • Cancelado</option>
          </select>
          <ActiveUnitSummary units={data.units} />
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-heading text-lg font-semibold">
              {status ? 'Histórico / recorte financeiro' : 'Fila financeira em aberto'}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {status
                ? 'Recorte solicitado no backend. A origem do título permanece preservada.'
                : 'Somente títulos que exigem ação aparecem por padrão; pagos ficam no histórico.'}
            </p>
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            Página {data.pagination?.page || page}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1450px] text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-4 py-3">Título / origem</th>
                <th className="px-4 py-3">Credor / pagador</th>
                <th className="px-4 py-3">Competência</th>
                <th className="px-4 py-3">Recurso / emenda</th>
                <th className="px-4 py-3">Valor líquido</th>
                <th className="px-4 py-3">Baixado</th>
                <th className="px-4 py-3">Em aberto</th>
                <th className="px-4 py-3">Regularidade</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((row) => (
                  <tr key={row.id} className="border-t align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{row.title_number}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {originLabel[row.origin_type] || row.origin_type}
                        {row.protocol_number ? ' • ' + row.protocol_number : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{row.supplier_name || row.payer_name || '—'}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.supplier_cnpj || row.document_number || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">{row.competence || '—'}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {row.amendment_code || row.funding_source_name || 'Recurso não informado'}
                      </p>
                      {row.amendment_purpose && (
                        <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                          {row.amendment_purpose}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">{money(row.net_value)}</td>
                    <td className="px-4 py-3 text-emerald-700">{money(row.settled_value)}</td>
                    <td className="px-4 py-3 font-semibold">{money(row.open_value)}</td>
                    <td className="px-4 py-3">
                      {row.title_type === 'payable' && row.supplier_name ? (
                        <StatusBadge>{regularityLabel(row.regularity_status_snapshot)}</StatusBadge>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge>{statusLabel[row.status] || row.status}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {Number(row.open_value || 0) > 0 && (
                        <Button size="sm" onClick={() => openSettlement(row)}>
                          {row.title_type === 'payable'
                            ? 'Pagar / baixar'
                            : 'Registrar recebimento'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className="p-4">
                    <EthraEmptyState
                      compact
                      icon={WalletCards}
                      eyebrow={status ? 'Histórico' : 'Fila financeira'}
                      title="Nenhum título neste recorte"
                      description={
                        status
                          ? 'Não existem títulos com os filtros selecionados.'
                          : 'Quando Compras, Contratos ou Faturamento gerarem uma obrigação que exija ação, ela aparecerá aqui.'
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Anterior
          </Button>
          <p className="text-xs text-muted-foreground">
            {rows.length} título(s) nesta página
            {data.pagination?.has_more ? ' • há mais registros' : ''}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!data.pagination?.has_more}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </Button>
        </div>
      </section>

      <TaskDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        title={
          selected?.title_type === 'receivable' ? 'Registrar recebimento' : 'Registrar pagamento'
        }
        description="Baixa financeira vinculada ao título e ao processo que originou a obrigação."
        busy={busy}
      >
        {selected && (
          <form onSubmit={settle} className="space-y-5">
            <div className="rounded-xl border bg-muted/20 p-4">
              <p className="font-semibold">{selected.title_number}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {selected.supplier_name || selected.payer_name} • em aberto{' '}
                <strong>{money(selected.open_value)}</strong>
              </p>
              {selected.amendment_code && (
                <p className="mt-2 text-xs text-amber-800">
                  Emenda {selected.amendment_code} • {selected.amendment_purpose}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Valor da baixa"
                type="number"
                value={payForm.amount}
                onChange={(value) => setPayForm({ ...payForm, amount: value })}
              />
              <Field
                label="Data"
                type="date"
                value={payForm.settlement_date}
                onChange={(value) => setPayForm({ ...payForm, settlement_date: value })}
              />
              <label className="text-sm font-medium">
                Conta financeira
                <select
                  value={payForm.financial_account_id}
                  onChange={(e) => setPayForm({ ...payForm, financial_account_id: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  required={Boolean(settlementAmendment?.specific_bank_account)}
                >
                  <option value="" disabled={Boolean(settlementAmendment?.specific_bank_account)}>
                    {settlementAmendment?.specific_bank_account
                      ? 'Selecione a conta vinculada'
                      : 'Não informada'}
                  </option>
                  {compatibleAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.code} — {account.name}
                    </option>
                  ))}
                </select>
                {settlementAmendment?.specific_bank_account && (
                  <span className="mt-1 block text-xs text-amber-700">
                    Esta emenda exige movimentação pela conta específica vinculada.
                  </span>
                )}
              </label>
              <label className="text-sm font-medium">
                Meio
                <select
                  value={payForm.payment_method}
                  onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                >
                  <option value="bank_transfer">Transferência</option>
                  <option value="pix">PIX</option>
                  <option value="ted">TED</option>
                  <option value="boleto">Boleto</option>
                  <option value="cash">Dinheiro</option>
                  <option value="other">Outro</option>
                </select>
              </label>
              <Field
                label="NF / documento"
                value={payForm.document_number}
                onChange={(value) => setPayForm({ ...payForm, document_number: value })}
              />
              <Field
                label="Referência bancária"
                value={payForm.bank_reference}
                onChange={(value) => setPayForm({ ...payForm, bank_reference: value })}
              />
            </div>

            {selected.title_type === 'payable' && (
              <div className="rounded-xl border p-4">
                <p className="text-sm font-semibold">Origem do recurso</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium">
                    Fonte
                    <select
                      value={payForm.funding_source_id}
                      onChange={(e) => {
                        const funding = data.funding.find((item) => item.id === e.target.value);
                        setPayForm({
                          ...payForm,
                          funding_source_id: e.target.value,
                          amendment_id: funding?.parliamentary_amendment_id || '',
                          financial_account_id: '',
                          funding_destination_confirmed: false,
                        });
                      }}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                    >
                      <option value="">Não informada</option>
                      {data.funding
                        .filter(
                          (item) =>
                            item.status === 'active' &&
                            (!item.unit_id || item.unit_id === selected.unit_id),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} — {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs font-medium">
                    Emenda
                    <select
                      value={payForm.amendment_id}
                      onChange={(e) => {
                        const amendment = data.amendments.find(
                          (item) => item.id === e.target.value,
                        );
                        setPayForm({
                          ...payForm,
                          amendment_id: e.target.value,
                          funding_source_id:
                            amendment?.funding_source_id || payForm.funding_source_id,
                          financial_account_id: '',
                          funding_destination_confirmed: false,
                        });
                      }}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                    >
                      <option value="">Não vinculada</option>
                      {data.amendments
                        .filter(
                          (item) =>
                            !['closed', 'cancelled', 'suspended'].includes(item.status) &&
                            (!item.unit_id || item.unit_id === selected.unit_id),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} — {item.purpose}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                {payForm.amendment_id && (
                  <>
                    <label className="mt-3 flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={payForm.funding_destination_confirmed}
                        onChange={(e) =>
                          setPayForm({
                            ...payForm,
                            funding_destination_confirmed: e.target.checked,
                          })
                        }
                      />
                      Confirmo que esta despesa atende à finalidade específica da emenda
                      selecionada.
                    </label>
                    <textarea
                      rows={2}
                      value={payForm.funding_destination_note}
                      onChange={(e) =>
                        setPayForm({ ...payForm, funding_destination_note: e.target.value })
                      }
                      placeholder="Justificativa da compatibilidade da despesa"
                      className="mt-3 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                    />
                  </>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Nota Fiscal / documento (PDF)
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setPayForm({ ...payForm, invoice: e.target.files?.[0] || null })}
                  className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm font-medium">
                Comprovante (PDF)
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setPayForm({ ...payForm, proof: e.target.files?.[0] || null })}
                  className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={payForm.notes}
              onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              placeholder="Observações da baixa"
              className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
            />
            <div className="flex justify-end border-t pt-4">
              <Button
                disabled={busy || Number(payForm.amount || 0) <= 0 || !payForm.settlement_date}
              >
                {busy ? 'Registrando...' : 'Confirmar baixa'}
              </Button>
            </div>
          </form>
        )}
      </TaskDrawer>

      <TaskDrawer
        open={showContractFunding}
        onOpenChange={(open) => {
          setShowContractFunding(open);
          if (!open) setContractFundingHistory(null);
        }}
        title="Fontes de pagamento dos contratos"
        description="Altere a fonte somente para competências futuras, preservando o histórico já pago."
        busy={busy}
        wide
      >
        <div className="space-y-5">
          <label className="block text-sm font-medium">
            Contrato
            <select
              value={contractFundingForm.contract_id}
              onChange={(e) => selectFundingContract(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
            >
              <option value="">Selecione o contrato</option>
              {data.contracts.map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.contract_number} — {contract.supplier_name}
                </option>
              ))}
            </select>
          </label>

          {selectedFundingContract && (
            <>
              <section className="rounded-xl border bg-muted/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Fonte vigente
                </p>
                {contractFundingHistory?.current ? (
                  <div className="mt-2">
                    <p className="font-semibold">
                      {contractFundingHistory.current.amendment?.code ||
                        contractFundingHistory.current.funding_source?.name ||
                        'Fonte sem identificação'}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Desde{' '}
                      {new Date(
                        contractFundingHistory.current.effective_from + 'T00:00:00',
                      ).toLocaleDateString('pt-BR')}
                      {contractFundingHistory.current.financial_account
                        ? ' • ' +
                          contractFundingHistory.current.financial_account.code +
                          ' — ' +
                          contractFundingHistory.current.financial_account.name
                        : ''}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Nenhuma alocação temporal vigente cadastrada. O contrato pode estar usando o
                    vínculo legado de fonte até que o Financeiro formalize a vigência.
                  </p>
                )}
              </section>

              <form onSubmit={saveContractFunding} className="rounded-xl border p-4">
                <div className="mb-4">
                  <h3 className="font-heading text-base font-semibold">Nova vigência de recurso</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    O período anterior será encerrado no dia anterior à nova vigência. Pagamentos já
                    postados não são reclassificados.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Vigente a partir de
                    <input
                      required
                      type="date"
                      value={contractFundingForm.effective_from}
                      onChange={(e) =>
                        setContractFundingForm({
                          ...contractFundingForm,
                          effective_from: e.target.value,
                        })
                      }
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Fonte de recurso
                    <select
                      required
                      value={contractFundingForm.funding_source_id}
                      onChange={(e) => {
                        const source = contractFundingSources.find(
                          (item) => item.id === e.target.value,
                        );
                        setContractFundingForm({
                          ...contractFundingForm,
                          funding_source_id: e.target.value,
                          amendment_id: source?.parliamentary_amendment_id || '',
                          financial_account_id: '',
                          confirmed: false,
                        });
                      }}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    >
                      <option value="">Selecione</option>
                      {contractFundingSources
                        .filter((item) => item.status === 'active')
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} — {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium">
                    Emenda, quando aplicável
                    <select
                      value={contractFundingForm.amendment_id}
                      onChange={(e) => {
                        const amendment = contractAmendments.find(
                          (item) => item.id === e.target.value,
                        );
                        setContractFundingForm({
                          ...contractFundingForm,
                          amendment_id: e.target.value,
                          funding_source_id:
                            amendment?.funding_source_id || contractFundingForm.funding_source_id,
                          financial_account_id: '',
                          confirmed: false,
                        });
                      }}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    >
                      <option value="">Sem emenda</option>
                      {contractAmendments
                        .filter(
                          (item) => !['closed', 'cancelled', 'suspended'].includes(item.status),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} — {item.purpose}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium">
                    Conta financeira
                    <select
                      value={contractFundingForm.financial_account_id}
                      onChange={(e) =>
                        setContractFundingForm({
                          ...contractFundingForm,
                          financial_account_id: e.target.value,
                        })
                      }
                      required={Boolean(selectedContractAmendment?.specific_bank_account)}
                      className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    >
                      <option
                        value=""
                        disabled={Boolean(selectedContractAmendment?.specific_bank_account)}
                      >
                        {selectedContractAmendment?.specific_bank_account
                          ? 'Conta específica obrigatória'
                          : 'Não vinculada'}
                      </option>
                      {contractFundingAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.code} — {account.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {contractFundingForm.amendment_id && (
                  <div className="status-warning mt-4 rounded-lg border p-3 text-sm">
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={contractFundingForm.confirmed}
                        onChange={(e) =>
                          setContractFundingForm({
                            ...contractFundingForm,
                            confirmed: e.target.checked,
                          })
                        }
                      />
                      Confirmo que os pagamentos futuros deste contrato são compatíveis com a
                      destinação específica da emenda.
                    </label>
                    <textarea
                      rows={2}
                      value={contractFundingForm.note}
                      onChange={(e) =>
                        setContractFundingForm({
                          ...contractFundingForm,
                          note: e.target.value,
                        })
                      }
                      placeholder="Justificativa da compatibilidade com a destinação"
                      className="mt-3 w-full rounded-lg border bg-background px-3 py-2.5 text-sm text-foreground"
                    />
                  </div>
                )}

                <label className="mt-4 block text-sm font-medium">
                  Motivo da alteração
                  <textarea
                    required
                    minLength={10}
                    rows={3}
                    value={contractFundingForm.reason}
                    onChange={(e) =>
                      setContractFundingForm({
                        ...contractFundingForm,
                        reason: e.target.value,
                      })
                    }
                    placeholder="Ex.: A partir de julho, o contrato passa a ser custeado pela Emenda..."
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                  />
                </label>
                <div className="mt-4 flex justify-end">
                  <Button
                    disabled={
                      busy ||
                      !contractFundingForm.funding_source_id ||
                      !contractFundingForm.effective_from ||
                      contractFundingForm.reason.trim().length < 10 ||
                      (Boolean(contractFundingForm.amendment_id) && !contractFundingForm.confirmed)
                    }
                  >
                    {busy ? 'Registrando...' : 'Registrar nova vigência'}
                  </Button>
                </div>
              </form>

              <section className="rounded-xl border p-4">
                <h3 className="font-heading text-base font-semibold">Histórico de fontes</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  O período mostra qual fonte deve financiar cada competência. Pagamentos baixados
                  preservam seu próprio snapshot.
                </p>
                <div className="mt-4 space-y-2">
                  {(contractFundingHistory?.allocations || []).length ? (
                    contractFundingHistory.allocations.map((allocation) => (
                      <div
                        key={allocation.id}
                        className={
                          'rounded-lg border p-3 ' +
                          (allocation.is_current ? 'border-primary/35 bg-primary/5' : 'bg-muted/10')
                        }
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold">
                              {allocation.amendment?.code ||
                                allocation.funding_source?.name ||
                                'Fonte'}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {new Date(allocation.effective_from + 'T00:00:00').toLocaleDateString(
                                'pt-BR',
                              )}
                              {' → '}
                              {allocation.effective_to
                                ? new Date(
                                    allocation.effective_to + 'T00:00:00',
                                  ).toLocaleDateString('pt-BR')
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
                        {allocation.reason && (
                          <p className="mt-2 text-xs leading-5">{allocation.reason}</p>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                      Nenhum histórico temporal registrado para este contrato.
                    </p>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </TaskDrawer>

      <TaskDrawer
        open={showAccount}
        onOpenChange={setShowAccount}
        title="Cadastrar conta financeira"
        description="Conta bancária, caixa ou conta vinculada a recurso específico."
        busy={busy}
      >
        <form onSubmit={saveAccount} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Código"
              value={accountForm.code}
              onChange={(value) => setAccountForm({ ...accountForm, code: value })}
            />
            <Field
              label="Nome"
              value={accountForm.name}
              onChange={(value) => setAccountForm({ ...accountForm, name: value })}
            />
            <label className="text-sm font-medium">
              Unidade
              <select
                value={accountForm.unit_id}
                onChange={(e) =>
                  setAccountForm({
                    ...accountForm,
                    unit_id: e.target.value,
                    funding_source_id: '',
                    amendment_id: '',
                  })
                }
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="" disabled={user?.role !== 'admin'}>
                  Institucional / sem unidade exclusiva
                </option>
                {data.units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.code} — {unit.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Tipo
              <select
                value={accountForm.account_type}
                onChange={(e) => setAccountForm({ ...accountForm, account_type: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="checking">Conta corrente</option>
                <option value="savings">Poupança</option>
                <option value="cash">Caixa</option>
                <option value="investment">Aplicação</option>
                <option value="restricted">Conta vinculada</option>
              </select>
            </label>
            <Field
              label="Banco"
              value={accountForm.bank_name}
              onChange={(value) => setAccountForm({ ...accountForm, bank_name: value })}
            />
            <Field
              label="Agência"
              value={accountForm.agency}
              onChange={(value) => setAccountForm({ ...accountForm, agency: value })}
            />
            <Field
              label="Conta"
              value={accountForm.account_number}
              onChange={(value) => setAccountForm({ ...accountForm, account_number: value })}
            />
            <Field
              label="Saldo inicial"
              type="number"
              value={accountForm.opening_balance}
              onChange={(value) => setAccountForm({ ...accountForm, opening_balance: value })}
            />
            <label className="text-sm font-medium">
              Fonte de recurso
              <select
                value={accountForm.funding_source_id}
                onChange={(e) => {
                  const funding = data.funding.find((item) => item.id === e.target.value);
                  setAccountForm({
                    ...accountForm,
                    funding_source_id: e.target.value,
                    amendment_id: funding?.parliamentary_amendment_id || '',
                  });
                }}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="">Sem vinculação exclusiva</option>
                {data.funding
                  .filter(
                    (item) =>
                      item.status === 'active' &&
                      (!accountForm.unit_id ||
                        !item.unit_id ||
                        item.unit_id === accountForm.unit_id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Emenda vinculada
              <select
                value={accountForm.amendment_id}
                onChange={(e) => {
                  const amendment = data.amendments.find((item) => item.id === e.target.value);
                  setAccountForm({
                    ...accountForm,
                    amendment_id: e.target.value,
                    funding_source_id:
                      amendment?.funding_source_id || accountForm.funding_source_id,
                  });
                }}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
              >
                <option value="">Sem emenda exclusiva</option>
                {data.amendments
                  .filter(
                    (item) =>
                      !['closed', 'cancelled', 'suspended'].includes(item.status) &&
                      (!accountForm.unit_id ||
                        !item.unit_id ||
                        item.unit_id === accountForm.unit_id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.purpose}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <textarea
            rows={3}
            value={accountForm.notes}
            onChange={(e) => setAccountForm({ ...accountForm, notes: e.target.value })}
            placeholder="Observações da conta, finalidade ou restrição de uso"
            className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
          />
          <div className="flex justify-end border-t pt-4">
            <Button disabled={busy || !accountForm.code.trim() || !accountForm.name.trim()}>
              Salvar conta
            </Button>
          </div>
        </form>
      </TaskDrawer>
    </div>
  );
}

function Metric({ icon: Icon, label, value, attention = false }) {
  return (
    <div
      className={
        'metric-card ' +
        (attention ? 'border-[hsl(var(--danger))]/30 bg-[hsl(var(--danger-surface))]/35' : '')
      }
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-xl border bg-background shadow-sm">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-[.14em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-[-0.03em]">{value}</p>
    </div>
  );
}

function ModuleCard({ icon: Icon, title, text, to }) {
  return (
    <Link
      to={to}
      className="group relative overflow-hidden rounded-2xl border bg-card p-5 transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-lg"
    >
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full brand-gradient-soft opacity-0 blur-2xl transition group-hover:opacity-100" />
      <div className="relative">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border bg-background shadow-sm">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <p className="mt-3 font-semibold">{title}</p>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">{text}</p>
      </div>
    </Link>
  );
}

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
      />
    </label>
  );
}
