import WorkspaceTabs, { WorkspaceTab } from '@/components/common/WorkspaceTabs';
import { ProcessInboxReadMarker } from '@/components/app/SectorInboxProvider';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRightCircle,
  CheckCircle2,
  Clock3,
  FileSignature,
  ShieldCheck,
  Trash2,
  Undo2,
  UserCheck,
} from 'lucide-react';
import ProcessRequestDocuments from '@/components/process/ProcessRequestDocuments';
import PageHeader from '@/components/common/PageHeader';
import EthraProcessStepper from '@/components/ethra/EthraProcessStepper';
import BackButton from '@/components/common/BackButton';
import { Button } from '@/components/ui/button';
import PurchaseQuotationManager from '@/components/purchases/PurchaseQuotationManager';
import PurchaseRequestItemsPanel from '@/components/purchases/PurchaseRequestItemsPanel';
import PurchasePostAwardFlow from '@/modules/purchases/components/PurchasePostAwardFlow';
import ContractProcessFlow from '@/components/contracts/ContractProcessFlow';
import { signedProcessMovement } from '@/lib/signedActions';
import { deleteProcessAsAdmin } from '@/lib/processDeletion';
import { useAuth } from '@/lib/AuthContext';
import {
  getProcessDisplayStage,
  getProcessFlow,
  getProcessNextAction,
  PROCESS_STAGE_LABELS,
  PROCESS_STATUS_LABELS,
} from '@/modules/processes/config/processConfig';
import { loadProcessDetailContext } from '@/modules/processes/services/processService';
import { appConfirm, appPrompt } from '@/components/common/AppDialog';

