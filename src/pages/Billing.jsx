import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import WorkspaceTabs, { WorkspaceTab } from '@/components/common/WorkspaceTabs';
import TaskDrawer from '@/components/common/TaskDrawer';
import PageHeader from '@/components/common/PageHeader';
import CareGuideBindingPanel from '@/modules/billing/components/CareGuideBindingPanel';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  forwardContractCompetenceToFinance,
  listBillingBatches,
  listBillingEvents,
  listClinicalBillingCandidates,
  loadBillingUnits,
} from '@/modules/billing/services/billingService';
import {
  BILLING_WORKFLOWS,
  INSTRUMENT_LABELS,
} from '@/modules/billing/config/billingWorkflowConfig';
import {
  BILLING_EXCEPTION_FILTERS,
  billingEventMatchesFilter,
} from '@/modules/billing/config/billingWorklist';
import BillingCapturePanel from '@/modules/billing/components/BillingCapturePanel';
import ClinicalBillingCandidatesPanel from '@/modules/billing/components/ClinicalBillingCandidatesPanel';
import BillingExceptionCockpit from '@/modules/billing/components/BillingExceptionCockpit';
import BillingReadinessPanel from '@/modules/billing/components/BillingReadinessPanel';
import BillingProductionPanel from '@/modules/billing/components/BillingProductionPanel';
import ContractBillingPanel from '@/modules/billing/components/ContractBillingPanel';
import SusBillingCockpit from '@/modules/billing/components/SusBillingCockpit';

