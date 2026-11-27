import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, FileCheck2, FileSignature } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import ProcessDocumentManager from '@/components/process/ProcessDocumentManager';
import {
  CONTRACT_SERVICE_KIND_LABELS,
  requiredContractDocumentCodes,
} from '@/modules/contracts/config/contractConfig';
import ContractQuotationManager from '@/components/contracts/ContractQuotationManager';
import { openPrivateFile } from '@/lib/privateFiles';
import { signedProcessMovement } from '@/lib/signedActions';
import { useAuth } from '@/lib/AuthContext';
import {
  formalizeContractFromProcess,
  loadContractProcessContext,
  saveContractProcessArtifact,
} from '@/modules/contracts/services/contractProcessService';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const newFormalizationCommandId = () =>
  `CONFORM-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export default function ContractProcessFlow({ process, user, onChanged }) {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const canManageContract = Boolean(effectiveIsAdmin || hasPermission('contract.manage'));
  const canLegal = Boolean(effectiveIsAdmin || hasPermission('legal.opinion.create'));
  const [docs, setDocs] = useState([]),
    [maps, setMaps] = useState([]),
    [quotes, setQuotes] = useState([]),
    [contracts, setContracts] = useState([]),
    [departments, setDepartments] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [artifact, setArtifact] = useState({ file: null, notes: '' });
  const [finalForm, setFinalForm] = useState({
    contract_number: '',
    signature_date: '',
    start_date: '',
    end_date: '',
    monthly_value: '',
    current_value: '',
    payment_frequency: 'monthly',
    category: '',
    contract_type: 'Prestação de serviços',
    service_kind: 'general',
    notes: '',
    file: null,
  });
  const [formalizationCommandId] = useState(() => newFormalizationCommandId());

  const load = () =>
    loadContractProcessContext(process).then(({ docs, maps, quotes, contracts, departments }) => {
      setDocs(docs);
      setMaps(maps);
      setQuotes(quotes);
      setContracts(contracts);
      setDepartments(departments);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar o fluxo contratual.'));
  }, [process.id, process.current_stage]);

  const latest = useMemo(() => {
    const x = {};
    [...docs]
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
      .forEach((d) => {
        if (!x[d.document_type]) x[d.document_type] = d;
      });
    return x;
  }, [docs]);
  const approvedMap = maps.find((m) => m.status === 'approved');
  const selectedQuote =
    quotes.find((q) => q.id === approvedMap?.selected_quotation_id) ||
    quotes.find((q) => q.status === 'selected');
  const contract = contracts[0];
  const docsReady = requiredContractDocumentCodes(finalForm.service_kind).every(
    (code) => latest[code],
  );
  const legalDepartment = departments.find((d) => normalize(d.name) === 'juridico');
  const contractsDepartment =
    departments.find((d) => d.id === process.target_department_id) ||
    departments.find((d) => normalize(d.name) === 'contratos');

  const advance = async ({ toStage, label, note, snapshot = {}, extraPatch = {} }) => {
    setBusy(true);
    setError('');
    try {
      await signedProcessMovement({
        process,
        user,
        movementType: 'stage_changed',
        actionLabel: label,
        note,
        patch: { status: 'in_progress', current_stage: toStage, ...extraPatch },
        snapshot,
      });
      await onChanged?.();
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível avançar o processo.');
    } finally {
      setBusy(false);
    }
  };

  const saveArtifact = async ({ type, name, nextStage, label, note, targetDepartmentId }) => {
    if (!artifact.file) return;
    setBusy(true);
    setError('');
    try {
      await saveContractProcessArtifact({
        process,
        user,
        file: artifact.file,
        notes: artifact.notes,
        type,
        name,
        nextStage,
        label,
        note,
        targetDepartmentId,
      });
      setArtifact({ file: null, notes: '' });
      await onChanged?.();
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o documento.');
    } finally {
      setBusy(false);
    }
  };

  const legalDecision = async (favorable) => {
    if (!canLegal) {
      setError('Somente o perfil Jurídico pode registrar o resultado do parecer.');
      return;
    }
    if (!latest.parecer_juridico) {
      setError('Anexe o parecer jurídico antes de registrar a decisão.');
      return;
    }
    await advance({
      toStage: favorable ? 'formalization' : 'legal_adjustment',
      label: favorable ? 'Parecer jurídico favorável' : 'Parecer jurídico com ajustes',
      note: favorable
        ? 'Parecer jurídico favorável registrado. Processo encaminhado para formalização.'
        : 'Parecer jurídico apontou necessidade de ajustes. Processo devolvido para adequação da minuta.',
      snapshot: {
        legal_result: favorable ? 'favorable' : 'adjustment',
        legal_document_id: latest.parecer_juridico.id,
      },
      extraPatch: contractsDepartment?.id ? { current_department_id: contractsDepartment.id } : {},
    });
  };

  const createContract = async (e) => {
    e.preventDefault();
    if (!canManageContract) {
      setError('Seu perfil não possui permissão para formalizar contratos.');
      return;
    }
    if (!finalForm.file || !selectedQuote) {
      setError('Anexe o contrato assinado e confirme a proposta selecionada.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const existing = contract;
      if (existing) {
        await advance({
          toStage: 'contract_monitoring',
          label: 'Contrato já formalizado',
          note: `Contrato ${existing.contract_number} já está cadastrado e seguirá para acompanhamento.`,
        });
        return;
      }
      await formalizeContractFromProcess({
        process,
        selectedQuote,
        form: finalForm,
        commandId: formalizationCommandId,
      });
      await onChanged?.();
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível formalizar o contrato.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <ContractSteps stage={process.current_stage} />

      {process.current_stage === 'market_research' &&
        (canManageContract ? (
          <ContractQuotationManager process={process} user={user} onChanged={onChanged} />
        ) : (
          <StageWaiting
            title="Pesquisa de mercado em Contratos"
            text="Somente usuários com permissão de Contratos podem registrar propostas e gerar o mapa de cotação."
          />
        ))}

      {process.current_stage === 'contract_documents' &&
        (canManageContract ? (
          <>
            <div className="rounded-xl border bg-card p-5">
              <label className="text-sm font-medium">
                Natureza da contratação
                <select
                  value={finalForm.service_kind}
                  onChange={(e) => setFinalForm({ ...finalForm, service_kind: e.target.value })}
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 md:max-w-xl"
                >
                  {Object.entries(CONTRACT_SERVICE_KIND_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <span className="mt-1.5 block text-xs text-muted-foreground">
                  A natureza define a matriz documental aplicável. Serviço médico especializado
                  exige RQE; médico sem atuação como especialista não.
                </span>
              </label>
            </div>
            <ProcessDocumentManager
              process={process}
              user={user}
              serviceKind={finalForm.service_kind}
              onChanged={() => {
                load();
                onChanged?.();
              }}
            />
            <div className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Conferência documental</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    O processo só avança para minuta após a documentação obrigatória do fornecedor
                    vencedor.
                  </p>
                </div>
                <Button
                  disabled={busy || !docsReady}
                  onClick={() =>
                    advance({
                      toStage: 'draft',
                      label: 'Documentação contratual conferida',
                      note: 'Documentação obrigatória do fornecedor conferida. Processo liberado para elaboração da minuta.',
                    })
                  }
                >
                  Elaborar minuta <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
              {!docsReady && (
                <p className="status-warning mt-3 rounded-lg border px-3 py-2 text-xs">
                  Ainda existem documentos obrigatórios pendentes para a natureza selecionada.
                </p>
              )}
            </div>
          </>
        ) : (
          <StageWaiting
            title="Documentação contratual"
            text="A conferência e inclusão dos documentos do fornecedor vencedor são de responsabilidade do setor de Contratos."
          />
        ))}

      {process.current_stage === 'draft' &&
        (canManageContract ? (
          <ArtifactCard
            title="Minuta contratual"
            description="Anexe a minuta elaborada pelo Departamento de Contratos. Ao salvar, o processo será encaminhado ao Jurídico."
            artifact={artifact}
            setArtifact={setArtifact}
            busy={busy}
            existing={latest.minuta_contratual}
            onView={openPrivateFile}
            button="Salvar minuta e enviar ao Jurídico"
            onSave={() =>
              saveArtifact({
                type: 'minuta_contratual',
                name: 'Minuta contratual',
                nextStage: 'legal_review',
                label: 'Minuta elaborada e enviada ao Jurídico',
                note: 'Minuta contratual anexada e processo encaminhado ao Jurídico para emissão de parecer.',
                targetDepartmentId: legalDepartment?.id,
              })
            }
          />
        ) : (
          <StageWaiting
            title="Elaboração da minuta"
            text="A minuta é preparada e encaminhada pelo setor de Contratos."
          />
        ))}

      {process.current_stage === 'legal_review' &&
        (canLegal ? (
          <div className="space-y-4">
            <ArtifactCard
              title="Parecer Jurídico"
              description="Anexe o parecer emitido pelo Jurídico. Depois registre se o parecer é favorável ou se exige ajustes."
              artifact={artifact}
              setArtifact={setArtifact}
              busy={busy}
              existing={latest.parecer_juridico}
              onView={openPrivateFile}
              button="Salvar parecer"
              onSave={() =>
                saveArtifact({
                  type: 'parecer_juridico',
                  name: 'Parecer Jurídico',
                  nextStage: 'legal_review',
                  label: 'Inclusão de Parecer Jurídico',
                  note: 'Parecer Jurídico anexado ao processo.',
                  targetDepartmentId: legalDepartment?.id,
                })
              }
            />
            {latest.parecer_juridico && (
              <div className="rounded-xl border bg-card p-5">
                <h3 className="font-semibold">Resultado do parecer</h3>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => legalDecision(true)}>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Parecer favorável
                  </Button>
                  <Button disabled={busy} variant="outline" onClick={() => legalDecision(false)}>
                    Exige ajustes na minuta
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <StageWaiting
            title="Análise Jurídica"
            text="O processo está com o Jurídico. Somente usuários com permissão jurídica podem anexar e concluir o parecer."
          />
        ))}

      {process.current_stage === 'legal_adjustment' &&
        (canManageContract ? (
          <ArtifactCard
            title="Minuta ajustada"
            description="Anexe a versão corrigida conforme o parecer e reencaminhe ao Jurídico."
            artifact={artifact}
            setArtifact={setArtifact}
            busy={busy}
            existing={latest.minuta_ajustada}
            onView={openPrivateFile}
            button="Salvar ajustes e reenviar"
            onSave={() =>
              saveArtifact({
                type: 'minuta_ajustada',
                name: 'Minuta contratual ajustada',
                nextStage: 'legal_review',
                label: 'Ajuste da minuta e reenvio ao Jurídico',
                note: 'Minuta ajustada conforme parecer jurídico e reenviada para nova análise.',
                targetDepartmentId: legalDepartment?.id,
              })
            }
          />
        ) : (
          <StageWaiting
            title="Ajustes da minuta"
            text="Os ajustes solicitados pelo Jurídico são realizados pelo setor de Contratos antes do reenvio."
          />
        ))}

      {process.current_stage === 'formalization' &&
        (canManageContract ? (
          <ArtifactCard
            title="Instrumento final para assinatura"
            description="Anexe a versão final consolidada do contrato antes da coleta de assinaturas."
            artifact={artifact}
            setArtifact={setArtifact}
            busy={busy}
            existing={latest.instrumento_final}
            onView={openPrivateFile}
            button="Finalizar instrumento"
            onSave={() =>
              saveArtifact({
                type: 'instrumento_final',
                name: 'Instrumento contratual final',
                nextStage: 'signatures',
                label: 'Instrumento finalizado para assinaturas',
                note: 'Instrumento final consolidado e liberado para assinatura das partes.',
                targetDepartmentId: contractsDepartment?.id,
              })
            }
          />
        ) : (
          <StageWaiting
            title="Formalização contratual"
            text="A formalização do instrumento final é restrita ao setor de Contratos."
          />
        ))}

      {process.current_stage === 'signatures' &&
        (canManageContract ? (
          <div className="space-y-5">
            <ProcessDocumentManager
              process={process}
              user={user}
              serviceKind={finalForm.service_kind}
              onChanged={() => {
                load();
                onChanged?.();
              }}
            />
            <form onSubmit={createContract} className="rounded-xl border bg-card p-6">
              <div className="flex items-start gap-3">
                <div className="rounded-lg brand-gradient-soft p-2">
                  <FileSignature className="h-5 w-5 text-[#1689b9]" />
                </div>
                <div>
                  <h2 className="font-heading text-lg font-semibold">
                    Formalizar contrato assinado
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    O cadastro abaixo cria automaticamente o contrato vigente e habilita controle de
                    saldo, pagamentos mensais, vencimentos e aditivos.
                  </p>
                </div>
              </div>
              <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <label className="text-sm font-medium lg:col-span-2">
                  Natureza da contratação
                  <select
                    value={finalForm.service_kind}
                    onChange={(e) => setFinalForm({ ...finalForm, service_kind: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  >
                    {Object.entries(CONTRACT_SERVICE_KIND_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1.5 block text-xs text-muted-foreground">
                    Define apenas a matriz documental aplicável. Não cria regra clínica nem
                    especialidade.
                  </span>
                </label>
                <div className="lg:col-span-3 rounded-lg border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
                  Documentos exigidos nesta formalização:{' '}
                  <strong className="text-foreground">
                    {requiredContractDocumentCodes(finalForm.service_kind).length}
                  </strong>
                  . Para serviço médico especializado, RQE é obrigatório; para médico sem atuação
                  como especialista, não é exigido.
                </div>
                <label className="text-sm font-medium">
                  Número do contrato
                  <input
                    required
                    value={finalForm.contract_number}
                    onChange={(e) =>
                      setFinalForm({ ...finalForm, contract_number: e.target.value })
                    }
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                    placeholder="Ex.: 032-2026"
                  />
                </label>
                <label className="text-sm font-medium">
                  Data de assinatura
                  <input
                    required
                    type="date"
                    value={finalForm.signature_date}
                    onChange={(e) => setFinalForm({ ...finalForm, signature_date: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Frequência de pagamento
                  <select
                    value={finalForm.payment_frequency}
                    onChange={(e) =>
                      setFinalForm({ ...finalForm, payment_frequency: e.target.value })
                    }
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  >
                    <option value="monthly">Mensal</option>
                    <option value="bimonthly">Bimestral</option>
                    <option value="quarterly">Trimestral</option>
                    <option value="annual">Anual</option>
                    <option value="on_demand">Sob demanda</option>
                    <option value="other">Outro</option>
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Início da vigência
                  <input
                    required
                    type="date"
                    value={finalForm.start_date}
                    onChange={(e) => setFinalForm({ ...finalForm, start_date: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Fim da vigência
                  <input
                    required
                    type="date"
                    value={finalForm.end_date}
                    onChange={(e) => setFinalForm({ ...finalForm, end_date: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Valor mensal (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={finalForm.monthly_value}
                    onChange={(e) => setFinalForm({ ...finalForm, monthly_value: e.target.value })}
                    placeholder={
                      selectedQuote?.monthly_value ? String(selectedQuote.monthly_value) : ''
                    }
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Valor global contratual (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={finalForm.current_value}
                    onChange={(e) => setFinalForm({ ...finalForm, current_value: e.target.value })}
                    placeholder={
                      selectedQuote?.total_value ? String(selectedQuote.total_value) : ''
                    }
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Categoria
                  <input
                    value={finalForm.category}
                    onChange={(e) => setFinalForm({ ...finalForm, category: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium">
                  Tipo
                  <input
                    value={finalForm.contract_type}
                    onChange={(e) => setFinalForm({ ...finalForm, contract_type: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium lg:col-span-2">
                  Contrato assinado em PDF
                  <input
                    required
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) =>
                      setFinalForm({ ...finalForm, file: e.target.files?.[0] || null })
                    }
                    className="mt-2 block w-full rounded-lg border bg-background px-3 py-2"
                  />
                </label>
                <label className="text-sm font-medium">
                  Observações
                  <input
                    value={finalForm.notes}
                    onChange={(e) => setFinalForm({ ...finalForm, notes: e.target.value })}
                    className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5"
                  />
                </label>
              </div>
              <div className="mt-5 flex justify-end">
                <Button disabled={busy}>
                  {busy ? 'Formalizando...' : 'Cadastrar contrato vigente'}
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <StageWaiting
            title="Assinaturas e cadastro do contrato"
            text="O contrato assinado deve ser formalizado no sistema por usuário autorizado do setor de Contratos."
          />
        ))}

      {['active_contract', 'contract_monitoring', 'renewal', 'closed'].includes(
        process.current_stage,
      ) && (
        <div className="rounded-xl border bg-card p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h2 className="font-heading text-lg font-semibold">Contrato em acompanhamento</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                A execução financeira, saldo, pagamentos, documentos mensais, aditivos e vencimentos
                passam a ser controlados no cadastro do contrato vigente.
              </p>
              {contract && (
                <div className="mt-4 rounded-lg border bg-muted/20 p-4 text-sm">
                  <p>
                    <strong>Contrato {contract.contract_number}</strong> — {contract.supplier_name}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Valor atual {money(contract.current_value)} • mensal{' '}
                    {money(contract.monthly_value)}
                  </p>
                </div>
              )}
              <Button className="mt-4" asChild>
                <Link to={contract ? `/contratos/vigentes/${contract.id}` : '/contratos/vigentes'}>
                  Abrir gestão do contrato <ExternalLink className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ContractSteps({ stage }) {
  const steps = [
    ['market_research', 'Pesquisa'],
    ['contract_documents', 'Documentos'],
    ['draft', 'Minuta'],
    ['legal_review', 'Jurídico'],
    ['formalization', 'Formalização'],
    ['signatures', 'Assinaturas'],
    ['contract_monitoring', 'Execução'],
  ];
  const stageAlias =
    stage === 'legal_adjustment'
      ? 'legal_review'
      : stage === 'active_contract' || stage === 'renewal' || stage === 'closed'
        ? 'contract_monitoring'
        : stage;
  const idx = Math.max(
    0,
    steps.findIndex(([s]) => s === stageAlias),
  );
  return (
    <div className="overflow-x-auto rounded-xl border bg-card p-4">
      <div className="flex min-w-[720px] items-center gap-2">
        {steps.map(([s, l], i) => (
          <div key={s} className="flex flex-1 items-center gap-2">
            <div
              className={`flex h-8 min-w-8 items-center justify-center rounded-full border text-xs font-bold ${i < idx ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : i === idx ? 'border-[#189bd2]/40 bg-[#189bd2]/5 text-[#1689b9]' : 'bg-muted/30 text-muted-foreground'}`}
            >
              {i + 1}
            </div>
            <span className="text-xs font-semibold">{l}</span>
            {i < steps.length - 1 && (
              <div className={`h-px flex-1 ${i < idx ? 'bg-emerald-300' : 'bg-border'}`} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
function ArtifactCard({
  title,
  description,
  artifact,
  setArtifact,
  busy,
  existing,
  onView,
  button,
  onSave,
}) {
  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        {existing?.file_uri && (
          <Button variant="outline" onClick={() => onView(existing.file_uri)}>
            <ExternalLink className="mr-1.5 h-4 w-4" />
            Versão atual
          </Button>
        )}
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => setArtifact({ ...artifact, file: e.target.files?.[0] || null })}
          className="rounded-lg border bg-background px-3 py-2 text-sm"
        />
        <input
          value={artifact.notes}
          onChange={(e) => setArtifact({ ...artifact, notes: e.target.value })}
          placeholder="Observações"
          className="rounded-lg border bg-background px-3 py-2.5 text-sm"
        />
        <Button disabled={busy || !artifact.file} onClick={onSave}>
          {button}
        </Button>
      </div>
    </div>
  );
}
function StageWaiting({ title, text }) {
  return (
    <div className="rounded-xl border border-amber-200/70 bg-amber-50/45 p-5">
      <h3 className="font-heading font-semibold">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}
function normalize(value = '') {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}