export default function ProcessDetail() {
  const { id } = useParams();
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [process, setProcess] = useState(null);
  const [movements, setMovements] = useState([]);
  const [signatures, setSignatures] = useState([]);
  const [units, setUnits] = useState([]);
  const [deps, setDeps] = useState([]);
  const [funding, setFunding] = useState([]);
  const [amendments, setAmendments] = useState([]);
  const [user, setUser] = useState(null);
  const [note, setNote] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const historyPage = usePagination(movements, id, 10);
  const load = () =>
    loadProcessDetailContext(id)
      .then(
        ({
          process: current,
          movements,
          signatures,
          units,
          departments,
          funding,
          amendments,
          user,
        }) => {
          setProcess(current);
          setEditSubject(current?.subject || '');
          setEditDescription(current?.description || '');
          setMovements(movements);
          setSignatures(signatures);
          setUnits(units);
          setDeps(departments);
          setFunding(funding || []);
          setAmendments(amendments || []);
          setUser(user);
        },
      )
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, [id]);

  const unit = useMemo(() => units.find((u) => u.id === process?.unit_id), [units, process]);
  const dep = (id) => deps.find((d) => d.id === id)?.name || '—';
  const requesterDepartment = deps.find((d) => d.id === process?.requester_department_id);
  const targetDepartment = deps.find((d) => d.id === process?.target_department_id);
  const requesterParentDepartment = deps.find(
    (d) => d.id === requesterDepartment?.parent_department_id,
  );
  const currentDepartment = deps.find((d) => d.id === process?.current_department_id);
  const fundingSource = funding.find((row) => row.id === process?.funding_source_id) || null;
  const amendment =
    amendments.find(
      (row) =>
        row.id === process?.parliamentary_amendment_id ||
        row.id === fundingSource?.parliamentary_amendment_id,
    ) || null;
  const isAdmin = effectiveIsAdmin;
  const currentOriginApproverId =
    process?.coordinator_user_id ||
    requesterDepartment?.approval_user_id ||
    requesterDepartment?.coordinator_user_id ||
    (requesterDepartment?.approval_mode === 'parent_head'
      ? requesterParentDepartment?.approval_user_id ||
        requesterParentDepartment?.coordinator_user_id
      : '');
  const canCoordinatorAct = Boolean(
    user &&
      process &&
      (isAdmin || (user.id === currentOriginApproverId && hasPermission('process.approve.origin'))),
  );
  const isAdminOverride = Boolean(
    isAdmin &&
      ((currentOriginApproverId && user?.id !== currentOriginApproverId) ||
        (!currentOriginApproverId &&
          process?.coordinator_name &&
          process.coordinator_name !== 'Sem aprovação superior')),
  );
  const approvalWasOverride = Boolean(
    process?.coordinator_approval_status === 'approved' &&
      process?.coordinator_approved_by_user_id &&
      ((currentOriginApproverId &&
        process.coordinator_approved_by_user_id !== currentOriginApproverId) ||
        (!currentOriginApproverId &&
          process.coordinator_name &&
          process.coordinator_approved_by_name &&
          process.coordinator_approved_by_name !== process.coordinator_name)),
  );
  const destinationPermission =
    process?.process_type === 'purchase' ? 'purchase.approve' : 'contract.approve';
  const canDepartmentAct = Boolean(
    user &&
      process &&
      (isAdmin || hasPermission(destinationPermission)) &&
      (isAdmin ||
        user.department_id === process.current_department_id ||
        user.department_id === currentDepartment?.parent_department_id ||
        user.id === currentDepartment?.approval_user_id ||
        user.id === currentDepartment?.coordinator_user_id),
  );
  const canOperatePurchase = Boolean(isAdmin || hasPermission('purchase.manage'));
  const canOperatePurchasePostAward = Boolean(
    isAdmin ||
      hasPermission('purchase.manage') ||
      hasPermission('finance.manage') ||
      (['awaiting_delivery', 'receiving'].includes(process?.current_stage) &&
        (hasPermission('inventory.manage') || hasPermission('inventory.approve'))) ||
      user?.id === process?.requester_user_id,
  );
  const canOperateContract = Boolean(
    isAdmin || hasPermission('contract.manage') || hasPermission('legal.opinion.create'),
  );

  const runSignedAction = async ({ movementType, noteText, patch, actionLabel, snapshot }) => {
    if (!process || !user) return;
    setActionBusy(true);
    setActionError('');
    try {
      await signedProcessMovement({
        process,
        user,
        movementType,
        note: noteText,
        patch,
        actionLabel,
        snapshot,
      });
      setNote('');
      await load();
    } catch (err) {
      setActionError(
        err.message || 'Não foi possível registrar a ação e sua assinatura eletrônica.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  if (loading)
    return <div className="p-8 text-sm text-muted-foreground">Carregando processo...</div>;
  if (!process) return <div className="p-8">Processo não encontrado.</div>;

  const coordinatorApprove = () => {
    if (isAdminOverride && !note.trim()) {
      setActionError(
        `Você está usando uma liberação administrativa no lugar de ${process.coordinator_name || 'responsável hierárquico'}. Informe uma justificativa antes de liberar.`,
      );
      return;
    }
    return runSignedAction({
      movementType: 'coordinator_approved',
      actionLabel: isAdminOverride
        ? 'Liberação administrativa excepcional'
        : 'Liberação pelo responsável hierárquico do setor solicitante',
      noteText: isAdminOverride
        ? `Liberação administrativa excepcional realizada por ${user.full_name || user.email} em substituição ao responsável hierárquico previsto (${process.coordinator_name || 'não vinculado'}). Justificativa: ${note.trim()}`
        : note ||
          `Solicitação liberada pelo responsável hierárquico do setor ${requesterDepartment?.name || 'solicitante'} e encaminhada para ${targetDepartment?.name || 'o setor de destino'}.`,
      patch: {
        status: 'in_review',
        current_stage: 'department_analysis',
        current_department_id: process.target_department_id,
        current_responsible_user_id: '',
        coordinator_approval_status: 'approved',
        coordinator_approved_by_user_id: user.id,
        coordinator_approved_by_name: user.full_name || user.email,
        coordinator_approved_at: new Date().toISOString(),
      },
      snapshot: {
        approval_level: 'requester_department_coordinator',
        admin_override: isAdminOverride,
        expected_approver_user_id: currentOriginApproverId,
        expected_approver_name: process.coordinator_name || '',
        actual_approver_user_id: user.id,
        actual_approver_name: user.full_name || user.email,
        target_department_id: process.target_department_id,
        target_department_name: process.target_department_name || targetDepartment?.name,
      },
    });
  };

  const coordinatorReject = () =>
    runSignedAction({
      movementType: 'coordinator_rejected',
      actionLabel: 'Reprovação pelo responsável hierárquico do setor solicitante',
      noteText: note || 'Solicitação reprovada pelo responsável hierárquico do setor solicitante.',
      patch: {
        status: 'rejected',
        coordinator_approval_status: 'rejected',
        rejection_reason: note || 'Reprovada pelo responsável hierárquico do setor solicitante.',
      },
      snapshot: { approval_level: 'requester_department_coordinator' },
    });

  const coordinatorReturn = () =>
    runSignedAction({
      movementType: 'coordinator_returned',
      actionLabel: 'Devolução pelo responsável hierárquico do setor solicitante',
      noteText:
        note || 'Solicitação devolvida pela chefia responsável ao solicitante para correção.',
      patch: {
        status: 'returned',
        coordinator_approval_status: 'returned',
        returned_reason: note || 'Devolvida pela chefia responsável do setor solicitante.',
        current_responsible_user_id: process.requester_user_id,
      },
      snapshot: { approval_level: 'requester_department_coordinator' },
    });

  const departmentApprove = () =>
    runSignedAction({
      movementType: 'approved',
      actionLabel: `Aprovação pelo setor ${targetDepartment?.name || dep(process.current_department_id)}`,
      noteText:
        note ||
        `Solicitação aprovada pelo setor ${targetDepartment?.name || dep(process.current_department_id)}.`,
      patch: {
        status: 'approved',
        current_stage: process.process_type === 'purchase' ? 'pricing' : 'market_research',
      },
      snapshot: { approval_level: 'destination_department' },
    });

  const departmentReject = () =>
    runSignedAction({
      movementType: 'rejected',
      actionLabel: `Reprovação pelo setor ${targetDepartment?.name || dep(process.current_department_id)}`,
      noteText: note || 'Solicitação reprovada pelo setor responsável.',
      patch: { status: 'rejected', rejection_reason: note || 'Reprovada pelo setor responsável.' },
      snapshot: { approval_level: 'destination_department' },
    });

  const departmentReturn = () =>
    runSignedAction({
      movementType: 'returned',
      actionLabel: `Devolução pelo setor ${targetDepartment?.name || dep(process.current_department_id)}`,
      noteText: note || 'Solicitação devolvida para correção.',
      patch: {
        status: 'returned',
        returned_reason: note || 'Devolvida para correção.',
        current_department_id: process.requester_department_id,
        current_responsible_user_id: process.requester_user_id,
      },
      snapshot: { approval_level: 'destination_department' },
    });

  const correctAndResubmit = () =>
    runSignedAction({
      movementType: 'corrected',
      actionLabel: 'Correção e reenvio da solicitação',
      noteText:
        'Solicitação corrigida pelo setor de origem e reenviada para nova liberação hierárquica.',
      patch: {
        subject: editSubject.trim(),
        description: editDescription.trim(),
        status: 'pending_coordinator_approval',
        current_stage: 'coordinator_approval',
        current_department_id: process.requester_department_id,
        current_responsible_user_id: process.coordinator_user_id,
        coordinator_approval_status: 'pending',
        returned_reason: '',
      },
      snapshot: {
        correction: true,
        previous_subject: process.subject,
        new_subject: editSubject.trim(),
      },
    });

  const signatureByMovement = (movementId) => signatures.find((s) => s.movement_id === movementId);
  const deleteProcess = async () => {
    if (!isAdmin) return;
    const confirmation = await appPrompt(
      `Exclusão permanente de ${process.protocol_number}.\n\nPara confirmar, digite exatamente: EXCLUIR`,
    );
    if (confirmation !== 'EXCLUIR') return;
    const reason =
      (await appPrompt(
        'Motivo da exclusão (opcional):',
        'Processo de teste / cadastro indevido',
      )) || 'Exclusão manual pelo Superadmin';
    setActionBusy(true);
    setActionError('');
    try {
      await deleteProcessAsAdmin(process, user, reason);
      navigate('/protocolos', { replace: true });
    } catch (err) {
      setActionError(err.message || 'Não foi possível excluir o processo.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <ProcessInboxReadMarker process={process} />
      <PageHeader
        eyebrow={`${unit?.code || ''} • ${process.process_type === 'purchase' ? 'Compra' : 'Contratação'}`}
        title={process.protocol_number}
        description={process.subject}
        action={
          <div className="flex flex-wrap gap-2">
            <BackButton fallback="/protocolos" />
          </div>
        }
      />
      {actionError && (
        <div className="mb-5 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {actionError}
        </div>
      )}

      <NextActionBanner
        process={process}
        currentDepartmentName={currentDepartment?.name || targetDepartment?.name}
        lastReturn={lastSectorReturn(movements, process)}
        departmentName={dep}
      />

      <div className="mb-4 grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-3 xl:grid-cols-5">
        <Info
          label="Etapa atual"
          value={PROCESS_STAGE_LABELS[process.current_stage] || process.current_stage}
        />
        <Info label="Status" value={PROCESS_STATUS_LABELS[process.status] || process.status} />
        <Info label="Prioridade" value={process.priority === 'urgent' ? 'Urgente' : 'Normal'} />
        <Info
          label="Fonte de recurso"
          value={fundingSource ? `${fundingSource.code} — ${fundingSource.name}` : 'Não vinculada'}
        />
        <Info label="Emenda" value={amendment ? amendment.code : 'Não vinculada'} />
      </div>

      {!['rejected', 'cancelled'].includes(process.status) && (
        <EthraProcessStepper
          className="mb-5"
          stages={getProcessFlow(process.process_type)}
          currentStage={getProcessDisplayStage(process.current_stage)}
          labels={PROCESS_STAGE_LABELS}
        />
      )}
      {amendment && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Recurso com destinação específica
              </p>
              <p className="mt-1 font-semibold">
                Emenda {amendment.code} •{' '}
                {amendment.author_name || amendment.granting_body || 'Origem pública'}
              </p>
              <p className="mt-1 max-w-4xl text-sm leading-6 text-amber-950">
                <strong>Finalidade:</strong> {amendment.purpose}
              </p>
              {process.funding_destination_note && (
                <p className="mt-1 text-xs leading-5 text-amber-900">
                  <strong>Justificativa do processo:</strong> {process.funding_destination_note}
                </p>
              )}
            </div>
            <span className="rounded-full border border-amber-300 bg-white/70 px-3 py-1 text-xs font-semibold text-amber-900">
              {process.funding_destination_confirmed
                ? 'Destinação confirmada'
                : 'Compatibilidade pendente'}
            </span>
          </div>
        </div>
      )}
      <WorkspaceTabs key={id} defaultValue="work" label="Áreas do processo">
        <WorkspaceTab value="work" label="Etapa atual">
          {process.process_type === 'purchase' &&
            !['pricing', 'quotations', 'supplier_documents'].includes(process.current_stage) && (
              <PurchaseRequestItemsPanel
                process={process}
                user={user}
                onChanged={load}
                title="Itens solicitados"
                description="Os itens pertencem ao setor solicitante. Antes do início das cotações, o solicitante ou um administrador pode corrigir descrição, especificação, quantidade ou unidade; todas as alterações ficam registradas."
              />
            )}

          {process.process_type === 'purchase' &&
            ['coordinator_approval', 'department_analysis'].includes(process.current_stage) && (
              <div className="mb-5">
                <ProcessRequestDocuments
                  process={process}
                  user={user}
                  isAdmin={isAdmin}
                  onChanged={load}
                  compact
                />
              </div>
            )}

          {process.current_stage === 'coordinator_approval' &&
            process.status === 'pending_coordinator_approval' &&
            (canCoordinatorAct ? (
              <DecisionCard
                icon={UserCheck}
                title={
                  isAdminOverride ? 'Liberação administrativa excepcional' : 'Liberação hierárquica'
                }
                description={
                  isAdminOverride
                    ? `O responsável previsto é ${process.coordinator_name || 'a chefia hierárquica'}. Como você está usando o acesso Master, a liberação será registrada em seu nome como override administrativo — nunca como se tivesse sido feita por ${process.coordinator_name || 'outra pessoa'}. A justificativa é obrigatória.`
                    : `Esta solicitação ainda não foi encaminhada para ${targetDepartment?.name || 'o setor de destino'}. A chefia imediata prevista no organograma deve liberar, devolver ou reprovar. A decisão gera assinatura eletrônica automática.`
                }
                note={note}
                setNote={setNote}
                busy={actionBusy}
                approveLabel="Liberar e encaminhar"
                onApprove={coordinatorApprove}
                onReturn={coordinatorReturn}
                onReject={coordinatorReject}
              />
            ) : (
              <WaitingCard
                title="Aguardando liberação hierárquica"
                description={`Somente ${process.coordinator_name || 'a chefia responsável do setor solicitante'} ou um administrador pode liberar esta solicitação antes do encaminhamento para ${targetDepartment?.name || 'o setor responsável'}.`}
              />
            ))}

          {process.current_stage === 'department_analysis' &&
            (canDepartmentAct ? (
              <DecisionCard
                icon={CheckCircle2}
                title={`Análise — ${targetDepartment?.name || dep(process.current_department_id)}`}
                description="O setor responsável recebeu a solicitação já liberada pelo coordenador do setor de origem. A decisão também será assinada eletronicamente e registrada na linha do tempo."
                note={note}
                setNote={setNote}
                busy={actionBusy}
                approveLabel="Aprovar solicitação"
                onApprove={departmentApprove}
                onReturn={departmentReturn}
                onReject={departmentReject}
              />
            ) : (
              <WaitingCard
                title={`Em análise por ${targetDepartment?.name || dep(process.current_department_id)}`}
                description={`A decisão desta análise exige alçada de aprovação (${process.process_type === 'purchase' ? 'aprovação de Compras' : 'aprovação de Contratos'}), normalmente da chefia do setor. Você pode acompanhar o dossiê; a cotação começa após a aprovação.`}
              />
            ))}

          {process.status === 'returned' && (isAdmin || user?.id === process.requester_user_id) && (
            <CorrectionCard
              subject={editSubject}
              setSubject={setEditSubject}
              description={editDescription}
              setDescription={setEditDescription}
              busy={actionBusy}
              reason={process.returned_reason}
              onSubmit={correctAndResubmit}
            />
          )}

          {process.process_type === 'purchase' &&
            ['pricing', 'quotations'].includes(process.current_stage) &&
            !['rejected', 'cancelled'].includes(process.status) &&
            (canOperatePurchase ? (
              <PurchaseQuotationManager
                process={process}
                user={user}
                unit={unit}
                onProcessChanged={load}
              />
            ) : (
              <WaitingCard
                title="Em tratamento pelo setor de Compras"
                description="Você pode acompanhar a solicitação e a trilha de movimentações, mas as cotações e decisões operacionais são exclusivas de usuários com permissão de Compras."
              />
            ))}

          {process.process_type === 'purchase' &&
            [
              'supplier_documents',
              'purchase_completed',
              'finance_processing',
              'awaiting_delivery',
              'receiving',
              'awaiting_attestation',
              'finance_payment',
              'paid',
            ].includes(process.current_stage) &&
            !['rejected', 'cancelled'].includes(process.status) &&
            (canOperatePurchasePostAward ? (
              <PurchasePostAwardFlow process={process} user={user} onChanged={load} />
            ) : (
              <WaitingCard
                title="Processo em etapa pós-compra"
                description="Esta etapa está sob responsabilidade do setor competente definido no fluxo. Você pode acompanhar a trilha, mas não possui permissão operacional para agir."
              />
            ))}

          {process.process_type === 'contracting' &&
            !['coordinator_approval', 'department_analysis'].includes(process.current_stage) &&
            !['rejected', 'cancelled'].includes(process.status) &&
            (canOperateContract ? (
              <ContractProcessFlow process={process} user={user} onChanged={load} />
            ) : (
              <WaitingCard
                title="Em tratamento pelo setor competente"
                description="Você pode acompanhar o processo, mas as etapas de Contratos e Jurídico são operadas somente pelos perfis autorizados."
              />
            ))}
        </WorkspaceTab>
        <WorkspaceTab value="request" label="Solicitação">
          <div className="rounded-xl border bg-card p-6">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <Info
                label="Status"
                value={PROCESS_STATUS_LABELS[process.status] || process.status}
              />
              <Info
                label="Etapa atual"
                value={PROCESS_STAGE_LABELS[process.current_stage] || process.current_stage}
              />
              <Info
                label="Responsável atual"
                value={
                  process.status === 'returned'
                    ? `${process.requester_name || 'Solicitante'} (correção)`
                    : process.current_stage === 'coordinator_approval'
                      ? process.coordinator_name
                      : dep(process.current_department_id)
                }
              />
              <Info label="Solicitante" value={process.requester_name} />
              <Info label="Setor solicitante" value={dep(process.requester_department_id)} />
              <Info
                label="Destino"
                value={targetDepartment?.name || process.target_department_name || '—'}
              />
              <Info
                label="Responsável previsto pela liberação"
                value={process.coordinator_name || 'Não configurado'}
              />
              <Info
                label="Liberação interna"
                value={coordinatorStatus(process.coordinator_approval_status)}
              />
              {process.coordinator_approval_status === 'approved' && (
                <Info
                  label="Liberação efetuada por"
                  value={`${process.coordinator_approved_by_name || '—'}${approvalWasOverride ? ' • override administrativo' : ''}`}
                />
              )}
              <Info
                label="Prioridade"
                value={process.priority === 'urgent' ? 'Urgente' : 'Normal'}
              />
            </div>
            <div className="mt-6 border-t pt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Descrição da necessidade
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{process.description}</p>
            </div>
          </div>
          <div className="mt-5">
            <ProcessRequestDocuments
              process={process}
              user={user}
              isAdmin={isAdmin}
              onChanged={load}
            />
          </div>
        </WorkspaceTab>
        <WorkspaceTab value="history" label="Andamentos" count={movements.length}>
          <div className="rounded-xl border bg-card p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-semibold">Andamentos e assinaturas</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Trilha cronológica imutável das ações registradas no processo.
                </p>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                {signatures.length} assinatura(s)
              </span>
            </div>
            <div className="mt-5 space-y-5">
              {movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma movimentação registrada.</p>
              ) : (
                historyPage.rows.map((m) => {
                  const sig = signatureByMovement(m.id);
                  return (
                    <div key={m.id} className="relative border-l-2 border-muted pl-5">
                      <span
                        className={`absolute -left-[5px] top-1 h-2 w-2 rounded-full ${sig ? 'bg-[#45ad7d]' : 'bg-muted-foreground/35'}`}
                      />
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{movementTitle(m.movement_type)}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {new Date(m.occurred_at).toLocaleString('pt-BR')} • {m.user_name}
                          </p>
                        </div>
                        {sig && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#45ad7d]/25 bg-[#45ad7d]/5 px-2.5 py-1 text-[10px] font-semibold text-[#318763]">
                            <FileSignature className="h-3 w-3" />
                            Assinado eletronicamente
                          </span>
                        )}
                      </div>
                      {m.note && <p className="mt-2 text-sm">{m.note}</p>}
                      {sig && (
                        <div className="mt-2 rounded-lg bg-muted/35 px-3 py-2">
                          <p className="text-[11px] text-muted-foreground">
                            <strong className="text-foreground/75">Assinante:</strong>{' '}
                            {sig.user_name}
                            {sig.user_email ? ` • ${sig.user_email}` : ''}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            <strong className="text-foreground/75">Data/hora:</strong>{' '}
                            {new Date(sig.signed_at).toLocaleString('pt-BR')}{' '}
                            {sig.payload_hash && (
                              <>
                                • <strong className="text-foreground/75">Integridade:</strong>{' '}
                                {sig.payload_hash.slice(0, 12)}…
                              </>
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <PageNavigation {...historyPage} label="andamentos carregados" />
          </div>
        </WorkspaceTab>
        <WorkspaceTab value="trace" label="Fluxo e controles">
          <div className="mb-6 rounded-xl border bg-card p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <FlowPoint
                label="Origem"
                value={requesterDepartment?.name || '—'}
                done
                active={false}
              />
              <FlowLine done={process.coordinator_approval_status === 'approved'} />
              <FlowPoint
                label="Liberação hierárquica"
                value={process.coordinator_name || 'Responsável hierárquico'}
                done={process.coordinator_approval_status === 'approved'}
                active={process.current_stage === 'coordinator_approval'}
              />
              <FlowLine done={process.coordinator_approval_status === 'approved'} />
              <FlowPoint
                label="Destino"
                value={targetDepartment?.name || process.target_department_name || '—'}
                done={!['coordinator_approval', 'request'].includes(process.current_stage)}
                active={process.current_stage === 'department_analysis'}
              />
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
              Cada decisão e alteração registrada no processo recebe identificação do usuário,
              data/hora e assinatura eletrônica vinculada à sessão autenticada.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-xl border bg-card p-5">
              <h3 className="font-heading font-semibold">Progresso</h3>
              <div className="mt-4 space-y-3">
                {getProcessFlow(process.process_type).map((s) => (
                  <div key={s} className="flex items-center gap-3 text-sm">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${s === process.current_stage ? 'bg-[#189bd2]' : 'bg-muted-foreground/20'}`}
                    />
                    <span
                      className={
                        s === process.current_stage ? 'font-medium' : 'text-muted-foreground'
                      }
                    >
                      {PROCESS_STAGE_LABELS[s]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-5">
              <h3 className="font-heading font-semibold">Rastreabilidade</h3>
              <div className="mt-4 space-y-3 text-sm">
                <Info
                  label="Aberto em"
                  value={new Date(process.opened_at).toLocaleString('pt-BR')}
                />
                <Info
                  label="Último andamento"
                  value={new Date(process.last_movement_at).toLocaleString('pt-BR')}
                />
                <Info label="Ano" value={String(process.year)} />
                <Info label="Assinaturas eletrônicas" value={String(signatures.length)} />
              </div>
              <div className="mt-4 rounded-lg border border-[#45ad7d]/20 bg-[#45ad7d]/5 p-3">
                <p className="text-xs leading-5 text-muted-foreground">
                  <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[#318763]" />A assinatura
                  eletrônica deste módulo é um registro interno vinculado à conta autenticada,
                  data/hora e resumo criptográfico da ação.
                </p>
              </div>
            </div>
          </div>
          <div className="flex justify-end">
            {' '}
            {isAdmin && (
              <Button variant="destructive" disabled={actionBusy} onClick={deleteProcess}>
                <Trash2 className="mr-1.5 h-4 w-4" />
                Excluir processo
              </Button>
            )}
          </div>
        </WorkspaceTab>
      </WorkspaceTabs>
    </div>
  );
}

// Mirrors NOTE_MIN_LENGTH enforced by secureProcessAction.
const NOTE_MIN = 10;

// The most recent sector-to-sector return that brought the process to its current
// stage (e.g. Financeiro → Compras). Shown until the process moves on.
function lastSectorReturn(movements, process) {
  if (!process || process.status === 'returned') return null;
  const latest = [...(movements || [])].sort(
    (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at),
  );
  const lastStageMove = latest.find((m) => m.from_stage !== m.to_stage);
  if (
    lastStageMove?.movement_type === 'returned' &&
    lastStageMove.to_stage === process.current_stage
  )
    return lastStageMove;
  return null;
}

function NextActionBanner({ process, currentDepartmentName, lastReturn, departmentName }) {
  const resolved = getProcessNextAction(process);
  if (!resolved) return null;
  const next =
    process.current_stage === 'department_analysis' && currentDepartmentName
      ? { ...resolved, actor: `${currentDepartmentName} (alçada de aprovação)` }
      : resolved;
  const tones = {
    active:
      'border-sky-300/60 bg-sky-50 text-sky-950 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-50',
    returned:
      'border-amber-300/70 bg-amber-50 text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-50',
    done: 'border-emerald-300/60 bg-emerald-50 text-emerald-950 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-50',
    closed: 'border-border bg-muted/40 text-foreground',
  };
  const Icon =
    next.tone === 'done' ? CheckCircle2 : next.tone === 'returned' ? Undo2 : ArrowRightCircle;
  return (
    <div
      role="status"
      className={`mb-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${tones[next.tone] || tones.active}`}
    >
      <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[.14em] opacity-80">
          {next.tone === 'done' ? 'Situação' : 'Próxima ação'}
        </p>
        <p className="mt-0.5 break-words text-sm font-semibold leading-6">
          {next.actor ? `${next.actor}: ` : ''}
          {next.action}
        </p>
        {process.status === 'returned' && process.returned_reason && (
          <p className="mt-1 break-words text-sm">
            <strong>Motivo da devolução:</strong> {process.returned_reason}
          </p>
        )}
        {lastReturn && (
          <p className="mt-1 break-words text-sm">
            <strong>
              Devolvido por {lastReturn.user_name}
              {lastReturn.from_department_id
                ? ` (${departmentName(lastReturn.from_department_id)})`
                : ''}
              :
            </strong>{' '}
            {lastReturn.note}
          </p>
        )}
      </div>
      <div className="shrink-0 text-xs leading-5 opacity-90 sm:text-right">
        {currentDepartmentName && next.tone !== 'done' && (
          <p>
            <span className="opacity-75">Setor atual:</span>{' '}
            <strong>{currentDepartmentName}</strong>
          </p>
        )}
        {next.next && PROCESS_STAGE_LABELS[next.next] && (
          <p>
            <span className="opacity-75">Depois:</span> {PROCESS_STAGE_LABELS[next.next]}
          </p>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="break-words text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-medium leading-5">{value || '—'}</p>
    </div>
  );
}
function DecisionCard({
  icon: Icon,
  title,
  description,
  note,
  setNote,
  busy,
  approveLabel,
  onApprove,
  onReturn,
  onReject,
}) {
  const reasonReady = String(note || '').trim().length >= NOTE_MIN;
  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-[#45ad7d]/8 p-2 text-[#318763]">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
      </div>
      <label className="mt-4 block text-sm font-medium" htmlFor="process-decision-note">
        Observação / motivo
      </label>
      <textarea
        id="process-decision-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
        placeholder="Opcional para liberar. Obrigatório para devolver ou reprovar: explique o que precisa ser corrigido."
        aria-describedby="process-decision-hint"
      />
      <p id="process-decision-hint" className="mt-1.5 text-xs text-muted-foreground">
        {reasonReady
          ? 'Motivo registrado. Ele ficará na linha do tempo do processo.'
          : `Para devolver ou reprovar, informe o motivo (mínimo ${NOTE_MIN} caracteres).`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onApprove}>
          {approveLabel}
        </Button>
        <Button disabled={busy || !reasonReady} variant="outline" onClick={onReturn}>
          Devolver para correção
        </Button>
        <Button
          disabled={busy || !reasonReady}
          variant="destructive"
          onClick={async () => {
            if (await appConfirm('Reprovar encerra a solicitação. Confirma a reprovação?'))
              onReject();
          }}
        >
          Reprovar
        </Button>
      </div>
    </div>
  );
}
function WaitingCard({ title, description }) {
  return (
    <div className="rounded-xl border border-amber-200/70 bg-amber-50/45 p-5">
      <div className="flex gap-3">
        <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <h2 className="font-heading font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
      </div>
    </div>
  );
}
function CorrectionCard({
  subject,
  setSubject,
  description,
  setDescription,
  busy,
  reason,
  onSubmit,
}) {
  return (
    <div className="rounded-xl border border-amber-200/70 bg-card p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
          <Clock3 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-heading text-lg font-semibold">Correção solicitada</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Revise a solicitação e reenvie. O reenvio passará novamente pela liberação hierárquica e
            receberá nova assinatura eletrônica.
          </p>
          {reason && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <strong>Motivo:</strong> {reason}
            </p>
          )}
        </div>
      </div>
      <label className="mt-4 block text-sm font-medium">
        Assunto
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
        />
      </label>
      <label className="mt-4 block text-sm font-medium">
        Descrição
        <textarea
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
        />
      </label>
      <div className="mt-4 flex justify-end">
        <Button disabled={busy || !subject.trim() || !description.trim()} onClick={onSubmit}>
          {busy ? 'Reenviando...' : 'Salvar correções e reenviar'}
        </Button>
      </div>
    </div>
  );
}
function FlowPoint({ label, value, done, active }) {
  return (
    <div
      className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${active ? 'border-[#189bd2]/30 bg-[#189bd2]/5' : done ? 'border-[#45ad7d]/20 bg-[#45ad7d]/4' : 'bg-muted/25'}`}
    >
      <p className="break-words text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 flex items-start gap-2">
        <span
          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${done ? 'bg-[#45ad7d]' : active ? 'bg-[#189bd2]' : 'bg-muted-foreground/30'}`}
        />
        <p className="min-w-0 break-words text-sm font-semibold leading-5">{value}</p>
      </div>
    </div>
  );
}
function FlowLine({ done }) {
  return (
    <div
      className={`hidden h-px w-8 shrink-0 lg:block ${done ? 'bg-[#45ad7d]/45' : 'bg-border'}`}
    />
  );
}
function coordinatorStatus(v) {
  return (
    { pending: 'Pendente', approved: 'Liberada', rejected: 'Reprovada', returned: 'Devolvida' }[
      v
    ] || 'Pendente'
  );
}
function movementTitle(t) {
  return (
    {
      created: 'Processo criado',
      forwarded: 'Encaminhado',
      coordinator_approved: 'Liberação hierárquica aprovada',
      coordinator_rejected: 'Reprovado pela chefia responsável',
      coordinator_returned: 'Devolvido pela chefia responsável',
      approved: 'Solicitação aprovada',
      rejected: 'Solicitação reprovada',
      returned: 'Devolvido para correção',
      corrected: 'Corrigido e reenviado',
      stage_changed: 'Etapa alterada',
      comment: 'Comentário',
      document_added: 'Documento adicionado',
      updated: 'Registro atualizado',
    }[t] || t
  );
}