const field = 'mt-1 h-11 w-full rounded-lg border bg-background px-3 text-sm font-normal';
const BILLING_STATE_KEY = 'ethra:billing:state';
const readBillingState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(BILLING_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};
export default function Billing() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const [searchParams] = useSearchParams();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const [initialState] = useState(() => readBillingState());
  const [units, setUnits] = useState([]);
  const [competence, setCompetence] = useState(() => {
    const requested = searchParams.get('competence');
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(requested || '')) return requested;
    if (initialState.competence) return initialState.competence;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [workflow, setWorkflow] = useState(initialState.workflow || 'SIA');
  const [instrument, setInstrument] = useState(initialState.instrument || 'BPA_I');
  const [payerType, setPayerType] = useState(initialState.payerType || 'SUS');
  const [events, setEvents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [clinicalCandidates, setClinicalCandidates] = useState([]);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCapture, setShowCapture] = useState(false);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [financeNotice, setFinanceNotice] = useState('');
  const [exceptionFilter, setExceptionFilter] = useState(
    searchParams.get('tab') === 'candidates' ? 'clinical' : 'all',
  );
  const selectedUnit = useMemo(() => units.find((unit) => unit.id === unitId), [units, unitId]);
  const canWrite = effectiveIsAdmin || hasPermission('billing.manage');
  const current = BILLING_WORKFLOWS[workflow];
  const changed = async () => {
    setRevision((value) => value + 1);
  };
  useEffect(() => {
    let active = true;
    loadBillingUnits()
      .then((rows) => {
        if (!active) return;
        setUnits(rows);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [unitId]);
  useEffect(() => {
    try {
      sessionStorage.setItem(
        BILLING_STATE_KEY,
        JSON.stringify({ unitId, competence, workflow, instrument, payerType }),
      );
    } catch {
      // O faturamento continua funcional sem sessionStorage.
    }
  }, [unitId, competence, workflow, instrument, payerType]);
  useEffect(() => {
    let active = true;
    setEvents([]);
    setBatches([]);
    setClinicalCandidates([]);
    setError('');
    if (!selectedUnit || !/^\d{4}-(0[1-9]|1[0-2])$/.test(competence))
      return () => {
        active = false;
      };
    setLoading(true);
    const scope = {
      organizationId: selectedUnit.organization_id,
      unitId: selectedUnit.id,
      competence,
    };
    Promise.all([
      listBillingEvents(scope),
      listBillingBatches(scope),
      listClinicalBillingCandidates({
        organizationId: selectedUnit.organization_id,
        unitId: selectedUnit.id,
      }),
    ])
      .then(([production, lots, clinical]) => {
        if (active) {
          setEvents(production.events || []);
          setBatches(lots.batches || []);
          setClinicalCandidates(clinical.candidates || []);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedUnit?.id, selectedUnit?.organization_id, competence, revision]);
  const forwardToFinance = async () => {
    if (!selectedUnit || !canWrite) return;
    setForwarding(true);
    setError('');
    setFinanceNotice('');
    try {
      const result = await forwardContractCompetenceToFinance({
        organizationId: selectedUnit.organization_id,
        unitId: selectedUnit.id,
        competence,
      });
      setFinanceNotice(
        `${result.obligations?.length || 0} obrigação(ões) contratual(is) enviada(s) ao Financeiro · total ${Number(
          result.total_contract_value || 0,
        ).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`,
      );
      await changed();
    } catch (err) {
      setError(err.message || 'Não foi possível encaminhar a competência ao Financeiro.');
    } finally {
      setForwarding(false);
    }
  };
  const changeWorkflow = (next) => {
    setWorkflow(next);
    setInstrument(BILLING_WORKFLOWS[next].instruments[0]);
    setPayerType(next === 'OTHER' ? 'private_insurance' : 'SUS');
  };
  const visibleEvents = events.filter(
    (event) => event.billing_type === instrument && event.payer_type === payerType,
  );
  const visibleBatches = batches.filter(
    (batch) => batch.billing_type === instrument && batch.payer_type === payerType,
  );
  const filteredVisibleEvents =
    exceptionFilter === 'clinical'
      ? visibleEvents
      : visibleEvents.filter((event) => billingEventMatchesFilter(event, exceptionFilter));
  const activeExceptionLabel =
    BILLING_EXCEPTION_FILTERS.find((item) => item.key === exceptionFilter)?.label || 'Produção';
  const scopeKey = `${unitId}:${competence}:${instrument}:${payerType}:${exceptionFilter}`;
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Faturamento · preparação controlada"
        title="Central de Faturamento"
        description="Consulte a produção, resolva pendências e organize os lotes da unidade."
        action={
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <Button asChild variant="outline">
                <Link to="/faturamento/profissionais">Profissionais</Link>
              </Button>
            )}
            {canWrite && (
              <Button asChild variant="outline">
                <Link to="/faturamento/catalogo">Catálogo</Link>
              </Button>
            )}
            {canWrite && (
              <Button
                variant="outline"
                disabled={!selectedUnit || loading || forwarding}
                onClick={forwardToFinance}
              >
                {forwarding ? 'Enviando...' : 'Enviar competência ao Financeiro'}
              </Button>
            )}
            {canWrite && (
              <Button disabled={!selectedUnit || loading} onClick={() => setShowCapture(true)}>
                Novo lançamento
              </Button>
            )}
          </div>
        }
      />
      <div className="mb-5 rounded-2xl border bg-card p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Unidade
            <ActiveUnitSummary units={units} />
          </label>
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Competência de apresentação
            <input
              type="month"
              className={field}
              value={competence}
              onChange={(event) => setCompetence(event.target.value)}
            />
          </label>
          <div className="rounded-xl border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">CNES da unidade</p>
            <strong className="mt-1 block text-lg">{selectedUnit?.cnes || 'Não informado'}</strong>
            <p className="mt-1 text-xs text-muted-foreground">
              Identificação não substitui validação de serviços e profissionais.
            </p>
          </div>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Fluxos do faturamento">
        {Object.entries(BILLING_WORKFLOWS).map(([key, item]) => (
          <Button
            key={key}
            type="button"
            aria-pressed={workflow === key}
            variant={workflow === key ? 'default' : 'outline'}
            onClick={() => changeWorkflow(key)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <details className="mb-4 rounded-lg border px-4 py-2">
        <summary className="cursor-pointer text-sm text-muted-foreground">
          Como funciona este fluxo · limites da homologação
        </summary>
        <p className="mt-2 text-sm">{current.description}</p>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{current.limitation}</p>
      </details>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {financeNotice && (
        <p role="status" className="status-success mb-4 rounded-xl border p-3 text-sm">
          <strong>Competência encaminhada.</strong> {financeNotice}
        </p>
      )}
      {!selectedUnit ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Selecione uma unidade com acesso ao faturamento.
        </p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <label className="text-xs font-medium">
              Instrumento
              <select
                className={field}
                value={instrument}
                onChange={(event) => setInstrument(event.target.value)}
              >
                {current.instruments.map((kind) => (
                  <option key={kind} value={kind}>
                    {INSTRUMENT_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>
            {workflow === 'OTHER' && (
              <label className="text-xs font-medium">
                Pagador
                <select
                  className={field}
                  value={payerType}
                  onChange={(event) => setPayerType(event.target.value)}
                >
                  <option value="private_insurance">Convênio</option>
                  <option value="self_pay">Particular</option>
                  <option value="other">Outro</option>
                </select>
              </label>
            )}
            {loading && (
              <p className="pb-3 text-xs text-muted-foreground" role="status">
                Atualizando produção...
              </p>
            )}
          </div>
          <div className="status-warning mb-4 rounded-xl border p-3 text-sm">
            <strong>Homologação controlada:</strong> envio oficial continua bloqueado. A worklist
            organiza as críticas já detectadas; não cria novas regras SUS.
          </div>
          <BillingExceptionCockpit
            events={visibleEvents}
            clinicalCandidates={clinicalCandidates}
            activeFilter={exceptionFilter}
            onFilter={setExceptionFilter}
          />
          <p className="mb-4 text-sm text-muted-foreground" role="status">
            Worklist ativa: <strong className="text-foreground">{activeExceptionLabel}</strong> ·{' '}
            {exceptionFilter === 'clinical'
              ? clinicalCandidates.length
              : filteredVisibleEvents.length}{' '}
            registro(s) neste recorte · {visibleBatches.length} lote(s).
          </p>
          {canWrite && (
            <CareGuideBindingPanel
              unitId={unitId}
              competence={competence}
              onChanged={() => setRevision((value) => value + 1)}
            />
          )}
          <WorkspaceTabs
            key={scopeKey}
            defaultValue={exceptionFilter === 'clinical' ? 'clinical-candidates' : 'production'}
            label="Tarefas do faturamento"
          >
            <WorkspaceTab
              value="clinical-candidates"
              label="Candidatas clínicas"
              count={clinicalCandidates.length}
            >
              <ClinicalBillingCandidatesPanel
                unit={selectedUnit}
                competence={competence}
                instrument={instrument}
                payerType={payerType}
                candidates={clinicalCandidates}
                canWrite={canWrite && !loading}
                onChanged={changed}
              />
            </WorkspaceTab>
            <WorkspaceTab value="production" label="Produção" count={filteredVisibleEvents.length}>
              <BillingProductionPanel
                view="production"
                unit={selectedUnit}
                competence={competence}
                instrument={instrument}
                payerType={payerType}
                events={filteredVisibleEvents}
                batches={visibleBatches}
                canWrite={canWrite && !loading}
                onChanged={changed}
              />
            </WorkspaceTab>
            <WorkspaceTab value="contract-production" label="Produção contratual">
              <ContractBillingPanel
                unit={selectedUnit}
                competence={competence}
                canWrite={canWrite && !loading}
                revision={revision}
                onChanged={changed}
              />
            </WorkspaceTab>
            <WorkspaceTab value="review" label="Conferência">
              <BillingReadinessPanel
                unit={selectedUnit}
                competence={competence}
                workflow={workflow}
                revision={revision}
              />
            </WorkspaceTab>
            <WorkspaceTab value="batches" label="Lotes" count={visibleBatches.length}>
              <BillingProductionPanel
                view="batches"
                unit={selectedUnit}
                competence={competence}
                instrument={instrument}
                payerType={payerType}
                events={visibleEvents}
                batches={visibleBatches}
                canWrite={canWrite && !loading}
                onChanged={changed}
              />
            </WorkspaceTab>
            <WorkspaceTab value="technical" label="Bases e arquivos">
              <SusBillingCockpit
                organizationId={selectedUnit.organization_id}
                unitId={unitId}
                competence={competence}
                batches={batches}
                onChanged={changed}
              />
            </WorkspaceTab>
          </WorkspaceTabs>
          <TaskDrawer
            open={showCapture}
            onOpenChange={setShowCapture}
            title="Novo lançamento de faturamento"
            description={`${selectedUnit.code} · ${competence} · ${INSTRUMENT_LABELS[instrument]}. Confirme o profissional e o atendimento antes de salvar.`}
            busy={captureBusy}
          >
            <BillingCapturePanel
              key={`capture:${scopeKey}`}
              unit={selectedUnit}
              competence={competence}
              instrument={instrument}
              payerType={payerType}
              canWrite={canWrite}
              onBusyChange={setCaptureBusy}
              onChanged={async () => {
                await changed();
                setShowCapture(false);
              }}
            />
          </TaskDrawer>
        </>
      )}
    </div>
  );
}
