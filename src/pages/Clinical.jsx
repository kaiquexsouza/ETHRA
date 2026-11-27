import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import StatusBadge from '@/components/common/StatusBadge';
import WorkspaceTabs, { WorkspaceTab } from '@/components/common/WorkspaceTabs';
import TaskDrawer from '@/components/common/TaskDrawer';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardList,
  Download,
  HeartPulse,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { CortexContextBridge } from '@/cortex/assistant';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import ClinicalHomePanel from '@/modules/clinical/components/ClinicalHomePanel';
import ClinicalComplianceNotice from '@/modules/clinical/components/ClinicalComplianceNotice';
import ClinicalPatientBar from '@/modules/clinical/components/ClinicalPatientBar';
import NursingProcessPanel from '@/modules/clinical/components/NursingProcessPanel';
import ClinicalJourneySteps from '@/modules/clinical/components/ClinicalJourneySteps';
import PageHeader from '@/components/common/PageHeader';
import EthraNextAction from '@/components/ethra/EthraNextAction';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  CLINICAL_RECORD_TYPES,
  CLINICAL_VISIT_STATUS_LABELS,
} from '@/modules/clinical/config/clinicalConfig';
import {
  closeClinicalVisit,
  createPatient,
  createVisit,
  discardClinicalDraft,
  exportClinicalRecordPackage,
  exportClinicalFhirDocument,
  verifyClinicalRecordIntegrity,
  listSignatureProviders,
  certifyClinicalRecord,
  getPatient,
  getClinicalHome,
  getClinicalPatientSummary,
  listClinicalRecords,
  loadClinicalReferenceData,
  listVisits,
  markClinicalRecordInError,
  requestBreakGlass,
  saveClinicalDraft,
  searchPatients,
  signClinicalRecord,
  updatePatient,
} from '@/modules/clinical/services/clinicalService';
import { appConfirm, appPrompt } from '@/components/common/AppDialog';

