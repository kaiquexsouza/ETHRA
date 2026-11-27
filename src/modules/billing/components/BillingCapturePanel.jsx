import BillingProfessionalSelection from './BillingProfessionalSelection';
import { filterCatalogue } from '@/modules/billing/config/catalogueTools';
import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { listVisits, searchPatients } from '@/modules/clinical/services/clinicalService';
import { listRegulationRequests } from '@/modules/regulation/services/regulationService';
import {
  captureBillingEvent,
  listContractRatesForEngagement,
  listProcedureCatalogForCompetence,
} from '@/modules/billing/services/billingService';
import { INSTRUMENT_LABELS, localDateTime } from '@/modules/billing/config/billingWorkflowConfig';

const input = 'mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal';
export default function BillingCapturePanel({
  unit,
  competence,
  instrument,
  payerType,
  canWrite,
  onChanged,
  onBusyChange = (_busy) => {},
}) {
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [patient, setPatient] = useState(null);
  const [visits, setVisits] = useState([]);
  const [regulations, setRegulations] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [catalogueQuery, setCatalogueQuery] = useState('');
  const [specialties, setSpecialties] = useState([]);
  const [specialtyId, setSpecialtyId] = useState('');
  const [professionalsBusy, setProfessionalsBusy] = useState(false);
  const [contractPricing, setContractPricing] = useState({
    contract: null,
    rates: [],
    complete: false,
    message: '',
  });
  const [contractRatesBusy, setContractRatesBusy] = useState(false);
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [catalogueBusy, setCatalogueBusy] = useState(false);
  const [error, setError] = useState('');
  const [catalogueError, setCatalogueError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    visit_id: '',
    regulation_request_id: '',
    procedure_catalog_id: '',
    procedure_code: '',
    procedure_name: '',
    performed_at: localDateTime(),
    reference_competence: competence,
    quantity: '1',
    unit_value: '',
    cbo: '',
    professional_cns: '',
    professional_engagement_id: '',
    contract_service_rate_id: '',
    requesting_engagement_id: '',
    authorization_number: '',
  });
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  const codingSystem = payerType === 'SUS' ? 'SIGTAP' : instrument === 'TISS' ? 'TUSS' : 'internal';
  const referenceMonth = ['BPA_C', 'BPA_I'].includes(instrument)
    ? form.performed_at.slice(0, 7)
    : form.reference_competence;
  const hasCboRelations = catalogue.some((row) =>
    Array.isArray(row.compatibility_rules?.allowed_cbos),
  );
  const choices = useMemo(
    () =>
      filterCatalogue(
        catalogue,
        {
          query: catalogueQuery,
          specialtyId,
          cbo: onlyCompatible && hasCboRelations ? form.cbo : '',
          instrument: codingSystem === 'SIGTAP' ? instrument : '',
        },
        specialties,
      ).slice(0, 100),
    [
      catalogue,
      catalogueQuery,
      specialtyId,
      onlyCompatible,
      hasCboRelations,
      form.cbo,
      codingSystem,
      instrument,
      specialties,
    ],
  );
  const selectedContractRate = contractPricing.rates.find(
    (rate) => rate.id === form.contract_service_rate_id,
  );
  const contractEstimatedTotal =
    Number(form.quantity || 0) * Number(selectedContractRate?.unit_price || 0);
  const selectProfessional = (row) => {
    setContractPricing({ contract: null, rates: [], complete: false, message: '' });
    setForm((current) => ({
      ...current,
      professional_engagement_id: row?.engagement_id || '',
      contract_service_rate_id: '',
      cbo: row?.cbo || '',
      professional_cns: row?.cns || '',
    }));
  };
  const selectRequester = (row) =>
    setForm((current) => ({ ...current, requesting_engagement_id: row?.engagement_id || '' }));
  const field = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    let active = true;
    if (!form.professional_engagement_id || !form.performed_at) {
      setContractPricing({ contract: null, rates: [], complete: false, message: '' });
      return () => {
        active = false;
      };
    }
    setContractRatesBusy(true);
    listContractRatesForEngagement({
      organizationId: unit.organization_id,
      unitId: unit.id,
      professionalEngagementId: form.professional_engagement_id,
      performedAt: new Date(form.performed_at).toISOString(),
      procedureCode: form.procedure_code,
    })
      .then((result) => {
        if (!active) return;
        const rates = result.rates || [];
        setContractPricing({
          contract: result.contract || null,
          rates,
          complete: Boolean(result.complete),
          message: result.message || '',
        });
        const suggested = rates.filter((rate) => rate.suggested);
        setForm((current) => {
          if (
            current.contract_service_rate_id &&
            rates.some((rate) => rate.id === current.contract_service_rate_id)
          )
            return current;
          return {
            ...current,
            contract_service_rate_id:
              suggested.length === 1 ? suggested[0].id : rates.length === 1 ? rates[0].id : '',
          };
        });
      })
      .catch((err) => {
        if (!active) return;
        setContractPricing({
          contract: null,
          rates: [],
          complete: false,
          message: err.message || 'Não foi possível carregar a tabela contratual.',
        });
      })
      .finally(() => {
        if (active) setContractRatesBusy(false);
      });
    return () => {
      active = false;
    };
  }, [
    unit.id,
    unit.organization_id,
    form.professional_engagement_id,
    form.performed_at,
    form.procedure_code,
  ]);

  useEffect(() => {
    let active = true;
    setCatalogue([]);
    setCatalogueError('');
    setCatalogueBusy(true);
    setForm((current) => ({
      ...current,
      procedure_catalog_id: '',
      procedure_code: '',
      procedure_name: '',
      unit_value: '',
    }));
    listProcedureCatalogForCompetence({
      organizationId: unit.organization_id,
      unitId: unit.id,
      competence: referenceMonth,
      instrument,
      codingSystem,
    })
      .then((rows) => {
        if (active) setCatalogue(rows);
      })
      .catch((err) => {
        if (active) setCatalogueError(err.message);
      })
      .finally(() => {
        if (active) setCatalogueBusy(false);
      });
    return () => {
      active = false;
    };
  }, [unit.id, unit.organization_id, referenceMonth, instrument, codingSystem]);
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await searchPatients({
        query,
        unitId: unit.id,
        organizationId: unit.organization_id,
      });
      setPatients(result.patients || []);
      setNotice(
        result.message ||
          (!result.patients?.length ? 'Nenhum paciente encontrado neste recorte.' : ''),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const choosePatient = async (selected) => {
    setBusy(true);
    setError('');
    setPatient(selected);
    setPatients([]);
    setVisits([]);
    setRegulations([]);
    setForm((current) => ({
      ...current,
      visit_id: '',
      regulation_request_id: '',
      authorization_number: '',
    }));
    try {
      const result = await listVisits({ patientId: selected.id });
      setVisits((result.visits || []).filter((visit) => visit.unit_id === unit.id));
      try {
        const regulation = await listRegulationRequests({
          organizationId: unit.organization_id,
          unitId: unit.id,
          patientId: selected.id,
        });
        setRegulations(
          (regulation.requests || []).filter(
            (row) => row.unit_id === unit.id && !['returned', 'cancelled'].includes(row.status),
          ),
        );
      } catch {
        setNotice(
          'Autorizações não disponíveis para esta sessão. Informe o número quando aplicável.',
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const chooseProcedure = (id) => {
    const row = catalogue.find((item) => item.id === id);
    setForm((current) => ({
      ...current,
      procedure_catalog_id: id,
      procedure_code: row?.code || '',
      procedure_name: row?.name || '',
      unit_value: row?.estimated_value ?? '',
    }));
  };
  const chooseRegulation = (id) => {
    const row = regulations.find((item) => item.id === id);
    setForm((current) => ({
      ...current,
      regulation_request_id: id,
      authorization_number: row?.authorization_number || '',
    }));
  };
  const save = async (event) => {
    event.preventDefault();
    if (
      !canWrite ||
      !patient ||
      !form.visit_id ||
      !form.professional_engagement_id ||
      !form.contract_service_rate_id ||
      professionalsBusy ||
      contractRatesBusy
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await captureBillingEvent({
        ...form,
        patientId: patient.id,
        visitId: form.visit_id,
        organizationId: unit.organization_id,
        unitId: unit.id,
        competence,
        reference_competence: referenceMonth,
        coding_system: codingSystem,
        cnes: unit.cnes || '',
        billing_type: instrument,
        payer_type: payerType,
        quantity: Number(form.quantity),
        unit_value: Number(form.unit_value || 0),
        performed_at: new Date(form.performed_at).toISOString(),
      });
      setNotice(
        result.event?.status === 'validation'
          ? 'Lançamento salvo com pendências. Revise os campos apontados na produção.'
          : 'Lançamento salvo para preparação interna. Não foi transmitido.',
      );
      setForm((current) => ({
        ...current,
        procedure_catalog_id: '',
        procedure_code: '',
        procedure_name: '',
        unit_value: '',
        contract_service_rate_id: '',
        quantity: '1',
      }));
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-xl bg-card p-1 sm:p-3">
      <h2 className="font-heading text-lg font-semibold">
        Lançar produção · {INSTRUMENT_LABELS[instrument]}
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Unidade {unit.code} · apresentação {competence}. Valores são referências estimadas, não
        pagamentos garantidos.
      </p>
      {!canWrite && (
        <p className="mt-3 rounded-lg border p-3 text-sm">
          Modo consulta. A operação exige permissão e concessão de acesso à unidade.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 rounded-lg border p-3 text-sm">
          {notice}
        </p>
      )}
      <div className="mt-4 flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs font-medium">
          Localizar paciente
          <input
            className={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                search();
              }
            }}
            placeholder="Nome ou prontuário"
          />
        </label>
        <Button aria-label="Buscar paciente" disabled={busy} onClick={search}>
          <Search className="h-4 w-4" />
        </Button>
      </div>
      {!!patients.length && (
        <div className="mt-2 max-h-40 overflow-auto rounded-lg border">
          {patients.map((row) => (
            <button
              type="button"
              className="block w-full border-b p-3 text-left text-sm last:border-0 hover:bg-muted"
              key={row.id}
              disabled={busy}
              onClick={() => choosePatient(row)}
            >
              {row.social_name || row.full_name}
              <span className="block text-xs text-muted-foreground">
                {row.medical_record_number}
              </span>
            </button>
          ))}
        </div>
      )}
      {patient && (
        <div className="mt-3 rounded-lg bg-muted/40 p-3 text-sm">
          <strong>{patient.social_name || patient.full_name}</strong>
          <p className="text-xs text-muted-foreground">{patient.medical_record_number}</p>
        </div>
      )}
      <form onSubmit={save} className="mt-4 space-y-3">
        <fieldset disabled={!canWrite || busy} className="space-y-3 disabled:opacity-70">
          <label className="block text-xs font-medium">
            Atendimento da unidade
            <select
              required
              className={input}
              value={form.visit_id}
              onChange={(e) => field('visit_id', e.target.value)}
            >
              <option value="">Selecione</option>
              {visits.map((visit) => (
                <option value={visit.id} key={visit.id}>
                  {visit.visit_number} · {visit.visit_type}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium">
            Executado em
            <input
              required
              type="datetime-local"
              className={input}
              value={form.performed_at}
              onChange={(e) => field('performed_at', e.target.value)}
            />
          </label>
          <BillingProfessionalSelection
            unit={unit}
            performedAt={form.performed_at}
            value={form.professional_engagement_id}
            requestingValue={form.requesting_engagement_id}
            onSelect={selectProfessional}
            onRequester={selectRequester}
            onSpecialties={setSpecialties}
            onLoading={setProfessionalsBusy}
            disabled={!canWrite || busy}
          />
          {form.professional_engagement_id && (
            <div
              className={`rounded-xl border p-3 text-xs leading-5 ${
                contractPricing.contract
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-amber-200 bg-amber-50'
              }`}
            >
              {contractRatesBusy ? (
                <span>Carregando contrato e tabela de remuneração...</span>
              ) : contractPricing.contract ? (
                <>
                  <p className="font-semibold">
                    Contrato {contractPricing.contract.contract_number} ·{' '}
                    {contractPricing.contract.supplier_name}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    O valor devido à PJ será calculado pela tabela deste contrato. A referência
                    SUS/TUSS permanece separada.
                  </p>
                </>
              ) : (
                <p className="font-semibold text-amber-950">
                  {contractPricing.message ||
                    'Vínculo sem contrato ativo. Não é possível gerar cobrança contratual.'}
                </p>
              )}
            </div>
          )}
          {['BPA_C', 'BPA_I'].includes(instrument) ? (
            <p className="text-xs text-muted-foreground">
              Referência do catálogo: <strong>{referenceMonth}</strong> · calculada pelo mês do
              atendimento.
            </p>
          ) : (
            <label className="block text-xs font-medium">
              Referência do catálogo
              <input
                required
                type="month"
                className={input}
                value={referenceMonth}
                readOnly={['BPA_C', 'BPA_I'].includes(instrument)}
                onChange={(e) => field('reference_competence', e.target.value)}
              />
            </label>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            BPA: referência pelo mês do atendimento. APAC/AIH: conferir o mês aplicável com o
            faturamento; regras completas ainda não homologadas.
          </p>
          {catalogueError && <p className="text-xs text-destructive">{catalogueError}</p>}
          <label className="block text-xs font-medium">
            Especialidade do procedimento
            <select
              className={input}
              value={specialtyId}
              onChange={(e) => setSpecialtyId(e.target.value)}
            >
              <option value="">Todas as especialidades</option>
              {specialties
                .filter((s) => s.coding_system === codingSystem)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={onlyCompatible}
              onChange={(e) => setOnlyCompatible(e.target.checked)}
            />
            Filtrar pelo CBO do executante
          </label>
          {onlyCompatible && !hasCboRelations && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
              Relações CBO→procedimento ainda não carregadas. A busca não pode garantir
              compatibilidade com o profissional; atualize a referência com as relações SIGTAP.
            </p>
          )}

          <label className="block text-xs font-medium">
            Pesquisar no catálogo {codingSystem}
            <input
              className={input}
              value={catalogueQuery}
              onChange={(e) => setCatalogueQuery(e.target.value)}
              placeholder="Código ou descrição"
            />
          </label>
          <label className="block text-xs font-medium">
            Procedimento · {referenceMonth}
            <select
              className={input}
              value={form.procedure_catalog_id}
              disabled={catalogueBusy}
              onChange={(e) => chooseProcedure(e.target.value)}
            >
              <option value="">
                {catalogueBusy ? 'Carregando referência...' : 'Selecione ou informe para revisão'}
              </option>
              {choices.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.code} · {row.name}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">
            {catalogue.length} procedimento(s) carregado(s); até 100 resultados na busca. Nenhuma
            outra competência é usada como substituta.
          </p>
          {form.procedure_catalog_id ? (
            <p className="rounded-lg bg-muted/20 p-3 text-sm">
              <strong>{form.procedure_code}</strong> · {form.procedure_name}
            </p>
          ) : (
            <div className="grid gap-3">
              {' '}
              <label className="block text-xs font-medium">
                Código
                <input
                  required
                  className={input}
                  value={form.procedure_code}
                  readOnly={Boolean(form.procedure_catalog_id)}
                  onChange={(e) => field('procedure_code', e.target.value)}
                />
              </label>
              <label className="block text-xs font-medium">
                Descrição
                <input
                  required
                  className={input}
                  value={form.procedure_name}
                  readOnly={Boolean(form.procedure_catalog_id)}
                  onChange={(e) => field('procedure_name', e.target.value)}
                />
              </label>
            </div>
          )}
          <label className="block text-xs font-medium">
            Serviço previsto no contrato
            <select
              required
              className={input}
              value={form.contract_service_rate_id}
              disabled={contractRatesBusy || !contractPricing.contract}
              onChange={(e) => field('contract_service_rate_id', e.target.value)}
            >
              <option value="">
                {contractRatesBusy
                  ? 'Carregando tabela contratual...'
                  : contractPricing.rates.length
                    ? 'Selecione o item que remunera este serviço'
                    : 'Tabela contratual não cadastrada'}
              </option>
              {contractPricing.rates.map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.service_name} · R${' '}
                  {Number(rate.unit_price || 0).toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  /{rate.billing_unit || 'un.'}
                </option>
              ))}
            </select>
          </label>
          {contractPricing.message && !contractPricing.rates.length && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
              {contractPricing.message}
            </p>
          )}
          {selectedContractRate && (
            <div className="grid gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 sm:grid-cols-2">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Valor contratual da PJ
                </p>
                <p className="mt-1 text-sm font-semibold">
                  R${' '}
                  {Number(selectedContractRate.unit_price || 0).toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  × {Number(form.quantity || 0).toLocaleString('pt-BR')}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Total devido pelo contrato
                </p>
                <p className="mt-1 text-sm font-semibold text-emerald-800">
                  R${' '}
                  {contractEstimatedTotal.toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium">
              Quantidade
              <input
                required
                type="number"
                min={payerType === 'SUS' ? '1' : '0.001'}
                step={payerType === 'SUS' ? '1' : '0.001'}
                className={input}
                value={form.quantity}
                onChange={(e) => field('quantity', e.target.value)}
              />
            </label>
            <label className="text-xs font-medium">
              Valor unitário SUS / referência
              <input
                type="number"
                min="0"
                step="0.01"
                className={input}
                readOnly={payerType === 'SUS'}
                value={form.unit_value}
                onChange={(e) => field('unit_value', e.target.value)}
              />
            </label>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            O valor SUS/TUSS é mantido para faturamento oficial. O valor que seguirá para o
            Financeiro da PJ vem exclusivamente do item contratual selecionado. CBO e CNS continuam
            derivados do vínculo profissional.
          </p>
          <label className="block text-xs font-medium">
            Solicitação regulatória
            <select
              className={input}
              value={form.regulation_request_id}
              onChange={(e) => chooseRegulation(e.target.value)}
            >
              <option value="">Sem vínculo selecionado</option>
              {regulations.map((row) => (
                <option value={row.id} key={row.id}>
                  {row.request_number}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium">
            Número da autorização / APAC / AIH
            <input
              className={input}
              value={form.authorization_number}
              onChange={(e) => field('authorization_number', e.target.value)}
            />
          </label>
          <Button
            className="w-full"
            disabled={
              busy ||
              professionalsBusy ||
              !patient ||
              !form.visit_id ||
              !form.professional_engagement_id ||
              !form.contract_service_rate_id ||
              contractRatesBusy
            }
          >
            {busy ? 'Salvando...' : 'Salvar lançamento interno'}
          </Button>
        </fieldset>
      </form>
    </section>
  );
}
