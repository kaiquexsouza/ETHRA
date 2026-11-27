import PurchaseAttestationPanel from './PurchaseAttestationPanel';
import PdfFileInput from '@/components/common/PdfFileInput';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  Truck,
  WalletCards,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { openPrivateFile } from '@/lib/privateFiles';
import { useAuth } from '@/lib/AuthContext';
import { PURCHASE_REQUIRED_DOCUMENTS } from '@/modules/purchases/config/purchaseConfig';
import {
  acceptPurchaseReceiptDivergence,
  getPurchaseReceiptFiscalStatus,
} from '@/modules/inventory/services/purchaseReceiptService';
import {
  advancePurchasePostAward,
  FINANCE_RETURN_TARGETS,
  loadPurchaseAwardSummary,
  loadPurchaseSupplierDocuments,
  resolvePurchaseRoutingDepartments,
  returnPurchaseFromFinance,
  savePurchaseSupplierDocument,
} from '@/modules/purchases/services/purchasePostAwardService';

const DIVERGENCE_LABELS = {
  quantity: 'Divergência de quantidade',
  price: 'Divergência de preço',
  invoice_total: 'Total da NF diferente',
};

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function PurchasePostAwardFlow({ process, user, onChanged }) {
  const { effectiveIsAdmin, hasPermission, isExperienceSimulation, experiencePersona } = useAuth();
  const isAdmin = effectiveIsAdmin;
  const canPurchase = Boolean(isAdmin || hasPermission('purchase.manage'));
  const canFinance = Boolean(isAdmin || hasPermission('finance.manage'));
  const canReviewFiscal = Boolean(
    isAdmin ||
      hasPermission('purchase.manage') ||
      hasPermission('purchase.approve') ||
      hasPermission('finance.manage'),
  );
  const canAttest = Boolean(
    !isExperienceSimulation && (isAdmin || user?.id === process.requester_user_id),
  );
  const [attestationPending, setAttestationPending] = useState(true);
  const [docs, setDocs] = useState([]),
    [routing, setRouting] = useState({ finance: null, warehouse: null }),
    [fiscalStatus, setFiscalStatus] = useState({
      receipts: [],
      divergent: [],
      blocking: [],
      clear: true,
    }),
    [reviewNotes, setReviewNotes] = useState({}),
    [selected, setSelected] = useState(null),
    [file, setFile] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');

  const load = async () => {
    const [d, r, fiscal] = await Promise.all([
      loadPurchaseSupplierDocuments(process.id),
      resolvePurchaseRoutingDepartments(process.organization_id),
      getPurchaseReceiptFiscalStatus(process.id),
    ]);
    setDocs(d);
    setRouting(r);
    setFiscalStatus(fiscal);
  };
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar a etapa pós-cotação.'));
  }, [process.id, process.current_stage]);
  const latest = useMemo(() => {
    const map = {};
    [...docs]
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
      .forEach((d) => {
        if (!map[d.document_type]) map[d.document_type] = d;
      });
    return map;
  }, [docs]);
  const documentsReady = PURCHASE_REQUIRED_DOCUMENTS.every((d) => latest[d.code]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged?.();
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  };
  const upload = () =>
    run(async () => {
      if (!selected || !file) return;
      await savePurchaseSupplierDocument({
        process,
        user,
        documentType: selected.code,
        documentName: selected.label,
        file,
      });
      setSelected(null);
      setFile(null);
    });
  const advance = (args) => run(() => advancePurchasePostAward({ process, user, ...args }));
  const acceptDivergence = (receipt) =>
    run(async () => {
      await acceptPurchaseReceiptDivergence({
        receipt,
        notes: reviewNotes[receipt.id] || '',
      });
      setReviewNotes((current) => ({ ...current, [receipt.id]: '' }));
    });

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {process.current_stage === 'supplier_documents' && (
        <div className="rounded-xl border bg-card p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
                Fornecedor vencedor
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">Documentação para compra</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Checklist do fornecedor vencedor antes da formalização da compra.
              </p>
            </div>
            <span className="rounded-full border bg-muted/20 px-3 py-1 text-xs font-semibold">
              {PURCHASE_REQUIRED_DOCUMENTS.filter((d) => latest[d.code]).length}/
              {PURCHASE_REQUIRED_DOCUMENTS.length}
            </span>
          </div>
          <div className="mt-5 divide-y rounded-xl border">
            {PURCHASE_REQUIRED_DOCUMENTS.map((item) => {
              const doc = latest[item.code];
              return (
                <div
                  key={item.code}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-lg ${doc ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}
                  >
                    {doc ? <CheckCircle2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{item.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {doc ? doc.file_name : 'Pendente'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {doc && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openPrivateFile(doc.file_uri)}
                      >
                        <ExternalLink className="mr-1 h-3.5 w-3.5" />
                        Abrir
                      </Button>
                    )}
                    {canPurchase && (
                      <Button
                        size="sm"
                        variant={doc ? 'outline' : 'default'}
                        onClick={() => setSelected(item)}
                      >
                        {doc ? 'Nova versão' : 'Anexar'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {selected && canPurchase && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border bg-muted/15 p-4 sm:flex-row sm:items-end">
              <div className="flex-1">
                <PdfFileInput
                  label={selected.label}
                  file={file}
                  onChange={setFile}
                  disabled={busy}
                />
              </div>
              <Button disabled={busy || !file} onClick={upload}>
                Salvar PDF
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setSelected(null);
                  setFile(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          )}
          {canPurchase && (
            <div className="mt-5 flex justify-end">
              <Button
                disabled={busy || !documentsReady}
                onClick={() =>
                  advance({
                    toStage: 'purchase_completed',
                    label: 'Documentação conferida e compra formalizada',
                    note: 'Documentação do fornecedor vencedor conferida. Compra registrada como realizada.',
                    snapshot: { documents: PURCHASE_REQUIRED_DOCUMENTS.map((d) => d.code) },
                  })
                }
              >
                Registrar compra realizada
              </Button>
            </div>
          )}
        </div>
      )}

      {process.current_stage === 'purchase_completed' && (
        <StageCard
          icon={FileCheck2}
          title="Compra realizada"
          text="A contratação comercial da compra foi concluída. O próximo passo é encaminhar o processo ao Financeiro para o trâmite financeiro."
          action={
            canPurchase ? (
              <Button
                disabled={busy}
                onClick={() =>
                  advance({
                    toStage: 'finance_processing',
                    label: 'Encaminhamento da compra ao Financeiro',
                    note: 'Compra realizada e processo encaminhado ao Financeiro para trâmite financeiro.',
                    currentDepartmentId: routing.finance?.id || '',
                  })
                }
              >
                Encaminhar ao Financeiro
              </Button>
            ) : null
          }
        />
      )}

      {process.current_stage === 'finance_processing' && (
        <FinanceAuthorizationCard
          process={process}
          canFinance={canFinance}
          busy={busy}
          onAuthorize={(note) =>
            advance({
              toStage: 'awaiting_delivery',
              label: 'Autorização financeira prévia do compromisso — liberado para entrega',
              note:
                note ||
                'Financeiro autorizou o compromisso da compra (sem registrar pagamento) e liberou o pedido para entrega no Almoxarifado.',
              currentDepartmentId: routing.warehouse?.id || '',
              snapshot: { finance_gate: 'commitment_authorized' },
            })
          }
          onReturn={(toStage, note) =>
            run(() => returnPurchaseFromFinance({ process, user, toStage, note }))
          }
        />
      )}

      {process.current_stage === 'awaiting_delivery' && (
        <StageCard
          icon={Truck}
          title="Aguardando entrega no Almoxarifado"
          text="O resultado de Compras já está disponível no módulo de Almoxarifado. O recebimento importa automaticamente itens, quantidades, fornecedor e custos e controla recebimentos parciais."
          action={
            <Button asChild>
              <Link to="/almoxarifado?tab=receipts">
                Abrir Almoxarifado <ExternalLink className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          }
        />
      )}

      {process.current_stage === 'receiving' && (
        <StageCard
          icon={Truck}
          title="Recebimento parcial em andamento"
          text="O Almoxarifado já registrou parte da entrega. O processo permanecerá nesta etapa até que todas as quantidades compradas sejam recebidas."
          action={
            <Button asChild variant="outline">
              <Link to="/almoxarifado?tab=receipts">Continuar recebimento</Link>
            </Button>
          }
        />
      )}

      {process.current_stage === 'awaiting_attestation' &&
        (fiscalStatus.blocking.length ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50/30 p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2 className="font-heading text-lg font-semibold">
                  Divergência fiscal bloqueando o ateste
                </h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  O recebimento físico foi concluído, mas Pedido × Recebimento × Nota Fiscal não
                  conferem. O processo só poderá seguir ao pagamento após análise e justificativa
                  registrada por perfil autorizado.
                </p>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              {fiscalStatus.blocking.map((receipt) => (
                <div key={receipt.id} className="rounded-xl border bg-background p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">
                        NF {receipt.invoice_number || '—'} • {receipt.receipt_number}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Cotado{' '}
                        {Number(receipt.quoted_total_value || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}{' '}
                        • recebido{' '}
                        {Number(receipt.received_total_value || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}{' '}
                        • NF{' '}
                        {Number(receipt.invoice_total_value || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </p>
                    </div>
                    <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                      {(receipt.divergence_types || [])
                        .map((type) => DIVERGENCE_LABELS[type] || type)
                        .join(' • ') || 'Divergência'}
                    </span>
                  </div>
                  {canReviewFiscal && (
                    <div className="mt-4">
                      <textarea
                        rows={2}
                        value={reviewNotes[receipt.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((current) => ({
                            ...current,
                            [receipt.id]: e.target.value,
                          }))
                        }
                        placeholder="Justifique a liberação excepcional da divergência fiscal"
                        className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                      />
                      <div className="mt-3 flex justify-end">
                        <Button
                          disabled={busy || (reviewNotes[receipt.id] || '').trim().length < 10}
                          onClick={() => acceptDivergence(receipt)}
                        >
                          Liberar divergência com justificativa
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null)}

      {!isExperienceSimulation &&
        ['awaiting_attestation', 'finance_payment'].includes(process.current_stage) && (
          <PurchaseAttestationPanel
            key={[
              user.id,
              process.organization_id,
              process.unit_id,
              process.id,
              experiencePersona?.code || 'actual',
            ].join(':')}
            process={process}
            user={user}
            financeDepartmentId={routing.finance?.id || ''}
            canAttest={canAttest && !fiscalStatus.blocking.length}
            onChanged={onChanged}
            onPendingChange={setAttestationPending}
          />
        )}
      {isExperienceSimulation && process.current_stage === 'awaiting_attestation' && (
        <p className="text-sm text-muted-foreground">
          Saia de “Visualizar como” para registrar um atesto com seu acesso real.
        </p>
      )}

      {process.current_stage === 'finance_payment' && (
        <StageCard
          icon={WalletCards}
          title={attestationPending ? 'Conferência do atesto' : 'Pagamento'}
          text={
            attestationPending
              ? 'Confira o resultado da tentativa de atesto antes de continuar no Financeiro.'
              : 'O recebimento foi atestado. O Financeiro pode concluir o pagamento e encerrar o processo de compra.'
          }
          action={
            canFinance && !attestationPending ? (
              <Button asChild>
                <Link to="/financeiro/compras">Abrir no Financeiro</Link>
              </Button>
            ) : null
          }
        />
      )}

      {process.current_stage === 'paid' && (
        <StageCard
          icon={CheckCircle2}
          title="Processo concluído"
          text="Compra finalizada, recebida, atestada e paga. A trilha de Compras e as movimentações de estoque permanecem preservadas para auditoria."
        />
      )}
    </div>
  );
}

// Finance gate BEFORE delivery: authorizes the commitment. It does not register a
// payment; payment happens only after receipt + attestation (finance_payment).
function FinanceAuthorizationCard({ process, canFinance, busy, onAuthorize, onReturn }) {
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [mode, setMode] = useState('idle');
  const [note, setNote] = useState('');
  const [target, setTarget] = useState(FINANCE_RETURN_TARGETS[0].stage);
  useEffect(() => {
    let alive = true;
    loadPurchaseAwardSummary(process.id)
      .then((value) => alive && setSummary(value))
      .catch(() => alive && setSummaryError('Resumo da proposta indisponível para este perfil.'));
    return () => {
      alive = false;
    };
  }, [process.id, process.current_stage]);
  const reasonReady = note.trim().length >= 10;
  const winner = summary?.winner;
  const notLowest =
    winner && summary?.lowestValue !== null && Number(winner.total_value) > summary.lowestValue;

  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl brand-gradient-soft">
          <WalletCards className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            Gate financeiro prévio • antes da entrega
          </p>
          <h2 className="mt-1 font-heading text-lg font-semibold">
            Autorização financeira do compromisso
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            O Financeiro confere proposta vencedora, valor e fonte de recurso e autoriza o
            compromisso. <strong>Esta etapa não registra pagamento</strong>: a obrigação de
            pagamento nasce somente após recebimento, Nota Fiscal e ateste.
          </p>
        </div>
      </div>

      <dl className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <SummaryItem label="Fornecedor vencedor" value={winner?.supplier_name || '—'} />
        <SummaryItem label="Valor da proposta" value={winner ? money(winner.total_value) : '—'} />
        <SummaryItem
          label="Propostas comparadas"
          value={summary ? String(summary.quotationCount) : '—'}
        />
        <SummaryItem label="Mapa de cotação" value={summary?.map?.map_number || '—'} />
      </dl>
      {summary?.map?.selection_justification && notLowest && (
        <p className="status-warning mt-3 rounded-lg border px-3 py-2 text-xs">
          Vencedor não é a menor proposta ({money(summary.lowestValue)}). Justificativa de Compras:{' '}
          {summary.map.selection_justification}
        </p>
      )}
      {summary?.items?.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Item</th>
                <th className="px-3 py-2 text-right font-semibold">Quantidade</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {summary.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2">{item.description}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {item.quantity} {item.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {summaryError && <p className="mt-3 text-xs text-muted-foreground">{summaryError}</p>}

      {canFinance ? (
        <div className="mt-5 border-t pt-4">
          {mode === 'return' ? (
            <div className="space-y-3">
              <label className="block text-sm font-medium" htmlFor="finance-return-target">
                Devolver para
              </label>
              <select
                id="finance-return-target"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm md:max-w-md"
              >
                {FINANCE_RETURN_TARGETS.map((row) => (
                  <option key={row.stage} value={row.stage}>
                    {row.label}
                  </option>
                ))}
              </select>
              <label className="block text-sm font-medium" htmlFor="finance-return-note">
                Motivo da devolução (obrigatório)
              </label>
              <textarea
                id="finance-return-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: certidão do fornecedor vencida; anexar nova versão antes de reenviar."
                className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" disabled={busy} onClick={() => setMode('idle')}>
                  Cancelar
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !reasonReady}
                  onClick={() => onReturn(target, note)}
                >
                  Confirmar devolução
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-sm font-medium" htmlFor="finance-authorize-note">
                Observação da autorização (opcional)
              </label>
              <textarea
                id="finance-authorize-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: dotação conferida na fonte vinculada ao protocolo."
                className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setMode('return')}>
                  Devolver a Compras
                </Button>
                <Button disabled={busy} onClick={() => onAuthorize(note.trim())}>
                  Autorizar compromisso e liberar entrega
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          Aguardando autorização do Financeiro. Você pode acompanhar o dossiê, mas a decisão é
          exclusiva do perfil financeiro.
        </p>
      )}
    </div>
  );
}

function SummaryItem({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 break-words font-medium">{value}</dd>
    </div>
  );
}

function StageCard({ icon: Icon, title, text, action = null }) {
  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl brand-gradient-soft">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1">
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}