const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const dt = (v) => (v ? new Date(v).toLocaleString('pt-BR') : '—');
const date = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR') : '—');
const localDateTimeInput = (v) => {
  if (!v) return '';
  const parsed = new Date(v);
  if (!Number.isFinite(parsed.getTime())) return '';
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};
const age = (v) => {
  if (!v) return '—';
  const birth = new Date(`${v}T00:00:00`);
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  const month = now.getMonth() - birth.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < birth.getDate())) years -= 1;
  return `${years} anos`;
};
const blankPatient = {
  full_name: '',
  social_name: '',
  birth_date: '',
  sex: '',
  race_color: '',
  cpf: '',
  cns: '',
  mother_name: '',
  phone: '',
  email: '',
  address: '',
  city: 'Rio Verde',
  state: 'GO',
  zip_code: '',
  preferred_contact: '',
};
function PatientDemographicsFields({ form, setForm }) {
  const patch = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return (
    <>
      <Input
        required
        placeholder="Nome completo"
        value={form.full_name}
        onChange={(e) => patch('full_name', e.target.value)}
      />
      <Input
        placeholder="Nome social"
        value={form.social_name}
        onChange={(e) => patch('social_name', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2">
        <Input
          required
          type="date"
          value={form.birth_date}
          onChange={(e) => patch('birth_date', e.target.value)}
        />
        <select className={field} value={form.sex} onChange={(e) => patch('sex', e.target.value)}>
          <option value="">Sexo cadastral</option>
          <option value="female">Feminino</option>
          <option value="male">Masculino</option>
          <option value="other">Outro / não informado</option>
        </select>
      </div>
      <label className="text-xs font-medium">
        Raça/cor (autodeclarada)
        <select
          className={`${field} mt-1`}
          value={form.race_color || ''}
          onChange={(e) => patch('race_color', e.target.value)}
        >
          <option value="">Não informada</option>
          <option value="01">Branca</option>
          <option value="02">Preta</option>
          <option value="03">Parda</option>
          <option value="04">Amarela</option>
          <option value="05">Indígena</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Input placeholder="CPF" value={form.cpf} onChange={(e) => patch('cpf', e.target.value)} />
        <Input placeholder="CNS" value={form.cns} onChange={(e) => patch('cns', e.target.value)} />
      </div>
      <Input
        placeholder="Nome da mãe"
        value={form.mother_name}
        onChange={(e) => patch('mother_name', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2">
        <Input
          placeholder="Telefone"
          value={form.phone}
          onChange={(e) => patch('phone', e.target.value)}
        />
        <Input
          placeholder="E-mail"
          value={form.email}
          onChange={(e) => patch('email', e.target.value)}
        />
      </div>
      <Input
        placeholder="Endereço"
        value={form.address}
        onChange={(e) => patch('address', e.target.value)}
      />
      <div className="grid grid-cols-[1fr_80px] gap-2">
        <Input
          placeholder="Município"
          value={form.city}
          onChange={(e) => patch('city', e.target.value)}
        />
        <Input
          placeholder="UF"
          maxLength={2}
          value={form.state}
          onChange={(e) => patch('state', e.target.value.toUpperCase())}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input
          placeholder="CEP"
          value={form.zip_code}
          onChange={(e) => patch('zip_code', e.target.value)}
        />
        <Input
          placeholder="Contato preferencial"
          value={form.preferred_contact}
          onChange={(e) => patch('preferred_contact', e.target.value)}
        />
      </div>
    </>
  );
}

const blankRecord = {
  record_type: 'medical_note',
  text: '',
  amends_record_id: '',
  diagnosis_code: '',
  diagnosis_status: 'confirmed',
  allergy_substance: '',
  allergy_reaction: '',
  allergy_severity: 'moderate',
  systolic: '',
  diastolic: '',
  heart_rate: '',
  respiratory_rate: '',
  temperature: '',
  spo2: '',
  weight: '',
  height: '',
  medication: '',
  dose: '',
  route: '',
  frequency: '',
  duration: '',
  instructions: '',
  procedure_code: '',
  procedure_name: '',
  procedure_coding_system: 'SIGTAP',
  procedure_quantity: '1',
  professional_engagement_id: '',
  chief_complaint: '',
  triage_priority: '',
  history: '',
  active_problems: '',
  current_medications: '',
  allergies_review: '',
  pain_score: '',
  risks: '',
  devices: '',
  initial_plan: '',
  nursing_assessment_data: '',
  nursing_diagnosis_system: 'CIPE',
  nursing_diagnosis_code: '',
  nursing_diagnosis_text: '',
  nursing_goals: '',
  nursing_interventions: '',
  nursing_implementation_text: '',
  nursing_outcomes: '',
  event_occurred_at: '',
  retroactive_reason: '',
};
const visitStatus = CLINICAL_VISIT_STATUS_LABELS;
const n = (v) => (String(v ?? '').trim() === '' ? null : Number(v));

function buildRecordContent(form) {
  if (form.record_type === 'triage')
    return {
      text: form.text.trim(),
      chief_complaint: form.chief_complaint.trim(),
      priority_label: form.triage_priority.trim(),
      pain_score: n(form.pain_score),
      systolic: n(form.systolic),
      diastolic: n(form.diastolic),
      heart_rate: n(form.heart_rate),
      respiratory_rate: n(form.respiratory_rate),
      temperature: n(form.temperature),
      spo2: n(form.spo2),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_assessment')
    return {
      text: form.text.trim(),
      assessment: form.nursing_assessment_data.trim(),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_diagnosis')
    return {
      text: form.nursing_diagnosis_text.trim() || form.text.trim(),
      terminology_system: form.nursing_diagnosis_system,
      code: form.nursing_diagnosis_code.trim().toUpperCase(),
      diagnosis: form.nursing_diagnosis_text.trim(),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_plan')
    return {
      text: form.text.trim(),
      goals: form.nursing_goals.trim(),
      interventions: form.nursing_interventions.trim(),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_implementation')
    return {
      text: form.nursing_implementation_text.trim() || form.text.trim(),
      implementation: form.nursing_implementation_text.trim(),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_evolution')
    return {
      text: form.text.trim(),
      outcomes: form.nursing_outcomes.trim(),
      source: 'human_recorded',
    };
  if (form.record_type === 'nursing_annotation')
    return { text: form.text.trim(), source: 'human_recorded' };
  if (form.record_type === 'initial_assessment')
    return {
      text: form.text.trim(),
      chief_complaint: form.chief_complaint.trim(),
      history: form.history.trim(),
      active_problems: form.active_problems.trim(),
      current_medications: form.current_medications.trim(),
      allergies_review: form.allergies_review.trim(),
      pain_score: n(form.pain_score),
      risks: form.risks.trim(),
      devices: form.devices.trim(),
      plan: form.initial_plan.trim(),
    };
  if (form.record_type === 'vital_signs')
    return {
      text: form.text.trim(),
      systolic: n(form.systolic),
      diastolic: n(form.diastolic),
      heart_rate: n(form.heart_rate),
      respiratory_rate: n(form.respiratory_rate),
      temperature: n(form.temperature),
      spo2: n(form.spo2),
      weight: n(form.weight),
      height: n(form.height),
    };
  if (form.record_type === 'diagnosis')
    return {
      text: form.text.trim(),
      code_system: 'CID-10',
      code: form.diagnosis_code.trim().toUpperCase(),
      diagnosis_status: form.diagnosis_status,
    };
  if (form.record_type === 'allergy')
    return {
      text: form.text.trim(),
      substance: form.allergy_substance.trim(),
      reaction: form.allergy_reaction.trim(),
      severity: form.allergy_severity,
    };
  if (form.record_type === 'prescription')
    return {
      text: form.instructions.trim() || form.text.trim(),
      medication: form.medication.trim(),
      dose: form.dose.trim(),
      route: form.route.trim(),
      frequency: form.frequency.trim(),
      duration: form.duration.trim(),
      instructions: form.instructions.trim(),
    };
  if (form.record_type === 'procedure')
    return {
      text: form.text.trim(),
      procedure_code: form.procedure_code.trim().toUpperCase(),
      procedure_name: form.procedure_name.trim(),
      coding_system: form.procedure_coding_system,
      quantity: Number(form.procedure_quantity || 1),
      billing_candidate_status: 'pending_billing_validation',
    };
  return { text: form.text.trim() };
}
// Human-readable reasons why canSignRecord() is false (same rules, shown to the user).
function signBlockers(form) {
  const reasons = [];
  if (form.event_occurred_at && String(form.retroactive_reason || '').trim().length < 10)
    reasons.push(
      'justificativa do registro retroativo (mín. 10 caracteres) — ou limpe a data do evento se o registro é deste momento',
    );
  const contentOnly = { ...form, event_occurred_at: '', retroactive_reason: '' };
  if (!canSignRecord(contentOnly))
    reasons.push(
      form.record_type === 'procedure'
        ? 'código, nome, quantidade e vínculo profissional do procedimento'
        : 'conteúdo clínico do registro',
    );
  return reasons;
}

function canSignRecord(form) {
  if (form.event_occurred_at && String(form.retroactive_reason || '').trim().length < 10)
    return false;
  if (form.record_type === 'triage')
    return Boolean(
      String(form.chief_complaint || '').trim() ||
        String(form.text || '').trim() ||
        String(form.triage_priority || '').trim(),
    );
  if (form.record_type === 'nursing_assessment')
    return Boolean(form.nursing_assessment_data.trim() || form.text.trim());
  if (form.record_type === 'nursing_diagnosis') return Boolean(form.nursing_diagnosis_text.trim());
  if (form.record_type === 'nursing_plan')
    return Boolean(form.nursing_goals.trim() || form.nursing_interventions.trim());
  if (form.record_type === 'nursing_implementation')
    return Boolean(form.nursing_implementation_text.trim() || form.text.trim());
  if (form.record_type === 'nursing_evolution')
    return Boolean(form.nursing_outcomes.trim() || form.text.trim());
  if (form.record_type === 'nursing_annotation') return Boolean(form.text.trim());
  if (form.record_type === 'initial_assessment')
    return [
      form.chief_complaint,
      form.history,
      form.active_problems,
      form.current_medications,
      form.allergies_review,
      form.risks,
      form.devices,
      form.initial_plan,
      form.text,
    ].some((value) => String(value || '').trim());
  if (form.record_type === 'vital_signs')
    return [
      form.systolic,
      form.diastolic,
      form.heart_rate,
      form.respiratory_rate,
      form.temperature,
      form.spo2,
      form.weight,
      form.height,
    ].some((v) => String(v).trim());
  if (form.record_type === 'diagnosis') return !!form.text.trim();
  if (form.record_type === 'allergy') return !!form.allergy_substance.trim();
  if (form.record_type === 'prescription') return !!form.medication.trim();
  if (form.record_type === 'procedure')
    return Boolean(
      form.procedure_code.trim() &&
        form.procedure_name.trim() &&
        Number(form.procedure_quantity || 0) > 0 &&
        form.professional_engagement_id,
    );
  return !!form.text.trim();
}

function patientToForm(patient = {}) {
  return {
    ...blankPatient,
    full_name: patient.full_name || '',
    social_name: patient.social_name || '',
    birth_date: patient.birth_date || '',
    sex: patient.sex || '',
    race_color: patient.race_color || '',
    cpf: patient.cpf || '',
    cns: patient.cns || '',
    mother_name: patient.mother_name || '',
    phone: patient.phone || '',
    email: patient.email || '',
    address: patient.address || '',
    city: patient.city || '',
    state: patient.state || '',
    zip_code: patient.zip_code || '',
    preferred_contact: patient.preferred_contact || '',
  };
}

function draftToForm(draft) {
  if (!draft) return { ...blankRecord };
  const content = draft.content || {};
  return {
    ...blankRecord,
    record_type: draft.record_type || 'medical_note',
    text: content.text || '',
    amends_record_id: draft.amends_record_id || '',
    diagnosis_code: content.code || '',
    diagnosis_status: content.diagnosis_status || 'confirmed',
    allergy_substance: content.substance || '',
    allergy_reaction: content.reaction || '',
    allergy_severity: content.severity || 'moderate',
    systolic: content.systolic ?? '',
    diastolic: content.diastolic ?? '',
    heart_rate: content.heart_rate ?? '',
    respiratory_rate: content.respiratory_rate ?? '',
    temperature: content.temperature ?? '',
    spo2: content.spo2 ?? '',
    weight: content.weight ?? '',
    height: content.height ?? '',
    medication: content.medication || '',
    dose: content.dose || '',
    route: content.route || '',
    frequency: content.frequency || '',
    duration: content.duration || '',
    instructions: content.instructions || '',
    procedure_code: content.procedure_code || '',
    procedure_name: content.procedure_name || '',
    procedure_coding_system: content.coding_system || 'SIGTAP',
    procedure_quantity: String(content.quantity || '1'),
    professional_engagement_id: draft.professional_engagement_id || '',
    chief_complaint: content.chief_complaint || '',
    triage_priority: content.priority_label || '',
    history: content.history || '',
    active_problems: content.active_problems || '',
    current_medications: content.current_medications || '',
    allergies_review: content.allergies_review || '',
    pain_score: content.pain_score ?? '',
    risks: content.risks || '',
    devices: content.devices || '',
    initial_plan: content.plan || '',
    nursing_assessment_data: content.assessment || '',
    nursing_diagnosis_system: content.terminology_system || 'CIPE',
    nursing_diagnosis_code: content.code || '',
    nursing_diagnosis_text: content.diagnosis || '',
    nursing_goals: content.goals || '',
    nursing_interventions: content.interventions || '',
    nursing_implementation_text: content.implementation || '',
    nursing_outcomes: content.outcomes || '',
    // A non-retroactive draft stores its save time as event time; the server signs it with the
    // signature time. Only an explicitly retroactive draft brings its event time back.
    event_occurred_at: draft.is_retroactive ? localDateTimeInput(draft.event_occurred_at) : '',
    retroactive_reason: draft.is_retroactive ? draft.retroactive_reason || '' : '',
  };
}

/** Result of the integrity check for one record; the tooltip lists every check. */
function IntegrityBadge({ result }) {
  if (!result) return null;
  const intact = result.status === 'intact';
  return (
    <span
      title={result.checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.label}: ${c.detail}`).join(' · ')}
      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${intact ? 'status-success' : 'status-danger'}`}
    >
      {intact ? 'Íntegro' : 'Divergência'}
    </span>
  );
}

export default function Clinical() {
  const { user, isExperienceSimulation, effectiveIsAdmin } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const location = useLocation();
  const handledCareLink = useRef('');
  const [showVisit, setShowVisit] = useState(false);
  // Result of the last integrity check, per record id; cleared when the patient changes.
  const [integrity, setIntegrity] = useState(null);
  // Certificate signature providers usable here (simulated only in demonstration mode).
  const [signatureProviders, setSignatureProviders] = useState([]);
  useEffect(() => {
    listSignatureProviders()
      .then((result) => setSignatureProviders((result?.providers || []).filter((p) => p.available)))
      .catch(() => setSignatureProviders([]));
  }, []);
  const [clinicalTab, setClinicalTab] = useState('summary');
  const [units, setUnits] = useState([]),
    [departments, setDepartments] = useState([]);
  const [query, setQuery] = useState(''),
    [patients, setPatients] = useState([]),
    [selected, setSelected] = useState(null),
    [visits, setVisits] = useState([]),
    [visitId, setVisitId] = useState(''),
    [records, setRecords] = useState([]),
    [invalidatedRecords, setInvalidatedRecords] = useState([]),
    [patient360, setPatient360] = useState(null),
    [clinicalHome, setClinicalHome] = useState(null),
    [homeLoading, setHomeLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false),
    [showEdit, setShowEdit] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [patientForm, setPatientForm] = useState(blankPatient),
    [editPatientForm, setEditPatientForm] = useState(blankPatient),
    [visitForm, setVisitForm] = useState({
      visit_type: 'outpatient',
      department_id: '',
      reason: '',
    }),
    [recordForm, setRecordForm] = useState(blankRecord);
  const [draftId, setDraftId] = useState(''),
    [draftSavedAt, setDraftSavedAt] = useState(''),
    [recordBaseline, setRecordBaseline] = useState(JSON.stringify(blankRecord));
  const [breakGlass, setBreakGlass] = useState(''),
    [closeSummary, setCloseSummary] = useState(''),
    [showClose, setShowClose] = useState(false);

  useEffect(() => {
    loadClinicalReferenceData()
      .then(({ units, departments }) => {
        setUnits(units);
        setDepartments(departments);
      })
      .catch(() => setError('Não foi possível carregar unidades e setores.'));
  }, [unitId]);
  const timelineRows = patient360?.timeline || records;
  const timelinePage = usePagination(timelineRows, `timeline:${selected?.id || ''}:${visitId}`, 12);
  const patientsPage = usePagination(patients, query, 10);
  const recordDirty = JSON.stringify(recordForm) !== recordBaseline;
  useEffect(() => {
    if (!recordDirty) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recordDirty]);
  useEffect(
    () =>
      activeUnit.registerUnitChangeGuard((nextUnitId) => {
        if (nextUnitId === unitId || !recordDirty) return true;
        return window.confirm(
          'Há um registro clínico não salvo. Trocar de unidade e descartar esse rascunho?',
        );
      }),
    [activeUnit.registerUnitChangeGuard, unitId, recordDirty],
  );
  const selectedUnit = useMemo(() => units.find((x) => x.id === unitId), [units, unitId]);
  const currentVisit = useMemo(
    () => visits.find((v) => v.id === visitId) || null,
    [visits, visitId],
  );
  const canDocumentCurrentVisit = useMemo(() => {
    if (!currentVisit) return false;
    if (currentVisit.status === 'in_progress') return true;
    return recordForm.record_type === 'triage' && currentVisit.status === 'open';
  }, [currentVisit, recordForm.record_type]);
  // Review step: the record is shown read-only exactly as it will be signed; the
  // signature itself is unchanged (same gateway, same rules).
  const [reviewing, setReviewing] = useState(false);
  const journeyStep =
    clinicalTab === 'records'
      ? 'history'
      : clinicalTab === 'visits'
        ? 'visit'
        : clinicalTab === 'write'
          ? reviewing
            ? 'review'
            : 'write'
          : 'patient';
  const latestVitals = useMemo(
    () => records.find((r) => r.record_type === 'vital_signs') || null,
    [records],
  );
  const diagnoses = useMemo(
    () => records.filter((r) => r.record_type === 'diagnosis').slice(0, 3),
    [records],
  );
  const allergies = useMemo(() => records.filter((r) => r.record_type === 'allergy'), [records]);
  const prescriptions = useMemo(
    () => records.filter((r) => r.record_type === 'prescription').slice(0, 3),
    [records],
  );
  const initialAssessment = useMemo(
    () => records.find((r) => r.record_type === 'initial_assessment') || null,
    [records],
  );
  const longitudinalSummary = patient360?.summary || {};
  const longitudinalVitals = longitudinalSummary.latest_vitals || latestVitals;
  const longitudinalDiagnoses = longitudinalSummary.active_diagnoses || diagnoses;
  const longitudinalAllergies = longitudinalSummary.allergies || allergies;
  const longitudinalPrescriptions = longitudinalSummary.prescriptions || prescriptions;
  const professionalChoices = patient360?.professional_choices || [];
  const regulationContext = patient360?.regulation_context || null;
  const nursingProcess = patient360?.nursing_process || null;
  // Shown to the nursing team, or to anyone once the visit has nursing stages.
  const showNursingProcess = Boolean(
    nursingProcess &&
      (nursingProcess.started ||
        professionalChoices.some((c) => String(c.council || '').toUpperCase() === 'COREN')),
  );

  const loadHome = async () => {
    if (!unitId) {
      setClinicalHome(null);
      return null;
    }
    setHomeLoading(true);
    try {
      const home = await getClinicalHome({ unitId, preview: Boolean(isExperienceSimulation) });
      setClinicalHome(home);
      setError((current) =>
        current?.startsWith('Não foi possível carregar sua jornada clínica') ||
        current?.startsWith('Request failed with status code')
          ? ''
          : current,
      );
      return home;
    } catch (e) {
      setClinicalHome(null);
      const message = e.message || '';
      setError(
        /status code/i.test(message)
          ? 'Não foi possível carregar sua jornada clínica nesta unidade. Atualize a tela ou confirme seu vínculo assistencial.'
          : message || 'Não foi possível carregar sua jornada clínica nesta unidade.',
      );
      return null;
    } finally {
      setHomeLoading(false);
    }
  };
  useEffect(() => {
    loadHome();
  }, [unitId, isExperienceSimulation]);

  const run = async (fn, success = '') => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fn();
      if (success) setNotice(success);
      return result;
    } catch (e) {
      setError(e.message || 'Não foi possível concluir a operação.');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const setEditorFromDraft = (draft = null, formOverride = null) => {
    const next = formOverride || draftToForm(draft);
    setReviewing(false);
    setRecordForm(next);
    setRecordBaseline(JSON.stringify(next));
    setDraftId(draft?.id || '');
    setDraftSavedAt(draft?.draft_saved_at || draft?.updated_at || '');
  };

  const doSearch = async () => {
    const r = await run(() =>
      searchPatients({
        query,
        unitId,
        organizationId: selectedUnit?.organization_id || user?.organization_id || '',
      }),
    );
    if (r) {
      setPatients(r.patients || []);
      if (r.message) setNotice(r.message);
    }
  };
  const loadRecords = async (patientId, id) => {
    if (!patientId || !id) {
      setRecords([]);
      setInvalidatedRecords([]);
      setEditorFromDraft(null, { ...blankRecord });
      return;
    }
    try {
      const rec = await listClinicalRecords({ patientId, visitId: id });
      setRecords(rec.records || []);
      setInvalidatedRecords(rec.invalidated || []);
      setEditorFromDraft(rec.drafts?.[0] || null);
    } catch (e) {
      setRecords([]);
      setInvalidatedRecords([]);
      setEditorFromDraft(null, { ...blankRecord });
      setError(e.message || 'Não foi possível abrir os registros clínicos.');
    }
  };
  const loadPatient360 = async (patientId, id = '') => {
    if (!patientId) {
      setPatient360(null);
      return null;
    }
    try {
      const summary = await getClinicalPatientSummary({
        patientId,
        visitId: id,
        purpose: 'Visão 360 longitudinal do paciente',
      });
      setPatient360(summary);
      return summary;
    } catch (e) {
      setPatient360(null);
      setError(e.message || 'Não foi possível carregar a visão longitudinal do paciente.');
      return null;
    }
  };
  const reloadVisits = async (patientId) => {
    const v = await listVisits({ patientId });
    setVisits(v.visits || []);
    return v.visits || [];
  };
  const selectPatient = async (p, requestedVisitId = '') => {
    if (
      recordDirty &&
      !(await appConfirm(
        'Há um registro clínico não salvo. Trocar de paciente e descartar esse rascunho?',
      ))
    )
      return;
    const r = await run(() =>
      getPatient({ patientId: p.id, purpose: 'Acesso ao prontuário pelo módulo clínico' }),
    );
    if (!r) return;
    setEditorFromDraft(null, { ...blankRecord });
    setRecords([]);
    setInvalidatedRecords([]);
    setPatient360(null);
    setSelected(r.patient);
    const list = await reloadVisits(p.id);
    const first = requestedVisitId || list[0]?.id || '';
    if (
      requestedVisitId &&
      (r.patient.unit_id !== unitId ||
        !list.some(
          (visit) =>
            visit.id === requestedVisitId && visit.patient_id === p.id && visit.unit_id === unitId,
        ))
    ) {
      setSelected(null);
      setVisits([]);
      setVisitId('');
      throw new Error(
        'O vínculo recebido não corresponde ao paciente, episódio e unidade autorizados.',
      );
    }
    setVisitId(first);
    setShowClose(false);
    setCloseSummary('');
    setClinicalTab('summary');
    await Promise.all([loadRecords(p.id, first), loadPatient360(p.id, first)]);
  };
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const patientId = params.get('patientId'),
      linkedVisitId = params.get('visitId'),
      linkedUnitId = params.get('unitId');
    const key = `${user?.id}:${location.search}`;
    if (
      !patientId ||
      !linkedVisitId ||
      !linkedUnitId ||
      !units.length ||
      handledCareLink.current === key
    )
      return;
    if (!units.some((unit) => unit.id === linkedUnitId)) {
      handledCareLink.current = key;
      setError('Unidade do encaminhamento não disponível para seu acesso.');
      return;
    }
    if (unitId !== linkedUnitId) {
      activeUnit.chooseUnit(linkedUnitId);
      return;
    }
    handledCareLink.current = key;
    selectPatient({ id: patientId }, linkedVisitId).catch((error) =>
      setError(error.message || 'Não foi possível abrir o episódio encaminhado.'),
    );
  }, [location.search, unitId, units, user?.id]);

  const closePatient = () => {
    if (
      recordDirty &&
      !window.confirm(
        'Há um registro clínico não salvo. Fechar o paciente e descartar esse rascunho?',
      )
    )
      return;
    setEditorFromDraft(null, { ...blankRecord });
    setReviewing(false);
    setSelected(null);
    setVisits([]);
    setVisitId('');
    setRecords([]);
    setInvalidatedRecords([]);
    setPatient360(null);
    setShowClose(false);
    setCloseSummary('');
    setClinicalTab('summary');
    loadHome();
  };
  const chooseVisit = async (id) => {
    if (
      recordDirty &&
      !(await appConfirm(
        'Há um registro clínico não salvo. Trocar de atendimento e descartar esse rascunho?',
      ))
    )
      return;
    setEditorFromDraft(null, { ...blankRecord });
    setRecords([]);
    setInvalidatedRecords([]);
    setVisitId(id);
    setShowClose(false);
    setCloseSummary('');
    setClinicalTab('summary');
    await Promise.all([loadRecords(selected?.id, id), loadPatient360(selected?.id, id)]);
  };
  const savePatient = async (e) => {
    e.preventDefault();
    const r = await run(
      () =>
        createPatient({
          unitId,
          patient: {
            ...patientForm,
            organization_id: selectedUnit?.organization_id || user?.organization_id || '',
          },
        }),
      'Paciente cadastrado com validação de CPF/CNS e trilha de auditoria.',
    );
    if (r) {
      setShowCreate(false);
      setPatientForm(blankPatient);
      await selectPatient(r.patient);
      await doSearch();
    }
  };
  const savePatientEdit = async (e) => {
    e.preventDefault();
    if (!selected) return;
    const r = await run(
      () =>
        updatePatient({
          patientId: selected.id,
          patient: editPatientForm,
        }),
      'Cadastro do paciente atualizado e auditado.',
    );
    if (r?.patient) {
      setSelected(r.patient);
      setEditPatientForm(patientToForm(r.patient));
      setShowEdit(false);
      await Promise.all([loadPatient360(r.patient.id, visitId), doSearch()]);
    }
  };

  const saveDraftRecord = async () => {
    if (!selected || !visitId || !canDocumentCurrentVisit) return;
    const content = buildRecordContent(recordForm);
    const r = await run(
      () =>
        saveClinicalDraft({
          patientId: selected.id,
          visitId,
          draftId,
          recordType: recordForm.record_type,
          content,
          amendsRecordId: recordForm.amends_record_id,
          professionalEngagementId: recordForm.professional_engagement_id,
          eventOccurredAt: recordForm.event_occurred_at
            ? new Date(recordForm.event_occurred_at).toISOString()
            : '',
          retroactiveReason: recordForm.retroactive_reason,
        }),
      'Rascunho salvo no prontuário.',
    );
    if (r?.draft) setEditorFromDraft(r.draft);
  };

  const discardDraftRecord = async () => {
    if (!draftId) return;
    if (
      !(await appConfirm(
        'Descartar este rascunho clínico? Esta ação não afeta registros assinados.',
      ))
    )
      return;
    const r = await run(() => discardClinicalDraft({ draftId }), 'Rascunho descartado.');
    if (r) setEditorFromDraft(null, { ...blankRecord });
  };

  const openVisit = async (e) => {
    e.preventDefault();
    if (!selected) return;
    const r = await run(
      () =>
        createVisit({
          patientId: selected.id,
          visitType: visitForm.visit_type,
          departmentId: visitForm.department_id,
          reason: visitForm.reason,
        }),
      'Atendimento aberto. A equipe e o responsável seguem as concessões vigentes.',
    );
    if (r) {
      const list = await reloadVisits(selected.id);
      setVisitId(r.visit.id);
      setRecords([]);
      setInvalidatedRecords([]);
      await Promise.all([
        loadRecords(selected.id, r.visit.id),
        loadPatient360(selected.id, r.visit.id),
        loadHome(),
      ]);
      setVisitForm({ visit_type: 'outpatient', department_id: '', reason: '' });
      setShowVisit(false);
      setClinicalTab('summary');
      if (!list.some((v) => v.id === r.visit.id)) setVisits((current) => [r.visit, ...current]);
    }
  };
  const saveRecord = async (e) => {
    e.preventDefault();
    if (!selected || !visitId || !canDocumentCurrentVisit || !canSignRecord(recordForm)) return;
    const content = buildRecordContent(recordForm);
    const r = await run(
      () =>
        signClinicalRecord({
          patientId: selected.id,
          visitId,
          draftId,
          recordType: recordForm.record_type,
          content,
          amendsRecordId: recordForm.amends_record_id,
          professionalEngagementId: recordForm.professional_engagement_id,
          eventOccurredAt: recordForm.event_occurred_at
            ? new Date(recordForm.event_occurred_at).toISOString()
            : '',
          retroactiveReason: recordForm.retroactive_reason,
        }),
      'Registro clínico assinado. Alterações posteriores somente por adendo ou inativação lógica auditada.',
    );
    if (r) {
      setReviewing(false);
      setEditorFromDraft(null, { ...blankRecord, record_type: recordForm.record_type });
      await Promise.all([
        loadRecords(selected.id, visitId),
        loadPatient360(selected.id, visitId),
        loadHome(),
      ]);
    }
  };
  const exportPatientRecord = async () => {
    if (!selected) return;
    if (
      !(await appConfirm(
        'Gerar uma cópia estruturada do prontuário? O arquivo conterá dados pessoais e clínicos sensíveis e a exportação será auditada.',
      ))
    )
      return;
    const result = await run(
      () =>
        exportClinicalRecordPackage({
          patientId: selected.id,
          visitId: '',
          purpose: 'Cópia estruturada do prontuário para finalidade autorizada',
        }),
      'Pacote clínico gerado e exportação registrada na auditoria.',
    );
    if (!result?.export) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeRecord = String(selected.medical_record_number || selected.id || 'paciente').replace(
      /[^a-zA-Z0-9_-]+/g,
      '-',
    );
    anchor.href = href;
    anchor.download = `ETHRA-Prontuario-${safeRecord}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(href);
  };

  const exportFhirDocument = async () => {
    if (!selected || !currentVisit) return;
    if (
      !(await appConfirm(
        'Gerar o documento FHIR R4 deste atendimento? O arquivo contém dados pessoais e clínicos sensíveis; a geração é auditada e nada é enviado a sistemas externos.',
        { title: 'Documento FHIR R4', confirmLabel: 'Gerar' },
      ))
    )
      return;
    const result = await run(() =>
      exportClinicalFhirDocument({ patientId: selected.id, visitId: currentVisit.id }),
    );
    if (!result?.bundle) return;
    const m = result.manifest || {};
    const profiles = m.profiles?.length
      ? `, ${m.profiles.length} perfil(is) SES-GO aplicado(s)`
      : '';
    const warnings = m.warnings?.length ? ` Atenção: ${m.warnings.join(' ')}` : '';
    setNotice(
      `Documento FHIR R4 gerado: ${m.resources} recurso(s), estrutura conferida no servidor${profiles}. Não transmitido.${warnings}`,
    );
    const blob = new Blob([JSON.stringify(result.bundle, null, 2)], {
      type: 'application/fhir+json;charset=utf-8',
    });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeVisit = String(currentVisit.visit_number || currentVisit.id).replace(
      /[^a-zA-Z0-9_-]+/g,
      '-',
    );
    anchor.href = href;
    anchor.download = `ETHRA-FHIR-${safeVisit}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(href);
  };

  const certifyRecord = async (record) => {
    const provider = signatureProviders[0];
    if (!selected || !provider) return;
    if (
      !(await appConfirm(
        `Assinar este registro com ${provider.label}? A assinatura cobre o SHA-256 do conteúdo já assinado.\n\n${provider.notice}`,
        { title: 'Assinar com certificado', confirmLabel: 'Assinar' },
      ))
    )
      return;
    const result = await run(
      () =>
        certifyClinicalRecord({
          patientId: selected.id,
          visitId: record.visit_id,
          recordId: record.id,
          provider: provider.id,
        }),
      provider.assurance === 'qualified'
        ? 'Registro assinado com certificado ICP-Brasil.'
        : 'Registro assinado com certificado simulado (demonstração, sem validade jurídica).',
    );
    if (result) await verifyIntegrity();
  };

  const verifyIntegrity = async () => {
    if (!selected) return;
    const result = await run(() => verifyClinicalRecordIntegrity({ patientId: selected.id }));
    if (!result) return;
    setIntegrity({
      patientId: selected.id,
      verifiedAt: result.verified_at,
      intact: result.intact,
      divergent: result.divergent,
      total: result.total,
      byRecord: Object.fromEntries((result.results || []).map((row) => [row.record_id, row])),
    });
  };
  const integrityFor = (recordId) =>
    integrity && integrity.patientId === selected?.id ? integrity.byRecord[recordId] : null;

  const markRecordError = async (record) => {
    if (!record || (!effectiveIsAdmin && record.author_user_id !== user?.id)) return;
    const reason = await appPrompt(
      'Justifique por que este registro deve ser marcado como lançado em erro. O conteúdo original será preservado e continuará auditável:',
      '',
    );
    if (reason === null || reason.trim().length < 10) {
      if (reason !== null) setError('A justificativa precisa ter pelo menos 10 caracteres.');
      return;
    }
    if (
      !(await appConfirm(
        'Confirmar inativação lógica deste registro? Ele não será apagado; permanecerá preservado na trilha de auditoria.',
      ))
    )
      return;
    const result = await run(
      () => markClinicalRecordInError({ recordId: record.id, reason: reason.trim() }),
      'Registro marcado como lançado em erro. O conteúdo original foi preservado e auditado.',
    );
    if (result && selected) {
      await Promise.all([
        visitId ? loadRecords(selected.id, visitId) : Promise.resolve(),
        loadPatient360(selected.id, visitId),
        loadHome(),
      ]);
    }
  };

  const doBreakGlass = async () => {
    if (!selected) return;
    const r = await run(
      () => requestBreakGlass({ patientId: selected.id, justification: breakGlass }),
      'Acesso excepcional temporário registrado para revisão.',
    );
    if (r) setBreakGlass('');
  };
  const closeVisit = async (e) => {
    e.preventDefault();
    if (!selected || !currentVisit || closeSummary.trim().length < 10) return;
    const r = await run(
      () =>
        closeClinicalVisit({
          patientId: selected.id,
          visitId: currentVisit.id,
          summary: closeSummary.trim(),
        }),
      'Atendimento encerrado com resumo clínico assinado.',
    );
    if (r) {
      await reloadVisits(selected.id);
      await Promise.all([
        loadRecords(selected.id, currentVisit.id),
        loadPatient360(selected.id, currentVisit.id),
      ]);
      setCloseSummary('');
      setShowClose(false);
      if (r.care_projection?.status === 'review_required')
        setNotice(`Atendimento encerrado com resumo assinado. ${r.care_projection.message}`);
      await loadHome();
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <CortexContextBridge
        record={currentVisit ? { entity: 'ClinicalVisit', id: currentVisit.id } : null}
        module="clinical"
        route="/prontuario"
      />
      {!selected && (
        <PageHeader
          eyebrow="Assistência • Preparação local"
          title="Prontuário eletrônico"
          description="Agenda e pacientes → paciente → atendimento → registrar → revisar e assinar → histórico."
        />
      )}
      <ClinicalComplianceNotice />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && <div className="status-success mb-4 rounded-xl border p-3 text-sm">{notice}</div>}

      <div className={selected ? '' : 'grid gap-5 xl:grid-cols-[290px_1fr]'}>
        {/* Search is the entry step; once a patient is open it yields the space to the
            patient context ("Trocar paciente" brings it back). */}
        <section
          className={`h-fit space-y-4 rounded-xl border bg-card p-5 ${selected ? 'hidden' : ''}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                MPI / Cadastro
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">Localizar paciente</h2>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowCreate((v) => !v)}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              {showCreate ? 'Fechar' : 'Novo'}
            </Button>
          </div>
          <ActiveUnitSummary units={units} />
          <div className="flex gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nome, prontuário, CPF ou CNS"
              aria-label="Buscar paciente por nome, prontuário, CPF ou CNS"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  doSearch();
                }
              }}
            />
            <Button onClick={doSearch} disabled={busy || !unitId} aria-label="Buscar paciente">
              <Search className="h-4 w-4" />
            </Button>
          </div>
          <TaskDrawer
            open={showCreate}
            onOpenChange={setShowCreate}
            title="Cadastrar paciente"
            busy={busy}
          >
            {error && (
              <p role="alert" className="mb-3 text-sm text-destructive">
                {error}
              </p>
            )}
            <form onSubmit={savePatient} className="grid gap-2 rounded-lg border bg-muted/15 p-3">
              <PatientDemographicsFields form={patientForm} setForm={setPatientForm} />
              <Button disabled={busy || !unitId}>Cadastrar paciente</Button>
            </form>
          </TaskDrawer>
          <div className="space-y-2">
            {patientsPage.rows.map((p) => (
              <button
                key={p.id}
                onClick={() => selectPatient(p)}
                className={`w-full rounded-lg border p-3 text-left transition ${selected?.id === p.id ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/30'}`}
              >
                <p className="font-medium">{p.social_name || p.full_name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.medical_record_number} • nasc. {date(p.birth_date)}
                </p>
              </button>
            ))}
            {query && patients.length === 0 && !busy && (
              <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                Nenhum resultado carregado. Use a lupa para pesquisar.
              </div>
            )}
          </div>
          <PageNavigation {...patientsPage} label="pacientes encontrados" />
        </section>

        <section className="space-y-5">
          {!selected ? (
            <ClinicalHomePanel
              data={clinicalHome}
              loading={homeLoading}
              onRefresh={loadHome}
              onSelectPatient={selectPatient}
            />
          ) : (
            <>
              <ClinicalPatientBar
                patient={selected}
                ageLabel={age(selected.birth_date)}
                birthLabel={date(selected.birth_date)}
                allergies={longitudinalAllergies}
                visits={visits}
                visitId={visitId}
                visitLabel={(visit) =>
                  `${visit.visit_number} · ${visitStatus[visit.status] || visit.status} · ${dt(visit.started_at)}`
                }
                visitStatusLabel={
                  currentVisit
                    ? `${visitStatus[currentVisit.status] || currentVisit.status} • ${currentVisit.reason || 'motivo não informado'}`
                    : `${visits.length} atendimento(s) • nenhum selecionado`
                }
                draftState={recordDirty ? 'dirty' : draftId ? 'saved' : 'none'}
                busy={busy}
                onChooseVisit={chooseVisit}
                onChangePatient={closePatient}
                onEditPatient={() => {
                  setEditPatientForm(patientToForm(selected));
                  setShowEdit(true);
                }}
              />
              <ClinicalJourneySteps
                current={journeyStep}
                onSelect={setClinicalTab}
                steps={[
                  { key: 'patient', label: 'Paciente', done: true, target: 'summary' },
                  {
                    key: 'visit',
                    label: 'Atendimento',
                    done:
                      currentVisit?.status === 'in_progress' || currentVisit?.status === 'closed',
                    target: 'visits',
                  },
                  {
                    key: 'write',
                    label: 'Registrar',
                    done: Boolean(draftId) || records.length > 0,
                    target: 'write',
                  },
                  {
                    key: 'review',
                    label: 'Revisar e assinar',
                    done: records.length > 0,
                    target: 'write',
                  },
                  { key: 'history', label: 'Histórico', done: false, target: 'records' },
                ]}
              />
              <div className="flex justify-end">
                <div className="w-full sm:w-auto">
                  <div className="flex flex-col items-stretch gap-2 sm:max-w-sm">
                    <details className="status-warning rounded-lg border p-3">
                      <summary className="cursor-pointer text-xs font-semibold">
                        Acesso excepcional (justificado)
                      </summary>
                      <div className="flex gap-2">
                        <ShieldAlert className="mt-0.5 h-4 w-4" />
                        <div className="flex-1">
                          <p className="text-xs font-semibold">Break-glass</p>
                          <p className="mt-1 text-[11px] leading-4 opacity-85">
                            Acesso excepcional, temporário e auditado quando não houver vínculo
                            assistencial normal.
                          </p>
                          <Input
                            className="mt-2"
                            placeholder="Justificativa detalhada"
                            value={breakGlass}
                            onChange={(e) => setBreakGlass(e.target.value)}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2"
                            disabled={busy || breakGlass.trim().length < 10}
                            onClick={doBreakGlass}
                          >
                            Solicitar acesso excepcional
                          </Button>
                        </div>
                      </div>
                    </details>
                  </div>
                </div>
              </div>

              <TaskDrawer
                open={showEdit}
                onOpenChange={setShowEdit}
                title="Editar cadastro do paciente"
                busy={busy}
              >
                <form onSubmit={savePatientEdit} className="grid gap-3">
                  <PatientDemographicsFields form={editPatientForm} setForm={setEditPatientForm} />
                  <div className="rounded-lg border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
                    Alterações cadastrais são auditadas. Este formulário não altera diagnósticos,
                    alergias ou conteúdo assistencial.
                  </div>
                  <Button disabled={busy}>Salvar cadastro</Button>
                </form>
              </TaskDrawer>

              <EthraNextAction
                title={
                  !currentVisit
                    ? 'Abra um atendimento para começar o cuidado'
                    : !initialAssessment
                      ? 'Avaliação inicial ainda não registrada'
                      : 'Episódio pronto para nova evolução'
                }
                description={
                  !currentVisit
                    ? 'O paciente existe no MPI, mas ainda não há um episódio assistencial selecionado para documentar o cuidado.'
                    : !initialAssessment
                      ? 'Comece pelo quadro clínico inicial. O rascunho pode ser salvo antes da assinatura.'
                      : 'O atendimento já possui avaliação inicial. Registre evolução, sinais, diagnóstico, procedimento ou outro evento conforme o cuidado.'
                }
                actionLabel={
                  !currentVisit
                    ? 'Abrir atendimento'
                    : !initialAssessment
                      ? 'Registrar avaliação inicial'
                      : 'Nova evolução'
                }
                tone={!currentVisit || !initialAssessment ? 'warning' : 'info'}
                icon={currentVisit ? ClipboardList : HeartPulse}
                onAction={() => {
                  if (!currentVisit) {
                    setShowVisit(true);
                    return;
                  }
                  // An open draft or unsaved text is never replaced silently.
                  if (draftId || recordDirty) {
                    if (
                      recordDirty &&
                      !window.confirm(
                        'Há um registro em edição. Continuar nele? (Cancelar mantém você no resumo.)',
                      )
                    )
                      return;
                    setClinicalTab('write');
                    return;
                  }
                  setEditorFromDraft(null, {
                    ...blankRecord,
                    record_type: initialAssessment ? 'medical_note' : 'initial_assessment',
                  });
                  setClinicalTab('write');
                }}
              />

              <WorkspaceTabs
                key={selected.id}
                value={clinicalTab}
                onValueChange={setClinicalTab}
                defaultValue="summary"
                label="Workspace clínico"
              >
                <WorkspaceTab value="summary" label="Resumo agora">
                  {showNursingProcess && (
                    <NursingProcessPanel
                      process={nursingProcess}
                      canWrite={Boolean(currentVisit && canDocumentCurrentVisit)}
                      onStart={(recordType) => {
                        // An open draft or unsaved text is never replaced silently.
                        if (draftId || recordDirty) {
                          setClinicalTab('write');
                          return;
                        }
                        setEditorFromDraft(null, { ...blankRecord, record_type: recordType });
                        setClinicalTab('write');
                      }}
                    />
                  )}
                  <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
                    <section className="rounded-xl border bg-card p-5">
                      <h3 className="font-heading text-lg font-semibold">Resumo clínico agora</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        O que está acontecendo agora, com contexto longitudinal quando ele muda a
                        decisão. Não substitui revisão do prontuário completo.
                      </p>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <ClinicalFact
                          label="Atendimento"
                          value={
                            currentVisit
                              ? `${currentVisit.visit_number} • ${visitStatus[currentVisit.status] || currentVisit.status}`
                              : 'Nenhum atendimento selecionado'
                          }
                        />
                        <ClinicalFact
                          label="Motivo"
                          value={currentVisit?.reason || 'Não informado'}
                        />
                        <ClinicalFact
                          label="Último diagnóstico"
                          value={
                            longitudinalDiagnoses[0]?.content?.text ||
                            'Sem diagnóstico ativo registrado'
                          }
                        />
                        <ClinicalFact
                          label="Última prescrição"
                          value={
                            longitudinalPrescriptions[0]?.content?.medication ||
                            'Sem prescrição documentada'
                          }
                        />
                        <ClinicalFact
                          label="Últimos sinais vitais"
                          value={
                            longitudinalVitals
                              ? formatVitals(longitudinalVitals.content)
                              : 'Sem registro'
                          }
                        />
                        <ClinicalFact
                          label="Alergias"
                          value={
                            longitudinalAllergies.length
                              ? longitudinalAllergies
                                  .map((record) => record.content?.substance || 'Ver registro')
                                  .join(' · ')
                              : 'Sem registro — não confirma ausência'
                          }
                        />
                        <ClinicalFact
                          label="Regulação"
                          value={
                            regulationContext
                              ? `${regulationContext.request_number} • ${regulationContext.status}${regulationContext.authorization_number ? ` • autorização ${regulationContext.authorization_number}` : ''}`
                              : 'Sem solicitação regulatória vinculada'
                          }
                        />
                        <ClinicalFact
                          label="Vínculo profissional do usuário"
                          value={
                            professionalChoices.length
                              ? `${professionalChoices[0].professional_name} • ${professionalChoices[0].specialty_name || 'especialidade não informada'} • CBO ${professionalChoices[0].cbo || '—'}`
                              : 'Sem vínculo executante vigente nesta unidade'
                          }
                        />
                      </div>
                    </section>
                    <section className="rounded-xl border bg-card p-5">
                      <h3 className="font-heading text-lg font-semibold">
                        Pendências do atendimento
                      </h3>
                      <div className="mt-4 space-y-2 text-sm">
                        <ClinicalTask done={Boolean(currentVisit)} text="Atendimento selecionado" />
                        <ClinicalTask
                          done={Boolean(initialAssessment)}
                          text={
                            initialAssessment
                              ? 'Avaliação inicial documentada'
                              : 'Avaliação inicial pendente'
                          }
                          caution={!initialAssessment}
                        />
                        <ClinicalTask
                          done={Boolean(latestVitals)}
                          text="Sinais vitais registrados no episódio"
                        />
                        <ClinicalTask
                          done={longitudinalAllergies.length > 0}
                          text="Situação de alergias documentada longitudinalmente"
                          caution={!longitudinalAllergies.length}
                        />
                        <ClinicalTask
                          done={diagnoses.length > 0}
                          text="Hipótese/diagnóstico documentado no episódio"
                        />
                        <ClinicalTask done={records.length > 0} text="Registro clínico assinado" />
                      </div>
                      <p className="mt-4 text-xs leading-5 text-muted-foreground">
                        A lista funciona como apoio operacional; não substitui julgamento clínico
                        nem protocolos assistenciais da instituição.
                      </p>
                    </section>
                  </div>
                </WorkspaceTab>
                <WorkspaceTab
                  value="write"
                  label={`Registrar${recordDirty ? ' • não salvo' : draftId ? ' • rascunho' : ''}`}
                >
                  {' '}
                  <div className="rounded-xl border bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-heading text-lg font-semibold">
                          Novo registro clínico
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Formulário muda conforme o tipo do registro.
                        </p>
                      </div>
                    </div>
                    <form onSubmit={saveRecord} className="mt-4 grid gap-3">
                      {/* Kept mounted while reviewing so nothing typed is lost. */}
                      <div className={reviewing ? 'hidden' : 'grid gap-3'}>
                        <select
                          className={field}
                          value={recordForm.record_type}
                          onChange={(e) => {
                            if (
                              recordDirty &&
                              !window.confirm(
                                'Trocar o tipo de registro e descartar o rascunho não salvo?',
                              )
                            )
                              return;
                            setRecordForm({ ...blankRecord, record_type: e.target.value });
                          }}
                        >
                          {CLINICAL_RECORD_TYPES.filter(([v]) => v !== 'discharge').map(
                            ([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ),
                          )}
                        </select>
                        <StructuredFields
                          form={recordForm}
                          setForm={setRecordForm}
                          professionalChoices={professionalChoices}
                        />
                        <div className="rounded-xl border bg-muted/10 p-3">
                          <p className="text-xs font-semibold">Momento do evento clínico</p>
                          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                            Deixe em branco quando o registro estiver sendo feito no momento do
                            cuidado. Preencha somente para lançamento retroativo: o ETHRA preservará
                            separadamente a data do evento e a data/hora real do
                            registro/assinatura.
                          </p>
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            <label className="text-xs font-medium">
                              Data/hora do evento (opcional)
                              <input
                                type="datetime-local"
                                className={`${field} mt-1`}
                                value={recordForm.event_occurred_at}
                                onChange={(e) =>
                                  setRecordForm({
                                    ...recordForm,
                                    event_occurred_at: e.target.value,
                                    ...(e.target.value ? {} : { retroactive_reason: '' }),
                                  })
                                }
                              />
                            </label>
                            {recordForm.event_occurred_at && (
                              <label className="text-xs font-medium">
                                Justificativa do registro retroativo
                                <Input
                                  className="mt-1"
                                  required
                                  minLength={10}
                                  placeholder="Por que o lançamento está sendo feito posteriormente?"
                                  value={recordForm.retroactive_reason}
                                  onChange={(e) =>
                                    setRecordForm({
                                      ...recordForm,
                                      retroactive_reason: e.target.value,
                                    })
                                  }
                                />
                              </label>
                            )}
                          </div>
                        </div>
                        <select
                          className={field}
                          value={recordForm.amends_record_id}
                          onChange={(e) =>
                            setRecordForm({ ...recordForm, amends_record_id: e.target.value })
                          }
                        >
                          <option value="">Registro original (não é adendo)</option>
                          {records.map((r) => (
                            <option key={r.id} value={r.id}>
                              Adendo a{' '}
                              {CLINICAL_RECORD_TYPES.find((x) => x[0] === r.record_type)?.[1] ||
                                r.record_type}{' '}
                              • {dt(r.signed_at)}
                            </option>
                          ))}
                        </select>
                        <div className="rounded-xl border bg-muted/15 p-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-xs font-semibold">
                                {draftId ? 'Rascunho persistido' : 'Rascunho ainda não salvo'}
                              </p>
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {recordDirty
                                  ? 'Existem alterações locais ainda não persistidas.'
                                  : draftSavedAt
                                    ? 'Último save: ' + dt(draftSavedAt)
                                    : 'Salvar rascunho não assina nem torna o registro oficial.'}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy || !visitId || !canDocumentCurrentVisit}
                                onClick={saveDraftRecord}
                              >
                                <Save className="mr-2 h-4 w-4" />
                                Salvar rascunho
                              </Button>
                              {draftId && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={discardDraftRecord}
                                >
                                  Descartar rascunho
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          disabled={
                            busy ||
                            !visitId ||
                            !canDocumentCurrentVisit ||
                            !canSignRecord(recordForm)
                          }
                          onClick={() => setReviewing(true)}
                        >
                          Revisar antes de assinar
                        </Button>
                        {canDocumentCurrentVisit && signBlockers(recordForm).length > 0 && (
                          <ul className="status-info list-inside list-disc rounded-lg border px-3 py-2 text-xs leading-5">
                            <li className="list-none font-semibold">Para assinar, falta:</li>
                            {signBlockers(recordForm).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      {reviewing && (
                        <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-muted-foreground">
                            Revisão final • {selected.social_name || selected.full_name} •{' '}
                            {currentVisit?.visit_number}
                          </p>
                          <h4 className="mt-1 font-heading text-base font-semibold">
                            {CLINICAL_RECORD_TYPES.find(
                              (x) => x[0] === recordForm.record_type,
                            )?.[1] || recordForm.record_type}
                            {recordForm.amends_record_id ? ' • adendo' : ''}
                          </h4>
                          <div className="mt-3 rounded-lg border bg-background p-3">
                            <RecordContent
                              record={{
                                record_type: recordForm.record_type,
                                content: buildRecordContent(recordForm),
                              }}
                            />
                          </div>
                          {recordForm.event_occurred_at && (
                            <p className="mt-2 text-xs">
                              <strong>Registro retroativo:</strong> evento em{' '}
                              {dt(recordForm.event_occurred_at)} — {recordForm.retroactive_reason}
                            </p>
                          )}
                          <p className="mt-3 text-xs leading-5 text-muted-foreground">
                            Ao confirmar, o registro é assinado com sua sessão autenticada (não é
                            assinatura ICP-Brasil) e passa a ser imutável: correções somente por
                            adendo ou inativação auditada.
                          </p>
                          <div className="mt-3 flex flex-wrap justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setReviewing(false)}
                            >
                              Voltar a editar
                            </Button>
                            <Button
                              disabled={
                                busy ||
                                !visitId ||
                                !canDocumentCurrentVisit ||
                                !canSignRecord(recordForm)
                              }
                            >
                              {busy ? 'Assinando…' : 'Confirmar e assinar registro'}
                            </Button>
                          </div>
                        </div>
                      )}
                      {currentVisit && !canDocumentCurrentVisit && (
                        <p className="status-warning rounded-lg border px-3 py-2 text-xs">
                          {currentVisit.status === 'open'
                            ? 'Atendimento ainda não está em curso. Neste estado, somente a triagem registrada pela equipe assistencial pode ser documentada.'
                            : 'Atendimento encerrado: novos registros clínicos estão bloqueados neste episódio.'}
                        </p>
                      )}
                    </form>
                  </div>
                </WorkspaceTab>
                <WorkspaceTab value="records" label="Histórico" count={timelineRows.length}>
                  {' '}
                  <div className="rounded-xl border bg-card p-5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <h3 className="font-heading text-lg font-semibold">
                          Linha do tempo longitudinal
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Consulta gera log de acesso. Registros assinados não são sobrescritos e
                          correções ficam como adendo.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">
                          {timelineRows.length} registro(s)
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || !selected}
                          onClick={exportPatientRecord}
                        >
                          <Download className="mr-1.5 h-3.5 w-3.5" />
                          Exportar cópia estruturada
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || !selected || !currentVisit}
                          onClick={exportFhirDocument}
                        >
                          <Download className="mr-1.5 h-3.5 w-3.5" />
                          Exportar FHIR R4
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || !selected}
                          onClick={verifyIntegrity}
                        >
                          <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                          Verificar integridade
                        </Button>
                      </div>
                    </div>
                    {patient360 &&
                      (!patient360.timeline_complete || !patient360.history_complete) && (
                        <div className="status-warning mt-4 rounded-lg border p-3 text-xs leading-5">
                          O histórico possui mais registros do que este recorte longitudinal. Esta
                          tela mostra os eventos mais recentes e não deve ser interpretada como
                          prontuário completo. Use filtros/consultas específicas quando necessário.
                        </div>
                      )}
                    {integrity && integrity.patientId === selected?.id && (
                      <div
                        role="status"
                        className={`mt-4 rounded-lg border p-3 text-xs leading-5 ${integrity.divergent ? 'status-danger' : 'status-success'}`}
                      >
                        {integrity.divergent
                          ? `${integrity.divergent} de ${integrity.total} registro(s) com divergência: algo não confere com o que foi assinado (passe o mouse no selo para ver qual checagem falhou).`
                          : `${integrity.total} registro(s) assinado(s) verificados: conteúdo, assinatura, livro de auditoria, adendos e inativações conferem.`}{' '}
                        Verificado em {dt(integrity.verifiedAt)}. Prova de integridade sobre
                        assinatura de sessão; não equivale a assinatura qualificada ICP-Brasil.
                      </div>
                    )}
                    <div className="mt-4 space-y-3">
                      {timelineRows.length ? (
                        timelinePage.rows.map((r) => (
                          <div key={r.id} className="rounded-lg border p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-medium">
                                {CLINICAL_RECORD_TYPES.find((x) => x[0] === r.record_type)?.[1] ||
                                  r.record_type}
                              </p>
                              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                <IntegrityBadge result={integrityFor(r.id)} />
                                {dt(r.signed_at)}
                              </span>
                            </div>
                            <RecordContent record={r} />
                            <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                              <p className="text-[11px] text-muted-foreground">
                                {r.visit?.visit_number ? `${r.visit.visit_number} • ` : ''}
                                Autor: {r.author_name}
                                {r.professional_snapshot?.specialty_name
                                  ? ` • ${r.professional_snapshot.specialty_name}`
                                  : ''}
                                {' • hash '}
                                {String(r.payload_hash || '').slice(0, 16)}…{' '}
                                {r.amends_record_id ? '• adendo ' : ''}
                                {r.is_retroactive
                                  ? `• evento ${dt(r.event_occurred_at)} • registrado ${dt(r.recorded_at || r.signed_at)} • retroativo`
                                  : ''}
                              </p>
                              <div className="flex flex-wrap items-center gap-1">
                                {integrityFor(r.id)?.certificate && (
                                  <span className="rounded-full border px-2 py-0.5 text-[11px] font-medium">
                                    {integrityFor(r.id).certificate.assurance === 'qualified'
                                      ? 'Certificado ICP-Brasil'
                                      : 'Certificado simulado'}
                                  </span>
                                )}
                                {r.author_user_id === user?.id &&
                                  ['signed', 'amended'].includes(r.status) &&
                                  signatureProviders.length > 0 &&
                                  !integrityFor(r.id)?.certificate && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="text-xs"
                                      disabled={busy}
                                      onClick={() => certifyRecord(r)}
                                    >
                                      <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                                      Assinar com certificado
                                    </Button>
                                  )}
                                {(effectiveIsAdmin || r.author_user_id === user?.id) &&
                                  ['signed', 'amended'].includes(r.status) && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="text-xs text-destructive"
                                      disabled={busy}
                                      onClick={() => markRecordError(r)}
                                    >
                                      Marcar como lançado em erro
                                    </Button>
                                  )}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                          Nenhum registro longitudinal disponível neste recorte.
                        </div>
                      )}
                    </div>
                    {invalidatedRecords.length > 0 && (
                      <div className="mt-5 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-destructive" />
                          <p className="text-sm font-semibold">
                            Registros preservados como lançados em erro
                          </p>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          Estes registros não compõem a visão clínica corrente, mas permanecem
                          preservados por integridade, auditoria e rastreabilidade.
                        </p>
                        <div className="mt-3 space-y-2">
                          {invalidatedRecords.map((item) => (
                            <div key={item.id} className="rounded-lg border bg-background/50 p-3">
                              <div className="flex flex-wrap justify-between gap-2">
                                <p className="text-xs font-semibold">
                                  {CLINICAL_RECORD_TYPES.find(
                                    (x) => x[0] === item.record_type,
                                  )?.[1] || item.record_type}
                                </p>
                                <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                  <IntegrityBadge result={integrityFor(item.id)} />
                                  Inativado em {dt(item.entered_in_error_at)}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                Autor: {item.author_name || '—'} • assinado {dt(item.signed_at)}
                              </p>
                              <p className="mt-2 text-xs leading-5">
                                Motivo: {item.entered_in_error_reason || 'Não informado'}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <PageNavigation {...timelinePage} label="registros clínicos longitudinais" />
                  </div>
                </WorkspaceTab>
                <WorkspaceTab value="visits" label="Atendimentos" count={visits.length}>
                  {' '}
                  <div className="rounded-xl border bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-lg font-semibold">Atendimentos</h3>
                      {currentVisit && (
                        <StatusBadge className="rounded-full border bg-muted/30 px-2 py-1 text-[10px] font-semibold">
                          {visitStatus[currentVisit.status] || currentVisit.status}
                        </StatusBadge>
                      )}
                    </div>
                    <Button className="mt-3" onClick={() => setShowVisit(true)} disabled={busy}>
                      Novo atendimento
                    </Button>
                    <TaskDrawer
                      open={showVisit}
                      onOpenChange={setShowVisit}
                      title="Abrir atendimento"
                      busy={busy}
                    >
                      {error && (
                        <p role="alert" className="text-sm text-destructive">
                          {error}
                        </p>
                      )}{' '}
                      <form onSubmit={openVisit} className="mt-4 grid gap-2">
                        <select
                          className={field}
                          value={visitForm.visit_type}
                          onChange={(e) =>
                            setVisitForm({ ...visitForm, visit_type: e.target.value })
                          }
                        >
                          <option value="outpatient">Ambulatorial</option>
                          <option value="emergency">Pronto atendimento</option>
                          <option value="inpatient">Internação</option>
                          <option value="diagnostic">Diagnóstico</option>
                        </select>
                        <select
                          className={field}
                          value={visitForm.department_id}
                          onChange={(e) =>
                            setVisitForm({ ...visitForm, department_id: e.target.value })
                          }
                        >
                          <option value="">Setor assistencial</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                        <Input
                          required
                          placeholder="Motivo / referência do atendimento"
                          value={visitForm.reason}
                          onChange={(e) => setVisitForm({ ...visitForm, reason: e.target.value })}
                        />
                        <Button disabled={busy}>Abrir atendimento</Button>
                      </form>
                    </TaskDrawer>
                    <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
                      {visits.map((v) => (
                        <button
                          key={v.id}
                          onClick={() => chooseVisit(v.id)}
                          className={`w-full rounded-lg border p-3 text-left ${visitId === v.id ? 'border-primary/40 bg-primary/5' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-medium">{v.visit_number}</p>
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              {visitStatus[v.status] || v.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {v.visit_type} • {dt(v.started_at)}
                          </p>
                          <p className="mt-1 truncate text-xs">
                            {v.reason || 'Sem motivo informado'}
                          </p>
                        </button>
                      ))}
                    </div>
                    {currentVisit?.status === 'in_progress' && (
                      <div className="mt-4 border-t pt-4">
                        {!showClose ? (
                          <Button size="sm" variant="outline" onClick={() => setShowClose(true)}>
                            Encerrar atendimento
                          </Button>
                        ) : (
                          <form onSubmit={closeVisit} className="grid gap-2">
                            <textarea
                              rows={3}
                              className="rounded-md border bg-background p-3 text-sm"
                              placeholder="Resumo clínico obrigatório para encerramento"
                              value={closeSummary}
                              onChange={(e) => setCloseSummary(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button size="sm" disabled={busy || closeSummary.trim().length < 10}>
                                Assinar e encerrar
                              </Button>
                              <Button
                                size="sm"
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                  setShowClose(false);
                                  setCloseSummary('');
                                }}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                </WorkspaceTab>
              </WorkspaceTabs>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ClinicalFact({ label, value }) {
  return (
    <div className="rounded-lg border bg-muted/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium leading-5">{value}</p>
    </div>
  );
}

function ClinicalTask({ done, text, caution = false }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
        done ? 'status-success' : caution ? 'status-warning' : 'bg-muted/15'
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          done
            ? 'bg-[hsl(var(--success))]'
            : caution
              ? 'bg-[hsl(var(--warning))]'
              : 'bg-muted-foreground/30'
        }`}
      />
      <span>{text}</span>
    </div>
  );
}

function formatVitals(c = {}) {
  const parts = [];
  if (c.systolic || c.diastolic) parts.push(`${c.systolic || '—'}/${c.diastolic || '—'} mmHg`);
  if (c.heart_rate) parts.push(`${c.heart_rate} bpm`);
  if (c.spo2) parts.push(`SpO₂ ${c.spo2}%`);
  return parts.join(' • ') || 'Registrado';
}

function StructuredFields({ form, setForm, professionalChoices = [] }) {
  const set = (key, value) => setForm({ ...form, [key]: value });
  if (form.record_type === 'triage')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          A classificação é registrada pela equipe assistencial. O ETHRA não calcula, sugere nem
          altera prioridade clínica automaticamente.
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_220px_120px]">
          <Input
            required
            placeholder="Queixa principal registrada na triagem"
            value={form.chief_complaint}
            onChange={(e) => set('chief_complaint', e.target.value)}
          />
          <Input
            placeholder="Prioridade / classificação informada"
            value={form.triage_priority}
            onChange={(e) => set('triage_priority', e.target.value)}
          />
          <Input
            type="number"
            min="0"
            max="10"
            placeholder="Dor 0–10"
            value={form.pain_score}
            onChange={(e) => set('pain_score', e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Input
            type="number"
            placeholder="PA sistólica"
            value={form.systolic}
            onChange={(e) => set('systolic', e.target.value)}
          />
          <Input
            type="number"
            placeholder="PA diastólica"
            value={form.diastolic}
            onChange={(e) => set('diastolic', e.target.value)}
          />
          <Input
            type="number"
            placeholder="FC bpm"
            value={form.heart_rate}
            onChange={(e) => set('heart_rate', e.target.value)}
          />
          <Input
            type="number"
            placeholder="FR irpm"
            value={form.respiratory_rate}
            onChange={(e) => set('respiratory_rate', e.target.value)}
          />
          <Input
            type="number"
            step="0.1"
            placeholder="Temperatura °C"
            value={form.temperature}
            onChange={(e) => set('temperature', e.target.value)}
          />
          <Input
            type="number"
            step="0.1"
            placeholder="SpO₂ %"
            value={form.spo2}
            onChange={(e) => set('spo2', e.target.value)}
          />
        </div>
        <textarea
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações registradas pela equipe na triagem (opcional)"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'nursing_assessment')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Etapa 1 do Processo de Enfermagem. Registre a avaliação realizada pelo profissional; o
          ETHRA não infere diagnóstico nem conduta.
        </div>
        <textarea
          required
          rows={6}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Avaliação de Enfermagem: necessidades, achados, sinais, exame e contexto do cuidado"
          value={form.nursing_assessment_data}
          onChange={(e) => set('nursing_assessment_data', e.target.value)}
        />
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações complementares"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'nursing_diagnosis')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Etapa 2 do Processo de Enfermagem. Diagnóstico de Enfermagem é registrado por enfermeiro
          habilitado. Terminologia/código podem ser informados quando adotados institucionalmente.
        </div>
        <div className="grid gap-2 sm:grid-cols-[160px_160px_1fr]">
          <select
            className={field}
            value={form.nursing_diagnosis_system}
            onChange={(e) => set('nursing_diagnosis_system', e.target.value)}
          >
            <option value="CIPE">CIPE</option>
            <option value="NANDA-I">NANDA-I</option>
            <option value="internal">Terminologia institucional</option>
          </select>
          <Input
            placeholder="Código (opcional)"
            value={form.nursing_diagnosis_code}
            onChange={(e) => set('nursing_diagnosis_code', e.target.value)}
          />
          <Input
            required
            placeholder="Diagnóstico de Enfermagem registrado pelo enfermeiro"
            value={form.nursing_diagnosis_text}
            onChange={(e) => set('nursing_diagnosis_text', e.target.value)}
          />
        </div>
      </>
    );
  if (form.record_type === 'nursing_plan')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Etapa 3 do Processo de Enfermagem. Planejamento e prescrição de Enfermagem devem ser
          definidos e assinados por enfermeiro.
        </div>
        <textarea
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Resultados / objetivos esperados"
          value={form.nursing_goals}
          onChange={(e) => set('nursing_goals', e.target.value)}
        />
        <textarea
          required
          rows={5}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Intervenções / prescrição de Enfermagem"
          value={form.nursing_interventions}
          onChange={(e) => set('nursing_interventions', e.target.value)}
        />
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações do planejamento"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'nursing_implementation')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Etapa 4 do Processo de Enfermagem. Registre a execução/checagem efetivamente realizada; o
          sistema não presume execução a partir da prescrição.
        </div>
        <textarea
          required
          rows={6}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Implementação / cuidados executados e checagens"
          value={form.nursing_implementation_text}
          onChange={(e) => set('nursing_implementation_text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'nursing_evolution')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Etapa 5 do Processo de Enfermagem. Documente a avaliação dos resultados e a evolução
          observada pelo enfermeiro.
        </div>
        <textarea
          required
          rows={5}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Resultados observados / resposta da pessoa ao cuidado"
          value={form.nursing_outcomes}
          onChange={(e) => set('nursing_outcomes', e.target.value)}
        />
        <textarea
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Evolução de Enfermagem"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'nursing_annotation')
    return (
      <>
        <div className="status-info rounded-lg border p-3 text-xs leading-5">
          Anotação de Enfermagem deve refletir o cuidado observado/executado e identificar o
          profissional responsável.
        </div>
        <textarea
          required
          rows={7}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Anotação de Enfermagem"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'initial_assessment')
    return (
      <>
        <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
          <Input
            placeholder="Queixa principal"
            value={form.chief_complaint}
            onChange={(e) => set('chief_complaint', e.target.value)}
          />
          <Input
            type="number"
            min="0"
            max="10"
            placeholder="Dor 0–10"
            value={form.pain_score}
            onChange={(e) => set('pain_score', e.target.value)}
          />
        </div>
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="História / contexto clínico"
          value={form.history}
          onChange={(e) => set('history', e.target.value)}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Problemas ativos"
            value={form.active_problems}
            onChange={(e) => set('active_problems', e.target.value)}
          />
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Medicamentos em uso"
            value={form.current_medications}
            onChange={(e) => set('current_medications', e.target.value)}
          />
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Alergias revisadas"
            value={form.allergies_review}
            onChange={(e) => set('allergies_review', e.target.value)}
          />
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Riscos identificados pela equipe"
            value={form.risks}
            onChange={(e) => set('risks', e.target.value)}
          />
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Dispositivos / acessos"
            value={form.devices}
            onChange={(e) => set('devices', e.target.value)}
          />
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm"
            placeholder="Plano inicial registrado"
            value={form.initial_plan}
            onChange={(e) => set('initial_plan', e.target.value)}
          />
        </div>
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações complementares"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'vital_signs')
    return (
      <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Input
            type="number"
            placeholder="PA sistólica"
            value={form.systolic}
            onChange={(e) => set('systolic', e.target.value)}
          />
          <Input
            type="number"
            placeholder="PA diastólica"
            value={form.diastolic}
            onChange={(e) => set('diastolic', e.target.value)}
          />
          <Input
            type="number"
            placeholder="FC bpm"
            value={form.heart_rate}
            onChange={(e) => set('heart_rate', e.target.value)}
          />
          <Input
            type="number"
            placeholder="FR irpm"
            value={form.respiratory_rate}
            onChange={(e) => set('respiratory_rate', e.target.value)}
          />
          <Input
            type="number"
            step="0.1"
            placeholder="Temp. °C"
            value={form.temperature}
            onChange={(e) => set('temperature', e.target.value)}
          />
          <Input
            type="number"
            step="0.1"
            placeholder="SpO₂ %"
            value={form.spo2}
            onChange={(e) => set('spo2', e.target.value)}
          />
          <Input
            type="number"
            step="0.1"
            placeholder="Peso kg"
            value={form.weight}
            onChange={(e) => set('weight', e.target.value)}
          />
          <Input
            type="number"
            step="0.01"
            placeholder="Altura m"
            value={form.height}
            onChange={(e) => set('height', e.target.value)}
          />
        </div>
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações da aferição (opcional)"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'diagnosis')
    return (
      <>
        <div className="grid grid-cols-[150px_1fr] gap-2">
          <Input
            placeholder="CID-10"
            value={form.diagnosis_code}
            onChange={(e) => set('diagnosis_code', e.target.value)}
          />
          <select
            className={field}
            value={form.diagnosis_status}
            onChange={(e) => set('diagnosis_status', e.target.value)}
          >
            <option value="provisional">Hipótese / provisório</option>
            <option value="confirmed">Confirmado</option>
            <option value="resolved">Resolvido</option>
          </select>
        </div>
        <textarea
          required
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Descrição do diagnóstico / hipótese clínica"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'allergy')
    return (
      <>
        <Input
          required
          placeholder="Substância / agente"
          value={form.allergy_substance}
          onChange={(e) => set('allergy_substance', e.target.value)}
        />
        <div className="grid grid-cols-[1fr_160px] gap-2">
          <Input
            placeholder="Reação observada"
            value={form.allergy_reaction}
            onChange={(e) => set('allergy_reaction', e.target.value)}
          />
          <select
            className={field}
            value={form.allergy_severity}
            onChange={(e) => set('allergy_severity', e.target.value)}
          >
            <option value="mild">Leve</option>
            <option value="moderate">Moderada</option>
            <option value="severe">Grave</option>
            <option value="unknown">Não definida</option>
          </select>
        </div>
        <textarea
          rows={3}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações (opcional)"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
      </>
    );
  if (form.record_type === 'procedure')
    return (
      <>
        <div className="grid gap-2 sm:grid-cols-[140px_1fr_110px]">
          <Input
            required
            placeholder="Código"
            value={form.procedure_code}
            onChange={(e) => set('procedure_code', e.target.value)}
          />
          <Input
            required
            placeholder="Descrição do procedimento executado"
            value={form.procedure_name}
            onChange={(e) => set('procedure_name', e.target.value)}
          />
          <Input
            required
            type="number"
            min="0.001"
            step="0.001"
            placeholder="Qtd."
            value={form.procedure_quantity}
            onChange={(e) => set('procedure_quantity', e.target.value)}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
          <select
            className={field}
            value={form.procedure_coding_system}
            onChange={(e) => set('procedure_coding_system', e.target.value)}
          >
            <option value="SIGTAP">SIGTAP</option>
            <option value="TUSS">TUSS</option>
            <option value="internal">Código interno</option>
          </select>
          <select
            required
            className={field}
            value={form.professional_engagement_id}
            onChange={(e) => set('professional_engagement_id', e.target.value)}
          >
            <option value="">Vínculo profissional executante</option>
            {professionalChoices.map((choice) => (
              <option key={choice.engagement_id} value={choice.engagement_id}>
                {choice.professional_name} • {choice.specialty_name || 'Especialidade'} •{' '}
                {choice.supplier_name || 'PJ'} • CBO {choice.cbo}
              </option>
            ))}
          </select>
        </div>
        {!professionalChoices.length && (
          <p className="status-warning rounded-lg border p-3 text-xs leading-5">
            Não há vínculo profissional/PJ executante vigente para seu usuário nesta unidade. O
            procedimento não poderá ser assinado como produção estruturada até o cadastro ser
            regularizado.
          </p>
        )}
        <textarea
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Observações clínicas do procedimento (opcional)"
          value={form.text}
          onChange={(e) => set('text', e.target.value)}
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Este registro descreve o que foi executado clinicamente. Ele não é faturado
          automaticamente; o Faturamento continua responsável por competência, instrumento,
          autorização e regras SUS.
        </p>
      </>
    );
  if (form.record_type === 'prescription')
    return (
      <>
        <Input
          required
          placeholder="Medicamento / item prescrito"
          value={form.medication}
          onChange={(e) => set('medication', e.target.value)}
        />
        <div className="grid grid-cols-2 gap-2">
          <Input
            placeholder="Dose"
            value={form.dose}
            onChange={(e) => set('dose', e.target.value)}
          />
          <Input
            placeholder="Via"
            value={form.route}
            onChange={(e) => set('route', e.target.value)}
          />
          <Input
            placeholder="Frequência"
            value={form.frequency}
            onChange={(e) => set('frequency', e.target.value)}
          />
          <Input
            placeholder="Duração"
            value={form.duration}
            onChange={(e) => set('duration', e.target.value)}
          />
        </div>
        <textarea
          rows={4}
          className="rounded-md border bg-background p-3 text-sm"
          placeholder="Orientações registradas pelo prescritor"
          value={form.instructions}
          onChange={(e) => set('instructions', e.target.value)}
        />
      </>
    );
  return (
    <textarea
      required
      rows={7}
      className="rounded-md border bg-background p-3 text-sm"
      value={form.text}
      onChange={(e) => set('text', e.target.value)}
      placeholder="Conteúdo do registro. Após assinatura, correções são feitas por adendo."
    />
  );
}

function RecordContent({ record }) {
  const c = record.content || {};
  if (record.record_type === 'triage')
    return (
      <div className="mt-3 space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-3">
          <Datum label="Queixa principal" value={c.chief_complaint || '—'} />
          <Datum label="Classificação registrada" value={c.priority_label || 'Não informada'} />
          <Datum
            label="Dor"
            value={c.pain_score === null || c.pain_score === undefined ? '—' : `${c.pain_score}/10`}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-4">
          <Datum
            label="PA"
            value={
              c.systolic || c.diastolic ? `${c.systolic || '—'}/${c.diastolic || '—'} mmHg` : '—'
            }
          />
          <Datum label="FC" value={c.heart_rate ? `${c.heart_rate} bpm` : '—'} />
          <Datum label="FR" value={c.respiratory_rate ? `${c.respiratory_rate} irpm` : '—'} />
          <Datum label="SpO₂" value={c.spo2 ? `${c.spo2}%` : '—'} />
        </div>
        {c.text && <p className="whitespace-pre-wrap leading-6">{c.text}</p>}
        <p className="text-xs text-muted-foreground">
          Prioridade registrada por profissional habilitado; o ETHRA não calculou classificação
          clínica.
        </p>
      </div>
    );
  if (record.record_type === 'nursing_assessment')
    return (
      <div className="mt-3 space-y-3 text-sm">
        <ClinicalFact label="Avaliação de Enfermagem" value={c.assessment || c.text || '—'} />
        {c.text && c.assessment !== c.text && (
          <p className="whitespace-pre-wrap leading-6">{c.text}</p>
        )}
      </div>
    );
  if (record.record_type === 'nursing_diagnosis')
    return (
      <div className="mt-3 space-y-2 text-sm">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-md border bg-muted/30 px-2 py-1">
            {c.terminology_system || 'Terminologia institucional'} {c.code || 'sem código'}
          </span>
        </div>
        <p className="whitespace-pre-wrap leading-6">{c.diagnosis || c.text || '—'}</p>
      </div>
    );
  if (record.record_type === 'nursing_plan')
    return (
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <ClinicalFact label="Objetivos / resultados esperados" value={c.goals || '—'} />
        <ClinicalFact label="Intervenções / prescrição" value={c.interventions || c.text || '—'} />
      </div>
    );
  if (record.record_type === 'nursing_implementation')
    return (
      <div className="mt-3 text-sm">
        <p className="whitespace-pre-wrap leading-6">{c.implementation || c.text || '—'}</p>
      </div>
    );
  if (record.record_type === 'nursing_evolution')
    return (
      <div className="mt-3 space-y-2 text-sm">
        {c.outcomes && <ClinicalFact label="Resultados observados" value={c.outcomes} />}
        {c.text && <p className="whitespace-pre-wrap leading-6">{c.text}</p>}
      </div>
    );
  if (record.record_type === 'nursing_annotation')
    return <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{c.text || '—'}</p>;
  if (record.record_type === 'initial_assessment')
    return (
      <div className="mt-3 space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <Datum label="Queixa principal" value={c.chief_complaint || '—'} />
          <Datum
            label="Dor"
            value={c.pain_score === null || c.pain_score === undefined ? '—' : `${c.pain_score}/10`}
          />
        </div>
        {c.history && <ClinicalFact label="História / contexto clínico" value={c.history} />}
        <div className="grid gap-2 sm:grid-cols-2">
          {c.active_problems && <ClinicalFact label="Problemas ativos" value={c.active_problems} />}
          {c.current_medications && (
            <ClinicalFact label="Medicamentos em uso" value={c.current_medications} />
          )}
          {c.allergies_review && (
            <ClinicalFact label="Alergias revisadas" value={c.allergies_review} />
          )}
          {c.risks && <ClinicalFact label="Riscos registrados" value={c.risks} />}
          {c.devices && <ClinicalFact label="Dispositivos / acessos" value={c.devices} />}
          {c.plan && <ClinicalFact label="Plano inicial" value={c.plan} />}
        </div>
        {c.text && <p className="whitespace-pre-wrap leading-6">{c.text}</p>}
      </div>
    );
  if (record.record_type === 'vital_signs')
    return (
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <Datum
          label="PA"
          value={
            c.systolic || c.diastolic ? `${c.systolic || '—'}/${c.diastolic || '—'} mmHg` : '—'
          }
        />
        <Datum label="FC" value={c.heart_rate ? `${c.heart_rate} bpm` : '—'} />
        <Datum label="Temperatura" value={c.temperature ? `${c.temperature} °C` : '—'} />
        <Datum label="SpO₂" value={c.spo2 ? `${c.spo2}%` : '—'} />
        {c.text && <p className="sm:col-span-4 text-sm leading-6">{c.text}</p>}
      </div>
    );
  if (record.record_type === 'diagnosis')
    return (
      <div className="mt-2">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-md border bg-muted/30 px-2 py-1">
            {c.code_system || 'CID-10'} {c.code || 'sem código'}
          </span>
          <span className="rounded-md border bg-muted/30 px-2 py-1">
            {c.diagnosis_status || '—'}
          </span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{c.text}</p>
      </div>
    );
  if (record.record_type === 'allergy')
    return (
      <div className="mt-2 text-sm">
        <p>
          <strong>{c.substance || 'Agente não informado'}</strong> •{' '}
          {c.severity || 'gravidade não definida'}
        </p>
        {c.reaction && <p className="mt-1 text-muted-foreground">Reação: {c.reaction}</p>}
        {c.text && <p className="mt-2 whitespace-pre-wrap leading-6">{c.text}</p>}
      </div>
    );
  if (record.record_type === 'procedure')
    return (
      <div className="mt-2 text-sm">
        <p className="font-semibold">
          {c.procedure_code || 'Sem código'} • {c.procedure_name || 'Procedimento'}
        </p>
        <p className="mt-1 text-muted-foreground">
          {c.coding_system || 'internal'} • quantidade {c.quantity || 1}
          {record.professional_snapshot?.professional_name
            ? ` • ${record.professional_snapshot.professional_name}`
            : ''}
          {record.professional_snapshot?.cbo ? ` • CBO ${record.professional_snapshot.cbo}` : ''}
        </p>
        {c.text && <p className="mt-2 whitespace-pre-wrap leading-6">{c.text}</p>}
        <p className="mt-2 text-xs text-muted-foreground">
          Produção candidata: {c.billing_candidate_status || 'pendente de validação'}
        </p>
      </div>
    );
  if (record.record_type === 'prescription')
    return (
      <div className="mt-2 text-sm">
        <p className="font-semibold">{c.medication || 'Item prescrito'}</p>
        <p className="mt-1 text-muted-foreground">
          {[c.dose, c.route, c.frequency, c.duration].filter(Boolean).join(' • ') ||
            'Posologia não estruturada'}
        </p>
        {c.instructions && <p className="mt-2 whitespace-pre-wrap leading-6">{c.instructions}</p>}
      </div>
    );
  return (
    <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{c.text || JSON.stringify(c)}</p>
  );
}
function Datum({ label, value }) {
  return (
    <div className="rounded-md bg-muted/30 p-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xs font-semibold">{value}</p>
    </div>
  );
}
